package ru.planirovych.app.planik

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class PhoneCommandTest {
    private fun action(kind:String,target:String="",start:String="",end:String="",seconds:Int=0)=
        decodePhoneAction(buildJsonObject{
            put("kind",kind);put("target",target);put("text","Встреча")
            put("start",start);put("end",end);put("seconds",seconds)
        })
    @Test fun supportedActions(){
        assertEquals(7,(action("alarm",start="07:35") as PhoneCommand.Alarm).hour)
        assertEquals(90,(action("timer",seconds=90) as PhoneCommand.Timer).seconds)
        assertEquals("+79991234567",(action("dial","+7 (999) 123-45-67") as PhoneCommand.Dial).number)
        assertTrue(action("sms","12345") is PhoneCommand.Sms)
        assertTrue(action("mail","me@example.com") is PhoneCommand.Mail)
        assertTrue(action("app","Gmail") is PhoneCommand.App)
        assertTrue(action("calendar") is PhoneCommand.Calendar)
        assertEquals(45L,(action("event",start="2027-01-01T10:00",end="2027-01-01T10:45") as PhoneCommand.Event).minutes)
    }
    @Test fun rejectsUnexpectedArguments(){
        for(kind in listOf("volume","settings","Открой Gmail","dial","sms","mail","timer","alarm","event"))
            assertTrue(runCatching{action(kind,"*100#",start="24:60",seconds=-5)}.isFailure)
    }
    @Test fun onlyCommunicationsRequireConfirmation(){
        listOf(action("dial","123"),action("sms","123"),action("mail","me@example.com")).forEach{
            assertTrue(it.requiresConfirmation())
        }
        listOf(action("calendar"),action("event",start="2027-01-02T09:00"),action("app","Gmail"),
            action("timer",seconds=30),action("alarm",start="07:00")).forEach{
            assertFalse(it.requiresConfirmation())
        }
    }
}
