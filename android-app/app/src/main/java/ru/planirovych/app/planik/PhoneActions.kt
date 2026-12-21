package ru.planirovych.app.planik

import ru.planirovych.app.diagnostics.Diagnostics
import ru.planirovych.app.diagnostics.Stage

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.AlarmClock
import android.provider.CalendarContract
import java.time.ZoneId
import java.time.LocalDateTime
import kotlinx.serialization.json.*

internal object PhoneActions {
    private fun prefs(c:Context)=c.getSharedPreferences("planik_phone_actions",Context.MODE_PRIVATE)
    fun enabled(c:Context,owner:String,group:PhoneGroup)=prefs(c).getBoolean("$owner:${group.name}",true)
    fun set(c:Context,owner:String,group:PhoneGroup,value:Boolean){
        prefs(c).edit().putBoolean("$owner:${group.name}",value).apply()
    }

    private fun launcher(c:Context,name:String):Intent {
        val pm=c.packageManager
        val query=Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val matches=pm.queryIntentActivities(query,0).filterNot{it.activityInfo.packageName=="com.android.settings"}.filter{it.loadLabel(pm).toString().equals(name,true)}
            .map{ComponentName(it.activityInfo.packageName,it.activityInfo.name)}.distinct()
        check(matches.size==1){
            if(matches.isEmpty())"Приложение не найдено. Назовите его как на рабочем столе."
            else "Есть несколько приложений с таким названием. Откройте нужное вручную."
        }
        return Intent.makeMainActivity(matches.single())
    }

