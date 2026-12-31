package ru.planirovych.app.feature.home

import ru.planirovych.app.planik.phoneCommands
import ru.planirovych.app.planik.PhoneCommand
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.*
import kotlinx.serialization.json.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import ru.planirovych.app.data.repository.userMessage
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import android.util.Log
import ru.planirovych.app.data.model.*
import ru.planirovych.app.data.repository.WorkspaceRepository
import ru.planirovych.app.data.repository.userMessage
import ru.planirovych.app.ui.theme.ThemePreferences
import ru.planirovych.app.ui.theme.ThemeMode

data class TaskCreationChild(val title:String,val description:String,val dueDate:String?,val files:List<TaskCreationFile> = emptyList())
data class TaskCreationFile(val name:String,val mime:String,val bytes:ByteArray)


data class TaskAiChatState(
    val taskId:String?=null,
    val messages:List<TaskAiChatMessage> = emptyList(),
    val loading:Boolean=false,
    val busy:Boolean=false,
    val actionBusy:Boolean=false,
    val progressStatus:String?=null,
    val streamText:String="",
    val monitoringTriggers:List<TaskMonitoringTrigger> = emptyList(),
    val monitoringStatuses:List<TaskMonitoringStatus> = emptyList(),
    val lastActionReports:List<String> = emptyList(),
    val error:String?=null,
    val requestId:String?=null,
)

data class GeneralAiChatState(
    val projects:List<GeneralAiProject> = emptyList(),
    val selectedProjectId:String?=null,
    val selectedChatId:String=QUICK_AI_THREAD_ID,
    val loading:Boolean=false,val saving:Boolean=false,val busy:Boolean=false,
    val error:String?=null,val progressStatus:String?=null,
    val streamText:String="",
    val pendingMessage:TaskAiChatMessage?=null
){
    val project:GeneralAiProject? get()=projects.firstOrNull{it.id==selectedProjectId}
        ?:projects.firstOrNull()
    val chat:GeneralAiThread? get()=project?.chats?.firstOrNull{it.id==selectedChatId}
        ?:project?.chats?.firstOrNull()
}

data class OverduePostponeNotice(val serial: Long, val count: Int)
data class TaskCompletionNotice(val serial:Long,val title:String,val subtask:Boolean,
    val scopeLabel:String,val before:Int,val after:Int,val total:Int,val oldScore:Double=0.0,val newScore:Double=0.0)

internal fun taskCompletionNotice(previous:List<Task>,updated:List<Task>,task:Task,timeZone:String?):TaskCompletionNotice? {
    if(task.status==TaskStatus.DONE || task.taskType!=TaskType.TASK || updated.none{it.id==task.id && it.status==TaskStatus.DONE})return null
    val zone=runCatching{java.time.ZoneId.of(timeZone.orEmpty())}.getOrDefault(java.time.ZoneId.systemDefault())
    val today=java.time.LocalDate.now(zone)
    fun dueToday(t:Task):Boolean=runCatching{java.time.OffsetDateTime.parse(t.dueDate.orEmpty()).atZoneSameInstant(zone).toLocalDate()==today}.getOrDefault(false)
    val daily=dueToday(task)
    val subtask=task.parentTaskId!=null
    fun scope(t:Task)=t.taskType==TaskType.TASK && (if(daily)dueToday(t) else (t.parentTaskId!=null)==subtask)
    val old=previous.filter(::scope);val current=updated.filter(::scope)
    return TaskCompletionNotice(System.nanoTime(),task.title,subtask,
        if(daily)"За сегодня" else if(subtask)"Все подзадачи" else "Все задачи",
        old.count{it.status==TaskStatus.DONE},current.count{it.status==TaskStatus.DONE},current.size)
}

data class HomeState(val loading: Boolean = true, val user: CurrentUser? = null, val spheres: List<Sphere> = emptyList(), val tasks: List<Task> = emptyList(), val habits: List<Habit> = emptyList(), val query: String = "", val error: String? = null, val authError: String? = null, val authBusy: Boolean = false, val taskBusy: Boolean = false, val taskError: String? = null,
    val postponeNotice: OverduePostponeNotice? = null,
    val completionNotice:TaskCompletionNotice?=null, val workspaceRefreshing:Boolean=false,
    val recurrenceLoading:Boolean=false, val recurrenceError:String?=null, val habitBusy: Boolean = false,
    val habitHistoryId: String? = null,
    val habitHistory: List<HabitStat>? = null,
    val habitError: String? = null,
    val notes: List<StandaloneNote> = emptyList(), val noteGroups: List<StandaloneNoteGroup> = emptyList(), val notesLoading: Boolean = false, val notesBusy: Boolean = false, val notesError: String? = null, val attachmentTaskId: String? = null,
    val taskAttachments: List<TaskAttachment> = emptyList(),
    val taskAttachmentsBusy: Boolean = false, val taskAttachmentsError: String? = null,
    val sectorBusy:Boolean=false,val sectorError:String?=null,
    val profileBusy:Boolean=false,val profileError:String?=null,
    val offline:Boolean=false, val pendingSync:Int=0, val syncIssue:String?=null, val workspaceRevision:Long=0)
class HomeViewModel(private val repository: WorkspaceRepository, private val themes: ThemePreferences) : ViewModel() {
    private val mutable = MutableStateFlow(HomeState())
    private val wardrobeMutable=MutableStateFlow<MascotWardrobeState?>(null)
    val mascotWardrobe=wardrobeMutable.asStateFlow()
    private val wardrobeMutex=Mutex()
    fun refreshMascotWardrobe(userId:String?) {
        if(wardrobeMutable.value?.userId!=userId)wardrobeMutable.value=null
        if(userId==null)return
        viewModelScope.launch {
            wardrobeMutex.withLock {
                try {
                    val result=repository.loadMascotWardrobe()
                    if(mutable.value.user?.id==userId&&result.userId==userId)wardrobeMutable.value=result
                } catch(e:kotlinx.coroutines.CancellationException){throw e} catch(_:Exception){}
            }
        }
    }
    suspend fun equipMascotSkin(id:String,variant:String="planner") = wardrobeMutex.withLock {
        val owner=mutable.value.user?.id ?: error("Войдите в аккаунт")
        val result=repository.equipMascotSkin(id,variant)
        check(mutable.value.user?.id==owner&&result.userId==owner){"Аккаунт изменился"}
        wardrobeMutable.value=result
    }
    private val taskAiMutable=MutableStateFlow(TaskAiChatState())
    private val taskProposalAutoApplyMutable=MutableStateFlow<Boolean?>(null)
    val taskProposalAutoApply=taskProposalAutoApplyMutable.asStateFlow()
    suspend fun economicProposalDetails(id:String):JsonObject=repository.economicProposal(id)
    suspend fun economicProposalOptions():JsonObject=repository.economicProposalOptions()
    suspend fun economicProposalEdit(id:String,payload:JsonObject):JsonObject=
        repository.editEconomicProposal(id,payload)
    private val financialGestureMutable=MutableSharedFlow<String>(extraBufferCapacity=32)
    val financialGesture=financialGestureMutable.asSharedFlow()
    private val celebratedFinancialIds=LinkedHashSet<String>()
    private fun announceAppliedFinancial(proposal:JsonObject){
        if(proposal.aiString("status")!="APPLIED" || proposal.aiString("entity")!="operation" ||
            proposal.aiString("action")!="create")return
        val id=proposal.aiString("id")
        val mode=when((proposal["payload"] as? JsonObject)?.aiString("kind")){
            "INCOME"->"income"; "EXPENSE"->"expense"; else->return
        }
        if(id.isBlank()||!celebratedFinancialIds.add(id))return
        if(celebratedFinancialIds.size>500)celebratedFinancialIds.remove(celebratedFinancialIds.first())
        financialGestureMutable.tryEmit(mode)
    }
    suspend fun economicProposalAction(id:String,action:String):JsonObject{
        val result=repository.economicProposalAction(id,action)
        if(action=="approve")announceAppliedFinancial(result)
        return result
    }
    suspend fun economicAutoApply():Boolean=repository.economicPreferences()
    suspend fun setEconomicAutoApply(enabled:Boolean):Boolean=
        repository.setEconomicPreferences(enabled)
    suspend fun taskProposalDetails(id:String):JsonObject =
        repository.getTaskAiProposal(id)
    suspend fun taskChipOptions():JsonObject=repository.taskChipOptions()
    suspend fun editTaskAiProposal(id:String,index:Int,revision:String,values:JsonObject):JsonObject=
        repository.editTaskAiProposal(id,buildJsonObject{
            put("index",index);put("revision",revision);put("values",values)
        })
    suspend fun loadTaskProposalAutoApply():Boolean{
        val remote=repository.getTaskAiAutoApplyPreference()
        taskProposalAutoApplyMutable.value=remote
        return remote
    }
    suspend fun setTaskProposalAutoApply(enabled:Boolean):Boolean{
        val saved=repository.setTaskAiAutoApplyPreference(enabled)
        taskProposalAutoApplyMutable.value=saved
        return saved
    }
    private val generalAiMutable=MutableStateFlow(GeneralAiChatState())
    val generalAi=generalAiMutable.asStateFlow()
    suspend fun transcribeVoice(bytes:ByteArray,durationSeconds:Double):String =
        repository.transcribeVoice(bytes,durationSeconds)

