package ru.planirovych.app.data.repository

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.AtomicFile
import androidx.work.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.*
import retrofit2.HttpException
import ru.planirovych.app.PlanirovychApplication
import ru.planirovych.app.core.network.PlanirovychApi
import ru.planirovych.app.data.model.*
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Private, non-backed-up on-device workspace and outbox, committed together. */
@Serializable
internal data class OfflineSnapshot(
    val user: CurrentUser,
    val tasks: List<Task>? = null,
    val spheres: List<Sphere>? = null,
    val habits: List<Habit>? = null,
    val notes: List<StandaloneNote>? = null,
    val groups: List<StandaloneNoteGroup>? = null,
    val pending: List<OfflineChange> = emptyList(),
    val aliases: Map<String,String> = emptyMap(),
    val issue: String? = null,
    val needsRefresh: Boolean = false,
)
@Serializable
internal data class OfflineChange(
    val kind: String, val id: String, val body: JsonObject = JsonObject(emptyMap()),
    val before: JsonObject? = null, val sent: Boolean = false,
)

data class OfflineStatus(val pending: Int = 0, val issue: String? = null, val generation: Long = 0)
internal val offlineJson = Json { ignoreUnknownKeys = true; encodeDefaults = true }
internal fun taskJson(task: Task) = offlineJson.encodeToJsonElement(Task.serializer(),task).jsonObject
internal fun noteJson(note: StandaloneNote) = offlineJson.encodeToJsonElement(StandaloneNote.serializer(),note).jsonObject
internal fun mergeOfflineFields(base: JsonObject, patch: JsonObject) = JsonObject(base + patch)
internal fun changedRemotely(before: JsonObject, remote: JsonObject, desired: JsonObject): Boolean =
    desired.keys.any { key -> (remote[key] ?: JsonNull) != (before[key] ?: JsonNull) &&
        (remote[key] ?: JsonNull) != (desired[key] ?: JsonNull) }
internal fun rewriteOfflineIds(body: JsonObject, aliases: Map<String,String>): JsonObject =
    JsonObject(body.mapValues { (key,value) ->
        if(key in setOf("parentTaskId","sphereId","groupId") && value is JsonPrimitive && value.isString)
            JsonPrimitive(aliases[value.content] ?: value.content) else value
    })
private val taskEditableKeys = setOf("title","description","sphereId","parentTaskId","taskType","location",
    "notifyBeforeMinutes","isRecurring","recurrenceText","recurrenceJson","recurrenceSummary","recurrenceUntil",
    "importance","urgency","dueDate","status")
private val noteEditableKeys = setOf("title","content","groupId")
private fun localTask(base: Task, patch: JsonObject): Task {
    val result=offlineJson.decodeFromJsonElement(Task.serializer(),mergeOfflineFields(taskJson(base),patch))
    return if("importance" in patch || "urgency" in patch)
        result.copy(priorityScore=result.importance*.6+result.urgency*.4) else result
}
private fun localNote(base: StandaloneNote, patch: JsonObject): StandaloneNote =
    offlineJson.decodeFromJsonElement(StandaloneNote.serializer(),mergeOfflineFields(noteJson(base),patch))

