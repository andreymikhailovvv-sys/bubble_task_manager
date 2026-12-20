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
    @Test fun explicitSearchOnly(){
        assertEquals(listOf("банк","кофе"),NoticeArchive.query("Найди в уведомлениях: Банк кофе"))
        assertEquals(listOf("договор"),NoticeArchive.query("Вспомни уведомление про договор"))
        assertNull(NoticeArchive.query("Поставь уведомление на 10"))
        assertNull(NoticeArchive.query("Найди договор"))
    }
}
