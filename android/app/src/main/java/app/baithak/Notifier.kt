package app.baithak

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject

data class Unread(
    val chat: String, val title: String, val sender: String?, val count: Int, val lastId: Long, val muted: Boolean = false,
    val text: String? = null,
)

/** Notifications mein message ka text nahi hota, sirf naam aur ginti. */
class Notifier(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val session = Session(context)

    init {
        manager.createNotificationChannel(
            NotificationChannel(MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(true)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            },
        )
        manager.createNotificationChannel(
            NotificationChannel(CONNECTION, "Background connection", NotificationManager.IMPORTANCE_MIN).apply {
                setShowBadge(false)
            },
        )
    }

    fun connection(): Notification = Notification.Builder(context, CONNECTION)
        .setSmallIcon(R.drawable.ic_notification)
        .setContentTitle("Ready for new messages")
        .setContentIntent(openApp(null))
        .setGroup(CONNECTION)
        .setOngoing(true)
        .setShowWhen(false)
        .build()

    fun update(chats: List<Unread>, appVisible: Boolean) {
        for (c in chats) {
            if (c.count == 0) {
                manager.cancel(c.chat, MESSAGE_ID)
            } else if (c.lastId > session.notified(c.chat)) {
                // App saamne khuli ho to user wahin dekh raha hai.
                if (!appVisible && !c.muted) show(c)
                session.setNotified(c.chat, c.lastId)
            }
        }
    }

    private fun show(c: Unread) {
        val text = when {
            c.text != null -> c.text
            c.count > 1 -> "${c.count} new messages"
            c.sender != null -> "${c.sender}: new message"
            else -> "New message"
        }
        fun builder() = Notification.Builder(context, MESSAGES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.teal))
            .setContentIntent(openApp(c.chat))
            .setCategory(Notification.CATEGORY_MESSAGE)
            // Apna group, warna Android khud group banata hai jo messages parhne ke baad bhi khali reh jata hai.
            .setGroup(c.chat)
            .setAutoCancel(true)
        val locked = builder().setContentTitle("Enclave").setContentText(
            when { c.chat == REQUESTS -> "Contact request"; c.chat.startsWith(JOIN) -> "Group request"; else -> "New message" },
        ).build()
        manager.notify(
            c.chat, MESSAGE_ID,
            builder().setContentTitle(c.title).setContentText(text).setNumber(c.count)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(locked).build(),
        )
    }

    fun signInAgain() = manager.notify(
        SIGN_IN_ID,
        Notification.Builder(context, MESSAGES)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Log in to Enclave again")
            .setContentText("You will not be notified of new messages until you do.")
            .setContentIntent(openApp(null)).setAutoCancel(true).build(),
    )

    /** Settings ka test: server se aaya, is liye app khuli ho tab bhi dikhta hai. */
    fun test() = manager.notify(
        TEST_ID,
        Notification.Builder(context, MESSAGES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.teal))
            .setContentTitle("Enclave")
            .setContentText("Notifications are working on this phone.")
            .setContentIntent(openApp(null)).setAutoCancel(true).build(),
    )

    /** Phone ne ijazat di hui hai, aur "Messages" wali qism bhi band nahi? */
    val allowed get() = manager.areNotificationsEnabled() &&
        manager.getNotificationChannel(MESSAGES)?.importance != NotificationManager.IMPORTANCE_NONE

    fun clear() = manager.cancelAll()

    private fun openApp(chat: String?): PendingIntent = PendingIntent.getActivity(
        context, 0,
        Intent(context, MainActivity::class.java)
            // Alag data, warna Android sab chats ki notification ko aik hi samajhta hai.
            .setData(chat?.let { Uri.fromParts("baithak", it, null) })
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    companion object {
        private const val MESSAGES = "messages"
        private const val CONNECTION = "connection"
        private const val MESSAGE_ID = 1
        private const val SIGN_IN_ID = 2
        const val CONNECTION_ID = 3
        private const val TEST_ID = 4
        private const val REQUESTS = "requests"
        private const val JOIN = "join:"

        /** /api/me ke jawab se: kis chat mein kitne messages bina parhe hain. */
        fun parse(json: String, known: String): List<Unread> {
            val data = JSONObject(json)
            val names = data.getJSONArray("members").objects().associate { it.getString("username") to it.getString("name") }
            val local = JSONArray(known).objects().associateBy { it.getString("id") }
            return data.getJSONArray("chats").objects().flatMap { c ->
                val id = c.getString("id")
                val group = c.getString("kind") == "group"
                val last = c.optJSONObject("last")
                val sender = names[last?.optString("from").orEmpty()]
                val title = local[id]?.getString("name") ?: (if (group) "Group" else sender) ?: "Enclave"
                // Waqt wala mute ("until") muddat guzarne par khud khatam, chahe app band ho.
                val muted = local[id]?.let { it.optBoolean("muted") && it.optLong("until").let { until -> until == 0L || until > System.currentTimeMillis() } } ?: false
                // Group chalane wale ko: link se aaye log jo manzoori chahte hain.
                val asking = c.optJSONArray("asking")?.let { a ->
                    val text = if (a.length() == 1) "${names[a.getString(0)] ?: "Someone"} wants to join" else "${a.length()} people want to join"
                    Unread(JOIN + id, title, null, a.length(), c.optLong("askedAt"), muted, text)
                }
                listOfNotNull(Unread(id, title, sender.takeIf { group }, c.getInt("unread"), last?.getLong("id") ?: 0, muted), asking)
            } + requests(data.optJSONArray("requests")?.objects().orEmpty())
        }

        private fun requests(list: List<JSONObject>) = Unread(
            REQUESTS, "Enclave", null, list.size, list.maxOfOrNull { it.getLong("ts") } ?: 0,
            text = list.singleOrNull()?.let { "${it.getString("name")} wants to add you as a contact" } ?: "${list.size} contact requests",
        )

        private fun JSONArray.objects() = List(length()) { getJSONObject(it) }
    }
}
