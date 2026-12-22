package app.baithak

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Phone on hone par, app update hone par, aur har 15 minute ke alarm par. */
class WakeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = ChatService.wake(context)
}
