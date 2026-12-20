package ru.planirovych.app.planik

import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

internal enum class PhoneGroup(val label:String,val example:String){
    CLOCK("Будильники и таймеры","Поставь будильник на 7:30 · Таймер на 10 минут"),
    SOUND("Громкость медиа","Громкость на 30 процентов"),
    APPS("Запуск приложений","Открой приложение Telegram"),
    SETTINGS("Настройки телефона","Открой настройки Wi-Fi · Открой настройки Bluetooth"),
    CALENDAR("Системный календарь","Добавь в календарь завтра в 14:30 встречу с командой"),
    PHONE("Звонки и SMS","Позвони +79001234567 · СМС на номер +79001234567: Я в пути"),
    EMAIL("Электронная почта","Напиши письмо на mail@example.com: Буду в офисе")
}

internal sealed class PhoneCommand(val group:PhoneGroup,val preview:String){
    class Volume(val percent:Int):PhoneCommand(PhoneGroup.SOUND,"Громкость медиа · $percent%")
    class Alarm(val hour:Int,val minute:Int):PhoneCommand(PhoneGroup.CLOCK,"Будильник · %02d:%02d".format(hour,minute))
    class Timer(val seconds:Int):PhoneCommand(PhoneGroup.CLOCK,"Таймер · "+listOfNotNull(
        (seconds/3600).takeIf{it>0}?.let{"$it ч"},(seconds/60%60).takeIf{it>0}?.let{"$it мин"},
        (seconds%60).takeIf{it>0}?.let{"$it с"}).joinToString(" "))
    class App(val name:String):PhoneCommand(PhoneGroup.APPS,"Открыть · $name")
    class Settings(val section:String):PhoneCommand(PhoneGroup.SETTINGS,"Настройки · $section")
    class Calendar:PhoneCommand(PhoneGroup.CALENDAR,"Открыть календарь телефона")
    class Event(val at:LocalDateTime,val title:String):PhoneCommand(PhoneGroup.CALENDAR,
        "Событие · "+at.format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm"))+" · 1 ч\n$title")
    class Dial(val number:String):PhoneCommand(PhoneGroup.PHONE,"Набрать номер · $number")
    class Sms(val number:String,val body:String):PhoneCommand(PhoneGroup.PHONE,"Черновик SMS · $number\n$body")
    class Mail(val address:String,val body:String):PhoneCommand(PhoneGroup.EMAIL,"Черновик письма · $address\n$body")
}

internal object PhoneParser {
    // ICU treats "[: ... :]" as a POSIX property, even across adjacent
    // parts of a composed pattern. No phone command uses POSIX properties.
    // Isolate unsupported patterns so a single command cannot break all voice requests.
    internal fun pattern(value:String):Regex? {
        if("[:" in value)return null
        return try { Regex(value,RegexOption.IGNORE_CASE) }
        catch(_:java.util.regex.PatternSyntaxException){ null }
    }

    private val clock="""([01]?\d|2[0-3])(?:[. :]([0-5]\d))?"""
    private val alarm=pattern("""(?:поставь |установи |заведи )?будильник (?:на |в )?$clock(?: утра)?""")
    private val timer=pattern("""(?:поставь |установи |запусти )?таймер (?:на )?(\d{1,5}) (час(?:а|ов)?|мин(?:ут[уы]?)?|сек(?:унд[уы]?)?)""")
    private val volume=pattern("""(?:(?:установи|поставь|сделай) )?громкость(?: медиа)? (?:на )?(\d{1,3})\s*(?:%|процент(?:а|ов)?)?""")
    private val number="""(\+?\d[\d ()-]{1,25}\d)"""
    private val dial=pattern("""(?:позвони|набери)(?: на)?(?: номер| по номеру)? $number""")
    private val sms=pattern("""(?:(?:напиши|подготовь|отправь) )?(?:смс|sms|эсэмэс)(?: на)?(?: номер)? $number(?:\s*[,:]\s*|\s+)(.+)""")
    private val mail=pattern("""(?:(?:напиши|подготовь|отправь) )?(?:письмо|email)(?: на)? ([a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,})(?:\s*[,:]\s*|\s+)(.+)""")
    private val event=pattern("""(?:добавь|запиши)(?: событие)? в (?:системный )?календарь (сегодня|завтра|послезавтра) (?:в |на )?$clock[,:]? (.+)""")
    private val app=pattern("""(?:открой|запусти) приложение ([\p{L}\d][\p{L}\d ._-]{0,59})""")
    private val settings=pattern("""открой настройки(?: (wi-?fi|вай-?фай|bluetooth|блютуз|звука|экрана))?""")
    private val separator=pattern("""[,]?\s+(?:и затем|а затем|затем|потом|и)\s+""")
    private fun phone(value:String)=value.filter{it.isDigit()||it=='+'}.takeIf{it.count(Char::isDigit) in 3..15}
    private fun single(s:String,now:LocalDateTime):PhoneCommand? {
        val text=s.trim().trimEnd('.','!')
        volume?.matchEntire(text)?.let {return it.groupValues[1].toInt().takeIf{v->v<=100}?.let{v->PhoneCommand.Volume(v)}}
        alarm?.matchEntire(text)?.groupValues?.let{return PhoneCommand.Alarm(it[1].toInt(),it[2].toIntOrNull()?:0)}
        timer?.matchEntire(text)?.groupValues?.let{
            val seconds=it[1].toInt()*when(it[2].lowercase().first()){'ч'->3600;'м'->60;else->1}
            return seconds.takeIf{v->v in 1..86400}?.let{v->PhoneCommand.Timer(v)}
        }
        dial?.matchEntire(text)?.let{return phone(it.groupValues[1])?.let{n->PhoneCommand.Dial(n)}}
        sms?.matchEntire(s)?.groupValues?.let{v->return phone(v[1])?.let{PhoneCommand.Sms(it,v[2])}}
        mail?.matchEntire(s)?.groupValues?.let{return PhoneCommand.Mail(it[1],it[2])}
        event?.matchEntire(text)?.groupValues?.let{
            val days=when(it[1].lowercase()){"сегодня"->0L;"завтра"->1L;else->2L}
            val at=now.toLocalDate().plusDays(days).atTime(it[2].toInt(),it[3].toIntOrNull()?:0)
            return if(at>now)PhoneCommand.Event(at,it[4]) else null
        }
        if(text.equals("открой календарь",true)||text.equals("открой системный календарь",true))return PhoneCommand.Calendar()
        settings?.matchEntire(text)?.let{return PhoneCommand.Settings(when(it.groupValues[1].lowercase()){
            ""->"Телефон";"bluetooth","блютуз"->"Bluetooth";"звука"->"Звук";"экрана"->"Экран";else->"Wi-Fi"
        })}
        return app?.matchEntire(text)?.let{PhoneCommand.App(it.groupValues[1])}
    }

    // Only volume may precede a handoff. Never parse commands inside a draft.
    fun parse(question:String,now:LocalDateTime=LocalDateTime.now()):List<PhoneCommand>? {
        val s=question.trim().replace(Regex("""\s+""")," ")
        val parts=separator?.split(s,limit=2)?:listOf(s)
        if(parts.size==2 && volume?.matches(parts.first())==true){
            val first=single(parts.first(),now)?:return null
            val last=single(parts.last(),now)?:return null
            if(last is PhoneCommand.Volume)return null
            return listOf(first,last)
        }
        return single(s,now)?.let{listOf(it)}
    }
}