    private val generalWriteMutex=Mutex()
    private var generalLoadedForUser:String?=null

    fun loadGeneralAi(userId:String?,force:Boolean=false){
        if(userId==null){
            generalLoadedForUser=null
            generalAiMutable.value=GeneralAiChatState()
            return
        }
        if(!force && generalLoadedForUser==userId)return
        if(generalLoadedForUser!=userId){
            // Never display one account's chat tree during another login.
            generalAiMutable.value=GeneralAiChatState(loading=true)
        }
        generalLoadedForUser=userId
        generalAiMutable.update{it.copy(loading=true,error=null)}
        viewModelScope.launch {
            try{
                var remote=repository.loadGeneralAiProjects()
                if(remote.isEmpty()){
                    // Only initialize a fresh account once; never generate a
                    // different quick-chat project on every tab switch.
                    remote=generalWriteMutex.withLock{
                        val existing=repository.loadGeneralAiProjects()
                        if(existing.isNotEmpty())existing
                        else repository.persistGeneralAiProjects(defaultGeneralAiProjects())
                    }
                }
                val quick=repository.loadQuickAiHistory()
                remote=mergeQuickAiMessages(remote,quick)
                generalAiMutable.update{current->
                    if(generalLoadedForUser!=userId)current else {
                        val projectId=current.selectedProjectId
                            ?.takeIf{id->remote.any{it.id==id}} ?:remote.firstOrNull()?.id
                        val project=remote.firstOrNull{it.id==projectId}
                        val chatId=current.selectedChatId.takeIf{id->
                            project?.chats?.any{it.id==id}==true
                        }?:project?.chats?.firstOrNull()?.id?:QUICK_AI_THREAD_ID
                        current.copy(projects=remote,selectedProjectId=projectId,
                            selectedChatId=chatId,loading=false,error=null)
                    }
                }
            }catch(error:Throwable){
                generalLoadedForUser=null
                generalAiMutable.update{it.copy(loading=false,error=error.userMessage())}
            }
        }
    }
    private fun mergeQuickAiMessages(
        projects:List<GeneralAiProject>,messages:List<JsonObject>
    ):List<GeneralAiProject>{
        if(projects.isEmpty())return projects
        val first=projects.first()
        val idx=first.chats.indexOfFirst{it.id==QUICK_AI_THREAD_ID}
        val existing=if(idx>=0)first.chats[idx] else GeneralAiThread(
            QUICK_AI_THREAD_ID,QUICK_AI_TITLE)
        val combined=first.chats.toMutableList()
        val merged=existing.copy(messages=messages.takeLast(100))
        if(idx>=0)combined[idx]=merged else combined.add(0,merged)
        return listOf(first.copy(chats=combined))+projects.drop(1)
    }
    fun chooseGeneralAiChat(projectId:String,chatId:String){
        generalAiMutable.update{current->
            if(current.projects.any{p->p.id==projectId && p.chats.any{it.id==chatId}})
                current.copy(selectedProjectId=projectId,selectedChatId=chatId,error=null)
            else current
        }
        syncGeneralAiThread(projectId,chatId)
    }
    fun refreshGeneralAi(){
        if(generalAiMutable.value.busy||generalAiMutable.value.saving)return
        val userId=mutable.value.user?.id?:return
        loadGeneralAi(userId,force=true)
    }
    fun syncGeneralAiThread(projectId:String,chatId:String){
        if(generalAiMutable.value.busy || generalAiMutable.value.saving)return
        viewModelScope.launch {
            try{
                val remote=if(chatId==QUICK_AI_THREAD_ID)
                    repository.loadQuickAiHistory()
                else repository.loadGeneralAiThread(projectId,chatId)
                generalAiMutable.update {state->
                    if(state.busy||state.saving)state else state.copy(
                        projects=state.projects.map{p->
                            if(p.id!=projectId)p else p.copy(
                                chats=p.chats.map{c->
                                    if(c.id==chatId)c.copy(messages=remote) else c
                                })
                        }
                    )
                }
            }catch(_:Throwable){/* transient network error; preserve history */}
        }
    }

    /** Each structural edit merges into the newest server state while serialized.
      * Sending a full stale Android snapshot could erase browser chat history.
      */
    private fun modifyGeneralProjects(
        operation:(List<GeneralAiProject>)->List<GeneralAiProject>,
        after:(List<GeneralAiProject>)->Unit={}
    ){
        if(generalAiMutable.value.saving||generalAiMutable.value.busy)return
        generalAiMutable.update{it.copy(saving=true,error=null)}
        viewModelScope.launch {
            try{
                val saved=generalWriteMutex.withLock {
                    val remote=repository.loadGeneralAiProjects()
                    repository.persistGeneralAiProjects(operation(remote))
                }
                generalAiMutable.update{it.copy(projects=saved,saving=false,error=null)}
                after(saved)
            }catch(e:Throwable){
                generalAiMutable.update{it.copy(saving=false,error=e.userMessage())}
            }
        }
    }
    fun createGeneralAiProject(title:String,color:String,icon:String){
        val id=java.util.UUID.randomUUID().toString()
        val chatId=java.util.UUID.randomUUID().toString()
        modifyGeneralProjects({remote->remote+GeneralAiProject(
            id,title.trim().ifBlank{"Новый проект"},color,icon,
            listOf(GeneralAiThread(chatId,"Новый чат")))
        },{saved->
            if(saved.any{it.id==id})chooseGeneralAiChat(id,chatId)
        })
    }
    fun editGeneralAiProject(id:String,title:String,color:String,icon:String){
        modifyGeneralProjects({remote->remote.map{
            if(it.id==id && !it.isTelegram && remote.firstOrNull()?.id!=id)
                it.copy(title=title.trim().ifBlank{"Проект"},color=color,icon=icon)
            else it
        }})
    }
    fun deleteGeneralAiProject(id:String){
        modifyGeneralProjects({remote->
            if(remote.firstOrNull()?.id==id ||
                id==TELEGRAM_AI_PROJECT_ID ||remote.size<=1)remote
            else remote.filterNot{it.id==id}
        },{saved->
            val project=saved.firstOrNull() ?:return@modifyGeneralProjects
            val state=generalAiMutable.value
            if(saved.none{it.id==state.selectedProjectId}){
                chooseGeneralAiChat(project.id,
                    project.chats.firstOrNull()?.id?:QUICK_AI_THREAD_ID)
            }
        })
    }
    fun createGeneralAiThread(projectId:String){
        val id=java.util.UUID.randomUUID().toString()
        modifyGeneralProjects({remote->remote.map{p->
            if(p.id!=projectId||p.isTelegram)p else p.copy(
                chats=listOf(GeneralAiThread(id,"Чат ${p.chats.size+1}"))+p.chats)
        }},{saved->
            if(saved.any{p->p.id==projectId&&p.chats.any{it.id==id}})
                chooseGeneralAiChat(projectId,id)
        })
    }
    fun renameGeneralAiThread(projectId:String,chatId:String,title:String){
        if(chatId==QUICK_AI_THREAD_ID||chatId.startsWith("telegram-ai-assistant:"))return
        modifyGeneralProjects({remote->remote.map{p->
            if(p.id!=projectId||p.isTelegram)p else p.copy(
                chats=p.chats.map{c->
                    if(c.id==chatId)c.copy(title=title.trim().ifBlank{"Новый чат"}) else c
                })
        }})
    }
    fun deleteGeneralAiThread(projectId:String,chatId:String){
        if(chatId==QUICK_AI_THREAD_ID||chatId.startsWith("telegram-ai-assistant:"))return
        modifyGeneralProjects({remote->remote.map{p->
            if(p.id!=projectId||p.isTelegram||p.chats.size<=1)p
            else p.copy(chats=p.chats.filterNot{it.id==chatId})
        }},{saved->
            val state=generalAiMutable.value
            if(state.selectedChatId==chatId && state.selectedProjectId==projectId){
                saved.firstOrNull{it.id==projectId}?.chats?.firstOrNull()?.let{
                    chooseGeneralAiChat(projectId,it.id)
                }
            }
        })
    }
    fun setGeneralAiModel(projectId:String,chatId:String,model:String){
        if(chatId==QUICK_AI_THREAD_ID){
            // Quick model in MiniApp is per-session, not persisted on the server.
            generalAiMutable.update{state->state.copy(projects=state.projects.map{p->
                if(p.id==projectId)p.copy(chats=p.chats.map{c->
                    if(c.id==chatId)c.copy(model=model) else c
                }) else p
            })}
        }else modifyGeneralProjects({remote->remote.map{p->
            if(p.id!=projectId)p else p.copy(chats=p.chats.map{c->
                if(c.id==chatId)c.copy(model=model,modelChangedAt=java.time.Instant.now().toString())
                else c
            })
        }})
    }
    fun applyGeneralAiProposal(id:String,action:String,
        selectedIndices:List<Int>?=null,onFinished:(JsonObject?)->Unit={}){
        viewModelScope.launch{
            try{
                val result=repository.updateTaskAiProposal(id,action,selectedIndices)
                onFinished(result)
                runCatching { repository.loadTasks() }.getOrNull()?.let { updated->
                    mutable.update{it.copy(tasks=updated)}
                }
                generalAiMutable.update{it.copy(error=null)}
            }catch(t:Throwable){
                generalAiMutable.update{it.copy(error=t.userMessage())}
                onFinished(null)
            }
        }
    }
    fun generalAiDocumentLink(id:String,onReady:(String)->Unit){
        viewModelScope.launch{
            try{
                val link=repository.taskAiDocumentLink(id)
                    ?:throw IllegalStateException("Ссылка на документ недоступна")
                onReady(link)
            }catch(t:Throwable){
                generalAiMutable.update{it.copy(error=t.userMessage())}
            }
        }
    }
    internal val deviceActions=MutableStateFlow<Pair<String,List<PhoneCommand>>?>(null)
    internal fun verifyDevice(owner:String,done:(Boolean)->Unit){
        viewModelScope.launch {
            val verified=runCatching{repository.establishSession().id==owner}.getOrDefault(false)
            done(verified && mutable.value.user?.id==owner)
        }
    }

