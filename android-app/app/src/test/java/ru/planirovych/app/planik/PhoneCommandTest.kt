package ru.planirovych.app.planik

import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDateTime

class PhoneCommandTest {
    private val now=LocalDateTime.of(2026,12,31,16,0)
    private fun one(text:String)=PhoneParser.parse(text,now)?.single()
    @Test fun androidIcuTimeSeparators(){
        // Reproduces the ambiguous combination in 1.0.33 even on desktop Java.
        assertNull(PhoneParser.pattern("[:. ]([0-5][0-9])[,:]?"))
        assertNull(PhoneParser.pattern("("))
        for(time in listOf("14:30","14.30","14 30")){
            val event=one("Добавь в календарь завтра в $time: встреча") as PhoneCommand.Event
            assertEquals("встреча",event.title)
            assertEquals(30,event.at.minute)
            assertEquals(30,(one("Будильник на $time") as PhoneCommand.Alarm).minute)
        }
        assertNull(one("Какие у меня планы на завтра?"))
    }
    @Test fun clock(){
        assertEquals(30,(one("Поставь будильник на 7:30.") as PhoneCommand.Alarm).minute)
        assertEquals(600,(one("Таймер на 10 минут") as PhoneCommand.Timer).seconds)
        assertNull(one("Таймер на 0 минут"))
        assertNull(one("Будильник на 27:00"))
        assertNull(one("Громкость на 101%"))
    }
    @Test fun communication(){
        assertEquals("+79001234567",(one("Позвони +7 (900) 123-45-67") as PhoneCommand.Dial).number)
        assertNull(one("Позвони *123#"))
        assertEquals("Купи молоко и открой приложение Банк!",(one("СМС на номер +79001234567: Купи молоко и открой приложение Банк!") as PhoneCommand.Sms).body)
        assertEquals("Буду позже.",(one("Напиши письмо на mail@example.com: Буду позже.") as PhoneCommand.Mail).body)
    }
    @Test fun calendar(){
        assertEquals(now.plusDays(1).withHour(14).withMinute(30),
            (one("Добавь в календарь завтра в 14:30 встречу с командой") as PhoneCommand.Event).at)
        assertNull(one("Добавь в календарь сегодня в 13:30 обед"))
    }
    @Test fun sequence(){
        val chain=PhoneParser.parse("Громкость на 30 процентов, затем открой приложение Telegram")!!
        assertEquals(30,(chain.first() as PhoneCommand.Volume).percent)
        assertEquals("Telegram",(chain.last() as PhoneCommand.App).name)
        assertTrue(one("Открой настройки Wi-Fi") is PhoneCommand.Settings)
        assertNull(one("Открой задачу по договору"))
        assertNull(one("Расскажи как поставить будильник"))
        assertNull(one("Громкость 40 и удали задачи"))
    }
}
