package ru.planirovych.app.diagnostics

import java.io.File
import java.time.Instant

// Only fixed stage identifiers, numeric codes and stack frames cross this boundary.
// Throwable messages can contain HTTP bodies, voice transcripts or credentials.
internal enum class Stage {
    START, CRASH, VOICE_OPEN, LIVE_OPEN, SESSION, MIC_DENIED, MIC_BUSY, MIC_START, MIC_STOP,
    AUDIO_FILE, TRANSCRIPTION, PARSE, PHONE_PREVIEW, PHONE_ACTION, PROJECTS, HISTORY,
    ARCHIVE, AI_REQUEST, RENDER, RESPONSE_READY, PANEL_ERROR, PANEL_CLOSE,
    LIVE_ACTIVITY, LIVE_READY, LIVE_TIMEOUT, LIVE_ERROR, LIVE_ENDED, LIVE_MISSING,
    WEB_HTTP, WEB_NETWORK, WEB_RENDERER, WEB_SCRIPT, NOTIFICATION_BATCH
}

internal fun diagnosticEntry(stage:Stage, error:Throwable?=null, code:Int?=null,time:Instant=Instant.now()):String = buildString {
    append(time).append(' ').append(stage.name)
    if(code!=null) append(" code=").append(code)
    appendLine()
    if(error!=null){
        generateSequence(error){it.cause}.take(5).forEachIndexed { index,cause ->
            if(index>0)append("Caused by: ")
            appendLine(cause.javaClass.name)
            cause.stackTrace.take(32).forEach { frame ->
                append("  at ").append(frame.className).append('.').append(frame.methodName)
                    .append('(').append(frame.fileName).append(':').append(frame.lineNumber).appendLine(')')
            }
        }
    }
}.take(16000)

internal class DiagnosticJournal(dir:File){
    private val current=File(dir,"events.txt")
    private val previous=File(dir,"previous.txt")
    private val crash=File(dir,"crash.txt")
    init { dir.mkdirs() }

    // Ordinary writes, snapshots and clearing use one IO executor.
    fun append(entry:String){
        if(current.length()>=96*1024){
            previous.delete()
            if(!current.renameTo(previous))current.delete()
        }
        current.appendText(entry)
    }

    // A fatal exception must not wait on the executor or a lock held by the failing thread.
    fun fatal(entry:String){ crash.writeText(entry) }

    fun snapshot()=buildString {
        for(file in listOf(previous,current,crash)){
            if(file.isFile){
                if(file==crash)appendLine("\nLast uncaught exception")
                appendLine(file.readText())
            }
        }
    }
    fun clear(){ listOf(previous,current,crash).forEach { check(!it.exists() || it.delete()) } }
}
