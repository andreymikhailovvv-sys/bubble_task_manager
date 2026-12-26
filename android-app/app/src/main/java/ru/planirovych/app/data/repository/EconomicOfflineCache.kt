package ru.planirovych.app.data.repository

import android.content.Context
import android.util.AtomicFile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.io.File
import java.io.IOException

/** Private, account-scoped, read-only finance cache. Never queues financial mutations.
 * Keep the last confirmed server values, not locally calculated balances.
 * Excluded from Android backups; invalidated on account changes/logout. */
internal class EconomicOfflineCache(context:Context,private val owner:String){
    private val file=AtomicFile(File(context.applicationContext.noBackupFilesDir,FILE_NAME))
    private val generation=synchronized(lock){epoch}
    data class Result(val value:JsonObject,val cached:Boolean,val savedAt:Long)
    companion object{
        private const val FILE_NAME="economic-offline-v1.json"
        private val lock=Any()
        private var epoch=0L
        fun clear(context:Context)=synchronized(lock){
            epoch++
            AtomicFile(File(context.applicationContext.noBackupFilesDir,FILE_NAME)).delete()
        }
        fun key(vararg parts:String)=JsonArray(parts.map{JsonPrimitive(it)}).toString()
    }
    private fun entries():JsonObject{
        val root=runCatching{Json.parseToJsonElement(file.readFully().decodeToString()).jsonObject}.getOrNull()
        return if(root?.get("owner")?.jsonPrimitive?.contentOrNull==owner)
            root?.get("entries") as? JsonObject ?: JsonObject(emptyMap()) else JsonObject(emptyMap())
    }
    suspend fun read(key:String):Result?=withContext(Dispatchers.IO){
        synchronized(lock){
            if(generation!=epoch)return@synchronized null
            val row=entries()[key] as? JsonObject ?: return@synchronized null
            val value=row["value"] as? JsonObject ?: return@synchronized null
            Result(value,true,row["savedAt"]?.jsonPrimitive?.longOrNull?:0L)
        }
    }
    suspend fun save(key:String,value:JsonObject)=withContext(Dispatchers.IO){
        synchronized(lock){
            if(generation!=epoch)return@synchronized
            // Bound the cache; preserve the overview even after many report queries.
            val next=LinkedHashMap(entries())
            next.remove(key)
            next[key]=buildJsonObject{put("savedAt",System.currentTimeMillis());put("value",value)}
            while(next.size>24){
                val oldest=next.keys.firstOrNull{it!="snapshot" && it!=key}?:break
                next.remove(oldest)
            }
            val root=buildJsonObject{put("owner",owner);put("entries",JsonObject(next))}
            val bytes=root.toString().encodeToByteArray()
            if(bytes.size>8_000_000)return@synchronized
            runCatching{
                val out=file.startWrite()
                try{out.write(bytes);file.finishWrite(out)}
                catch(e:Exception){file.failWrite(out);throw e}
            }
        }
        Unit
    }
    suspend fun load(key:String,offline:Boolean,cacheValue:(JsonObject)->JsonObject={it},
        fetch:suspend ()->JsonObject):Result{
        if(offline)return read(key)?:throw IOException("Эти данные ещё не сохранены. Откройте раздел с интернетом.")
        return try{
            val value=fetch()
            save(key,cacheValue(value))
            Result(value,false,System.currentTimeMillis())
        }catch(e:IOException){
            // Auth/permission/server HTTP failures are not offline failures.
            read(key)?:throw e
        }
    }
}