internal class OfflineWorkspace(private val context: Context, private val api: PlanirovychApi) {
    private val lock=Mutex()
    private val file=AtomicFile(File(context.noBackupFilesDir,"planner-offline-v1.json"))
    private var data: OfflineSnapshot? = null
    private var loaded=false
    val status=MutableStateFlow(OfflineStatus())
    fun online(): Boolean {
        val manager=context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        return manager.getNetworkCapabilities(manager.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)==true
    }
    private suspend fun <T> locked(action: suspend ()->T):T = withContext(Dispatchers.IO) {
        lock.withLock {
            if(!loaded){
                data=try { offlineJson.decodeFromString<OfflineSnapshot>(file.readFully().decodeToString()) }
                    catch(_:java.io.FileNotFoundException){null}
                loaded=true
                publish()
            }
            action()
        }
    }
    private fun publish(sync: Boolean=false) {
        status.value=OfflineStatus((data?.pending?.size?:0)+(if(data?.needsRefresh==true&&data?.pending?.isEmpty()==true)1 else 0),data?.issue,
            status.value.generation+(if(sync)1 else 0))
    }
    private fun save(value: OfflineSnapshot, sync: Boolean=false) {
        val output=file.startWrite()
        try {
            output.write(offlineJson.encodeToString(value).encodeToByteArray())
            file.finishWrite(output)
        } catch(e:Exception) {
            file.failWrite(output)
            throw e
        }
        data=value
        publish(sync)
    }
    private fun cacheOnline(value:OfflineSnapshot) {
        try{save(value)}catch(e:IOException){
            android.util.Log.w("OfflineWorkspace","Could not refresh local cache",e)
            data=value
            publish()
        }
    }
    private fun current():OfflineSnapshot = data ?: error("Сначала откройте приложение с интернетом")
    private fun queued() = data?.pending?.isNotEmpty()==true
    private fun localOnly() = !online() || queued() || data?.needsRefresh==true
    private fun ensureNoPending() {
        check(!queued()){ "Сначала синхронизируйте сохранённые изменения текущего аккаунта." }
    }
    private fun acceptUser(user:CurrentUser) {
        val old=data
        if(old==null || old.user.id!=user.id) {
            ensureNoPending()
            EconomicOfflineCache.clear(context)
            file.delete()
            data=null
            save(OfflineSnapshot(user))
        } else if(old.user!=user) cacheOnline(old.copy(user=user))
    }
    suspend fun session(allowOffline:Boolean=false,expectedOwner:String?=null):CurrentUser=locked {
        if(allowOffline && !online()) return@locked current().user
        val user=try{api.me().user}catch(e:IOException){
            if(allowOffline && data!=null)return@locked current().user
            throw e
        }
        // Never show or send a different account's cached changes.
        if(allowOffline && queued() && data?.user?.id!=user.id){
            issue("Сессия истекла. Войдите в исходный аккаунт для синхронизации.")
            return@locked current().user
        }
        check(expectedOwner==null || expectedOwner==user.id){"Аккаунт изменился. Откройте приложение заново."}
        check(allowOffline || data==null || data?.user?.id==user.id){"Аккаунт изменился. Обновите рабочую область."}
        acceptUser(user)
        user
    }
    suspend fun <T> auth(login:String?=null,action:suspend ()->T, user:(T)->CurrentUser):T=locked {
        if(queued()){
            val owner=current().user
            check(login!=null && listOfNotNull(owner.email,owner.username).any{it.equals(login,true)}){
                "Сначала синхронизируйте изменения исходного аккаунта."
            }
        }
        val result=action()
        acceptUser(user(result))
        result
    }
    suspend fun assertCanLogout()=locked { ensureNoPending() }
    suspend fun logout(action:suspend ()->Unit)=locked {
        ensureNoPending()
        action()
        EconomicOfflineCache.clear(context)
        file.delete()
        data=null; publish()
    }
    private suspend fun <T> read(cached:(OfflineSnapshot)->T?, fetch:suspend ()->T, update:(OfflineSnapshot,T)->OfflineSnapshot):T=locked {
        val old=current()
        if(localOnly())return@locked cached(old)?:error("Данные ещё не загружены. Подключитесь к интернету.")
        val fresh=try{fetch()}catch(e:IOException){return@locked cached(old)?:throw e}
        cacheOnline(update(old,fresh))
        fresh
    }
    suspend fun tasks()=read({it.tasks},{api.tasks()},{s,v->s.copy(tasks=v)})
    suspend fun spheres()=read({it.spheres},{api.spheres()},{s,v->s.copy(spheres=v)})
    suspend fun habits()=read({it.habits},{api.habits()},{s,v->s.copy(habits=v)})
    suspend fun notes()=read({it.notes},{api.notes()},{s,v->s.copy(notes=v)})
    suspend fun habitHistory(id:String):List<HabitStat> = locked {
        val cached=current().habits?.firstOrNull{it.id==id}?.stats
        if(localOnly())return@locked cached?:error("История привычки ещё не загружена")
        try{api.habitHistory(id)}catch(e:IOException){cached?:throw e}
    }
    suspend fun groups()=read({it.groups},{api.noteGroups()},{s,v->s.copy(groups=v)})
    private fun enqueue(state: OfflineSnapshot, change:OfflineChange) {
        save(state.copy(pending=state.pending+change))
        if(state.pending.isEmpty())schedule(context)
    }
    private fun newId()="local-"+UUID.randomUUID()
    private fun OfflineSnapshot.withTask(task:Task)=copy(tasks=tasks.orEmpty().filterNot{it.id==task.id}+task)
    private fun OfflineSnapshot.withNote(note:StandaloneNote)=copy(notes=notes.orEmpty().filterNot{it.id==note.id}+note)
    suspend fun createTask(body:JsonObject):Task=locked {
        val s=current()
        check(s.pending.isNotEmpty() || !s.needsRefresh){"Дождитесь обновления после синхронизации"}
        if(!localOnly()){
            val task=api.createTask(rewriteOfflineIds(body,s.aliases))
            if(s.tasks!=null)cacheOnline(s.withTask(task))
            return@locked task
        }
        check(s.tasks!=null){"Сначала загрузите задачи с сервера"}
        check(body.keys.all{it in taskEditableKeys ||
            (it in setOf("aiNotificationsEnabled","aiMonitoringEnabled") && body[it]==JsonPrimitive(false))} &&
            body["isRecurring"]!=JsonPrimitive(true)){"Для повторяющихся задач и автомониторинга нужен интернет"}
        val parent=(body["parentTaskId"] as? JsonPrimitive)?.contentOrNull
        check(parent==null || s.tasks.orEmpty().any{it.id==parent && !it.isCollaborative && !it.aiMonitoringEnabled}){
            "Для подзадачи совместной задачи или задачи с автомониторингом нужен интернет"
        }
        val id=newId()
        val task=localTask(Task(id,"",importance=3,urgency=3,priorityScore=3.0,notifyBeforeMinutes=0,createdAt=java.time.Instant.now().toString()),body)
        check(task.title.isNotBlank()){"Введите название"}
        enqueue(s.withTask(task),OfflineChange("task-create",id,body))
        task
    }
    suspend fun updateTask(id:String,body:JsonObject):Task=locked {
        val s=current()
        check(s.pending.isNotEmpty() || !s.needsRefresh){"Дождитесь обновления после синхронизации"}
        val actual=s.aliases[id]?:id
        if(!localOnly()){
            val task=api.updateTask(actual,rewriteOfflineIds(body,s.aliases))
            if(s.tasks!=null)cacheOnline(s.withTask(task))
            return@locked task
        }
        val old=s.tasks?.firstOrNull{it.id==id || it.id==actual}?:error("Задача не загружена")
        check(!old.isCollaborative&&!old.isRecurring&&!old.aiMonitoringEnabled && body.keys.all{it in taskEditableKeys||it=="collaborationScope"} &&
            body["isRecurring"]!=JsonPrimitive(true)){"Для совместных, повторяющихся задач и настроек ИИ нужен интернет"}
        val patch=JsonObject(body.filterKeys{it in taskEditableKeys})
        val task=localTask(old,patch)
        enqueue(s.withTask(task),OfflineChange("task-update",old.id,patch,taskJson(old)))
        task
    }
    suspend fun deleteTask(id:String,scope:String):Unit=locked {
        val s=current(); check(s.pending.isNotEmpty() || !s.needsRefresh){"Дождитесь обновления после синхронизации"}; val actual=s.aliases[id]?:id
        if(!localOnly()){
            api.deleteTask(actual,scope)
            if(s.tasks!=null)cacheOnline(s.copy(tasks=s.tasks.filterNot{it.id==actual||it.parentTaskId==actual}))
            return@locked
        }
        val old=s.tasks?.firstOrNull{it.id==id || it.id==actual}?:error("Задача не загружена")
        check(!old.isCollaborative && !old.isRecurring && !old.aiMonitoringEnabled && s.tasks.orEmpty().none{it.parentTaskId==old.id || it.parentTaskId==actual}){"Для удаления этой задачи нужен интернет"}
        val without=s.copy(tasks=s.tasks.orEmpty().filterNot{it.id==old.id})
        if(s.pending.any{it.kind=="task-create"&&it.id==old.id&&!it.sent}){
            save(without.copy(pending=s.pending.filterNot{it.id==old.id},issue=if(s.pending.all{it.id==old.id})null else s.issue))
        }else enqueue(without,OfflineChange("task-delete",old.id,before=taskJson(old)))
    }
    suspend fun createNote(body:JsonObject):StandaloneNote=locked {
        val s=current()
        check(s.pending.isNotEmpty() || !s.needsRefresh){"Дождитесь обновления после синхронизации"}
        if(!localOnly()){
            val note=api.createNote(body)
            if(s.notes!=null)cacheOnline(s.withNote(note))
            return@locked note
        }
        check(s.notes!=null){"Сначала загрузите заметки с сервера"}
        val id=newId();val note=localNote(StandaloneNote(id,createdAt=java.time.Instant.now().toString(),updatedAt=java.time.Instant.now().toString()),body)
        enqueue(s.withNote(note),OfflineChange("note-create",id,body))
        note
    }
    suspend fun updateNote(id:String,body:JsonObject):StandaloneNote=locked {
        val s=current();check(s.pending.isNotEmpty() || !s.needsRefresh){"Дождитесь обновления после синхронизации"};val actual=s.aliases[id]?:id
        if(!localOnly()){
            val note=api.updateNote(actual,body)
            if(s.notes!=null)cacheOnline(s.withNote(note))
            return@locked note
        }
        val old=s.notes?.firstOrNull{it.id==id || it.id==actual}?:error("Заметка не загружена")
        check(body.keys.all{it in noteEditableKeys}){"Для этого изменения нужен интернет"}
        val note=localNote(old,body)
        enqueue(s.withNote(note),OfflineChange("note-update",old.id,body,noteJson(old)))
        note
    }
    suspend fun deleteNote(id:String):Unit=locked {
        val s=current();check(s.pending.isNotEmpty() || !s.needsRefresh){"Дождитесь обновления после синхронизации"};val actual=s.aliases[id]?:id
        if(!localOnly()){
            api.deleteNote(actual)
            if(s.notes!=null)cacheOnline(s.copy(notes=s.notes.filterNot{it.id==actual}))
            return@locked
        }
        val old=s.notes?.firstOrNull{it.id==id || it.id==actual}?:error("Заметка не загружена")
        val without=s.copy(notes=s.notes.orEmpty().filterNot{it.id==old.id})
        if(s.pending.any{it.kind=="note-create"&&it.id==old.id&&!it.sent}){
            save(without.copy(pending=s.pending.filterNot{it.id==old.id},issue=if(s.pending.all{it.id==old.id})null else s.issue))
        }else enqueue(without,OfflineChange("note-delete",old.id,before=noteJson(old)))
    }
    /** Unsupported writes must not sneak past the outbox or use a provisional ID. */
    suspend fun <T> onlineWrite(action:suspend ()->T):T=locked {
        check(online()&&!queued()&&data?.needsRefresh!=true){"Это действие доступно после подключения и синхронизации"}
        action()
    }
    private fun issue(message:String) { save(current().copy(issue=message)) }
    private fun acknowledge(change:OfflineChange,serverId:String?=null) {
        val s=current()
        val aliases=if(serverId!=null)s.aliases+(change.id to serverId) else s.aliases
        // Preserve the optimistic view until the entire outbox is acknowledged.
        save(s.copy(pending=s.pending.drop(1),aliases=aliases,issue=null,needsRefresh=true))
    }
    /** WorkManager and the foreground use the same serialized repository.
     * A sent-but-unacknowledged create is NEVER retried blindly: the server may
     * have committed it before connection loss. */
    suspend fun sync():Boolean=locked {
        if(!queued() && data?.needsRefresh!=true)return@locked true
        if(!online())return@locked false
        try {
            val user=api.me().user
            if(user.id!=current().user.id){issue("Войдите в исходный аккаунт для синхронизации.");return@locked true}
            while(queued()){
                val s=current(); val op=s.pending.first()
                val id=s.aliases[op.id]?:op.id
                val body=rewriteOfflineIds(op.body,s.aliases)
                val label=((op.body["title"]?:op.before?.get("title")) as? JsonPrimitive)?.contentOrNull
                    ?.take(80)?.takeIf{it.isNotBlank()}?.let{" «$it»"}.orEmpty()
                if(op.kind.endsWith("-create")){
                    if(op.sent){issue("Создание$label могло сохраниться на сервере. Проверьте объект перед повтором.");return@locked true}
                    // Commit the attempt marker BEFORE transmitting non-idempotent POST.
                    save(s.copy(pending=listOf(op.copy(sent=true))+s.pending.drop(1)))
                    val serverId=if(op.kind=="task-create")api.createTask(body).id else api.createNote(body).id
                    acknowledge(op,serverId)
                    continue
                }
                val remoteTasks=if(op.kind.startsWith("task-"))api.tasks() else emptyList()
                val remoteTask=remoteTasks.firstOrNull{it.id==id}
                if(remoteTask!=null && (remoteTask.isCollaborative || remoteTask.isRecurring || remoteTask.aiMonitoringEnabled ||
                    (op.kind=="task-delete" && remoteTasks.any{it.parentTaskId==id}))){
                    issue("Задача$label изменилась на сервере. Локальные правки сохранены.");return@locked true
                }
                val remote=if(op.kind.startsWith("task-"))remoteTask?.let(::taskJson)
                    else api.notes().firstOrNull{it.id==id}?.let(::noteJson)
                val before=rewriteOfflineIds(op.before?:error("Нет исходной версии"),s.aliases)
                if(op.kind.endsWith("-delete")){
                    if(remote!=null){
                        val keys=if(op.kind=="task-delete")taskEditableKeys else noteEditableKeys
                        if(keys.any{(before[it]?:JsonNull)!=(remote[it]?:JsonNull)}){
                            issue("Объект$label изменён на другом устройстве. Локальное удаление сохранено.");return@locked true
                        }
                        if(op.kind=="task-delete")api.deleteTask(id,"me") else api.deleteNote(id)
                    }
                } else {
                    if(remote==null || changedRemotely(before,remote,body)){
                        issue("Объект$label изменён или удалён на другом устройстве. Локальные правки сохранены.");return@locked true
                    }
                    if(body.any{(key,value)->(remote[key]?:JsonNull)!=value}){
                        if(op.kind=="task-update")api.updateTask(id,body) else api.updateNote(id,body)
                    }
                }
                acknowledge(op)
            }
            // All writes were confirmed. Reload server-computed status, recurrence and rating.
            val s=current()
            val confirmed=api.me().user
            if(confirmed.id!=s.user.id){issue("Войдите в исходный аккаунт для синхронизации.");return@locked true}
            save(s.copy(user=confirmed,tasks=api.tasks(),notes=api.notes(),
                spheres=api.spheres(),habits=api.habits(),groups=api.noteGroups(),aliases=s.aliases.entries.toList().takeLast(3000).associate{it.key to it.value},needsRefresh=false),sync=true)
            true
        } catch(e:kotlinx.coroutines.CancellationException){throw e}
        catch(e:IOException){false}
        catch(e:HttpException){
            issue("Синхронизация остановлена (HTTP ${e.code()}). Изменения сохранены на устройстве.")
            true
        } catch(e:Exception){
            issue("Синхронизация остановлена. Изменения сохранены на устройстве.")
            true
        }
    }
    suspend fun discardPending():Unit=locked {
        val s=current()
        check(online()){"Подключитесь к интернету"}
        val user=api.me().user
        check(user.id==s.user.id){"Войдите в исходный аккаунт"}
        save(OfflineSnapshot(user,api.tasks(),api.spheres(),api.habits(),api.notes(),api.noteGroups()),sync=true)
    }
    suspend fun workspace():Workspace=locked {
        val s=current()
        fun cached()=Workspace(s.spheres?:error("Секторы ещё не загружены"),s.tasks?:error("Задачи ещё не загружены"),s.habits?:error("Привычки ещё не загружены"))
        if(localOnly())return@locked cached()
        val fresh=try{kotlinx.coroutines.coroutineScope{
            val a=async{api.spheres()};val b=async{api.tasks()};val c=async{api.habits()}
            Workspace(a.await(),b.await(),c.await())
        }}catch(e:IOException){return@locked cached()}
        cacheOnline(s.copy(spheres=fresh.spheres,tasks=fresh.tasks,habits=fresh.habits))
        fresh
    }
    companion object {
        fun schedule(context:Context){
            val request=OneTimeWorkRequestBuilder<OfflineSyncWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build()
            WorkManager.getInstance(context).enqueueUniqueWork("planner-offline-sync",ExistingWorkPolicy.APPEND_OR_REPLACE,request)
        }
    }
}
class OfflineSyncWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params) {
    override suspend fun doWork():Result =
        if((applicationContext as PlanirovychApplication).repository.syncOfflineChanges())Result.success() else Result.retry()
}