    fun sendGeneralAi(
        projectId:String,chatId:String,requestId:String,question:String,
        messageContent:String,files:List<TaskAiFile>,model:String,
        onDone:()->Unit={},
        telegramRead:JsonObject?=null,includeUserMessage:Boolean=true,
        onFailed:(String)->Unit={}
    ){
        val current=generalAiMutable.value
        val project=current.projects.firstOrNull{it.id==projectId} ?:return
        val thread=project.chats.firstOrNull{it.id==chatId}?:return
        if(current.busy||current.saving)return
        val owner=mutable.value.user?.id
        val optimistic=buildJsonObject{
            put("id",requestId);put("role","user");put("content",messageContent)
            put("createdAt",java.time.Instant.now().toString())
        }
        generalAiMutable.update{state->
            state.copy(busy=true,error=null,progressStatus="analyzing_request",streamText="",
                pendingMessage=if(includeUserMessage)
                    repository.readTaskAiMessage(optimistic) else null)
        }
        viewModelScope.launch {
            try{
                val response=repository.askGeneralAi(project,
                    thread.copy(model=model),thread.messages,requestId,question,files,
                    deviceOwner=owner,telegramRead=telegramRead,onText={text->generalAiMutable.update{state->
                        if(state.busy)state.copy(streamText=text)else state
                    }}){status->
                    generalAiMutable.update{state->
                        if(state.busy)state.copy(progressStatus=status)else state
                    }
                }
                val commands=response.phoneCommands()
                if(owner!=null && mutable.value.user?.id==owner && commands.isNotEmpty())deviceActions.value=owner to commands
                val answer=response.aiString("answer")
                (response["economicProposals"] as? JsonArray).orEmpty()
                    .mapNotNull{it as? JsonObject}.forEach(::announceAppliedFinancial)
                if(chatId==QUICK_AI_THREAD_ID){
                    val remote=repository.loadQuickAiHistory()
                    generalAiMutable.update{state->state.copy(
                        projects=mergeQuickAiMessages(state.projects,remote))}
                }else{
                    val assistant=buildJsonObject{
                        put("id",java.util.UUID.randomUUID().toString())
                        put("role","assistant")
                        put("content",answer+
                            (response["actionReports"] as? JsonArray).orEmpty()
                                .mapNotNull{(it as? JsonPrimitive)?.contentOrNull}
                                .takeIf{it.isNotEmpty()}?.let{
                                    "\n\nИзменения:\n- "+it.joinToString("\n- ")
                                }.orEmpty())
                        put("createdAt",java.time.Instant.now().toString())
                        (response["billing"] as? JsonObject)?.get("creditsSpentMilli")?.let{
                            put("creditsSpentMilli",it)
                        }
                        listOf("webSearchUsed","webSources","webCitations",
                            "generatedDocument","taskProposal","economicProposals","nutritionProposals","telegramSendDraft",
                            "telegramReadDraft","mailSendDraft","telegramSuggestedReply","mailSuggestedReply","assistantSettingsProposalId").forEach{key->
                            response[key]?.let{put(key,it)}
                        }
                    }
                    val saved=generalWriteMutex.withLock {
                        val fresh=repository.loadGeneralAiProjects()
                        repository.persistGeneralAiProjects(fresh.map{p->
                            if(p.id!=projectId)p else p.copy(chats=p.chats.map{c->
                                if(c.id!=chatId)c else {
                                    val ids=c.messages.map{it.aiString("id")}.toSet()
                                    c.copy(
                                        title=if(c.title.matches(Regex("Новый чат|Чат \\d+")) &&
                                            c.messages.isEmpty())
                                            response.aiString("suggestedChatTitle")
                                                .ifBlank{c.title} else c.title,
                                        messages=c.messages+
                                            (if(includeUserMessage)listOf(optimistic,assistant)
                                                else listOf(assistant)).filterNot{
                                                it.aiString("id") in ids
                                            })
                                }
                            })
                        })
                    }
                    generalAiMutable.update{it.copy(projects=saved)}
                }
                if((response["taskDataChanged"] as? JsonPrimitive)?.booleanOrNull==true){
                    runCatching{repository.loadTasks()}.onSuccess{tasks->
                        mutable.update{it.copy(tasks=tasks)}
                    }
                }
                generalAiMutable.update{it.copy(
                    busy=false,progressStatus=null,streamText="",pendingMessage=null,error=null)}
                refreshCreditsBalance()
                onDone()
            }catch(e:Throwable){
                refreshCreditsBalance()
                // A retry must keep the same requestId; server idempotency
                // prevents duplicate tool actions / credit charges.
                generalAiMutable.update{it.copy(
                    busy=false,progressStatus=null,streamText="",pendingMessage=null,error=e.userMessage())}
                onFailed(e.userMessage())
            }
        }
    }

