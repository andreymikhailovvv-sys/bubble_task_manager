package ru.planirovych.app.notifications

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.work.*
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import ru.planirovych.app.MainActivity
import ru.planirovych.app.PlanirovychApplication
import ru.planirovych.app.R
import java.util.concurrent.TimeUnit

private const val CHANNEL_ID="planirovych_system_events"
private const val WORK_NAME="planirovych_system_events_polling"
private const val SEEN_MAX=250

/**
 * No duplicate reminder producer. This reads the exact persisted server feed
 * used by Mini App/browser. It never marks notifications read on the server.
 */
object AndroidNotificationDelivery {
    // Session/network registration must not block a time-sensitive FCM callback.
    // Prefs and posted notifications use a separate short-held delivery lock.
    private val mutex=Mutex()
    private val deliveryMutex=Mutex()
    private const val PUSH_PREFS="planirovych_android_push_registration"

    private fun installationId(context:Context):String{
        val prefs=context.getSharedPreferences(PUSH_PREFS,Context.MODE_PRIVATE)
        val old=prefs.getString("installationId",null)
        if(!old.isNullOrBlank())return old
        val created=UUID.randomUUID().toString()
        prefs.edit().putString("installationId",created).commit()
        return created
    }

    private suspend fun fcmToken():String=suspendCancellableCoroutine{continuation->
        FirebaseMessaging.getInstance().token.addOnCompleteListener{task->
            if(!continuation.isActive)return@addOnCompleteListener
            val token=if(task.isSuccessful)task.result else null
            if(token.isNullOrBlank())
                continuation.resumeWithException(
                    task.exception?:IllegalStateException("FCM token unavailable"))
            else continuation.resume(token)
        }
    }

    private suspend fun registerDevice(context:Context,userId:String){
        val token=fcmToken()
        val prefs=context.getSharedPreferences(PUSH_PREFS,Context.MODE_PRIVATE)
        val now=System.currentTimeMillis()
        if(prefs.getString("registeredUser",null)==userId &&
            prefs.getString("registeredToken",null)==token &&
            now-prefs.getLong("registeredAt",0)<30*60_000L)return
        val app=context.applicationContext as PlanirovychApplication
        app.repository.registerAndroidPushDevice(installationId(context),token)
        prefs.edit().putString("registeredUser",userId)
            .putString("registeredToken",token).putLong("registeredAt",now).apply()
    }

    /** Revoke server association on logout, even if clearing the auth cookie fails. */
    suspend fun unregisterDevice(context:Context){
        mutex.withLock{
            val prefs=context.getSharedPreferences(PUSH_PREFS,Context.MODE_PRIVATE)
            val id=prefs.getString("installationId",null)
            if(!id.isNullOrBlank()){
                val app=context.applicationContext as PlanirovychApplication
                runCatching{app.repository.unregisterAndroidPushDevice(id)}
            }
            deliveryMutex.withLock { clearIdentityLocked(context) }
        }
    }

    suspend fun clearIdentity(context:Context)=mutex.withLock{
        deliveryMutex.withLock { clearIdentityLocked(context) }
    }

    private fun clearIdentityLocked(context:Context){
        // Called at the start of an account switch. Data-only pushes will be
        // ignored until the newly authenticated account is successfully synced.
        context.getSharedPreferences("planirovych_native_notification_ids",Context.MODE_PRIVATE)
            .edit().remove("user").remove("seen").commit()
        context.getSharedPreferences(PUSH_PREFS,Context.MODE_PRIVATE)
            .edit().remove("registeredUser").remove("registeredToken")
            .remove("registeredAt").commit()
        context.getSystemService(NotificationManager::class.java).cancelAll()
    }


