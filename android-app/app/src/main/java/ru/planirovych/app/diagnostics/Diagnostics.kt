package ru.planirovych.app.diagnostics

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import java.io.File
import java.time.Instant
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import ru.planirovych.app.BuildConfig

internal object Diagnostics {
    private val executor=Executors.newSingleThreadExecutor()
    private val io=executor.asCoroutineDispatcher()
    private var journal:DiagnosticJournal?=null
    private val version="${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
    @Volatile private var last=Stage.START

    fun install(context:Context){
        val log=runCatching { DiagnosticJournal(File(context.noBackupFilesDir,"diagnostics")) }.getOrNull()?:return
        journal=log
        val original=Thread.getDefaultUncaughtExceptionHandler()
        if(original!=null)Thread.setDefaultUncaughtExceptionHandler { thread,error ->
            try {
                runCatching { log.fatal("Version $version · last=$last\n"+diagnosticEntry(Stage.CRASH,error)) }
            } finally {
                original.uncaughtException(thread,error)
            }
        }
        record(Stage.START)
    }

    fun record(stage:Stage,error:Throwable?=null,code:Int?=null){
        val log=journal?:return
        last=stage
        val time=Instant.now()
        executor.execute {
            runCatching {
                val status=code?:(error as? retrofit2.HttpException)?.code()
                log.append(diagnosticEntry(stage,error,status,time))
            }
        }
    }

    suspend fun report(context:Context)=withContext(io){
        val log=checkNotNull(journal)
        buildString {
            appendLine("Планировыч $version · ${Instant.now()} · UTC")
            appendLine("${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            if(Build.VERSION.SDK_INT>=30)runCatching {
                val manager=context.getSystemService(ActivityManager::class.java)
                val since=context.getSharedPreferences("diagnostics",0).getLong("since",0)
                manager.getHistoricalProcessExitReasons(context.packageName,0,5).filter{it.timestamp>since}.forEach{
                    appendLine("Exit ${Instant.ofEpochMilli(it.timestamp)} reason=${it.reason} status=${it.status}")
                }
            }
            appendLine(log.snapshot())
        }
    }

    suspend fun clear(context:Context)=withContext(io){
        checkNotNull(journal).clear()
        context.getSharedPreferences("diagnostics",0).edit().putLong("since",System.currentTimeMillis()).apply()
    }
}
