package ru.planirovych.app.planik

import org.junit.Assert.*
import org.junit.Test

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
}
