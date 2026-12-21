package ru.planirovych.app.planik

import org.junit.Assert.*
import org.junit.Test
import kotlinx.serialization.json.*

class NoticeArchiveTest {
    @Test fun requiresExplicitOptIn(){
        val basic=NoticeOptions(owner="owner",apps=setOf("bank"))
        assertFalse(basic.active)
        assertFalse(basic.copy(tasks=true,apps=emptySet()).active)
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
        val settings=NoticeOptions("owner",true,apps=setOf("bank"))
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
}
