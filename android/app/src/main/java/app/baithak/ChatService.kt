package app.baithak

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * App band ho tab bhi server se connection rakhti hai, taake naye message ki khabar
 * foran mile. Google ki push service istemal nahi hoti.
 */
class ChatService : Service() {
    private val http = OkHttpClient.Builder().pingInterval(2, TimeUnit.MINUTES).connectTimeout(15, TimeUnit.SECONDS).build()
    private val main = Handler(Looper.getMainLooper())
    private lateinit var session: Session
    private lateinit var notifier: Notifier
    private lateinit var wakeLock: PowerManager.WakeLock
    private var socket: WebSocket? = null
    @Volatile private var opened = false
    private var calls = false // server khule connection par requests ka jawab deta hai
    private var asked = 0
    private var asking = false // jawab khule connection se aana hai
    private var heard = 0L
    private var online: Network? = null
    private var retryMs = MIN_RETRY
    private var syncTries = 0
    private var syncing = false
    private var syncAgain = false
    private var stopped = false
    private val connectTask = Runnable { connect() }

    private val syncTask = Runnable { if (!syncing) sync() }

    /** WiFi se mobile data (ya ulta): purana connection chup chaap mar jata hai, is liye foran naya. */
    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { main.post {
            val moved = online != null && online != network
            online = network
            if (moved) { drop(); MainActivity.nudge?.invoke(true) }
            stayAwake()
            reconnectNow()
        } }
    }
    /** Phone uthaya: agar connection mar chuka ho to usi waqt pata chale, 15 minute baad nahi. */
    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { if (socket == null) reconnectNow() else probe() }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        session = Session(this)
        notifier = Notifier(this)
        wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "baithak:messages")
        wakeLock.setReferenceCounted(false)
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(Notifier.CONNECTION_ID, notifier.connection(), ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING)
        } else {
            startForeground(Notifier.CONNECTION_ID, notifier.connection())
        }
        instance = this
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
        registerReceiver(screen, IntentFilter(Intent.ACTION_SCREEN_ON))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!session.signedIn) {
            stopSelf()
            return START_NOT_STICKY
        }
        check()
        return START_STICKY
    }

    override fun onDestroy() {
        stopped = true
        instance = null
        main.removeCallbacksAndMessages(null)
        getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
        unregisterReceiver(screen)
        // Login ho to alarm rehta hai: phone ne service band ki ho to wahi use wapas lata hai.
        if (!session.signedIn) getSystemService(AlarmManager::class.java).cancel(alarm(this))
        socket?.cancel()
        if (wakeLock.isHeld) wakeLock.release()
        http.dispatcher.executorService.shutdown()
        super.onDestroy()
    }

    /** App ko recent apps se hataya: kuch phones sath hi service bhi band kar dete hain. Thori der baad wapas. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        if (session.signedIn) wakeAfter(this, 3_000)
    }

    /** Har 15 minute: connection zinda hai? Koi message reh to nahi gaya? */
    fun check() {
        stayAwake()
        wakeAfter(this, CHECK_EVERY)
        if (socket == null) return reconnectNow()
        probe()
        syncTries = 0
        sync()
    }

    /** Server se jawab mangte hain. 10 second mein kuch na aaye to connection mar chuka hai. */
    private fun probe() {
        val asked = socket ?: return
        if (!opened) return
        val at = SystemClock.elapsedRealtime()
        asked.send("{\"ping\":1}")
        stayAwake()
        main.postDelayed({ if (asked === socket && heard < at) { drop(); reconnectNow() } }, 10_000)
    }

    private fun drop() {
        socket?.cancel()
        http.connectionPool.evictAll()
        gone()
    }
    /** Connection gaya to us par manga hua jawab bhi nahi aayega: naya connection sync khud karta hai. */
    private fun gone() {
        socket = null
        opened = false
        if (asking) { asking = false; syncing = false }
    }

    private fun stayAwake() = wakeLock.acquire(20_000)

    private fun request(path: String) = Request.Builder().url(Session.SERVER + path)
        .header("Cookie", Session.cookie()).header("Origin", Session.SERVER)

    private fun reconnectNow() {
        if (stopped || socket != null) return
        retryMs = MIN_RETRY
        connect()
    }

    private fun connect() {
        main.removeCallbacks(connectTask)
        if (stopped || socket != null) return
        socket = http.newWebSocket(request("/ws?background=1").build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = on(webSocket) {
                retryMs = MIN_RETRY
                opened = true
                calls = false
                heard = SystemClock.elapsedRealtime()
                main.postDelayed(syncTask, 300) // "hello" is se pehle aa jata hai; purana server chup rehta hai
            }
            override fun onMessage(webSocket: WebSocket, text: String) = on(webSocket) {
                heard = SystemClock.elapsedRealtime()
                if (text.startsWith("{\"type\":\"test\"")) {
                    notifier.test()
                } else if (text.startsWith("{\"type\":\"answer\"")) {
                    answered(text)
                } else if (text.startsWith("{\"type\":\"hello\"")) {
                    calls = true
                    sync()
                } else if (QUIET.none { text.startsWith("{\"type\":\"$it\"") }) {
                    stayAwake()
                    syncTries = 0
                    sync()
                    MainActivity.nudge?.invoke(false)
                }
            }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                on(webSocket) { lost() }
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                val code = response?.code
                on(webSocket) { if (code == 401) sessionEnded() else lost() }
            }
        })
    }

    private fun on(source: WebSocket, action: () -> Unit) {
        main.post { if (!stopped && source === socket) action() }
    }

    private fun lost() {
        gone()
        stayAwake()
        main.postDelayed(connectTask, retryMs)
        retryMs = (retryMs * 2).coerceAtMost(MAX_RETRY)
    }

    /**
     * Ginti hamesha server se li jati hai, taake doosre device par parha message yahan bhi hat jaye.
     * Naye server par khule connection se hi: aam request ko phone ke internet par poora second lag jata hai.
     */
    private fun sync() {
        main.removeCallbacks(syncTask)
        if (syncing) { syncAgain = true; return }
        syncing = true
        val open = socket
        if (open == null || !opened || !calls) return request()
        val id = ++asked
        asking = true
        open.send("{\"id\":$id,\"path\":\"me?brief=1\"}")
        main.postDelayed({ if (asking && asked == id) { drop(); sync(); reconnectNow() } }, ANSWER_IN)
    }

    private fun answered(text: String) {
        val answer = try { JSONObject(text) } catch (_: Exception) { return }
        if (!asking || answer.optInt("id") != asked) return
        asking = false
        val data = answer.optJSONObject("data")
        if (data?.optBoolean("renew") == true) return request() // login ki muddat sirf aam request barha sakti hai
        done(data?.takeIf { answer.optInt("status") == 200 }?.toString(), answer.optInt("status"))
    }

    private fun request() = http.newCall(request("/api/me?brief=1").build()).enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) { main.post { done(null, 0) } }
        override fun onResponse(call: Call, response: Response) = response.use {
            response.headers("Set-Cookie").forEach(Session::saveCookie)
            val text = try { if (response.isSuccessful) response.body!!.string() else null } catch (_: IOException) { null }
            main.post { done(text, response.code) }
            Unit
        }
    })

    private fun done(json: String?, code: Int) {
        syncing = false
        if (stopped) return
        if (code == 401) return sessionEnded()
        val chats = try { json?.let { Notifier.parse(it, session.chats) } } catch (_: Exception) { null }
        if (chats != null) {
            syncTries = 0
            notifier.update(chats, MainActivity.visible)
        } else if (syncTries < 5) {
            // Message aa chuka hai magar us ki tafseel nahi mili: chhor diya to notification kabhi na aati.
            stayAwake()
            main.postDelayed(syncTask, 1_500L shl syncTries++)
        }
        if (syncAgain) { syncAgain = false; sync() }
    }

    private fun sessionEnded() {
        session.clear()
        notifier.clear()
        if (!MainActivity.visible) notifier.signInAgain()
        stopSelf()
    }

    companion object {
        /** In khabron se notification nahi badalti. */
        private val QUIET = listOf("presence", "typing", "receipt", "update", "pins", "pong", "stories")
        private const val MIN_RETRY = 1_000L
        private const val MAX_RETRY = 60_000L
        private const val CHECK_EVERY = 15 * 60_000L
        private const val ANSWER_IN = 8_000L
        @Volatile private var instance: ChatService? = null

        /** Settings ke safhe ke liye: abhi server se juri hui hai? */
        val connected get() = instance?.opened == true

        private fun alarm(context: Context) = PendingIntent.getBroadcast(context, 0, Intent(context, WakeReceiver::class.java), PendingIntent.FLAG_IMMUTABLE)
        private fun wakeAfter(context: Context, ms: Long) = context.getSystemService(AlarmManager::class.java)
            .setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + ms, alarm(context))

        /** Main thread se. Chal rahi ho to check karti hai, warna shuru karti hai. */
        fun wake(context: Context) {
            if (!Session(context).signedIn) return
            instance?.let { return it.check() }
            try {
                context.startForegroundService(Intent(context, ChatService::class.java))
            } catch (_: IllegalStateException) {
                // Android ne background se shuru karne ki ijazat nahi di (battery wali ijazat na ho to). Kam az kam
                // naye messages dekh lete hain, aur 15 minute baad phir.
                wakeAfter(context, CHECK_EVERY)
                WatchJob.look(context)
            }
        }

        fun stop(context: Context) {
            context.getSystemService(AlarmManager::class.java).cancel(alarm(context))
            context.stopService(Intent(context, ChatService::class.java))
        }
    }
}
