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
import kotlinx.serialization.json.*
import ru.planirovych.app.PlanirovychApplication

internal data class NoticeOptions(val owner:String="",val finance:Boolean=false,val tasks:Boolean=false,
    val apps:Set<String> = emptySet()) {
    val active get()=owner.isNotBlank() && (finance||tasks) && apps.isNotEmpty()
}

internal object NoticeArchive {
    private const val name="notification-analysis"
    private const val week=604800000L
    private fun prefs(c:Context)=c.getSharedPreferences(name,Context.MODE_PRIVATE)
    fun options(c:Context)=prefs(c).let {
        NoticeOptions(it.getString("owner",null).orEmpty(),it.getBoolean("money",false),
            it.getBoolean("tasks",false),it.getStringSet("apps",null).orEmpty().toSet())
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
        if(helper==null)helper=object:SQLiteOpenHelper(c.applicationContext,name,null,1){
            override fun onCreate(db:SQLiteDatabase){
                db.execSQL("CREATE TABLE notices(id TEXT PRIMARY KEY, pkg TEXT, posted INTEGER, body BLOB, sent INTEGER DEFAULT 0)")
            }
            override fun onUpgrade(db:SQLiteDatabase,oldVersion:Int,newVersion:Int)=Unit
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
        prefs(c).edit().clear().putString("owner",next.owner).putBoolean("money",next.finance)
            .putBoolean("tasks",next.tasks).putStringSet("apps",next.apps).apply()
        if(next.active)work.enqueueUniquePeriodicWork(name,ExistingPeriodicWorkPolicy.UPDATE,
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
    @Synchronized fun collect(c:Context,posted:StatusBarNotification,settings:NoticeOptions){
        if(!settings.active || settings!=options(c) || !granted(c))return
        val pkg=posted.packageName
        if(pkg==c.packageName || pkg !in settings.apps)return
        val n=posted.notification
        if(posted.isOngoing || n.flags and Notification.FLAG_GROUP_SUMMARY!=0 ||
            n.category in setOf(Notification.CATEGORY_SERVICE,Notification.CATEGORY_PROGRESS,Notification.CATEGORY_TRANSPORT))return
        val body=(n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?:n.extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.trim().orEmpty()
        val title=n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text=listOf(title,body).distinct().joinToString(" ").trim()
        if(body.isBlank() || sensitive.containsMatchIn(text) || sensitive.containsMatchIn(body))return
        val label=runCatching { c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(pkg,0)).toString() }.getOrDefault(pkg)
        val time=posted.postTime
        if(time !in (System.currentTimeMillis()-week+1)..System.currentTimeMillis()+300000L)return
        // Android may repost one notification with a new postTime while rendering a picture.
        val created=n.`when`.takeIf{it>0L}?:time
        val source=posted.key+":"+created+":"+text
        val id=MessageDigest.getInstance("SHA-256").digest(source.toByteArray())
            .joinToString(""){"%02x".format(it)}
        val value=buildJsonObject {
            put("id",id);put("app",label.take(80));put("time",time);put("text",text.take(600))
        }
        val encrypted=cipher().run {
            init(Cipher.ENCRYPT_MODE,secret)
            iv+doFinal(value.toString().toByteArray())
        }
        val db=db(c)
        db.execSQL("INSERT OR IGNORE INTO notices(id,pkg,posted,body) VALUES(?,?,?,?)",arrayOf(id,pkg,time,encrypted))
        db.execSQL("DELETE FROM notices WHERE rowid IN (SELECT rowid FROM notices ORDER BY rowid DESC LIMIT -1 OFFSET 4000)")
    }

    @Synchronized fun read(c:Context,settings:NoticeOptions,terms:List<String>?=null):List<JsonObject>{
        if(!settings.active || settings!=options(c))return emptyList()
        if(!granted(c)){configure(c,NoticeOptions());return emptyList()}
        val db=db(c)
        db.delete("notices","posted<=?",arrayOf((System.currentTimeMillis()-week).toString()))
        val clause=if(terms==null)"WHERE sent=0 ORDER BY posted LIMIT 20" else "ORDER BY posted DESC"
        val rows=mutableListOf<JsonObject>()
        db.rawQuery("SELECT body,pkg FROM notices $clause",null).use { cursor->
            while(cursor.moveToNext()){
                if(cursor.getString(1) !in settings.apps)continue
                val bytes=cursor.getBlob(0)
                val entry=runCatching {
                    val cipher=cipher()
                    cipher.init(Cipher.DECRYPT_MODE,secret,GCMParameterSpec(128,bytes.copyOf(12)))
                    Json.parseToJsonElement(String(cipher.doFinal(bytes,12,bytes.size-12),Charsets.UTF_8)).jsonObject
                }.getOrNull()?:continue
                val line=entry["app"].toString()+" "+entry["text"].toString()
                if(terms==null || terms.all{line.contains(it,true)})rows.add(entry)
                if(terms!=null && rows.size>=8)break
            }
        }
        return rows
    }
    @Synchronized fun mark(c:Context,settings:NoticeOptions,rows:List<JsonObject>){
        if(options(c)==settings)rows.forEach { db(c).execSQL("UPDATE notices SET sent=1 WHERE id=?",arrayOf(it.getValue("id").jsonPrimitive.content)) }
    }
    fun query(question:String):List<String>? {
        val match=Regex("""^(?:вспомни|найди|покажи|поиск)\s+(?:в\s+|по\s+)?уведомлен[а-яё]*[\s:,.—-]*(.*)$""",RegexOption.IGNORE_CASE).matchEntire(question.trim())?:return null
        return Regex("""[\p{L}\d]+""").findAll(match.groupValues[1]).map{it.value.lowercase()}
            .filter{it !in setOf("про","от","о","об","по","из","с","со","словом")}.take(6).toList()
    }
    fun search(c:Context,owner:String,terms:List<String>):String {
        val settings=options(c)
        if(settings.owner!=owner || !settings.active)return "Анализ уведомлений выключен."
        val format=java.text.SimpleDateFormat("dd.MM HH:mm",java.util.Locale.getDefault())
        return read(c,settings,terms).joinToString("\n\n"){ row->
            val date=format.format(java.util.Date(row.getValue("time").jsonPrimitive.long))
            "$date · "+row.getValue("app").jsonPrimitive.content+"\n"+row.getValue("text").jsonPrimitive.content
        }.ifBlank{"За последние 7 дней совпадений нет."}
    }
}

class PlanikNoticeListener:NotificationListenerService(){
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    override fun onNotificationPosted(sbn:StatusBarNotification){
        val settings=NoticeArchive.options(this)
        if(settings.active && sbn.packageName in settings.apps)
            scope.launch { runCatching{ NoticeArchive.collect(this@PlanikNoticeListener,sbn,settings) } }
    }
    override fun onDestroy(){scope.cancel();super.onDestroy()}
}

class NoticeWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
    override suspend fun doWork():Result=withContext(Dispatchers.IO){
        val c=applicationContext
        val settings=NoticeArchive.options(c)
        val rows=NoticeArchive.read(c,settings)
        if(rows.isEmpty())return@withContext Result.success()
        val repo=(c as PlanirovychApplication).repository
        try {
            if(repo.establishSession().id!=settings.owner || settings!=NoticeArchive.options(c) ||
                !NoticeArchive.granted(c))return@withContext Result.success()
            ensureActive()
            repo.analyzeNotices(buildJsonObject {
                put("owner",settings.owner);put("finance",settings.finance);put("tasks",settings.tasks)
                put("items",JsonArray(rows))
            })
            NoticeArchive.mark(c,settings,rows)
        } catch(e:CancellationException){throw e}
        catch(e:retrofit2.HttpException){
            Diagnostics.record(Stage.NOTIFICATION_BATCH,e)
            if(e.code()==403)NoticeArchive.configure(c,NoticeOptions())
            return@withContext Result.success()
        }
        catch(e:Exception){Diagnostics.record(Stage.NOTIFICATION_BATCH,e);return@withContext Result.success()}
        Result.success()
    }
}