    private fun intent(c:Context,cmd:PhoneCommand):Intent=when(cmd){
        is PhoneCommand.App->launcher(c,cmd.name)
        is PhoneCommand.Alarm->Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_SKIP_UI,true)
            .putExtra(AlarmClock.EXTRA_HOUR,cmd.hour).putExtra(AlarmClock.EXTRA_MINUTES,cmd.minute)
        is PhoneCommand.Timer->Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_SKIP_UI,true).putExtra(AlarmClock.EXTRA_LENGTH,cmd.seconds)
        is PhoneCommand.Calendar->Intent(Intent.ACTION_VIEW,CalendarContract.CONTENT_URI.buildUpon()
            .appendPath("time").appendPath(System.currentTimeMillis().toString()).build())
        is PhoneCommand.Event->{
            val start=cmd.at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            check(start>System.currentTimeMillis()){"Время события уже прошло."}
            Intent(Intent.ACTION_INSERT,CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.Events.TITLE,cmd.title)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,start)
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME,start+cmd.minutes*60000L)
        }
        is PhoneCommand.Dial->Intent(Intent.ACTION_DIAL,Uri.fromParts("tel",cmd.number,null))
        is PhoneCommand.Sms->Intent(Intent.ACTION_SENDTO,Uri.fromParts("smsto",cmd.number,null))
            .putExtra("sms_body",cmd.body)
        is PhoneCommand.Mail->Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:"+Uri.encode(cmd.address,"@")+"?body="+Uri.encode(cmd.body)))
            .putExtra(Intent.EXTRA_EMAIL,arrayOf(cmd.address)).putExtra(Intent.EXTRA_TEXT,cmd.body)
    }

    private fun unlocked(c:Context)=!c.getSystemService(android.app.KeyguardManager::class.java).isDeviceLocked
    fun run(c:Context,owner:String,command:PhoneCommand):String? {
        return try {
            check(unlocked(c) && enabled(c,owner,command.group)){"Разблокируйте телефон и проверьте доступ."}
            c.startActivity(intent(c,command).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            null
        } catch(e:Exception){
            Diagnostics.record(Stage.PHONE_ACTION,e)
            (if(e is IllegalStateException)e.message else null).orEmpty().ifBlank{"Действие недоступно на этом устройстве."}
        }
    }

    fun calendarAccess(c:Context)=c.checkSelfPermission(android.Manifest.permission.READ_CALENDAR)==
        android.content.pm.PackageManager.PERMISSION_GRANTED

    private fun events(c:Context,from:Long,to:Long):JsonArray {
        check(calendarAccess(c)){"Разрешите чтение календаря в настройках системного ассистента."}
        require(to>from && to-from<=32*86400000L)
        val uri=CalendarContract.Instances.CONTENT_URI.buildUpon()
        android.content.ContentUris.appendId(uri,from)
        android.content.ContentUris.appendId(uri,to)
        val fields=arrayOf(CalendarContract.Instances.TITLE,CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,CalendarContract.Instances.ALL_DAY)
        return buildJsonArray {
            checkNotNull(c.contentResolver.query(uri.build(),fields,"visible=1 AND begin<? AND end>?",
                arrayOf(to.toString(),from.toString()),"begin ASC")).use { rows->
                while(rows.position<19 && rows.moveToNext()){
                    val day=rows.getInt(3)==1
                    fun stamp(i:Int)=java.time.Instant.ofEpochMilli(rows.getLong(i))
                        .atZone(if(day)java.time.ZoneOffset.UTC else ZoneId.systemDefault()).toOffsetDateTime().toString()
                    add(buildJsonObject {
                        put("title",rows.getString(0).orEmpty().take(180))
                        put("start",stamp(1));put("end",stamp(2));put("allDay",day)
                    })
                }
            }
        }
    }

    fun invoke(c:Context,owner:String,args:JsonObject,queue:MutableList<JsonObject>,archive:ArchiveWindow,launched:MutableSet<String>,contacts:DeviceContacts):JsonObject {
        return try {
            check(unlocked(c)){"Разблокируйте телефон."}
            fun time(key:String,default:Long)=args.field(key).takeIf{it.isNotEmpty()}?.let{
                LocalDateTime.parse(it).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }?:default
            val query=args.field("target").take(150)
            buildJsonObject {
                when(args.field("kind")){
                    "notification_status","notifications"->{
                        val settings=NoticeArchive.options(c)
                        if(args.field("kind")=="notification_status")put("status",NoticeArchive.status(c,owner))
                        else {
                            check(settings.owner==owner && settings.active && NoticeArchive.granted(c)){"Нет доступа к архиву уведомлений."}
                            val terms=query.split(' ').filter{it.isNotBlank()}.take(6)
                            val from=time("start",0L)
                            val until=time("end",Long.MAX_VALUE)
                            require(from<until)
                            val offset=args.field("offset").toIntOrNull()?:0
                            val page=archive.page(settings,"$from/$until/$query",offset){
                                NoticeArchive.read(c,settings,terms,from,until)
                            }
                            check(settings==NoticeArchive.options(c) && NoticeArchive.granted(c)){"Изменились настройки доступа."}
                            page.forEach{(key,value)->put(key,value)}
                        }
                    }
                    "events"->{
                        check(enabled(c,owner,PhoneGroup.CALENDAR)){"Календарь выключен."}
                        val start=time("start",System.currentTimeMillis())
                        put("items",events(c,start,time("end",start+604800000L)))
                        put("limit",20)
                    }
                    "contacts"->{
                        check(enabled(c,owner,PhoneGroup.PHONE)){"Звонки и SMS выключены."}
                        contacts.lookup(c,query).forEach{(key,value)->put(key,value)}
                    }
                    "apps"->{
                        check(enabled(c,owner,PhoneGroup.APPS)){"Запуск приложений выключен."}
                        require(query.isNotBlank())
                        val pm=c.packageManager
                        val request=Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                        val names=pm.queryIntentActivities(request,0).filter{
                            it.activityInfo.packageName!="com.android.settings" &&
                                (it.loadLabel(pm).toString().contains(query,true)||it.activityInfo.packageName.contains(query,true))
                        }.take(12).map{JsonPrimitive(it.loadLabel(pm).toString().take(100))}
                        put("matches",JsonArray(names))
                    }
                    else->{
                        val resolved=contacts.resolve(JsonObject(args-"recipient"))
                        if("recipient" in resolved)check(DeviceContacts.granted(c)){"Доступ к контактам отозван."}
                        val command=decodePhoneAction(resolved)
                        check(enabled(c,owner,command.group)){"Категория выключена в настройках ассистента."}
                        if(command.requiresConfirmation()){
                            check(queue.size<5){"За раз можно подготовить до пяти действий."}
                            if(resolved !in queue)queue.add(resolved)
                            put("status","Ожидает подтверждения пользователя")
                        }else{
                            if(command.preview !in launched){
                                val error=run(c,owner,command)
                                if(error!=null)throw IllegalStateException(error)
                                launched.add(command.preview)
                            }
                            put("status","Передано Android. Сохранение и выполнение системой не проверены")
                        }
                    }
                }
                put("ok",true)
            }
        } catch(e:Exception){
            buildJsonObject {
                put("ok",false)
                put("error",if(e is IllegalStateException && e.message?.firstOrNull()?.let{it in 'А'..'Я'}==true)
                    e.message else "Проверьте параметры команды и доступ к данным.")
            }
        }
    }
}