    // Explicitly confirmed actions share MiniApp endpoints and durable statuses.
    suspend fun telegramSendTargets()=repository.telegramSendTargets()
    suspend fun telegramQuickSend(payload:JsonObject)=repository.telegramQuickSend(payload)
    suspend fun telegramQuickSendStatus(id:String)=repository.telegramQuickSendStatus(id)
    suspend fun assistantSettingsProposal(id:String)=repository.assistantSettingsProposal(id)
    suspend fun applyAssistantSettingsProposal(id:String)=repository.applyAssistantSettingsProposal(id)
    suspend fun sendSuggestedReply(id:String,text:String,mail:Boolean)=repository.sendSuggestedReply(id,text,mail)
    suspend fun mailAccounts()=repository.mailAccounts()
    suspend fun mailRecentRecipients()=repository.mailRecentRecipients()
    suspend fun mailDraftStatus(id:String)=repository.mailDraftStatus(id)
    suspend fun mailSendDraft(id:String,payload:JsonObject)=repository.mailSendDraft(id,payload)
    suspend fun mailRewriteText(text:String,instruction:String)=
        repository.mailRewriteText(text,instruction)

    fun continueGeneralAiTelegramRead(approval:JsonObject,onFinished:(String?)->Unit) {
        val current=generalAiMutable.value
        val project=current.project
        val thread=current.chat
        if(project==null || thread==null || current.busy || current.saving) {
            onFinished("Дождитесь окончания текущего ответа ИИ")
            return
        }
        sendGeneralAi(
            project.id,thread.id,java.util.UUID.randomUUID().toString(),
            "Продолжи предыдущий запрос по разрешённой Telegram-переписке.",
            messageContent="",files=emptyList(),model=thread.model?:"gpt-6-luna",
            onDone={onFinished(null)},telegramRead=approval,
            includeUserMessage=false,onFailed={onFinished(it)}
        )
    }

    fun continueTaskAiTelegramRead(
        taskId:String,model:String,approval:JsonObject,onFinished:(String?)->Unit
    ) {
        if(taskAiMutable.value.busy || taskAiMutable.value.taskId!=taskId) {
            onFinished("Дождитесь окончания текущего ответа ИИ")
            return
        }
        sendTaskAi(taskId,java.util.UUID.randomUUID().toString(),
            "Продолжи исходный запрос с разрешённой историей Telegram.",
            model,attachments=emptyList(),userMessage="",
            telegramRead=approval,
            onSuccess={onFinished(null)},onFailed={onFinished(it)})
    }

    val taskAi=taskAiMutable.asStateFlow()
    fun openTaskAi(taskId:String){
        taskAiMutable.value=TaskAiChatState(taskId=taskId,loading=true)
        viewModelScope.launch{
            try{
                val history=repository.loadTaskAiHistory(taskId)
                taskAiMutable.update{if(it.taskId==taskId)it.copy(
                    messages=history,loading=false,error=null) else it}
                refreshTaskAiMonitoring(taskId)
            }catch(error:Throwable){
                taskAiMutable.update{if(it.taskId==taskId)it.copy(
                    loading=false,error=error.userMessage())else it}
            }
        }
    }
    fun cancelTaskAiMonitoringTrigger(taskId:String,triggerId:String,onFinished:()->Unit){
        if(taskAiMutable.value.taskId!=taskId){onFinished();return}
        viewModelScope.launch{
            try{
                repository.cancelTaskMonitoringTrigger(taskId,triggerId)
                taskAiMutable.update{
                    if(it.taskId==taskId)it.copy(
                        monitoringTriggers=it.monitoringTriggers.filter{trigger->trigger.id!=triggerId})
                    else it
                }
                refreshTaskAiMonitoring(taskId)
            }catch(error:Throwable){
                taskAiMutable.update{
                    if(it.taskId==taskId)it.copy(error=error.userMessage())else it
                }
            }finally{
                onFinished()
            }
        }
    }
    fun refreshTaskAiMonitoring(taskId:String){
        if(taskAiMutable.value.taskId!=taskId)return
        viewModelScope.launch{
            try{
                val triggers=repository.loadTaskMonitoringTriggers(taskId)
                // Do not hold the trigger display behind the independent status
                // request: status history can be slower than the quick trigger GET.
                taskAiMutable.update{
                    if(it.taskId==taskId)it.copy(monitoringTriggers=triggers)
                    else it
                }
            }catch(_:Throwable){
                // A transient failure is not evidence that a timer was cancelled.
            }
            try{
                val statuses=repository.loadTaskMonitoringStatuses(taskId)
                taskAiMutable.update{
                    if(it.taskId==taskId)it.copy(monitoringStatuses=statuses)
                    else it
                }
            }catch(_:Throwable){
                // Monitoring is optional. A permission issue must not break the chat.
            }
        }
    }
    fun closeTaskAi(){
        // Do not cancel a response already accepted by the server.
        // Its history remains shared with the site after this window closes.
        taskAiMutable.update { it.copy(taskId=null) }
    }
    fun syncTaskAiHistory(taskId:String){
        if(taskAiMutable.value.taskId!=taskId ||
            taskAiMutable.value.busy || taskAiMutable.value.loading)return
        viewModelScope.launch{
            try{
                val history=repository.loadTaskAiHistory(taskId)
                val changed = taskAiMutable.value.taskId == taskId &&
                    taskAiMutable.value.messages != history
                taskAiMutable.update{
                    if(it.taskId==taskId && !it.busy)it.copy(messages=history,error=null)
                    else it
                }
                // A background monitoring reply can arrive during 4-second chat
                // synchronization. Refresh its trigger as soon as that reply
                // appears, not on the independent 30-second status poll.
                if(changed && !taskAiMutable.value.busy)
                    refreshTaskAiMonitoring(taskId)
            }catch(_:Throwable){/* retain the last known messages on transient errors */}
        }
    }
    fun sendTaskAi(
        taskId:String,requestId:String,question:String,model:String,
        attachments:List<TaskAiFile>,
        userMessage:String=question,onSuccess:()->Unit={},
        telegramRead:JsonObject?=null,onFailed:(String)->Unit={}
    ){
        if(taskAiMutable.value.busy || taskAiMutable.value.taskId!=taskId)return
        taskAiMutable.update{it.copy(busy=true,error=null,requestId=requestId,
            progressStatus="analyzing_request",streamText="",lastActionReports=emptyList())}
        viewModelScope.launch{
            try{
                val reply=repository.sendTaskAiMessage(taskId,requestId,question,model,
                    attachments,userMessage,telegramRead=telegramRead,onProgress={status->
                        taskAiMutable.update{
                            if(it.taskId==taskId && it.requestId==requestId)
                                it.copy(progressStatus=status) else it
                        }
                    },onText={text->taskAiMutable.update{
                        if(it.taskId==taskId && it.requestId==requestId)
                            it.copy(streamText=text) else it
                    }})
                // The server writes both messages before returning; never append them
                // with /messages (which would duplicate the shared chat).
                val history=repository.loadTaskAiHistory(taskId)
                taskAiMutable.update{
                    if(it.taskId==taskId)it.copy(messages=history,busy=false,
                        requestId=null,progressStatus=null,streamText="",error=null,
                        lastActionReports=reply.actionReports)
                    else it.copy(busy=false,progressStatus=null)
                }
                refreshTaskAiMonitoring(taskId)
                if(reply.taskDataChanged){
                    runCatching{repository.loadTasks()}.onSuccess{tasks->
                        mutable.update{it.copy(tasks=tasks)}
                    }
                }
                runCatching{repository.establishSession()}.onSuccess{user->
                    mutable.update{it.copy(user=user)}
                }
                onSuccess()
            }catch(error:Throwable){
                // The response may have been saved before a network interruption.
                // Synchronize first; resubmission should reuse the same request ID.
                val history=runCatching{repository.loadTaskAiHistory(taskId)}.getOrNull()
                taskAiMutable.update{
                    if(it.taskId==taskId)it.copy(
                        messages=history?:it.messages,busy=false,
                        error=error.userMessage(),requestId=requestId,
                        progressStatus=null,streamText="")
                    else it.copy(busy=false)
                }
                onFailed(error.userMessage())
            }
        }
    }
    fun applyTaskAiProposal(taskId:String,proposalId:String,action:String,
        selectedIndices:List<Int>?=null,onFinished:(JsonObject?)->Unit={}){
        if(taskAiMutable.value.actionBusy){onFinished(null);return}
        taskAiMutable.update{it.copy(actionBusy=true,error=null)}
        viewModelScope.launch {
            try {
                val result=repository.updateTaskAiProposal(proposalId,action,selectedIndices)
                onFinished(result)
                val tasks=repository.loadTasks()
                val history=repository.loadTaskAiHistory(taskId)
                mutable.update{it.copy(tasks=tasks)}
                taskAiMutable.update{if(it.taskId==taskId)it.copy(
                    actionBusy=false,messages=history,error=null)
                    else it.copy(actionBusy=false)}
            }catch(e:Throwable){
                taskAiMutable.update{it.copy(actionBusy=false,error=e.userMessage())}
                onFinished(null)
            }
        }
    }
    fun getTaskAiDocumentLink(id:String,onReady:(String)->Unit){
        viewModelScope.launch {
            try{
                val url=repository.taskAiDocumentLink(id)
                    ?: throw IllegalStateException("Ссылка для скачивания недоступна")
                onReady(url)
            }catch(e:Throwable){
                taskAiMutable.update{it.copy(error=e.userMessage())}
            }
        }
    }
    fun clearTaskAiError(){
        taskAiMutable.update{it.copy(error=null)}
    }

