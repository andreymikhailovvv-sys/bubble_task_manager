package ru.planirovych.app.planik

import org.junit.Assert.*
import org.junit.Test
import kotlinx.serialization.json.*

class NoticeArchiveTest {
    @Test fun instructionsAreIndependent(){
        val options=NoticeOptions(guidance="tasks",financeGuidance="money")
        assertEquals("tasks",options.instructions(false))
        assertEquals("money",options.copy(guidance="").instructions(true))
        assertEquals("",options.copy(financeGuidance="").instructions(true))
    }
    @Test fun requiresExplicitOptIn(){
        val basic=NoticeOptions(owner="owner",taskApps=setOf("bank"),financeApps=setOf("bank"))
        assertFalse(basic.active)
        assertFalse(basic.copy(tasks=true,taskApps=emptySet()).active)
        assertFalse(basic.copy(owner="",finance=true).active)
        assertTrue(basic.copy(finance=true).active)
        assertTrue(basic.copy(tasks=true).active)
    }
    @Test fun archiveMatchesModelTerms(){
        assertTrue(matchesNotice("Банк Покупка кофе",listOf("банк","КОФ")))
        assertTrue(matchesNotice("Последнее",emptyList()))
        assertFalse(matchesNotice("Банк",listOf("банк","кофе")))
    }
    @Test fun chatRulesRespectNameIdKindAndUnknown(){
        val chat=Conversation("Работа","one",ConversationKind.GROUP)
        val rule=ChatRule(selected=listOf(chat))
        assertFalse(rule.accepts(chat.copy(title="Переименован")))
        assertTrue(rule.accepts(chat.copy(id="other")))
        assertFalse(rule.accepts(Conversation("работа")))
        assertFalse(rule.accepts(Conversation("")))
        assertTrue(rule.copy(only=true).accepts(chat))
        assertFalse(rule.copy(only=true).accepts(Conversation("Неизвестный")))
        assertFalse(ChatRule(kinds=setOf(ConversationKind.DIRECT)).accepts(chat))
        assertFalse(ChatRule(only=true).accepts(chat))
        assertEquals(ConversationKind.CHANNEL,chat.withChannel("Каналы").kind)
    }

    @Test fun searchSnapshotStaysStableAndChecksSettings(){
        val archive=ArchiveWindow()
        val settings=NoticeOptions("owner",true,taskApps=setOf("bank"),financeApps=setOf("bank"))
        val page=archive.page(settings,"query",0){
            List(44){buildJsonObject{put("time",it);put("app","Bank");put("text","x".repeat(600))}}
        }
        val count=page.getValue("loaded").jsonPrimitive.int
        assertTrue(count in 9..43)
        assertEquals(44,page.getValue("found").jsonPrimitive.int)
        assertTrue(runCatching{archive.page(settings.copy(owner="other"),"query",count){emptyList()}}.isFailure)
        val next=archive.page(settings,"query",count){error("should reuse the same snapshot")}
        assertEquals(44,next.getValue("loaded").jsonPrimitive.int)
    }
    @Test fun independentSourcesAndRubleSignals(){
        val settings=NoticeOptions("owner",true,true,setOf("chat"),setOf("bank"))
        assertTrue(settings.forTasks("chat"))
        assertFalse(settings.forTasks("bank"))
        assertFalse(settings.forFinance("chat","12 ₽"))
        for(text in listOf("Покупка 123,40 ₽","20 руб.","1000рублей","Зачисление 25 RUB","10 р.")){
            assertTrue(text,settings.forFinance("bank",text))
        }
        assertFalse(settings.forFinance("bank","Переписка о клубе"))
        assertFalse(settings.forFinance("bank","рубашка"))
        assertFalse(settings.copy(finance=false).forFinance("bank","100 ₽"))
        val both=settings.copy(taskApps=setOf("bank"))
        assertTrue(both.forFinance("bank","100₽") && both.forTasks("bank"))
    }

    @Test fun phoneBookUsesLocalReferences(){
        val lookup=DeviceContacts()
        val number="+79991234567"
        val response=lookup.choices(listOf(ContactNumber("Оля",number),ContactNumber("Оля","+79990000001")))
        assertTrue(response.getValue("clarify").jsonPrimitive.boolean)
        assertFalse(response.toString().contains(number))
        val ref=response.getValue("matches").jsonArray.first().jsonObject.field("ref")
        val args=buildJsonObject{put("target",ref);put("kind","sms");put("text","Я еду")}
        val command=decodePhoneAction(lookup.resolve(args)) as PhoneCommand.Sms
        assertEquals(number,command.number)
        assertTrue(command.preview.contains("Оля"))
        assertTrue(command.requiresConfirmation())
        assertTrue(runCatching{DeviceContacts().resolve(args)}.isFailure)
    }
}
