package app.baithak

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var session: Session
    private var pageReady = false
    private var pendingChat: String? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhoto: Uri? = null
    private var micRequest: PermissionRequest? = null
    private var saving: File? = null
    private var savingType = ""

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        session = Session(this)
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = Client(WebAssets(assets, Session.SERVER))
            webChromeClient = Dialogs()
            addJavascriptInterface(Bridge(), "BaithakAndroid")
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        val root = FrameLayout(this).apply {
            addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
        if (Build.VERSION.SDK_INT >= 35) {
            // Naye Android mein app status bar aur keyboard ke neeche tak jati hai; jagah khud chhorni hoti hai.
            root.setOnApplyWindowInsetsListener { view, insets ->
                val i = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime(),
                )
                view.setPadding(i.left, i.top, i.right, i.bottom)
                WindowInsets.CONSUMED
            }
        }
        setContentView(root)
        paint(session.dark ?: isNight())
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goBack() }
        }

        pendingChat = chatIn(intent)
        web.loadUrl(Session.SERVER + "/")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        pendingChat = chatIn(intent) ?: return
        openPendingChat()
    }

    private fun chatIn(intent: Intent) =
        intent.data?.takeIf { it.scheme == "baithak" }?.schemeSpecificPart?.takeIf { Regex("[A-Za-z0-9_:-]{3,60}").matches(it) }

    private fun openPendingChat() {
        val chat = pendingChat
        if (!pageReady || chat == null) return
        pendingChat = null
        web.evaluateJavascript("window.baithak?.open('$chat')", null)
    }

    private var room: Int? = null
    private fun isNight() = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    /** App ke andar chuna hua light ya dark rang status bar aur kinaron par bhi. */
    @Suppress("DEPRECATION")
    private fun paint(dark: Boolean, room: Int? = null) {
        val colour = room ?: getColor(if (dark) R.color.panel_dark else R.color.panel_light)
        web.setBackgroundColor(colour)
        (web.parent as View).setBackgroundColor(colour)
        window.statusBarColor = colour
        window.navigationBarColor = colour
        val light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val pale = if (room == null) !dark else Color.luminance(room) > 0.4f
        window.decorView.systemUiVisibility = if (pale) light else 0
    }

    override fun onStart() {
        super.onStart()
        visible = true
        web.onResume()
        nudge = { moved -> if (pageReady) web.evaluateJavascript("window.baithak?.nudge?.($moved)", null) }
        ChatService.wake(this)
    }

    override fun onStop() {
        visible = false
        nudge = null
        web.onPause()
        CookieManager.getInstance().flush()
        super.onStop()
    }

    override fun onDestroy() {
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Android 13 se pehle ke phones ke liye")
    override fun onBackPressed() = goBack()

    private fun goBack() = web.evaluateJavascript("window.baithak ? baithak.back() : false") { handled ->
        if (handled != "true") moveTaskToBack(true)
    }

    // ---------- ijazatein, sirf login ke baad aur sirf ek dafa ----------
    private fun askPermissions() {
        val needed = Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needed && session.firstTime("asked.notifications")) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASK_NOTIFICATIONS)
        } else {
            askBattery()
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == ASK_MIC) answerMic(results.firstOrNull() == PackageManager.PERMISSION_GRANTED) else askBattery()
    }

    private fun answerMic(allowed: Boolean) {
        micRequest?.let { if (allowed) it.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else it.deny() }
        micRequest = null
    }

    // ---------- photo chunna, camera, file save ----------
    private fun pickFiles(params: WebChromeClient.FileChooserParams) {
        val types = params.acceptTypes.filter { it.isNotBlank() }.flatMap { it.split(",") }
        val intent = if (params.isCaptureEnabled) {
            val photo = File(cacheDir, "camera").apply { mkdirs() }.resolve("photo.jpg")
            cameraPhoto = FileProvider.getUriForFile(this, "$packageName.files", photo)
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, cameraPhoto)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        } else {
            cameraPhoto = null
            Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.singleOrNull() ?: "*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
                .apply { if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray()) }
        }
        launch(intent, PICK_FILES) { answerFiles(null) }
    }

    private fun answerFiles(uris: Array<Uri>?) {
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }

    private fun launch(intent: Intent, code: Int, onMissing: () -> Unit) = try {
        @Suppress("DEPRECATION") startActivityForResult(intent, code)
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "No app on this phone can do that.", Toast.LENGTH_LONG).show()
        onMissing()
    }

    @Deprecated("AndroidX ke baghair yehi tareeqa hai")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        val ok = result == RESULT_OK
        if (code == PICK_FILES) {
            val clip = data?.clipData
            answerFiles(
                when {
                    !ok -> null
                    cameraPhoto != null -> arrayOf(cameraPhoto!!)
                    clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                    else -> data?.data?.let { arrayOf(it) }
                },
            )
        } else if (code == SAVE_FILE) {
            val file = saving ?: return
            val target = data?.data
            saving = null
            Thread {
                val saved = ok && target != null && runCatching {
                    contentResolver.openOutputStream(target)!!.use { out -> file.inputStream().use { it.copyTo(out) } }
                }.isSuccess
                file.delete()
                if (ok) runOnUiThread { Toast.makeText(this, if (saved) "Saved" else "Could not save the file", Toast.LENGTH_SHORT).show() }
            }.start()
        }
    }

    @SuppressLint("BatteryLife")
    private fun askBattery() {
        if (getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)) return
        if (!session.firstTime("asked.battery")) return
        AlertDialog.Builder(this)
            .setTitle("Get messages instantly?")
            .setMessage("To save battery, Android can pause apps in the background, which delays messages. Allow Enclave on the next screen to avoid this.")
            .setPositiveButton("Continue") { _, _ -> openBattery() }
            .setNegativeButton("Not now", null)
            .show()
    }
    @SuppressLint("BatteryLife")
    private fun openBattery() = open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
    private fun appPage() = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
    /** Har phone har safha nahi rakhta: na khule to app ka apna safha. */
    private fun open(intent: Intent) {
        try { startActivity(intent) } catch (_: Exception) { runCatching { startActivity(appPage()) } }
    }
    /** Xiaomi, Oppo, Vivo, Infinix waghera ka "Autostart" safha, agar is phone par hai. */
    private val autostart: Intent? by lazy {
        AUTOSTART.map { (app, page) -> Intent().setClassName(app, page) }.firstOrNull { packageManager.resolveActivity(it, 0) != null }
    }
    private val notifier by lazy { Notifier(this) }

    /** app.js inhein bulata hai. */
    private inner class Bridge {
        @JavascriptInterface
        fun signedIn() = runOnUiThread {
            CookieManager.getInstance().flush()
            session.signedIn = true
            ChatService.wake(this@MainActivity)
            WatchJob.start(this@MainActivity)
            askPermissions()
        }

        @JavascriptInterface
        fun signedOut() = runOnUiThread {
            session.clear()
            ChatService.stop(this@MainActivity)
            WatchJob.stop(this@MainActivity)
            notifier.clear()
        }

        @JavascriptInterface
        fun theme(dark: Boolean) = runOnUiThread {
            session.dark = dark
            paint(dark, room)
        }

        /** Khuli chat ka rang (#rrggbb), khali matlab chat band. */
        @JavascriptInterface
        fun room(colour: String) = runOnUiThread {
            room = colour.takeIf { Regex("#[0-9a-f]{6}").matches(it) }?.let(Color::parseColor)
            paint(session.dark ?: isNight(), room)
        }

        /** Settings > Notifications: kya chal raha hai aur kya band hai. */
        @JavascriptInterface
        fun health(): String = JSONObject()
            .put("allowed", notifier.allowed)
            .put("battery", getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName))
            .put("autostart", autostart != null)
            .put("connected", ChatService.connected).toString()

        @JavascriptInterface
        fun fix(what: String) = runOnUiThread {
            when (what) {
                "allowed" -> open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
                "battery" -> openBattery()
                "autostart" -> open(autostart ?: appPage())
            }
        }

        @JavascriptInterface
        fun chats(json: String) { session.chats = json }

        @JavascriptInterface
        fun copy(text: String) = runOnUiThread {
            getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Enclave", text))
        }

        @JavascriptInterface
        fun saveStart(name: String, type: String) {
            val safe = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trimStart('.').ifBlank { "file" }
            saving = File(cacheDir, "save").apply { deleteRecursively(); mkdirs() }.resolve(safe)
            savingType = type
        }

        @JavascriptInterface
        fun saveChunk(base64: String) { saving?.appendBytes(Base64.decode(base64, Base64.DEFAULT)) }

        @JavascriptInterface
        fun saveEnd() = runOnUiThread {
            val file = saving ?: return@runOnUiThread
            launch(
                Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(savingType)
                    .putExtra(Intent.EXTRA_TITLE, file.name), SAVE_FILE,
            ) { file.delete() }
        }

        @JavascriptInterface
        fun share(text: String) = runOnUiThread {
            val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
            startActivity(Intent.createChooser(send, null))
        }
    }

    private inner class Client(private val web: WebAssets) : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = web.respond(request.url)
        
        /** Message mein aaye link hamesha phone ke browser mein khulte hain, app ke andar kabhi nahi. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            // App ka apna safha ("Reload Enclave") andar hi khulta hai; onPageFinished tak notification wali chat rukti hai.
            if (request.isForMainFrame && url.toString() == Session.SERVER + "/") {
                pageReady = false
                return false
            }
            if (request.hasGesture() && url.scheme in listOf("http", "https")) {
                try { startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) {}
            }
            return true
        }

        override fun onPageFinished(view: WebView, url: String) {
            pageReady = true
            openPendingChat()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    private inner class Dialogs : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            answerFiles(null)
            fileCallback = callback
            pickFiles(params)
            return true
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            val ours = request.origin.toString().trimEnd('/') == Session.SERVER
            if (!ours || PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources) return request.deny()
            micRequest = request
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) answerMic(true)
            else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), ASK_MIC)
        }

        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity).setMessage(message)
                .setPositiveButton("OK", null).setOnDismissListener { result.confirm() }.show()
            return true
        }

        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
            var yes = false
            AlertDialog.Builder(this@MainActivity).setMessage(message)
                .setPositiveButton("Yes") { _, _ -> yes = true }.setNegativeButton("No", null)
                .setOnDismissListener { if (yes) result.confirm() else result.cancel() }.show()
            return true
        }
    }

    companion object {
        @Volatile var visible = false
            private set

        /** Service se khuli app ko, main thread par: network badla (true) ya nayi khabar aayi. App ka apna connection chup chaap mara ho to foran pata chale. */
        var nudge: ((Boolean) -> Unit)? = null
            private set

        private val AUTOSTART = listOf(
            "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
            "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
            "com.oplus.safecenter" to "com.oplus.safecenter.permission.startup.StartupAppListActivity",
            "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
            "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.hihonor.systemmanager" to "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.transsion.phonemaster" to "com.cyin.himgr.autostart.AutoStartActivity",
            "com.letv.android.letvsafe" to "com.letv.android.letvsafe.AutobootManageActivity",
            "com.asus.mobilemanager" to "com.asus.mobilemanager.entry.FunctionActivity",
        )

        private const val ASK_NOTIFICATIONS = 1
        private const val ASK_MIC = 2
        private const val PICK_FILES = 3
        private const val SAVE_FILE = 4
    }
}
