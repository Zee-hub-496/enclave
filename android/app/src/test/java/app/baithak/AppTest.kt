package app.baithak

import android.app.NotificationManager
import android.app.job.JobScheduler
import android.content.Context
import android.net.Uri
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 34])
class AppTest {
    private val context: Context = RuntimeEnvironment.getApplication()
    private val shown get() = shadowOf(context.getSystemService(NotificationManager::class.java)).allNotifications

    @Test fun codeSirfApkSeAataHai() {
        val web = WebAssets(context.assets, "https://chat.example")
        fun get(url: String) = web.respond(Uri.parse(url))
        assertNull(get("https://chat.example/api/me"))
        for (f in listOf("", "app.js", "emoji.js", "theme.js", "sodium.js", "index.css", "vendor/libsodium.js", "vendor/sodium.js", "pentagon.svg", "cap.svg", "baloo.woff2", "baloo-urdu.woff2", "icon.svg")) {
            val r = get("https://chat.example/$f")!!
            assertEquals(f, 200, r.statusCode)
            assertTrue(r.responseHeaders["Content-Security-Policy"]!!.contains("script-src 'self'"))
        }
        assertEquals(404, get("https://chat.example/kuch-aur.js")!!.statusCode)
        assertEquals(404, get("https://chat.example/../secret")!!.statusCode)
        assertEquals(403, get("https://evil.example/app.js")!!.statusCode)
        assertEquals(403, get("http://chat.example/app.js")!!.statusCode)
    }

    @Test fun notificationEkMessageKiEkHiDafa() {
        val n = Notifier(context)
        val json = """{"members":[{"username":"sara","name":"Sara"},{"username":"omar","name":"Omar"}],"chats":[
            {"id":"ali:sara","kind":"direct","unread":2,"last":{"id":7,"from":"sara"}},
            {"id":"ali:omar","kind":"direct","unread":0,"last":null},
            {"id":"g:abc","kind":"group","unread":1,"last":{"id":8,"from":"omar"}},
            {"id":"g:mute","kind":"group","unread":5,"last":{"id":9,"from":"omar"}}],"requests":[]}"""
        val known = """[{"id":"g:abc","name":"Chai","group":true,"muted":false},{"id":"g:mute","name":"Shor","group":true,"muted":true}]"""
        val chats = Notifier.parse(json, known)
        assertEquals(Unread("ali:sara", "Sara", null, 2, 7), chats[0])
        assertEquals(Unread("g:abc", "Chai", "Omar", 1, 8), chats[2])
        assertEquals("Group", Notifier.parse(json, "[]")[2].title)
        // Waqt wala mute: muddat baqi ho to khamosh, guzar gayi ho to nahi
        fun mutedWith(until: Long) = Notifier.parse(json, """[{"id":"g:mute","name":"Shor","group":true,"muted":true,"until":$until}]""")[3].muted
        assertTrue(mutedWith(System.currentTimeMillis() + 3_600_000))
        assertFalse(mutedWith(System.currentTimeMillis() - 1000))
        assertTrue(mutedWith(0))

        n.update(chats, appVisible = false)
        fun texts() = shown.map { it.extras.getString("android.title") + "|" + it.extras.getString("android.text") }.toSet()
        assertEquals(setOf("Sara|2 new messages", "Chai|Omar: new message"), texts())
        assertEquals("New message", shown[0].publicVersion.extras.getString("android.text"))

        val asked = Notifier.parse("""{"members":[],"chats":[],"requests":[{"username":"zara","name":"Zara","ts":50}]}""", "[]")
        n.update(asked, appVisible = false)
        assertTrue("Enclave|Zara wants to add you as a contact" in texts())
        n.update(Notifier.parse("""{"members":[],"chats":[]}""", "[]"), appVisible = false)
        assertEquals(2, shown.size)
        fun join(list: String) = Notifier.parse("""{"members":[{"username":"zara","name":"Zara"}],"chats":[
            {"id":"g:abc","kind":"group","unread":0,"last":null,"asking":[$list],"askedAt":60}]}""", known).filter { it.chat.startsWith("join:") }
        n.update(join("\"zara\""), appVisible = false)
        assertTrue("Chai|Zara wants to join" in texts())
        n.update(join(""), appVisible = false)
        assertEquals(2, shown.size)

        n.clear()
        n.update(chats, appVisible = false)
        assertEquals(0, shown.size)
        val one = chats[0]
        n.update(listOf(one.copy(count = 3, lastId = 9)), appVisible = false)
        assertEquals(1, shown.size)
        n.update(listOf(one.copy(count = 0, lastId = 9)), appVisible = false)
        assertEquals(0, shown.size)
        n.update(listOf(one.copy(count = 1, lastId = 10)), appVisible = true)
        assertEquals(0, shown.size)

        n.test()
        assertEquals(setOf("Enclave|Notifications are working on this phone."), texts())
    }

    @Test fun ijazatAurPehredar() {
        val manager = context.getSystemService(NotificationManager::class.java)
        assertTrue(Notifier(context).allowed)
        shadowOf(manager).setNotificationsEnabled(false)
        assertFalse(Notifier(context).allowed)
        val jobs = context.getSystemService(JobScheduler::class.java)
        WatchJob.start(context)
        WatchJob.start(context)
        val job = jobs.allPendingJobs.single()
        assertTrue(job.isPeriodic && job.isPersisted)
        assertEquals(15 * 60_000L, job.intervalMillis)
        WatchJob.stop(context)
        assertEquals(0, jobs.allPendingJobs.size)
    }
}
