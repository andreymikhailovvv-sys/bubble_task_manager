package ru.planirovych.app.planik

import ru.planirovych.app.diagnostics.Diagnostics
import ru.planirovych.app.diagnostics.Stage

import android.app.Notification
import android.app.NotificationManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import android.content.ComponentName
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.WorkManager
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import java.security.KeyStore
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*
import kotlinx.serialization.encodeToString
import kotlinx.serialization.decodeFromString
import ru.planirovych.app.PlanirovychApplication

internal object NoticeArchive {
    private const val name="notification-analysis"
    private const val week=604800000L
    private fun prefs(c:Context)=c.getSharedPreferences(name,Context.MODE_PRIVATE)
    fun options(c:Context)=prefs(c).let {
        val finance=it.getBoolean("money",false)
        val tasks=it.getBoolean("tasks",false)
        // Migrate only the scopes the owner had explicitly enabled.
        val legacy=it.getStringSet("apps",null).orEmpty()
        NoticeOptions(it.getString("owner",null).orEmpty(),finance,tasks,
            it.getStringSet("taskApps",null)?.toSet()?:if(tasks)legacy.toSet() else emptySet(),
            it.getStringSet("financeApps",null)?.toSet()?:if(finance)legacy.toSet() else emptySet(),
            it.getString("guidance",null).orEmpty(),
            Json.decodeFromString<Map<String,ChatRule>>(it.getString("rules",null)?:"{}"),
            Json.decodeFromString<Map<String,String>>(it.getString("accounts",null)?:"{}"),
            it.getString("financeGuidance",null)?:it.getString("guidance",null).orEmpty(),
            it.getBoolean("autoApplyTasks",false),it.getBoolean("autoApplyFinance",false))
    }
    fun granted(c: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            c.getSystemService(NotificationManager::class.java)
                .isNotificationListenerAccessGranted(ComponentName(c, PlanikNoticeListener::class.java))
        } else {
            // Android 8.0 only exposes the enabled listener packages through AndroidX.
            c.packageName in NotificationManagerCompat.getEnabledListenerPackages(c)
        }
    }

    private var helper:SQLiteOpenHelper?=null
    private fun db(c:Context):SQLiteDatabase {
        if(helper==null)helper=object:SQLiteOpenHelper(c.applicationContext,name,null,3){
            override fun onCreate(db:SQLiteDatabase){
                db.execSQL("CREATE TABLE notices(id TEXT PRIMARY KEY, pkg TEXT, posted INTEGER, body BLOB, sent INTEGER DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, financeSent INTEGER NOT NULL DEFAULT 1)")
            }
            override fun onUpgrade(db:SQLiteDatabase,oldVersion:Int,newVersion:Int){
                if(oldVersion<3){
                    db.execSQL("ALTER TABLE notices ADD COLUMN financeSent INTEGER NOT NULL DEFAULT 1")
                    db.execSQL("UPDATE notices SET financeSent=sent")
                }
                if(oldVersion<2)db.execSQL("ALTER TABLE notices ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0")
            }
        }
        return requireNotNull(helper).writableDatabase
    }

    @Synchronized fun configure(c:Context,next:NoticeOptions){
        val old=options(c)
        if(old==next)return
        val work=WorkManager.getInstance(c)
        if(!next.active)work.cancelUniqueWork(name)
        if(old.owner!=next.owner || !next.active)db(c).delete("notices",null,null)
        else (old.apps-next.apps).forEach { db(c).delete("notices","pkg=?",arrayOf(it)) }
        if(next.active && old.owner==next.owner){
            next.apps.forEach { pkg->
                if(!next.forTasks(pkg))db(c).execSQL("UPDATE notices SET sent=1 WHERE pkg=?",arrayOf(pkg))
                if(!next.finance || pkg !in next.financeApps)db(c).execSQL("UPDATE notices SET financeSent=1 WHERE pkg=?",arrayOf(pkg))
                if(old.rules[pkg]!=next.rules[pkg])updateVisibility(c,pkg,next.rules[pkg])
            }
        }
        prefs(c).edit().apply {
            if(old.owner!=next.owner || next.owner.isBlank()) clear()
            if(old.financeApps!=next.financeApps || old.accounts!=next.accounts || !next.finance)remove("moneyReport")
            if(old.taskApps!=next.taskApps || !next.tasks)remove("report")
            if(!next.active)remove("received")
        }.putString("owner",next.owner).putString("financeGuidance",next.financeGuidance).putBoolean("money",next.finance)
            .putBoolean("tasks",next.tasks).putBoolean("autoApplyTasks",next.autoApplyTasks)
            .putBoolean("autoApplyFinance",next.autoApplyFinance).putStringSet("taskApps",next.taskApps)
            .putStringSet("financeApps",next.financeApps).putString("accounts",Json.encodeToString(next.accounts))
            .putString("guidance",next.guidance).putString("rules",Json.encodeToString(next.rules)).apply()
        if(next.active && (!old.active || old.owner!=next.owner))work.enqueueUniquePeriodicWork(name,ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<NoticeWorker>(15,TimeUnit.MINUTES)
                .setInitialDelay(15,TimeUnit.MINUTES).build())
    }

    private val secret:SecretKey by lazy {
        val store=KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(name,null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(name,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
            generateKey()
        }
    }
    private fun cipher()=Cipher.getInstance("AES/GCM/NoPadding")
    private val sensitive=Regex("""одноразов|парол|\b(otp|pin|cvv|cvc|password|code|код|пин)\b|никому не сообщ|\d(?:[ -]?\d){12,18}|^\d{4,8}$""",RegexOption.IGNORE_CASE)
    @Synchronized fun collect(c:Context,posted:StatusBarNotification,settings:NoticeOptions,chat:Conversation){
        if(!settings.active || settings!=options(c) || !granted(c))return
        val pkg=posted.packageName
        if(pkg==c.packageName || pkg !in settings.apps)return
        fun received(reason:String){
            prefs(c).edit().putString("received",stamp(posted.postTime)+" · "+reason).apply()
        }
        val n=posted.notification
        if(posted.isOngoing || n.flags and Notification.FLAG_GROUP_SUMMARY!=0 ||
            n.category in setOf(Notification.CATEGORY_SERVICE,Notification.CATEGORY_PROGRESS,Notification.CATEGORY_TRANSPORT))return received("Служебное уведомление пропущено")
        if(settings.rules[pkg]?.accepts(chat)==false)return
        val body=listOf(Notification.EXTRA_BIG_TEXT,Notification.EXTRA_TEXT)
            .mapNotNull{n.extras.getCharSequence(it)?.toString()?.trim()}.filter{it.isNotBlank()}
            .distinct().let{parts->parts.filter{part->parts.none{other->part!=other && part in other}}.joinToString(" ")}
        val title=n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text=listOf(chat.title,title,body).distinct().joinToString(" ").trim()
        val money=settings.forFinance(pkg,text.take(600))
        val tasks=settings.forTasks(pkg)
        if(!money && !tasks)return received("Нет суммы в рублях")
        if(body.isBlank() && !money)return received("Уведомление без текста пропущено")
        if(sensitive.containsMatchIn(text) || sensitive.containsMatchIn(body))return received("Пропущено фильтром конфиденциальности")
        val label=runCatching { c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(pkg,0)).toString() }.getOrDefault(pkg)
        val time=posted.postTime
        if(time !in (System.currentTimeMillis()-week+1)..System.currentTimeMillis()+300000L)return
        // Android may repost one notification with a new postTime while rendering a picture.
        val created=n.`when`.takeIf{it>0L}?:time
        val source=posted.key+":"+created+":"+text
        val id=MessageDigest.getInstance("SHA-256").digest(source.toByteArray())
            .joinToString(""){"%02x".format(it)}
        val value=buildJsonObject {
            put("chat",Json.encodeToJsonElement(chat));put("id",id);put("app",label.take(80));put("time",time);put("text",text.take(600))
        }
        val encrypted=cipher().run {
            init(Cipher.ENCRYPT_MODE,secret)
            iv+doFinal(value.toString().toByteArray())
        }
        val db=db(c)
        val values=android.content.ContentValues().apply{
            put("id",id);put("pkg",pkg);put("posted",time);put("body",encrypted)
            put("sent",if(tasks)0 else 1);put("financeSent",if(money)0 else 1)
        }
        if(db.insertWithOnConflict("notices",null,values,SQLiteDatabase.CONFLICT_IGNORE)==-1L)return
        received((if(money)"Найдено ₽ · " else "Получено от ")+label.take(60))
        if(money)WorkManager.getInstance(c).enqueueUniqueWork("$name-money",androidx.work.ExistingWorkPolicy.APPEND_OR_REPLACE,
            androidx.work.OneTimeWorkRequestBuilder<NoticeWorker>().addTag("money")
                .setConstraints(androidx.work.Constraints.Builder().setRequiredNetworkType(androidx.work.NetworkType.CONNECTED).build())
                .build())
        if(tasks)WorkManager.getInstance(c).enqueueUniqueWork("$name-tasks",androidx.work.ExistingWorkPolicy.KEEP,
            androidx.work.OneTimeWorkRequestBuilder<NoticeWorker>().addTag("tasks")
                .setInitialDelay(2,TimeUnit.MINUTES)
                .setConstraints(androidx.work.Constraints.Builder().setRequiredNetworkType(androidx.work.NetworkType.CONNECTED).build())
                .build())
        db.execSQL("DELETE FROM notices WHERE rowid IN (SELECT rowid FROM notices ORDER BY rowid DESC LIMIT -1 OFFSET 4000)")
    }

    private fun decrypt(bytes:ByteArray):JsonObject {
        val cipher=cipher()
        cipher.init(Cipher.DECRYPT_MODE,secret,GCMParameterSpec(128,bytes.copyOf(12)))
        return Json.parseToJsonElement(String(cipher.doFinal(bytes,12,bytes.size-12),Charsets.UTF_8)).jsonObject
    }

    private fun JsonObject.conversationInfo()=get("chat")?.let{Json.decodeFromJsonElement<Conversation>(it)}

    // Pre-filter archives have no chat identity. Hide those records until the user removes
    // this source's filter. Preserve their original delivery state and seven-day expiry.
    private fun updateVisibility(c:Context,pkg:String,rule:ChatRule?){
        val db=db(c)
        val blocked=mutableListOf<String>()
        if(rule!=null)db.rawQuery("SELECT id,body FROM notices WHERE pkg=?",arrayOf(pkg)).use { cursor->
            while(cursor.moveToNext()){
                val chat=runCatching{decrypt(cursor.getBlob(1)).conversationInfo()}.getOrNull()
                if(chat==null || !rule.accepts(chat))blocked.add(cursor.getString(0))
            }
        }
        db.beginTransaction()
        try {
            db.execSQL("UPDATE notices SET hidden=0 WHERE pkg=?",arrayOf(pkg))
            blocked.forEach{db.execSQL("UPDATE notices SET hidden=1 WHERE id=?",arrayOf(it))}
            db.setTransactionSuccessful()
        } finally {db.endTransaction()}
    }

    @Synchronized fun conversations(c:Context,owner:String,pkg:String):List<Conversation>{
        val settings=options(c)
        if(settings.owner!=owner || !settings.active || pkg !in settings.apps || !granted(c))return emptyList()
        val found=linkedMapOf<String,Conversation>()
        db(c).rawQuery("SELECT body FROM notices WHERE pkg=? AND posted>? ORDER BY posted DESC",
            arrayOf(pkg,(System.currentTimeMillis()-week).toString())).use { cursor->
            while(cursor.moveToNext()){
                val chat=runCatching{decrypt(cursor.getBlob(0)).conversationInfo()}.getOrNull()?:continue
                if(chat.title.isNotBlank())found.putIfAbsent(chat.id.ifBlank{chat.title.lowercase()},chat)
            }
        }
        return found.values.toList()
    }

    @Synchronized fun read(c:Context,settings:NoticeOptions,terms:List<String>?=null,from:Long=0L,until:Long=Long.MAX_VALUE,money:Boolean=false):List<JsonObject>{
        if(!settings.active || settings!=options(c))return emptyList()
        if(!granted(c)){configure(c,NoticeOptions());return emptyList()}
        val db=db(c)
        db.delete("notices","posted<=?",arrayOf((System.currentTimeMillis()-week).toString()))
        val flag=if(money)"financeSent" else "sent"
        val ignored=mutableListOf<String>()
        val clause=if(terms==null)"WHERE hidden=0 AND $flag=0 ORDER BY posted" else "WHERE hidden=0 AND posted>=? AND posted<? ORDER BY posted DESC,rowid DESC"
        val rows=mutableListOf<JsonObject>()
        db.rawQuery("SELECT body,pkg,id FROM notices $clause",if(terms==null)null else arrayOf(from.toString(),until.toString())).use { cursor->
            while(cursor.moveToNext()){
                val pkg=cursor.getString(1)
                if(terms==null && (if(money)!settings.finance || pkg !in settings.financeApps else !settings.forTasks(pkg))){
                    ignored.add(cursor.getString(2));continue
                }
                if(pkg !in settings.apps)continue
                val entry=runCatching{decrypt(cursor.getBlob(0))}.getOrNull()?:continue
                val rule=settings.rules[pkg]
                if(rule!=null && entry.conversationInfo()?.let(rule::accepts)!=true)continue
                val line=entry.field("app")+" "+entry.field("text")
                if(terms==null && money && !settings.forFinance(pkg,entry.field("text"))){
                    ignored.add(cursor.getString(2));continue
                }
                if(terms==null || matchesNotice(line,terms)){
                    val account=if(money)settings.accounts[pkg] else null
                    rows.add(JsonObject((entry-"chat")+if(account==null)emptyMap() else mapOf("accountId" to JsonPrimitive(account))))
                }
                if(terms==null && rows.size>=20)break
            }
        }
        ignored.forEach{db.execSQL("UPDATE notices SET $flag=1 WHERE id=?",arrayOf(it))}
        return rows
    }
    @Synchronized fun mark(c:Context,settings:NoticeOptions,rows:List<JsonObject>,money:Boolean){
        val flag=if(money)"financeSent" else "sent"
        if(options(c)==settings)rows.forEach { db(c).execSQL("UPDATE notices SET $flag=1 WHERE id=?",arrayOf(it.getValue("id").jsonPrimitive.content)) }
    }
    @Volatile var connected=false
    private fun stamp(time:Long)=java.text.SimpleDateFormat("dd.MM HH:mm",java.util.Locale.getDefault())
        .format(java.util.Date(time))

    @Synchronized fun status(c:Context,owner:String):String {
        val settings=options(c)
        if(!granted(c))return "Нет доступа Android к уведомлениям"
        if(settings.owner!=owner || !settings.active)return "Выберите приложения и включите хотя бы один вид анализа"
        val since=(System.currentTimeMillis()-week).toString()
        return db(c).rawQuery("SELECT count(*),sum(1-sent),max(posted),sum(1-financeSent) FROM notices WHERE hidden=0 AND posted>?",arrayOf(since)).use {
            it.moveToFirst()
            val listener=if(connected)"Служба подключена" else "Служба не подключена. Проверьте доступ Android"
            val last=if(it.isNull(2))"Пока нет подходящих уведомлений" else "Последнее уведомление · "+stamp(it.getLong(2))
            val received=prefs(c).getString("received",null)?.let{line->"\n$line"}.orEmpty()
            val report=listOfNotNull(
                if(settings.tasks)"Задачи · ждут ${it.getInt(1)}\n"+prefs(c).getString("report","Проверки ещё не было") else null,
                if(settings.finance)"Финансы · ждут ${it.getInt(3)}\n"+prefs(c).getString("moneyReport","Проверки ещё не было") else null
            ).joinToString("\n")
            "$listener\nЗа 7 дней · ${it.getInt(0)}\n$last$received\n$report"
        }
    }

    @Synchronized fun report(c:Context,settings:NoticeOptions,message:String,money:Boolean=false){
        if(settings==options(c))prefs(c).edit().putString(if(money)"moneyReport" else "report",stamp(System.currentTimeMillis())+" · "+message).apply()
    }

    @Synchronized fun summary(c:Context,settings:NoticeOptions,money:Boolean):String {
        if(settings!=options(c) || !granted(c))return "Проверьте доступ к уведомлениям"
        val flag=if(money)"financeSent" else "sent"
        val waiting=db(c).rawQuery("SELECT count(*) FROM notices WHERE hidden=0 AND $flag=0 AND posted>?",
            arrayOf((System.currentTimeMillis()-week).toString())).use{it.moveToFirst();it.getInt(0)}
        val last=prefs(c).getString(if(money)"moneyReport" else "report",null)
        val state=when {
            !connected->"Нет связи с Android. Проверьте доступ"
            waiting>0 && last?.contains("Пауза")==true->last
            waiting>0 && last?.contains("Идёт анализ")==true->"Идёт анализ"
            waiting>0->"Ожидают проверки · $waiting"
            else->"Анализ включён"
        }
        val detail=when {
            last==state->"Ожидают проверки · $waiting"
            last!=null->last
            waiting==0->"Ждём первое уведомление"
            else->"Проверим автоматически"
        }
        return "$state\n$detail"
    }

    fun checkNow(c:Context,money:Boolean){
        WorkManager.getInstance(c).enqueueUniqueWork("$name-manual-$money",androidx.work.ExistingWorkPolicy.KEEP,
            androidx.work.OneTimeWorkRequestBuilder<NoticeWorker>().addTag("manual").addTag(if(money)"money" else "tasks").build())
    }
}