    val state = mutable.asStateFlow()
    val themeMode = themes.mode.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ThemeMode.SYSTEM)
    init {
        refresh()
        viewModelScope.launch {
            var wasOnline=repository.isOnline()
            var lastGeneration=repository.offlineStatus.value.generation
            var scheduled=false
            while(true){
                val connected=repository.isOnline()
                val status=repository.offlineStatus.value
                mutable.update{it.copy(offline=!connected,pendingSync=status.pending,syncIssue=status.issue)}
                val active=mutable.value.user
                if(active!=null && !mutable.value.loading && !mutable.value.taskBusy && !mutable.value.notesBusy && !mutable.value.habitBusy && connected &&
                    ((!wasOnline && status.pending==0) || status.generation!=lastGeneration)){
                    refreshWorkspaceInPlace().join()
                    loadNotes().join()
                    lastGeneration=status.generation
                }
                if(active!=null && connected && status.pending>0 && status.issue==null && !scheduled){
                    // WorkManager handles background persistence; foreground also schedules
                    // a reconnect attempt, including after process death.
                    repository.scheduleOfflineSync();scheduled=true
                }
                if(!connected || status.pending==0)scheduled=false
                wasOnline=connected
                delay(2000)
            }
        }
    }
    fun retryOfflineSync() {
        repository.scheduleOfflineSync()
    }
    fun discardOfflineChanges()=viewModelScope.launch {
        try{repository.discardOfflineChanges()}
        catch(e:kotlinx.coroutines.CancellationException){throw e}
        catch(e:Exception){mutable.update{it.copy(taskError=e.userMessage())}}
    }
    // AI credit UI runs only while its dialog is visible. Purchases are always
    // initiated through the existing YooKassa backend, never via local balance.
    fun loadCreditCatalog(onResult:(AiCreditCatalog)->Unit,onError:(String)->Unit){
        viewModelScope.launch{
            runCatching{repository.creditCatalog()}.onSuccess(onResult)
                .onFailure{onError(it.userMessage())}
        }
    }
    fun loadCreditStatistics(onResult:(AiCreditUsage)->Unit,onError:(String)->Unit){
        viewModelScope.launch{
            runCatching{repository.creditStatistics()}.onSuccess(onResult)
                .onFailure{onError(it.userMessage())}
        }
    }
    fun beginCreditPurchase(packKey:String,requestId:String,receiptEmail:String?,
        onResult:(AiCreditPurchaseStart)->Unit,onError:(String)->Unit){
        viewModelScope.launch{
            runCatching{repository.purchaseCredits(packKey,requestId,receiptEmail)}
                .onSuccess(onResult).onFailure{onError(it.userMessage())}
        }
    }
    fun checkCreditPurchase(id:String,onResult:(AiCreditPurchase)->Unit,
        onError:(String)->Unit){
        viewModelScope.launch{
            runCatching{repository.purchaseStatus(id)}
                .onSuccess(onResult).onFailure{onError(it.userMessage())}
        }
    }
    private val creditRefreshMutex=Mutex()
    suspend fun awaitWorkspaceChange(cursor:String)=repository.awaitWorkspaceChange(cursor)
    suspend fun refreshWorkspaceMetrics(owner:String){
        if(state.value.user?.id!=owner)return
        refreshCreditsBalanceNow()
        mutable.update { if(it.user?.id==owner)it.copy(workspaceRevision=it.workspaceRevision+1) else it }
    }

    suspend fun refreshCreditsBalanceNow(){
        val owner=mutable.value.user?.id?:return
        creditRefreshMutex.withLock {
            if(mutable.value.user?.id!=owner)return@withLock
            try {
                val profile=repository.establishSession()
                mutable.update { current ->
                    if(current.user?.id!=owner)current
                    else if(profile.id!=owner){
                        Log.e("PlanikWorkspace", "Account changed during credit refresh; preserving current workspace")
                        current.copy(taskError="Аккаунт на сервере отличается от открытого в Android. Данные задач сохранены; войдите в исходный аккаунт.")
                    }else current.copy(user=profile)
                }
            }catch(e:kotlinx.coroutines.CancellationException){throw e}
            catch(e:Exception){Log.w("PlanikWorkspace","Credit balance refresh failed",e)}
        }
    }
    fun refreshCreditsBalance(){
        viewModelScope.launch{refreshCreditsBalanceNow()}
    }
    fun updateProfile(name:String,username:String,email:String,password:String,
                      onSaved:()->Unit={}) {
        if(username.trim().length<3 || email.isBlank()) {
            mutable.update { it.copy(profileError="Проверьте логин и электронную почту") }
            return
        }
        viewModelScope.launch {
            mutable.update { it.copy(profileBusy=true,profileError=null) }
            try {
                val updated=repository.updateProfile(name,username,email,password)
                mutable.update { it.copy(user=updated,profileBusy=false,profileError=null) }
                onSaved()
            } catch(e:Throwable) {
                mutable.update { it.copy(profileBusy=false,profileError=e.userMessage()) }
            }
        }
    }
    fun saveSphere(id:String?,name:String,color:String,icon:String,prompt:String,onSaved:()->Unit={}) {
        if(name.isBlank()) {
            mutable.update { it.copy(sectorError="Введите название сектора") }
            return
        }
        viewModelScope.launch {
            mutable.update { it.copy(sectorBusy=true,sectorError=null) }
            try {
                repository.saveSphere(id,name,color,icon,prompt)
                val fresh=repository.loadSpheres()
                mutable.update { it.copy(spheres=fresh,sectorBusy=false,sectorError=null) }
                onSaved()
            } catch(e:Throwable) {
                mutable.update { it.copy(sectorBusy=false,sectorError=e.userMessage()) }
            }
        }
    }
    fun deleteSphere(id:String,onDeleted:()->Unit={}) {
        viewModelScope.launch {
            mutable.update { it.copy(sectorBusy=true,sectorError=null) }
            try {
                repository.removeSphere(id)
                val fresh=repository.loadSpheres()
                mutable.update { it.copy(spheres=fresh,sectorBusy=false,sectorError=null) }
                onDeleted()
            } catch(e:Throwable) {
                mutable.update { it.copy(sectorBusy=false,sectorError=e.userMessage()) }
            }
        }
    }
    fun refresh() = viewModelScope.launch {
        mutable.value = HomeState(loading = true)
        runCatching { repository.workspaceSession() to repository.loadWorkspace() }
            .onSuccess { (user, workspace) ->
                Log.i("PlanikWorkspace", "Initial workspace loaded taskCount=${workspace.tasks.size}")
                mutable.value = HomeState(false, user, workspace.spheres, workspace.tasks, workspace.habits, offline=!repository.isOnline())
                loadNotes()
            }
            .onFailure { mutable.value = HomeState(loading=false, error=it.userMessage()) }
    }

    /** The Planik WebView is an independent Activity. On return, refresh the
     * native workspace without wiping its already loaded tasks or UI filters.
     * One transient empty response must not masquerade as deleted tasks. */
    fun reconcileAfterPlanik() = viewModelScope.launch {
        val previous = mutable.value
        if (previous.loading) return@launch
        try {
            val user = repository.establishSession()
            val previousUserId = previous.user?.id
            if (previousUserId != null && previousUserId != user.id) {
                Log.e("PlanikWorkspace", "Account changed while Realtime was open; preserving prior workspace and requiring authentication")
                mutable.update { current ->
                    if (current.user?.id == previousUserId)
                        current.copy(taskError="Сессия Android изменилась после Планика. Исходные задачи сохранены на экране. Проверьте авторизацию перед действиями.")
                    else current
                }
                return@launch
            }
            val first = repository.loadWorkspace()
            val updated = if (previous.tasks.isNotEmpty() && first.tasks.isEmpty()) {
                Log.w("PlanikWorkspace", "Suspicious empty task response after Realtime; retrying")
                delay(400)
                repository.loadWorkspace()
            } else first
            if (previous.tasks.isNotEmpty() && updated.tasks.isEmpty()) {
                Log.e("PlanikWorkspace", "Two empty responses; retaining last known tasks for the same account")
                mutable.update { it.copy(
                    taskError="Список задач временно не подтвердился. Сохранён последний загруженный список."
                ) }
                return@launch
            }
            Log.i("PlanikWorkspace", "Workspace reconciled after Realtime: old=${previous.tasks.size} new=${updated.tasks.size}")
            mutable.update { current ->
                if (current.user?.id != user.id) current
                else current.copy(user=user, tasks=updated.tasks, spheres=updated.spheres,
                    habits=updated.habits, taskError=null)
            }
        } catch (error: Throwable) {
            Log.e("PlanikWorkspace", "Post-Realtime workspace refresh failed", error)
            mutable.update { it.copy(taskError="Не удалось обновить задачи после Планика: "+error.userMessage()) }
        }
    }
    /** Preserve the open focus sheet while reflecting collaboration and comment changes. */
    suspend fun reloadSharedTasks() {
        val tasks = repository.loadTasks()
        mutable.update { it.copy(tasks = tasks) }
    }
    suspend fun updateSharedTaskColor(taskId: String, color: String) {
        repository.updateTaskCollaborationColor(taskId, color)
        reloadSharedTasks()
    }
    suspend fun removeSharedTaskMember(taskId: String, userId: String) {
        repository.removeTaskCollaborator(taskId, userId)
        reloadSharedTasks()
    }
    suspend fun disableSharedTask(taskId: String) {
        repository.disableTaskCollaboration(taskId)
        reloadSharedTasks()
    }
    suspend fun loadSharedSubtaskComments(subtaskId: String): List<TaskComment> =
        repository.loadTaskComments(subtaskId)
    suspend fun postSharedSubtaskComment(subtaskId: String, content: String, parentId: String?): TaskComment {
        val result=repository.createTaskComment(subtaskId, content, parentId)
        reloadSharedTasks()
        return result
    }
    suspend fun readSharedSubtaskComments(subtaskId: String, lastCommentId: String?) {
        repository.markTaskCommentsRead(subtaskId, lastCommentId)
        reloadSharedTasks()
    }
    fun clearTaskError() { mutable.update { it.copy(taskError = null) } }

    private fun mutateTask(action: suspend () -> Unit, done: () -> Unit = {}) {
        if (mutable.value.taskBusy) return
        viewModelScope.launch {
            mutable.update { it.copy(taskBusy = true, taskError = null) }
            try {
                action()
                val updated = repository.loadTasks()
                val profile = runCatching { repository.establishSession() }.getOrNull()
                mutable.update { it.copy(tasks = updated, user = profile ?: it.user, taskBusy = false) }
                done()
            } catch (error: Throwable) {
                mutable.update { it.copy(taskBusy = false, taskError = error.userMessage()) }
            }
        }
    }

    fun saveTask(id: String, changes: JsonObject, done: () -> Unit) =
        mutateTask({ repository.updateTask(id, changes) }, done)

    fun createSubtask(parentId: String, title: String, description: String, dueDate: String?, done: () -> Unit) {
        val parent = mutable.value.tasks.find { it.id == parentId && it.parentTaskId == null }
            ?: run {
                mutable.update { it.copy(taskError = "Основная задача не найдена") }
                return
            }
        createChildWithFiles(parent,title,description,dueDate,emptyList(),done)
    }

    fun createChildWithFiles(parent:Task,title:String,description:String,dueDate:String?,files:List<TaskCreationFile>,done:()->Unit){
        if(mutable.value.taskBusy)return
        if(files.isNotEmpty() && (!repository.isOnline() || repository.offlineStatus.value.pending>0)){
            mutable.update{it.copy(taskError="Для создания подзадачи с файлами подключитесь к интернету и дождитесь синхронизации.")}
            return
        }
        val account=mutable.value.user?.id
        viewModelScope.launch {
            mutable.update{it.copy(taskBusy=true,taskError=null)}
            val child=try{repository.createSubtask(parent,title,description,dueDate)}
            catch(e:kotlinx.coroutines.CancellationException){throw e}
            catch(e:Exception){
                mutable.update{it.copy(taskBusy=false,taskError=e.userMessage())}
                return@launch
            }
            if(mutable.value.user?.id!=account)return@launch
            mutable.update{it.copy(tasks=it.tasks.filterNot{t->t.id==child.id}+child,taskBusy=false)}
            done()
            for(file in files){
                if(mutable.value.user?.id!=account)return@launch
                try{repository.addTaskAttachment(child.id,file.name,file.mime,file.bytes)}
                catch(e:kotlinx.coroutines.CancellationException){throw e}
                catch(e:Exception){mutable.update{it.copy(taskError="Подзадача создана. Не удалось загрузить "+file.name+": "+e.userMessage())}}
            }
        }
    }

    fun changeStatus(id: String, status: TaskStatus, done: () -> Unit = {}) {
        val previous=mutable.value
        val task=previous.tasks.firstOrNull{it.id==id}
        mutateTask({ repository.updateStatus(id, status) }) {
            if(status==TaskStatus.DONE && task!=null) mutable.update{current->
                val notice=taskCompletionNotice(previous.tasks,current.tasks,task,previous.user?.timeZone)
                if(notice==null)current else current.copy(completionNotice=notice.copy(oldScore=previous.user?.efficiencyScore?:0.0,newScore=current.user?.efficiencyScore?:0.0))
            }
            done()
        }
    }
    fun dismissCompletionNotice(serial:Long) { mutable.update{if(it.completionNotice?.serial==serial)it.copy(completionNotice=null) else it} }
    fun refreshWorkspaceInPlace()=viewModelScope.launch {
        val previous=mutable.value
        if(previous.loading || previous.workspaceRefreshing || previous.taskBusy || previous.habitBusy || previous.user==null)return@launch
        val account=previous.user.id
        mutable.update{it.copy(workspaceRefreshing=true)}
        try {
            val user=repository.workspaceSession(account)
            if(user.id!=account)return@launch
            val workspace=repository.loadWorkspace()
            mutable.update{current->if(current.user?.id!=account || current.taskBusy || current.habitBusy || current.tasks!=previous.tasks || current.habits!=previous.habits || current.spheres!=previous.spheres)current else current.copy(
                user=user,tasks=workspace.tasks,spheres=workspace.spheres,habits=workspace.habits,taskError=null)}
        }catch(e:kotlinx.coroutines.CancellationException){throw e}
        catch(e:Exception){mutable.update{if(it.user?.id==account)it.copy(taskError=e.userMessage())else it}}
        finally{mutable.update{if(it.user?.id==account)it.copy(workspaceRefreshing=false)else it}}
    }
    suspend fun syncNotificationHabits() {
        val account=mutable.value.user?.id ?: return
        if(mutable.value.habitBusy)return
        try {
            if(repository.establishSession().id!=account)return
            val habits=repository.loadHabits()
            mutable.update{if(it.user?.id==account&&!it.habitBusy)it.copy(habits=habits)else it}
        }catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){}
    }

    fun deleteTask(id: String, done: () -> Unit) =
        mutateTask({ repository.deleteTask(id) }, done)
    // Mini App parity: a collaborative root owner may act on just their copy or everyone.
    fun changeSharedTaskStatus(id: String, status: TaskStatus, scope: String, done: () -> Unit) {
        val previous=mutable.value
        val task=previous.tasks.firstOrNull{it.id==id}
        mutateTask({ repository.updateStatus(id, status, scope) }) {
            if(status==TaskStatus.DONE && task!=null) mutable.update{current->
                val notice=taskCompletionNotice(previous.tasks,current.tasks,task,previous.user?.timeZone)
                if(notice==null)current else current.copy(completionNotice=notice.copy(oldScore=previous.user?.efficiencyScore?:0.0,newScore=current.user?.efficiencyScore?:0.0))
            }
            done()
        }
    }
    fun deleteSharedTask(id: String, scope: String, done: () -> Unit) =
        mutateTask({ repository.deleteTask(id, scope) }, done)



    fun postponeOverdue(id:String?=null,minutes:Int?=null) {
        if (mutable.value.taskBusy) return
        viewModelScope.launch {
            mutable.update { it.copy(taskBusy = true, taskError = null) }
            try {
                val count = repository.postponeOverdue(mutable.value.tasks.filter{id==null || it.id==id},mutable.value.user?.timeZone,minutes,id!=null && minutes==null)
                val tasks = repository.loadTasks()
                mutable.update { it.copy(
                    tasks = tasks, taskBusy = false,
                    postponeNotice = if (count > 0) OverduePostponeNotice(System.nanoTime(), count) else null
                ) }
            } catch (error: Throwable) {
                mutable.update { it.copy(taskBusy = false, taskError = error.userMessage()) }
            }
        }
    }
    fun dismissPostponeNotice(serial: Long) {
        mutable.update { current ->
            if (current.postponeNotice?.serial == serial) current.copy(postponeNotice = null) else current
        }
    }

    fun completeHabit(id: String) = viewModelScope.launch {
        if (mutable.value.habitBusy) return@launch
        mutable.update { it.copy(habitBusy = true, taskError = null) }
        try {
            repository.completeHabit(id)
            val habits = repository.loadHabits()
            mutable.update { it.copy(habits = habits, habitBusy = false) }
        } catch (error: Throwable) {
            mutable.update { it.copy(habitBusy = false, taskError = error.userMessage()) }
        }
    }
    fun createHabit(payload: JsonObject, done: () -> Unit) = viewModelScope.launch {
        if (mutable.value.habitBusy) return@launch
        mutable.update { it.copy(habitBusy = true, habitError = null) }
        try {
            repository.createHabit(payload)
            val habits=repository.loadHabits()
            mutable.update { it.copy(habits=habits,habitBusy=false) }
            done()
        } catch(error:Throwable) {
            mutable.update { it.copy(habitBusy=false,habitError=error.userMessage()) }
        }
    }
    fun parseCreationRecurrence(text:String,onParsed:(RecurrenceParseResponse)->Unit) {
        if(mutable.value.recurrenceLoading || text.isBlank())return
        viewModelScope.launch {
            mutable.update{it.copy(recurrenceLoading=true,recurrenceError=null)}
            try {
                val parsed=repository.parseTaskRecurrence(text.trim())
                mutable.update{it.copy(recurrenceLoading=false)}
                onParsed(parsed)
            }catch(cause:Throwable){
                mutable.update{it.copy(recurrenceLoading=false,recurrenceError=cause.userMessage())}
            }
        }
    }
    fun clearRecurrenceError() {
        mutable.update{it.copy(recurrenceError=null)}
    }
    fun createDetailedTask(payload:JsonObject,
        subtasks:List<TaskCreationChild>,attachments:List<TaskCreationFile>,done:()->Unit){
        if(mutable.value.taskBusy)return
        if((attachments.isNotEmpty() || subtasks.any{it.files.isNotEmpty()}) &&
            (!repository.isOnline() || repository.offlineStatus.value.pending>0)){
            mutable.update{it.copy(taskError="Для создания задачи с файлами подключитесь к интернету и дождитесь синхронизации.")}
            return
        }
        viewModelScope.launch {
            mutable.update{it.copy(taskBusy=true,taskError=null)}
            var parent:Task?=null
            try {
                val created=repository.createTopLevelTask(payload)
                parent=created
                for(child in subtasks) {
                    val subtask=repository.createDraftSubtask(created,child.title,child.description,child.dueDate)
                    for(file in child.files)repository.addTaskAttachment(subtask.id,file.name,file.mime,file.bytes)
                }
                for(file in attachments){
                    repository.addTaskAttachment(created.id,file.name,file.mime,file.bytes)
                }
                val updated=repository.loadTasks()
                mutable.update{it.copy(taskBusy=false,tasks=updated,taskError=null)}
                done()
            }catch(cause:Throwable){
                val created=parent
                if(created==null){
                    mutable.update{it.copy(taskBusy=false,taskError=cause.userMessage())}
                } else {
                    // Do not let retry create duplicate parent records after a partial failure.
                    val updated=runCatching{repository.loadTasks()}.getOrNull()
                    mutable.update{it.copy(taskBusy=false,
                        tasks=updated?:it.tasks,
                        taskError="Объект создан, но часть подзадач или вложений не удалось добавить: "+
                            cause.userMessage())}
                    done()
                }
            }
        }
    }
    fun createTopLevelTask(payload: JsonObject, done: () -> Unit) =
        mutateTask({repository.createTopLevelTask(payload);Unit},done)
    fun createHabit(name: String) = viewModelScope.launch {
        if (mutable.value.habitBusy || name.isBlank()) return@launch
        mutable.update { it.copy(habitBusy = true, taskError = null) }
        try {
            repository.createHabit(name)
            val habits = repository.loadHabits()
            mutable.update { it.copy(habits = habits, habitBusy = false) }
        } catch (error: Throwable) {
            mutable.update { it.copy(habitBusy = false, taskError = error.userMessage()) }
        }
    }

    fun loadHabitHistory(id: String) = viewModelScope.launch {
        mutable.update { it.copy(habitHistoryId=id,habitHistory=null,habitError=null) }
        try {
            val history=repository.loadHabitHistory(id)
            mutable.update { if(it.habitHistoryId==id)it.copy(habitHistory=history) else it }
        } catch (error:Throwable) {
            mutable.update { if(it.habitHistoryId==id)it.copy(habitError=error.userMessage()) else it }
        }
    }
    fun clearHabitError() { mutable.update { it.copy(habitError=null) } }
    private fun mutateHabit(id:String,change:suspend ()->Habit,done:()->Unit={}) {
        if(mutable.value.habitBusy)return
        viewModelScope.launch {
            mutable.update { it.copy(habitBusy=true,habitError=null) }
            try {
                val habit=change()
                val history=repository.loadHabitHistory(id)
                mutable.update { state ->
                    state.copy(habitBusy=false,
                        habits=state.habits.map { if(it.id==id)habit else it },
                        habitHistory=if(state.habitHistoryId==id)history else state.habitHistory)
                }
                done()
            } catch(error:Throwable) {
                mutable.update { it.copy(habitBusy=false,habitError=error.userMessage()) }
            }
        }
    }
    fun recordHabitDay(id:String,dateKey:String,amount:Int=1) =
        mutateHabit(id,{repository.recordHabit(id,dateKey,amount)})
    fun uncompleteHabitDay(id:String,dateKey:String,amount:Int) =
        mutateHabit(id,{repository.undoHabit(id,dateKey,amount)})
    fun editHabit(id:String,changes:JsonObject,done:()->Unit={}) =
        mutateHabit(id,{repository.editHabit(id,changes)},done)
    fun removeHabit(id:String,finish:Boolean,done:()->Unit) {
        if(mutable.value.habitBusy)return
        viewModelScope.launch {
            mutable.update{it.copy(habitBusy=true,habitError=null)}
            try {
                if(finish)repository.finishHabit(id) else repository.deleteHabit(id)
                val refreshed=repository.loadHabits()
                mutable.update { it.copy(habits=refreshed,habitBusy=false,
                    habitHistory=if(it.habitHistoryId==id)null else it.habitHistory) }
                done()
            } catch(error:Throwable) {
                mutable.update { it.copy(habitBusy=false,habitError=error.userMessage()) }
            }
        }
    }

    fun loadNotes() = viewModelScope.launch {
        mutable.update { it.copy(notesLoading = true, notesError = null) }
        try {
            val (notes,groups)=coroutineScope {
                val noteRequest=async{repository.loadNotes()}
                val groupRequest=async{repository.loadNoteGroups()}
                noteRequest.await() to groupRequest.await()
            }
            mutable.update { it.copy(notes = notes,noteGroups=groups, notesLoading = false) }
        } catch (error: Throwable) {
            mutable.update { it.copy(notesLoading = false, notesError = error.userMessage()) }
        }
    }
    fun createNote(title:String,content:String,done:()->Unit) =
        createNote(title,content,null,done)
    fun createNote(title: String, content: String, groupId: String?, done: () -> Unit) = viewModelScope.launch {
        if (mutable.value.notesBusy) return@launch
        mutable.update { it.copy(notesBusy = true, notesError = null) }
        try {
            repository.createNote(title, content,groupId)
            val notes = repository.loadNotes()
            mutable.update { it.copy(notes = notes, notesBusy = false) }
            done()
        } catch (error: Throwable) {
            mutable.update { it.copy(notesBusy = false, notesError = error.userMessage()) }
        }
    }
    fun saveNote(id:String,title:String,content:String,done:()->Unit) =
        saveNote(id,title,content,null,done)
    fun saveNote(id: String, title: String, content: String, groupId:String?, done: () -> Unit) = viewModelScope.launch {
        if (mutable.value.notesBusy) return@launch
        mutable.update { it.copy(notesBusy = true, notesError = null) }
        try {
            repository.saveNote(id, title, content,groupId)
            val notes = repository.loadNotes()
            mutable.update { it.copy(notes = notes, notesBusy = false) }
            done()
        } catch (error: Throwable) {
            mutable.update { it.copy(notesBusy = false, notesError = error.userMessage()) }
        }
    }
    fun assignNoteGroup(id:String,groupId:String?,done:()->Unit={})=viewModelScope.launch {
        if(mutable.value.notesBusy)return@launch
        mutable.update{it.copy(notesBusy=true,notesError=null)}
        try {
            val note=repository.assignNoteGroup(id,groupId)
            mutable.update{state->state.copy(notes=state.notes.map{
                if(it.id==id)note else it},notesBusy=false)}
            done()
        } catch(error:Throwable){
            mutable.update{it.copy(notesBusy=false,notesError=error.userMessage())}
        }
    }
    fun saveNoteGroup(id:String?,name:String,color:String,done:()->Unit={})=viewModelScope.launch {
        if(mutable.value.notesBusy||name.isBlank())return@launch
        mutable.update{it.copy(notesBusy=true,notesError=null)}
        try {
            if(id==null)repository.createNoteGroup(name.trim(),color)
            else repository.updateNoteGroup(id,name.trim(),color)
            val groups=repository.loadNoteGroups()
            mutable.update{it.copy(noteGroups=groups,notesBusy=false)}
            done()
        }catch(error:Throwable){
            mutable.update{it.copy(notesBusy=false,notesError=error.userMessage())}
        }
    }
    fun deleteNoteGroup(id:String,done:()->Unit={})=viewModelScope.launch {
        if(mutable.value.notesBusy)return@launch
        mutable.update{it.copy(notesBusy=true,notesError=null)}
        try {
            repository.deleteNoteGroup(id)
            val groups=repository.loadNoteGroups()
            val notes=repository.loadNotes()
            mutable.update{it.copy(noteGroups=groups,notes=notes,notesBusy=false)}
            done()
        }catch(error:Throwable){
            mutable.update{it.copy(notesBusy=false,notesError=error.userMessage())}
        }
    }
    fun deleteNote(id: String, done: () -> Unit) = viewModelScope.launch {
        if (mutable.value.notesBusy) return@launch
        mutable.update { it.copy(notesBusy = true, notesError = null) }
        try {
            repository.deleteNote(id)
            val notes = repository.loadNotes()
            mutable.update { it.copy(notes = notes, notesBusy = false) }
            done()
        } catch (error: Throwable) {
            mutable.update { it.copy(notesBusy = false, notesError = error.userMessage()) }
        }
    }


    fun loadTaskAttachments(taskId: String) = viewModelScope.launch {
        mutable.update { it.copy(attachmentTaskId = taskId,
            taskAttachments = emptyList(), taskAttachmentsBusy = false, taskAttachmentsError = null) }
        try {
            val files = repository.loadTaskAttachments(taskId)
            mutable.update { if (it.attachmentTaskId == taskId)
                it.copy(taskAttachments = files) else it }
        } catch (cause: Throwable) {
            mutable.update { if (it.attachmentTaskId == taskId)
                it.copy(taskAttachmentsError = cause.userMessage()) else it }
        }
    }
    fun uploadTaskAttachment(taskId: String, name: String, mimeType: String, bytes: ByteArray) {
        if (mutable.value.taskAttachmentsBusy || mutable.value.attachmentTaskId != taskId) return
        viewModelScope.launch {
            mutable.update { it.copy(taskAttachmentsBusy = true, taskAttachmentsError = null) }
            try {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    repository.addTaskAttachment(taskId, name, mimeType, bytes)
                }
                val files = repository.loadTaskAttachments(taskId)
                mutable.update { if(it.attachmentTaskId == taskId)
                    it.copy(taskAttachments = files, taskAttachmentsBusy = false) else it }
            } catch (cause: Throwable) {
                mutable.update { if(it.attachmentTaskId == taskId)
                    it.copy(taskAttachmentsBusy = false, taskAttachmentsError = cause.userMessage()) else it }
            }
        }
    }
    fun removeTaskAttachment(taskId: String, attachmentId: String) {
        if (mutable.value.taskAttachmentsBusy || mutable.value.attachmentTaskId != taskId) return
        viewModelScope.launch {
            mutable.update { it.copy(taskAttachmentsBusy = true, taskAttachmentsError = null) }
            try {
                repository.removeTaskAttachment(taskId, attachmentId)
                val files = repository.loadTaskAttachments(taskId)
                mutable.update { if(it.attachmentTaskId == taskId)
                    it.copy(taskAttachments = files, taskAttachmentsBusy = false) else it }
            } catch (cause: Throwable) {
                mutable.update { if(it.attachmentTaskId == taskId)
                    it.copy(taskAttachmentsBusy = false, taskAttachmentsError = cause.userMessage()) else it }
            }
        }
    }
    fun openTaskAttachmentLink(taskId: String, attachmentId: String, open: (String) -> Unit) =
        viewModelScope.launch {
            try { open(repository.taskAttachmentLink(taskId, attachmentId)) }
            catch (cause: Throwable) {
                mutable.update { if (it.attachmentTaskId == taskId)
                    it.copy(taskAttachmentsError = cause.userMessage()) else it }
            }
        }

    fun search(value: String) { mutable.update { it.copy(query=value) } }
    fun setThemeMode(value: ThemeMode) { viewModelScope.launch { themes.setMode(value) } }
    fun clearAuthError() { mutable.update { it.copy(authError=null) } }
    fun login(login: String, password: String, done: () -> Unit) = authAction(done) { repository.login(login.trim(), password) }
    fun register(login: String, password: String, email: String, name: String, consent: Boolean, done: () -> Unit) = authAction(done) { repository.register(login.trim(), password, email.trim(), name.trim(), consent) }
    private fun authAction(done: () -> Unit, action: suspend () -> CurrentUser) = viewModelScope.launch {
        mutable.update { it.copy(authBusy=true, authError=null) }
        runCatching { action() to repository.loadWorkspace() }.onSuccess { (user, workspace) -> mutable.value=HomeState(false,user,workspace.spheres,workspace.tasks,workspace.habits); loadNotes(); done() }.onFailure { error -> mutable.update { it.copy(authBusy=false,authError=error.userMessage()) } }
    }
    fun logout(done: () -> Unit) = viewModelScope.launch {
        val previous=mutable.value
        mutable.update{it.copy(authBusy=true,authError=null)}
        runCatching { repository.logout() }.onFailure { error->
            mutable.value=previous.copy(authError=error.userMessage(),taskError=error.userMessage())
            return@launch
        }
        mutable.value=HomeState(loading=true)
        runCatching { repository.establishSession() to repository.loadWorkspace() }.onSuccess { (user,w) -> mutable.value=HomeState(false,user,w.spheres,w.tasks,w.habits); loadNotes(); done() }.onFailure { mutable.value=HomeState(false,error=it.userMessage()) }
    }
    class Factory(private val repo: WorkspaceRepository, private val themes: ThemePreferences): ViewModelProvider.Factory { override fun <T: ViewModel> create(modelClass: Class<T>): T { @Suppress("UNCHECKED_CAST") return HomeViewModel(repo,themes) as T } }
}
