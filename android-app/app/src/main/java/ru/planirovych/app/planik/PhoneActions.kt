package ru.planirovych.app.planik

import ru.planirovych.app.diagnostics.Diagnostics
import ru.planirovych.app.diagnostics.Stage

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.Settings
import java.time.ZoneId
import kotlin.math.roundToInt

internal object PhoneActions {
    private fun prefs(c:Context)=c.getSharedPreferences("planik_phone_actions",Context.MODE_PRIVATE)
    fun enabled(c:Context,owner:String,group:PhoneGroup)=prefs(c).getBoolean("$owner:${group.name}",true)
    fun set(c:Context,owner:String,group:PhoneGroup,value:Boolean){
        prefs(c).edit().putBoolean("$owner:${group.name}",value).apply()
    }

    private fun launcher(c:Context,name:String):Intent {
        val pm=c.packageManager
        val query=Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val matches=pm.queryIntentActivities(query,0).filter{it.loadLabel(pm).toString().equals(name,true)}
            .map{ComponentName(it.activityInfo.packageName,it.activityInfo.name)}.distinct()
        check(matches.size==1){
            if(matches.isEmpty())"Приложение не найдено. Назовите его как на рабочем столе."
            else "Есть несколько приложений с таким названием. Откройте нужное вручную."
        }
        return Intent.makeMainActivity(matches.single())
    }

    private fun intent(c:Context,cmd:PhoneCommand):Intent?=when(cmd){
        is PhoneCommand.Volume->null
        is PhoneCommand.App->launcher(c,cmd.name)
        is PhoneCommand.Alarm->Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR,cmd.hour).putExtra(AlarmClock.EXTRA_MINUTES,cmd.minute)
        is PhoneCommand.Timer->Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH,cmd.seconds)
        is PhoneCommand.Calendar->Intent(Intent.ACTION_VIEW,CalendarContract.CONTENT_URI.buildUpon()
            .appendPath("time").appendPath(System.currentTimeMillis().toString()).build())
        is PhoneCommand.Event->{
            val start=cmd.at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            check(start>System.currentTimeMillis()){"Время события уже прошло."}
            Intent(Intent.ACTION_INSERT,CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.Events.TITLE,cmd.title)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,start)
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME,start+3600000L)
        }
        is PhoneCommand.Dial->Intent(Intent.ACTION_DIAL,Uri.fromParts("tel",cmd.number,null))
        is PhoneCommand.Sms->Intent(Intent.ACTION_SENDTO,Uri.fromParts("smsto",cmd.number,null))
            .putExtra("sms_body",cmd.body)
        is PhoneCommand.Mail->Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:"+Uri.encode(cmd.address,"@")+"?body="+Uri.encode(cmd.body)))
            .putExtra(Intent.EXTRA_EMAIL,arrayOf(cmd.address)).putExtra(Intent.EXTRA_TEXT,cmd.body)
        is PhoneCommand.Settings->Intent(when(cmd.section){
            "Wi-Fi"->Settings.ACTION_WIFI_SETTINGS
            "Bluetooth"->Settings.ACTION_BLUETOOTH_SETTINGS
            "Звук"->Settings.ACTION_SOUND_SETTINGS
            "Экран"->Settings.ACTION_DISPLAY_SETTINGS
            else->Settings.ACTION_SETTINGS
        })
    }

    // Only called from the user's confirm button. A handoff is never reported as a sent message.
    fun run(c:Context,commands:List<PhoneCommand>):String? {
        var changed=false
        return try {
            val next=intent(c,commands.last())
            (commands.first() as? PhoneCommand.Volume)?.let { volume->
                val audio=c.getSystemService(AudioManager::class.java)
                check(!audio.isVolumeFixed){"Устройство не разрешает менять громкость."}
                val stream=AudioManager.STREAM_MUSIC
                val value=(audio.getStreamMaxVolume(stream)*volume.percent/100.0).roundToInt()
                audio.setStreamVolume(stream,value,AudioManager.FLAG_SHOW_UI)
                changed=true
            }
            if(next!=null)c.startActivity(next.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            null
        } catch(e:Exception){
            Diagnostics.record(Stage.PHONE_ACTION,e)
            (if(changed)"Громкость изменена. " else "")+
                (if(e is IllegalStateException)e.message else null).orEmpty().ifBlank{"Действие недоступно на этом устройстве."}
        }
    }
}
