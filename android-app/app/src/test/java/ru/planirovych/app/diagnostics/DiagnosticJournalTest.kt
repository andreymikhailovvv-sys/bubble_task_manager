package ru.planirovych.app.diagnostics

import java.nio.file.Files
import org.junit.Assert.*
import org.junit.Test

class DiagnosticJournalTest {
    @Test fun neverExportsExceptionMessages(){
        val e=IllegalStateException("private transcript",IllegalArgumentException("session=secret"))
        val text=diagnosticEntry(Stage.PANEL_ERROR,e,503)
        assertTrue(text.contains("PANEL_ERROR code=503"))
        assertTrue(text.contains("Caused by: java.lang.IllegalArgumentException"))
        assertTrue(text.contains("DiagnosticJournalTest.kt"))
        assertFalse(text.contains("private transcript"))
        assertFalse(text.contains("secret"))
    }

    @Test fun boundedArchiveSurvivesRestartUntilCleared(){
        val dir=Files.createTempDirectory("diagnostics").toFile()
        try {
            val first=DiagnosticJournal(dir)
            first.append("oldest")
            first.fatal(diagnosticEntry(Stage.CRASH,IllegalStateException("private")))
            repeat(400){first.append("a".repeat(1000))}
            first.append("newest")
            val next=DiagnosticJournal(dir)
            val text=next.snapshot()
            assertTrue(text.contains("newest") && text.contains("CRASH"))
            assertFalse(text.contains("oldest"))
            assertTrue(text.length<220000)
            next.clear()
            assertEquals("",DiagnosticJournal(dir).snapshot())
        } finally {dir.deleteRecursively()}
    }
}