internal fun matchesNotice(line:String,terms:List<String>)=terms.all{line.contains(it,true)}

class PlanikNoticeListener:NotificationListenerService(){
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    override fun onListenerConnected(){ NoticeArchive.connected=true }
    override fun onListenerDisconnected(){ NoticeArchive.connected=false }
    override fun onNotificationPosted(sbn:StatusBarNotification){
        val settings=NoticeArchive.options(this)
        if(!settings.active || sbn.packageName !in settings.apps)return
        val ranking=NotificationListenerService.Ranking()
        val ranked=runCatching{currentRanking.getRanking(sbn.key,ranking)}.getOrDefault(false)
        scope.launch {
            runCatching{
                val channel=if(ranked)ranking.channel else null
                val shortcut=if(ranked && Build.VERSION.SDK_INT>=Build.VERSION_CODES.S)ranking.conversationShortcutInfo else null
                val base=sbn.notification.conversation().withChannel(channel?.name?.toString())
                val chat=base.copy(
                    title=shortcut?.shortLabel?.toString()?.trim()?.takeIf{it.isNotBlank()}?.take(160)?:base.title,
                    id=base.id.ifBlank{shortcut?.id?:if(Build.VERSION.SDK_INT>=30)channel?.conversationId.orEmpty() else ""}
                )
                NoticeArchive.collect(this@PlanikNoticeListener,sbn,settings,chat)
            }.onFailure{
                Diagnostics.record(Stage.NOTIFICATION_BATCH,it)
                NoticeArchive.report(this@PlanikNoticeListener,settings,"Ошибка сохранения уведомления")
            }
        }
    }
    override fun onDestroy(){NoticeArchive.connected=false;scope.cancel();super.onDestroy()}
}

class NoticeWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
    companion object {private val processing=kotlinx.coroutines.sync.Mutex()}
    override suspend fun doWork():Result=withContext(Dispatchers.IO){
        processing.withLock {
            val settings=NoticeArchive.options(applicationContext)
            if(settings.active){
                if(settings.finance && "tasks" !in tags)process(settings,true)
                if(settings.tasks && "money" !in tags)process(settings,false)
            }
        }
        Result.success()
    }
    private suspend fun process(settings:NoticeOptions,money:Boolean){
        val c=applicationContext
        fun report(message:String)=NoticeArchive.report(c,settings,message,money)
        try {
            repeat(3){batch->
                val rows=NoticeArchive.read(c,settings,money=money)
                if(rows.isEmpty()){
                    if(batch==0 && "manual" in tags)report("Новых уведомлений для анализа нет")
                    return
                }
                val repo=(c as PlanirovychApplication).repository
                val user=repo.establishSession()
                if(user.id!=settings.owner || settings!=NoticeArchive.options(c) ||
                    !NoticeArchive.granted(c))return
                if(!user.canAutoRecord){report("Автозапись доступна с подписки Про");return}
                currentCoroutineContext().ensureActive()
                report("Идёт анализ · ${rows.size}")
                val response=repo.analyzeNotices(buildJsonObject {
                    put("owner",settings.owner);put("finance",money);put("tasks",!money)
                    if(money)put("autoApplyFinance",settings.autoApplyFinance) else put("autoApplyTasks",settings.autoApplyTasks)
                    put("items",JsonArray(rows))
                    settings.instructions(money).takeIf{it.isNotBlank()}?.let{put("guidance",it)}
                })
                check(response["ok"]?.jsonPrimitive?.booleanOrNull==true)
                NoticeArchive.mark(c,settings,rows,money)
                val count=response["analyzed"]?.jsonPrimitive?.intOrNull
                val proposals=response["proposals"]?.jsonPrimitive?.intOrNull
                if((proposals?:0)>0)ru.planirovych.app.notifications.AndroidNotificationDelivery.enqueueRefresh(c)
                report(when{
                    count==null->"Сервер подтвердил обработку · ${rows.size}"
                    count==0->"Уведомления пропущены фильтром конфиденциальности"
                    proposals==0->"Проверено · $count. Модель не предложила изменений"
                    else->"Проверено · $count   Предложений в чате · $proposals"
                })
                if(rows.size<20)return
            }
        } catch(e:CancellationException){throw e}
        catch(e:retrofit2.HttpException){
            Diagnostics.record(Stage.NOTIFICATION_BATCH,e)
            report(when(e.code()){
                401->"Войдите в аккаунт"
                403->"Автозапись доступна с подписки Про"
                402->"Пауза · недостаточно ИИ-кредитов"
                409->"Проверка уже идёт"
                422->"Выберите доступный рублёвый счёт в настройках финансов"
                429->"Пауза · исчерпан лимит проверок за 24 часа"
                else->"Сервер недоступен. Повторим позже"
            })
        }
        catch(e:Exception){
            Diagnostics.record(Stage.NOTIFICATION_BATCH,e)
            report("Не удалось проверить. Повторим позже")
        }
    }
}
