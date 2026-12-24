package app.baithak

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

/**
 * Pehredar. Kuch phones background service band kar dete hain. Yeh kaam Android khud har 15 minute chalata hai:
 * service wapas lata hai, aur woh na chal sake to naye messages khud dekh kar notification bana deta hai.
 */
class WatchJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val session = Session(this)
        if (!session.signedIn) return false
        ChatService.wake(this)
        if (ChatService.connected) return false
        Thread {
            // Service abhi shuru hui ho to usi ka mauqa.
            Thread.sleep(8_000)
            val failed = !ChatService.connected && !fetch(this, session)
            jobFinished(params, failed)
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val EVERY = 1
        private const val ONCE = 2

        fun start(context: Context) {
            val jobs = context.getSystemService(JobScheduler::class.java)
            if (jobs.getPendingJob(EVERY) != null) return
            jobs.schedule(job(context, EVERY).setPeriodic(15 * 60_000L).setPersisted(true).build())
        }
        fun look(context: Context) {
            context.getSystemService(JobScheduler::class.java).schedule(job(context, ONCE).build())
        }
        fun stop(context: Context) = context.getSystemService(JobScheduler::class.java).cancelAll()

        private fun job(context: Context, id: Int) = JobInfo.Builder(id, ComponentName(context, WatchJob::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)

        private fun fetch(context: Context, session: Session): Boolean = try {
            val http = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build()
            val request = Request.Builder().url(Session.SERVER + "/api/me?brief=1")
                .header("Cookie", Session.cookie()).header("Origin", Session.SERVER).build()
            http.newCall(request).execute().use { res ->
                res.headers("Set-Cookie").forEach(Session::saveCookie)
                if (res.isSuccessful) Notifier(context).update(Notifier.parse(res.body!!.string(), session.chats), MainActivity.visible)
                res.isSuccessful || res.code == 401
            }
        } catch (_: Exception) { false }
    }
}
