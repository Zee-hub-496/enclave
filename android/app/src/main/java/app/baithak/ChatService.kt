package app.baithak

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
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
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * App band ho tab bhi server se connection rakhti hai, taake naye message ki khabar
 * foran mile. Google ki push service istemal nahi hoti.
 */
class ChatService : Service() {
    private val http = OkHttpClient.Builder().pingInterval(4, TimeUnit.MINUTES).build()
    private val main = Handler(Looper.getMainLooper())
    private lateinit var session: Session
    private lateinit var notifier: Notifier
    private lateinit var wakeLock: PowerManager.WakeLock
    private var socket: WebSocket? = null
    private var retryMs = MIN_RETRY
    private var syncing = false
    private var syncAgain = false
    private var stopped = false
    private val connectTask = Runnable { connect() }

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { main.post { reconnectNow() } }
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
        getSystemService(AlarmManager::class.java).cancel(alarm())
        socket?.cancel()
        if (wakeLock.isHeld) wakeLock.release()
        http.dispatcher.executorService.shutdown()
        super.onDestroy()
    }

    /** Har 15 minute: connection zinda hai? Koi message reh to nahi gaya? */
    fun check() {
        stayAwake()
        getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(
            AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + CHECK_EVERY, alarm(),
        )
        if (socket == null) reconnectNow() else sync()
    }

    private fun alarm() = PendingIntent.getBroadcast(this, 0, Intent(this, WakeReceiver::class.java), PendingIntent.FLAG_IMMUTABLE)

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
                sync()
            }
            override fun onMessage(webSocket: WebSocket, text: String) = on(webSocket) {
                if (QUIET.none { text.startsWith("{\"type\":\"$it\"") }) {
                    stayAwake()
                    sync()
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
        socket = null
        main.postDelayed(connectTask, retryMs)
        retryMs = (retryMs * 2).coerceAtMost(MAX_RETRY)
    }

    /** Ginti hamesha server se li jati hai, taake doosre device par parha message yahan bhi hat jaye. */
    private fun sync() {
        if (syncing) { syncAgain = true; return }
        syncing = true
        http.newCall(request("/api/me?brief=1").build()).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) = done(null, 0)
            override fun onResponse(call: Call, response: Response) = response.use {
                response.headers("Set-Cookie").forEach(Session::saveCookie)
                val chats = try {
                    if (response.isSuccessful) Notifier.parse(response.body!!.string(), session.chats) else null
                } catch (_: Exception) { null }
                done(chats, response.code)
            }
            private fun done(chats: List<Unread>?, code: Int) {
                main.post {
                    syncing = false
                    if (stopped) return@post
                    if (code == 401) return@post sessionEnded()
                    if (chats != null) notifier.update(chats, MainActivity.visible)
                    if (syncAgain) { syncAgain = false; sync() }
                }
            }
        })
    }

    private fun sessionEnded() {
        session.clear()
        notifier.clear()
        if (!MainActivity.visible) notifier.signInAgain()
        stopSelf()
    }

    companion object {
        /** In khabron se notification nahi badalti. */
        private val QUIET = listOf("presence", "typing", "receipt", "update", "pins", "stories")
        private const val MIN_RETRY = 2_000L
        private const val MAX_RETRY = 5 * 60_000L
        private const val CHECK_EVERY = 15 * 60_000L
        private var instance: ChatService? = null

        /** Main thread se. Chal rahi ho to check karti hai, warna shuru karti hai. */
        fun wake(context: Context) {
            if (!Session(context).signedIn) return
            instance?.let { return it.check() }
            try {
                context.startForegroundService(Intent(context, ChatService::class.java))
            } catch (_: IllegalStateException) {
                // Android ne background se shuru karne ki ijazat nahi di; app khulne par chal jayegi.
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, ChatService::class.java))
        }
    }
}
