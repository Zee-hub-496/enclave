package app.baithak

import android.content.Context
import android.webkit.CookieManager

/** Login ki haalat, app aur background service dono ke liye. */
class Session(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("session", Context.MODE_PRIVATE)

    var signedIn: Boolean
        get() = prefs.getBoolean("signedIn", false)
        set(value) = prefs.edit().putBoolean("signedIn", value).apply()

    /** true sirf pehli dafa, taake wohi sawal bar bar na poocha jaye. */
    fun firstTime(question: String): Boolean {
        if (prefs.getBoolean(question, false)) return false
        prefs.edit().putBoolean(question, true).apply()
        return true
    }

    /** Us aakhri message ka id jis ki khabar user ko mil chuki hai. */
    fun notified(chat: String) = prefs.getLong("notified.$chat", 0)
    fun setNotified(chat: String, id: Long) = prefs.edit().putLong("notified.$chat", id).apply()

    /** Chats ke naam (group ke naam server ko maloom nahi) aur mute, app.js batata hai. */
    var chats: String
        get() = prefs.getString("chats", "[]")!!
        set(value) = prefs.edit().putString("chats", value).apply()

    /** Pichhli dafa app ka rang; null jab tak app ne bataya na ho. */
    var dark: Boolean?
        get() = if (prefs.contains("dark")) prefs.getBoolean("dark", false) else null
        set(value) = prefs.edit().putBoolean("dark", value == true).apply()

    fun clear() {
        val editor = prefs.edit().putBoolean("signedIn", false).remove("chats")
        prefs.all.keys.filter { it.startsWith("notified.") }.forEach(editor::remove)
        editor.apply()
    }

    companion object {
        const val SERVER = BuildConfig.SERVER

        fun cookie(): String = CookieManager.getInstance().getCookie(SERVER) ?: ""
        fun saveCookie(header: String) {
            CookieManager.getInstance().setCookie(SERVER, header)
            CookieManager.getInstance().flush()
        }
    }
}
