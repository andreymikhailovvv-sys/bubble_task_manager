package ru.planirovych.app.planik

import java.time.LocalDateTime
import kotlinx.serialization.json.*
import java.time.format.DateTimeFormatter

internal enum class PhoneGroup(val label:String,val example:String){
    CLOCK("Будильники и таймеры","Поставь будильник на 7:30 · Таймер на 10 минут"),
    APPS("Запуск приложений","Открой приложение Telegram"),
    CALENDAR("Системный календарь","Добавь в календарь завтра в 14:30 встречу с командой"),
    PHONE("Звонки и SMS","Позвони Андрею · Напиши Оле SMS, что я в пути"),
    EMAIL("Электронная почта","Напиши письмо на mail@example.com: Буду в офисе")
}

internal sealed class PhoneCommand(val group:PhoneGroup,val preview:String){
    class Alarm(val hour:Int,val minute:Int):PhoneCommand(PhoneGroup.CLOCK,"Будильник · %02d:%02d".format(hour,minute))
    class Timer(val seconds:Int):PhoneCommand(PhoneGroup.CLOCK,"Таймер · "+listOfNotNull(
        (seconds/3600).takeIf{it>0}?.let{"$it ч"},(seconds/60%60).takeIf{it>0}?.let{"$it мин"},
        (seconds%60).takeIf{it>0}?.let{"$it с"}).joinToString(" "))
    class App(val name:String):PhoneCommand(PhoneGroup.APPS,"Открыть · $name")
    class Calendar:PhoneCommand(PhoneGroup.CALENDAR,"Открыть календарь телефона")
    class Event(val at:LocalDateTime,val title:String,val minutes:Long):PhoneCommand(PhoneGroup.CALENDAR,
        "Событие · "+at.format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm"))+" · $minutes мин\n$title")
    class Dial(val number:String,name:String=""):PhoneCommand(PhoneGroup.PHONE,"Набрать номер · "+listOf(name,number).filter{it.isNotBlank()}.joinToString(" · "))
    class Sms(val number:String,val body:String,name:String=""):PhoneCommand(PhoneGroup.PHONE,"Черновик SMS · "+listOf(name,number).filter{it.isNotBlank()}.joinToString(" · ")+"\n$body")
    class Mail(val address:String,val body:String):PhoneCommand(PhoneGroup.EMAIL,"Черновик письма · $address\n$body")
}

internal fun JsonObject.field(key:String)=(this[key] as? JsonPrimitive)?.contentOrNull.orEmpty().trim()

// Decode typed arguments only. User speech and chat text never enter this function.
internal fun decodePhoneAction(args:JsonObject):PhoneCommand {
    val target=args.field("target")
    val text=args.field("text")
    val start=args.field("start")
    require(target.length<=200 && target.none{it.isISOControl()} && text.length<=4000)
    fun number()=target.filterNot{it in " ()-"}.also{require(it.matches(Regex("""\+?[0-9]{3,15}""")))}
    fun body()=text.also{require(it.isNotBlank())}
    return when(args.field("kind")){
        "alarm"->java.time.LocalTime.parse(start,DateTimeFormatter.ofPattern("HH:mm")
            .withResolverStyle(java.time.format.ResolverStyle.STRICT)).let{PhoneCommand.Alarm(it.hour,it.minute)}
        "timer"->PhoneCommand.Timer(args.field("seconds").toInt().also{require(it in 1..86400)})
        "app"->PhoneCommand.App(target.also{require(it.isNotBlank())})
        "dial"->PhoneCommand.Dial(number(),args.field("recipient"))
        "sms"->PhoneCommand.Sms(number(),body(),args.field("recipient"))
        "mail"->PhoneCommand.Mail(target.also{require(it.matches(Regex("""[^\s@,;?&#]+@[^\s@,;?&#]+\.[^\s@,;?&#]+""")))},body())
        "calendar"->PhoneCommand.Calendar()
        "event"->{
            val at=LocalDateTime.parse(start)
            val end=args.field("end").takeIf{it.isNotBlank()}?.let{LocalDateTime.parse(it)}?:at.plusHours(1)
            val duration=java.time.Duration.between(at,end).toMinutes()
            require(duration in 1..44640 && text.length<=300)
            PhoneCommand.Event(at,body(),duration)
        }
        else->error("Unsupported action")
    }
}

internal fun JsonObject.phoneCommands()=(this["androidActions"] as? JsonArray).orEmpty().mapNotNull{
    runCatching{decodePhoneAction(it.jsonObject)}.getOrNull()
}

internal fun PhoneCommand.requiresConfirmation()=when(group){
    PhoneGroup.CLOCK,PhoneGroup.APPS,PhoneGroup.CALENDAR->false
    PhoneGroup.PHONE,PhoneGroup.EMAIL->true
}