    fun schedule(context:Context){
        val constraints=Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED).build()
        val work=PeriodicWorkRequestBuilder<SystemNotificationWorker>(
            15,TimeUnit.MINUTES)
            .setConstraints(constraints).build()
        WorkManager.getInstance(context.applicationContext)
            .enqueueUniquePeriodicWork(
                WORK_NAME,ExistingPeriodicWorkPolicy.UPDATE,work)
    }
    fun enqueueRefresh(context:Context){
        WorkManager.getInstance(context.applicationContext)
            .enqueueUniqueWork("planirovych_notifications_now",
                ExistingWorkPolicy.KEEP,
                OneTimeWorkRequestBuilder<SystemNotificationWorker>()
                    .setConstraints(Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .build())
    }
    fun canNotify(context:Context):Boolean=
        Build.VERSION.SDK_INT<33 ||
            ContextCompat.checkSelfPermission(context,
                Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED

    /**
     * FCM data-only messages are shown here rather than by Firebase's automatic
     * notification UI. Both foreground/background and WorkManager use the same
     * persistent seen-ID list to avoid duplicate Android notifications.
     */
    suspend fun deliverPush(context:Context,data:Map<String,String>){
        val id=data["notificationId"]?.takeIf{it.isNotBlank()}?:return
        val recipient=data["userId"]?.takeIf{it.isNotBlank()}?:return
        val content=data["content"]?.takeIf{it.isNotBlank()}?:return
        deliveryMutex.withLock {
            val prefs=context.getSharedPreferences(
                "planirovych_native_notification_ids",Context.MODE_PRIVATE)
            // The account is set only after successful authenticated feed sync.
            // Never leak an earlier user's push to a new account on this device.
            if(prefs.getString("user",null)!=recipient || !canNotify(context))return@withLock
            val seen=runCatching{
                val array=JSONArray(prefs.getString("seen","[]")?:"[]")
                List(array.length()){index->array.getString(index)}
            }.getOrDefault(emptyList()).toMutableList()
            if(id in seen)return@withLock
            publish(context,recipient,id,content,data["taskId"]?.takeIf{it.isNotBlank()},data["eventKey"],data["androidActions"])
            seen.add(id)
            prefs.edit().putString("seen",JSONArray(seen.distinct().takeLast(SEEN_MAX)).toString()).apply()
        }
    }

    private fun publish(context:Context,account:String,id:String,content:String,
        taskId:String?,eventKey:String?,metadata:String?=null){
        // Keep assistant results in chat; don't interrupt users with change-card pushes.
        if(eventKey?.startsWith("android-ai-proposal:")==true ||
            (eventKey?.startsWith("ai-checkup:")==true &&
                content.contains("подготовил изменения",ignoreCase=true)) ||
            content.contains("Планировыч подготовил изменения",ignoreCase=true) ||
            content.contains("Планировщик подготовил изменения",ignoreCase=true))return
        val welcome=eventKey?.startsWith("subscription-welcome:")==true
        val welcomePrefs=context.getSharedPreferences("planirovych_native_notification_ids",Context.MODE_PRIVATE)
        val deliveredWelcomes=runCatching{
            val list=JSONArray(welcomePrefs.getString("seenSubscriptionWelcomes","[]")?:"[]")
            List(list.length()){list.getString(it)}
        }.getOrDefault(emptyList())
        if(welcome && id in deliveredWelcomes)return
        createChannel(context)
        val spec=NotificationActionSpec.from(eventKey,taskId,content,metadata)
        if(spec.hide)return
        val destination=Intent(context,MainActivity::class.java).apply{
            data=android.net.Uri.parse("planirovych://notification/"+android.net.Uri.encode(id))
            putExtra(MainActivity.EXTRA_NOTIFICATION_ACCOUNT,account)
            putExtra(MainActivity.EXTRA_NOTIFICATION_HABIT_ID,spec.habitId)
            putExtra(MainActivity.EXTRA_NOTIFICATION_CHAT_ID,spec.chatId)
            putExtra(MainActivity.EXTRA_NOTIFICATION_TASK_CHAT,spec.taskChat)
            putExtra(MainActivity.EXTRA_NOTIFICATION_LOAN_ID,spec.loanId)
            flags=Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_NOTIFICATION_TASK_ID,taskId)
            putExtra(MainActivity.EXTRA_NOTIFICATION_ID,id)
            if(spec.openAi || eventKey?.startsWith("notice:")==true || eventKey?.startsWith("money-notice:")==true)
                putExtra(MainActivity.EXTRA_OPEN_GENERAL_AI,true)
        }
        val requestCode=(account+":"+id).hashCode()
        val pending=PendingIntent.getActivity(context,requestCode,destination,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val lines=content.lines()
        val monitoring=eventKey?.startsWith("monitoring:")==true &&
            lines.size>=2 && lines[0].isNotBlank()
        val habitName=if(spec.habitId!=null) lines.map{it.trim()}.firstOrNull{
            it.isNotBlank()&&!it.contains("Напоминание о привычке",ignoreCase=true)&&!it.contains("Сегодня:")&&!it.startsWith("⏰")
        }?.take(100) ?: "Привычка" else null
        val finance=eventKey?.startsWith("money-notice:")==true && content.contains(" · ") && content.contains("Подтвердите в чате")
        val plannerProposal=eventKey?.startsWith("notice:")==true && content.contains(". Подтвердите в чате.")
        val autoNotice=(eventKey?.startsWith("money-notice:")==true || eventKey?.startsWith("notice:")==true) &&
            (content.contains(". Применено автоматически.") || content.contains(". Часть изменений применена."))
        val headline=if(habitName!=null) "$habitName · ${spec.progress}/${spec.max}"
            else if(finance)content.substringBefore(" · ")+" · Подтвердите"
            else if(plannerProposal)content.substringBefore(". Подтвердите в чате.")
            else if(autoNotice)content.substringBefore(". Применено автоматически.").substringBefore(". Часть изменений применена.")
            else if(eventKey?.startsWith("subscription-welcome:")==true) "Подписка активирована"
            else if(monitoring)lines[0].trim() else "Планировыч"
        val displayContent=content+listOfNotNull(spec.status,spec.preview).joinToString("\n",prefix=if(spec.status!=null||spec.preview!=null)"\n\n" else "")
        val contextLine=when {
            finance->content.substringAfter(" · ")
            plannerProposal->"Подтвердите в чате."+content.substringAfter(". Подтвердите в чате.")
            autoNotice->content.substringAfter(". ",content)
            monitoring->lines[1].trim()
            else->displayContent
        }
        val notification=Notification.Builder(context,CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_planirovych)
            .setContentTitle(headline)
            .setContentText(contextLine)
            .apply {
                // Only the headline and monitored-task line belong in native
                // notifications. The full AI answer remains in the task chat.
                if(!monitoring)setStyle(Notification.BigTextStyle().bigText(displayContent))
            }
            .apply {
                if(spec.max>0)setProgress(spec.max,spec.progress.coerceIn(0,spec.max),false)
                spec.actions.forEach { (command,label) ->
                    val intent=Intent(context,NotificationActionReceiver::class.java).apply{
                        data=android.net.Uri.parse("planirovych://notification-action/"+android.net.Uri.encode(id)+"/"+command)
                        putExtra("account",account);putExtra("id",id);putExtra("command",command)
                        putExtra("taskId",taskId);putExtra("habitName",habitName);putExtra("eventKey",eventKey);putExtra("replyHash",spec.replyHash);putExtra("actionHash",spec.actionHash)
                    }
                    val target=PendingIntent.getBroadcast(context,(account+":"+id+":"+command).hashCode(),intent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                    val button=Notification.Action.Builder(null,label,target)
                    if(Build.VERSION.SDK_INT>=31)button.setAuthenticationRequired(command!="habit_done")
                    addAction(button.build())
                }
                if(spec.loanId!=null)addAction(Notification.Action.Builder(null,"Отметить оплату",pending).build())
                if(spec.actions.any{it.first=="reply_send"})addAction(Notification.Action.Builder(null,"Изменить",pending).build())
                if(spec.actions.isNotEmpty() || taskId!=null || spec.habitId!=null || spec.openAi || spec.loanId!=null)
                    addAction(Notification.Action.Builder(null,"Открыть",pending).build())
            }
            .setContentIntent(pending)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setColor(0xFF8B5CF6.toInt())
            .build()
        context.getSystemService(NotificationManager::class.java)
            .notify(requestCode,notification)
        if(welcome)welcomePrefs.edit().putString("seenSubscriptionWelcomes",JSONArray((deliveredWelcomes+id).distinct().takeLast(100)).toString()).apply()
    }

    private fun createChannel(context:Context){
        val manager=context.getSystemService(NotificationManager::class.java)
        val channel=NotificationChannel(CHANNEL_ID,"События Планировыча",
            NotificationManager.IMPORTANCE_DEFAULT).apply{
                description="Напоминания, задачи, события, совместная работа и уведомления ИИ"
                enableVibration(true)
            }
        manager.createNotificationChannel(channel)
    }
    suspend fun refresh(context:Context){
        mutex.withLock{
            val app=context.applicationContext as PlanirovychApplication
            val user=app.repository.establishSession()
            val feed=app.repository.loadSystemNotifications()
            val account=user.id
            deliveryMutex.withLock {
            val prefs=context.getSharedPreferences(
                "planirovych_native_notification_ids",Context.MODE_PRIVATE)
            val lastAccount=prefs.getString("user",null)
            val previously=prefs.getString("seen",null)
            val ids=runCatching{
                val array=JSONArray(previously?:"[]")
                List(array.length()){index->array.getString(index)}
            }.getOrDefault(emptyList()).toMutableList()
            val firstSync=lastAccount!=account || previously==null
            val selected=if(firstSync)mutableListOf<String>() else ids
            if(firstSync && lastAccount!=null && lastAccount!=account){
                context.getSystemService(NotificationManager::class.java).cancelAll()
            }
            val fresh=feed.notifications
                .filter{it.id.isNotBlank()&&it.content.isNotBlank()}
                .filterNot{it.id in selected}
            // Initial connection is a baseline: don't flood the notification tray
            // with historical events, which may go back days or weeks.
            if(canNotify(context)){
                createChannel(context)
                // A just-activated subscription must reach the tray even if the
                // welcome was read on the website or registration happened afterward.
                val cutoff=java.time.Instant.now().minusSeconds(86_400)
                val recentWelcomes=feed.notifications.filter{entry->
                    entry.id.isNotBlank() && entry.content.isNotBlank() &&
                    entry.eventKey?.startsWith("subscription-welcome:")==true &&
                    runCatching{java.time.Instant.parse(entry.createdAt).isAfter(cutoff)}.getOrDefault(false)
                }
                val regular=if(firstSync)emptyList() else fresh.filter{it.readAt==null || it.eventKey?.startsWith("subscription-welcome:")==true}
                (regular+recentWelcomes).distinctBy{it.id}.forEach{entry->
                    publish(context,account,entry.id,entry.content,
                        entry.taskId,entry.eventKey,entry.androidActions)
                }
            }
            selected.addAll(fresh.map{it.id})
            val bounded=selected.distinct().takeLast(SEEN_MAX)
            prefs.edit().putString("user",account)
                .putString("seen",JSONArray(bounded).toString()).apply()
            }
            // Registration runs only after an authenticated successful sync.
            // Any failure leaves existing delivery and WorkManager intact.
            runCatching{registerDevice(context,account)}

        }
    }
}

class SystemNotificationWorker(context:Context,params:WorkerParameters):
    CoroutineWorker(context,params){
    override suspend fun doWork():Result=try{
        withContext(Dispatchers.IO){
            AndroidNotificationDelivery.refresh(applicationContext)
        }
        Result.success()
    }catch(e:Exception){
        // No unauthenticated notifications. An expired session shouldn't
        // trigger infinite retry loops; a later foreground refresh retries.
        if(e is retrofit2.HttpException&&
            (e.code()==401||e.code()==403))Result.success()
        else Result.retry()
    }
}
