package ru.planirovych.app.data.repository

import ru.planirovych.app.planik.PhoneActions
import ru.planirovych.app.planik.PhoneGroup
import ru.planirovych.app.planik.NoticeArchive
import ru.planirovych.app.planik.NoticeOptions
import kotlinx.coroutines.async
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import retrofit2.HttpException
import android.content.Context
import ru.planirovych.app.notifications.AndroidNotificationDelivery
import ru.planirovych.app.core.network.PlanirovychApi
import ru.planirovych.app.data.model.*

class WorkspaceRepository(private val api: PlanirovychApi,private val context:Context) {
    private val offline=OfflineWorkspace(context,api)
    val offlineStatus=offline.status
    fun isOnline()=offline.online()
    fun scheduleOfflineSync()=OfflineWorkspace.schedule(context)
    suspend fun syncOfflineChanges()=offline.sync()
    suspend fun discardOfflineChanges()=offline.discardPending()
    suspend fun workspaceSession(expectedOwner:String?=null)=offline.session(allowOffline=true,expectedOwner=expectedOwner).also { current->
        val owner=NoticeArchive.options(context).owner
        if(owner.isNotBlank() && owner!=current.id)NoticeArchive.configure(context,NoticeOptions())
    }
    suspend fun establishSession() = offline.session().also { current->
        val owner=NoticeArchive.options(context).owner
        if(owner.isNotBlank() && owner!=current.id)NoticeArchive.configure(context,NoticeOptions())
    }
    suspend fun analyzeNotices(payload:JsonObject)=api.analyzeNotices(payload)
    suspend fun performNotificationAction(id:String,command:String,account:String,replyHash:String?,actionHash:String?):JsonObject =
        api.androidNotificationAction(id,buildJsonObject{put("command",command);put("account",account);replyHash?.let{put("replyHash",it)};actionHash?.let{put("actionHash",it)}})
    suspend fun awaitWorkspaceChange(cursor:String):String = api.workspaceChanges(cursor)["revision"]?.jsonPrimitive?.contentOrNull ?: error("Missing workspace revision")
    suspend fun loadWorkspace() = offline.workspace()
    suspend fun creditCatalog():AiCreditCatalog=api.creditPacks()
    suspend fun creditStatistics():AiCreditUsage=api.creditUsage().statistics
    suspend fun purchaseCredits(packKey:String,requestId:String,email:String?):AiCreditPurchaseStart =
        api.startCreditPurchase(packKey,buildJsonObject{
            put("clientRequestId",requestId)
            put("clientSurface","web")
            email?.takeIf{it.isNotBlank()}?.let{put("receiptEmail",it)}
        })
    suspend fun purchaseStatus(purchaseId:String):AiCreditPurchase =
        api.creditPurchaseStatus(purchaseId).purchase

    /** Same server-side GPT transcription and credit accounting as the Mini App. */
    suspend fun transcribeVoice(bytes:ByteArray,durationSeconds:Double):String{
        require(bytes.size in 100..(6*1024*1024)){ "Некорректный размер записи." }
        require(durationSeconds>0 && durationSeconds<=300){ "Максимум 5 минут." }
        val response=api.transcribeVoice(buildJsonObject{
            put("audioBase64",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP))
            put("mimeType","audio/mp4")
            put("durationSeconds",durationSeconds)
        })
        return response["text"]?.jsonPrimitive?.contentOrNull
            ?.takeIf{it.isNotBlank()}?:error("Сервис вернул пустую расшифровку.")
    }
    suspend fun updateProfile(name:String,username:String,email:String,password:String):CurrentUser {
        val body=buildJsonObject {
            put("name",name.trim())
            put("username",username.trim())
            put("email",email.trim())
            if(password.isNotBlank()) put("currentPassword",password)
        }
        return api.updateProfile(body).user
    }

    suspend fun saveSphere(id:String?,name:String,color:String,icon:String,prompt:String):Sphere {
        val body=buildJsonObject {
            put("name",name.trim());put("color",color);put("icon",icon)
            put("generalPrompt",prompt)
        }
        return offline.onlineWrite { if(id==null) api.createSphere(body) else api.updateSphere(id,body) }
    }
    suspend fun removeSphere(id:String) { offline.onlineWrite { api.deleteSphere(id) } }
    suspend fun loadSpheres():List<Sphere> = offline.spheres()

    suspend fun loadTasks(): List<Task> = offline.tasks()
    suspend fun updateTask(id: String, changes: JsonObject): Task = offline.updateTask(id, changes)
    suspend fun updateStatus(id: String, status: TaskStatus, scope: String = "me"): Task =
        offline.updateTask(id, buildJsonObject {
            put("status", status.name)
            // Mirror MiniApp's default collaborative scope: act on my own copy.
            put("collaborationScope", scope)
        })
    suspend fun createSubtask(parent: Task, title: String, description: String, dueDate: String?): Task =
        offline.createTask(buildJsonObject {
            put("title", title)
            put("parentTaskId", parent.id)
            if (description.isBlank()) put("description", JsonNull) else put("description", description)
            if (dueDate == null) put("dueDate", JsonNull) else put("dueDate", dueDate)
            if (parent.sphereId == null) put("sphereId", JsonNull) else put("sphereId", parent.sphereId)
            put("importance", parent.importance.coerceIn(1, 5))
        })
    suspend fun deleteTask(id: String, scope: String = "me") { offline.deleteTask(id, scope) }
    suspend fun postponeOverdue(tasks: List<Task>, timeZone:String?, minutes:Int?=null, tomorrow:Boolean=false): Int {
        val zone=runCatching { java.time.ZoneId.of(timeZone.orEmpty()) }.getOrDefault(java.time.ZoneId.systemDefault())
        val now=java.time.ZonedDateTime.now(zone)
        var postponedCount=0
        tasks.filter { it.status!=TaskStatus.DONE && it.taskType==TaskType.TASK }.forEach { task ->
            val due=runCatching { java.time.OffsetDateTime.parse(task.dueDate).atZoneSameInstant(zone) }.getOrNull()
                ?: return@forEach
            if(!due.isBefore(now))return@forEach
            val clock=due.toLocalTime().withSecond(0).withNano(0)
            val next=if(minutes!=null)now.plusMinutes(minutes.toLong()) else
                ((if(tomorrow)1L else 0L)..3L).asSequence()
                    .map { now.toLocalDate().plusDays(it).atTime(clock).atZone(zone) }
                    .first { it.toLocalTime()==clock && it.isAfter(now) }
            offline.updateTask(task.id, buildJsonObject { put("dueDate",next.toInstant().toString()) })
            postponedCount += 1
        }
        return postponedCount
    }

    suspend fun updateTaskCollaborationColor(taskId: String, color: String) {
        api.updateTaskCollaboration(taskId, buildJsonObject { put("color", color) })
    }
    suspend fun removeTaskCollaborator(taskId: String, userId: String) {
        api.removeTaskCollaborator(taskId, userId)
    }
    suspend fun disableTaskCollaboration(taskId: String) {
        api.disableTaskCollaboration(taskId)
    }
    suspend fun loadTaskComments(subtaskId: String): List<TaskComment> =
        api.taskComments(subtaskId).comments
    suspend fun createTaskComment(subtaskId: String, content: String, parentId: String?): TaskComment =
        api.createTaskComment(subtaskId, buildJsonObject {
            put("content", content)
            if (parentId != null) put("parentCommentId", parentId)
        })
    suspend fun markTaskCommentsRead(subtaskId: String, lastCommentId: String?) {
        api.markTaskCommentsRead(subtaskId, buildJsonObject {
            if (lastCommentId == null) put("lastCommentId", JsonNull)
            else put("lastCommentId", lastCommentId)
        })
    }

    suspend fun loadTaskAttachments(taskId: String) = api.taskAttachments(taskId)
    suspend fun addTaskAttachment(taskId: String, name: String, mime: String, bytes: ByteArray) =
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            offline.onlineWrite { api.addTaskAttachment(taskId, buildJsonObject {
                put("name", name)
                put("mimeType", mime)
                put("size", bytes.size)
                put("contentBase64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP))
            }) }
        }
    suspend fun removeTaskAttachment(taskId: String, attachmentId: String) {
        api.removeTaskAttachment(taskId, attachmentId)
    }
    suspend fun taskAttachmentLink(taskId: String, attachmentId: String) =
        api.taskAttachmentLink(taskId, attachmentId).url

    private fun kotlinx.serialization.json.JsonObject.optString(key:String):String? =
        (this[key] as? kotlinx.serialization.json.JsonPrimitive)
            ?.takeUnless{it is kotlinx.serialization.json.JsonNull}?.contentOrNull

    fun readTaskAiMessage(item:kotlinx.serialization.json.JsonObject):TaskAiChatMessage{
        val sources=(item["webSources"] as? kotlinx.serialization.json.JsonArray)
            .orEmpty().mapNotNull {source->
                val obj=source as? kotlinx.serialization.json.JsonObject ?: return@mapNotNull null
                val url=obj.optString("url")?:return@mapNotNull null
                (obj.optString("title")?:url) to url
            }
        return TaskAiChatMessage(
            id=item.optString("id"),role=item.optString("role")?:"assistant",
            content=item.optString("content").orEmpty(),
            createdAt=item.optString("createdAt"),
            authorName=item.optString("authorName"),
            authorColor=item.optString("authorColor"),
            recipientName=item.optString("recipientName"),
            messageKind=item.optString("messageKind"),
            creditsSpentMilli=item.optString("creditsSpentMilli")?.toLongOrNull(),
            webSearchUsed=(item["webSearchUsed"] as? JsonPrimitive)?.booleanOrNull==true,
            webSources=sources,
            taskProposal=item["taskProposal"] as? kotlinx.serialization.json.JsonObject,
            economicProposals=item["economicProposals"] as? kotlinx.serialization.json.JsonArray,
            nutritionProposals=item["nutritionProposals"] as? kotlinx.serialization.json.JsonArray,
            generatedDocument=item["generatedDocument"] as? kotlinx.serialization.json.JsonObject,
            telegramSendDraft=item["telegramSendDraft"] as? kotlinx.serialization.json.JsonObject,
            telegramReadDraft=item["telegramReadDraft"] as? kotlinx.serialization.json.JsonObject,
            mailSendDraft=item["mailSendDraft"] as? kotlinx.serialization.json.JsonObject,
            assistantSettingsProposalId=item.optString("assistantSettingsProposalId"),
            telegramSuggestedReply=item["telegramSuggestedReply"] as? JsonObject,
            mailSuggestedReply=item["mailSuggestedReply"] as? JsonObject
        )
    }
    suspend fun registerAndroidPushDevice(installationId:String,token:String)=
        api.registerAndroidPushDevice(buildJsonObject{
            put("installationId",installationId);put("token",token)
        })
    suspend fun unregisterAndroidPushDevice(installationId:String)=
        api.unregisterAndroidPushDevice(buildJsonObject{put("installationId",installationId)})

    // Confirmed message and mail cards use this shared authenticated API.
    suspend fun telegramSendTargets():JsonObject =
        api.telegramSendTargets(buildJsonObject{})
    suspend fun telegramQuickSend(payload:JsonObject):JsonObject =
        api.telegramQuickSend(payload)
    suspend fun telegramQuickSendStatus(requestId:String):JsonObject =
        api.telegramQuickSendStatus(requestId)
    suspend fun loadMascotWardrobe()=api.mascotWardrobe()
    suspend fun equipMascotSkin(id:String,variant:String="planner")=api.equipMascotSkin(kotlinx.serialization.json.buildJsonObject{
        put("variant",kotlinx.serialization.json.JsonPrimitive(variant))
        put("skinId",kotlinx.serialization.json.JsonPrimitive(id))
    })
    suspend fun assistantSettingsProposal(id:String)=api.assistantSettingsProposal(id)
    suspend fun applyAssistantSettingsProposal(id:String)=api.applyAssistantSettingsProposal(id)
    suspend fun sendSuggestedReply(id:String,text:String,mail:Boolean):JsonObject {
        val payload=buildJsonObject{put("text",text)}
        return if(mail)api.sendMailSuggestedReply(id,payload) else api.sendTelegramSuggestedReply(id,payload)
    }
    suspend fun mailAccounts():JsonObject=api.mailAccounts()
    suspend fun mailRecentRecipients():JsonObject=api.mailRecentRecipients()
    suspend fun mailDraftStatus(id:String):JsonObject=api.mailDraftStatus(id)
    suspend fun mailSendDraft(id:String,payload:JsonObject):JsonObject =
        api.mailSendDraft(id,payload)
    suspend fun mailRewriteText(text:String,instruction:String):JsonObject =
        api.mailRewriteText(buildJsonObject{
            put("text",text);put("instruction",instruction)
        })

    suspend fun loadSystemNotifications():AndroidSystemNotificationFeed =
        api.systemNotifications()

    suspend fun economicProposal(id:String):JsonObject=api.economicProposal(id)
    suspend fun economicProposalOptions():JsonObject=api.economicProposalOptions()
    suspend fun editEconomicProposal(id:String,payload:JsonObject):JsonObject=
        api.editEconomicProposal(id,payload)
    suspend fun economicPreferences():Boolean=
        (api.economicPreferences()["autoApply"] as? JsonPrimitive)?.booleanOrNull==true
    suspend fun setEconomicPreferences(enabled:Boolean):Boolean=
        (api.setEconomicPreferences(buildJsonObject{put("autoApply",enabled)})["autoApply"]
            as? JsonPrimitive)?.booleanOrNull==true
    suspend fun economicProposalAction(id:String,action:String):JsonObject=when(action){
        "approve"->api.approveEconomicProposal(id,buildJsonObject{})
        "reject"->api.rejectEconomicProposal(id,buildJsonObject{})
        "undo"->api.undoEconomicProposal(id,buildJsonObject{})
        else->throw IllegalArgumentException("Неизвестное финансовое действие")
    }

    suspend fun loadGeneralAiProjects():List<GeneralAiProject> =
        parseGeneralAiProjects(api.generalAiProjects())

    suspend fun persistGeneralAiProjects(projects:List<GeneralAiProject>):List<GeneralAiProject> =
        parseGeneralAiProjects(api.saveGeneralAiProjects(buildJsonObject{
            put("projects",JsonArray(projects.map{it.toJson()}))
        }))

    suspend fun loadGeneralAiThread(projectId:String,chatId:String):List<JsonObject> =
        (api.generalAiThread(projectId,chatId)["messages"] as? JsonArray)
            .orEmpty().mapNotNull{it as? JsonObject}

    suspend fun loadQuickAiHistory():List<JsonObject> =
        (api.generalAiQuickHistory(java.time.ZoneId.systemDefault().id)["messages"]
            as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}

    suspend fun askGeneralAi(
        project:GeneralAiProject,thread:GeneralAiThread,
        history:List<JsonObject>,requestId:String,question:String,
        attachments:List<TaskAiFile>,telegramRead:JsonObject?=null,
        deviceOwner:String?=null,onText:(String)->Unit={},onProgress:(String)->Unit
    ):JsonObject {
        val owner=deviceOwner?.takeIf{telegramRead==null}
        val actions=mutableListOf<JsonObject>()
        val archive=ru.planirovych.app.planik.ArchiveWindow()
        val contacts=ru.planirovych.app.planik.DeviceContacts()
        val launched=mutableSetOf<String>()
        val payload=buildJsonObject {
            if(owner!=null)put("androidDevice",buildJsonObject {
                put("owner",owner)
                put("version",3)
                put("now",java.time.OffsetDateTime.now().toString())
                put("groups",JsonArray(PhoneGroup.entries.filter{PhoneActions.enabled(context,owner,it)}.map{JsonPrimitive(it.name)}))
            })
            put("clientRequestId",requestId)
            put("question",question)
            put("model",thread.model ?: "gpt-6-luna")
            put("projectTitle",if(thread.id==QUICK_AI_THREAD_ID)
                PERSONAL_AI_PROJECT_TITLE else project.title)
            put("chatTitle",if(thread.id==QUICK_AI_THREAD_ID)
                QUICK_AI_TITLE else thread.title)
            put("projectId",project.id)
            put("chatId",thread.id)
            put("clientSurface",if(telegramRead==null)"android" else "miniapp")
            put("userTimeZone",java.time.ZoneId.systemDefault().id)
            if(telegramRead!=null)put("telegramRead",telegramRead)
            put("history",JsonArray(if(thread.id==QUICK_AI_THREAD_ID)
                history.filter{it.aiString("monitoringTaskId").isBlank()}.takeLast(20)
                    else history))
            if(attachments.isNotEmpty()){
                put("attachments",JsonArray(attachments.map{file->
                    buildJsonObject{
                        put("name",file.name)
                        put("mimeType",file.mimeType)
                        put("size",file.bytes.size)
                        put("contentBase64",android.util.Base64.encodeToString(
                            file.bytes,android.util.Base64.NO_WRAP))
                    }
                }))
            }
        }
        return withContext(Dispatchers.IO){
            var result:JsonObject?=null
            var preview=""
            api.streamGeneralAi(payload).use{body->
                val reader=body.charStream().buffered()
                while(true){
                    val line=reader.readLine()?:break
                    if(line.isBlank())continue
                    val event=Json.parseToJsonElement(line) as? JsonObject
                        ?:throw IllegalStateException("Некорректное событие ИИ")
                    when(event.aiString("type")){
                        "android_tool"->{
                            check(owner!=null && owner==event.aiString("owner") && api.me().user.id==owner)
                            val reply=PhoneActions.invoke(context,owner,event.getValue("args").jsonObject,actions,archive,launched,contacts)
                            api.deviceResult(buildJsonObject {
                                put("owner",owner);put("id",event.aiString("id"));put("result",reply)
                            })
                        }
                        "status"->event.aiString("status").takeIf{it.isNotBlank()}
                            ?.let(onProgress)
                        "delta"->{preview+=event.aiString("text");onText(preview)}
                        "reset"->{preview="";onText("")}
                        "result"->result=event["result"] as? JsonObject
                        "error"->throw IllegalStateException(
                            event.aiString("message","Ошибка запроса ИИ"))
                    }
                }
            }
            val answer=result?:throw IllegalStateException("Сервер не вернул ответ ИИ")
            JsonObject(answer+("androidActions" to JsonArray(actions)))
        }
    }

    suspend fun loadTaskAiHistory(id:String):List<TaskAiChatMessage>{
        val raw=api.taskAiHistory(id,java.time.ZoneId.systemDefault().id)
        val rows=raw["messages"] as? kotlinx.serialization.json.JsonArray
            ?: return emptyList()
        return rows.mapNotNull { (it as? kotlinx.serialization.json.JsonObject)
            ?.let(::readTaskAiMessage) }
    }
    suspend fun sendTaskAiMessage(
        id:String,requestId:String,question:String,model:String,
        attachments:List<TaskAiFile>,userMessage:String=question,
        telegramRead:JsonObject?=null,
        onProgress:(String)->Unit={},onText:(String)->Unit={}
    ):TaskAiReply {
        val payload=buildJsonObject {
            put("clientRequestId",requestId)
            put("question",question)
            put("userMessage",userMessage)
            put("model",model)
            put("mode",if(model=="gpt-6.1-sol")"smart" else "fast")
            put("clientSurface","miniapp")
            put("interactionContext","chat")
            put("userTimeZone",java.time.ZoneId.systemDefault().id)
            if(telegramRead!=null)put("telegramRead",telegramRead)
            if(attachments.isNotEmpty())put("attachments",kotlinx.serialization.json.buildJsonArray{
                attachments.forEach{file ->
                    add(buildJsonObject{
                        put("name",file.name)
                        put("mimeType",file.mimeType)
                        put("size",file.bytes.size)
                        put("contentBase64",android.util.Base64.encodeToString(
                            file.bytes,android.util.Base64.NO_WRAP))
                    })
                }
            })
        }
        // Mini App uses NDJSON. Status events are emitted by the actual
        // server-side tools and never inferred from a local animation/timer.
        val response=withContext(Dispatchers.IO) {
            var result:JsonObject?=null
            var preview=""
            api.streamTaskAi(id,payload).use{body->
                body.charStream().buffered().forEachLine{line->
                    if(line.isBlank())return@forEachLine
                    val event=Json.parseToJsonElement(line) as? JsonObject
                        ?: throw IllegalStateException("Некорректный ответ ИИ")
                    when(event.optString("type")){
                        "status"->event.optString("status")?.let(onProgress)
                        "delta"->{preview+=event.optString("text").orEmpty();onText(preview)}
                        "reset"->{preview="";onText("")}
                        "result"->result=event["result"] as? JsonObject
                        "error"->throw IllegalStateException(
                            event.optString("message")?:"Ошибка запроса ИИ")
                    }
                }
            }
            result ?: throw IllegalStateException("Сервер не вернул ответ ИИ")
        }
        val summary=(response["actionReports"] as? kotlinx.serialization.json.JsonArray)
            .orEmpty().mapNotNull{
                (it as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
            }
        val changed=(response["taskDataChanged"] as? kotlinx.serialization.json.JsonPrimitive)
            ?.booleanOrNull?:false
        return TaskAiReply(response.optString("answer").orEmpty(),changed,summary,response)
    }

    suspend fun loadTaskMonitoringTriggers(id:String):List<TaskMonitoringTrigger> =
        api.taskMonitoringTriggers(id)
    suspend fun cancelTaskMonitoringTrigger(taskId:String,triggerId:String) {
        api.cancelTaskMonitoringTrigger(taskId,triggerId)
    }
    suspend fun loadTaskMonitoringStatuses(id:String):List<TaskMonitoringStatus> =
        api.taskMonitoringStatuses(id)

    suspend fun getTaskAiProposal(id:String):JsonObject=api.getTaskAiProposal(id)
    suspend fun taskChipOptions():JsonObject=api.taskChipOptions()
    suspend fun editTaskAiProposal(id:String,payload:JsonObject):JsonObject=
        api.editTaskAiProposal(id,payload)
    suspend fun getTaskAiAutoApplyPreference():Boolean =
        api.getTaskAiProposalPreferences()["autoApply"]?.jsonPrimitive?.booleanOrNull ?: false
    suspend fun setTaskAiAutoApplyPreference(enabled:Boolean):Boolean =
        api.setTaskAiProposalPreferences(buildJsonObject{put("autoApply",enabled)})
            .let{response->response["autoApply"]?.jsonPrimitive?.booleanOrNull?:enabled}

    suspend fun updateTaskAiProposal(id:String,action:String,
        selectedIndices:List<Int>?=null):JsonObject{
        val payload=buildJsonObject {
            if(selectedIndices!=null)put("selectedIndices",JsonArray(
                selectedIndices.map(::JsonPrimitive)))
        }
        return when(action){
            "approve"->api.approveTaskAiProposal(id,payload)
            "reject"->api.rejectTaskAiProposal(id,buildJsonObject{})
            "undo"->api.undoTaskAiProposal(id,buildJsonObject{})
            else->throw IllegalArgumentException("Неизвестное действие")
        }
    }
    suspend fun taskAiDocumentLink(id:String):String? =
        api.taskAiDocumentLink(id).optString("url")
    suspend fun loadHabits() = offline.habits()
    suspend fun loadHabitHistory(id: String) = offline.habitHistory(id)
    suspend fun recordHabit(id: String,dateKey: String,amount: Int): Habit =
        offline.onlineWrite { api.completeHabit(id,buildJsonObject {
            put("dateKey",dateKey)
            put("amount",amount)
            val recordedDate=java.time.LocalDate.parse(dateKey).atTime(12,0)
                .atZone(java.time.ZoneId.systemDefault()).toInstant().toString()
            put("completedAt",recordedDate)
        }) }
    suspend fun undoHabit(id: String,dateKey: String,amount: Int): Habit =
        offline.onlineWrite { api.uncompleteHabit(id,buildJsonObject { put("dateKey",dateKey);put("amount",amount) }) }
    suspend fun editHabit(id: String,changes: JsonObject): Habit = offline.onlineWrite { api.updateHabit(id,changes) }
    suspend fun finishHabit(id: String) { offline.onlineWrite { api.finishHabit(id) } }
    suspend fun deleteHabit(id: String) { offline.onlineWrite { api.deleteHabit(id) } }
    suspend fun completeHabit(id: String) { offline.onlineWrite { api.completeHabit(id, buildJsonObject { put("dateKey", java.time.LocalDate.now().toString()) }) } }
    suspend fun createHabit(payload: JsonObject): Habit = offline.onlineWrite { api.createHabit(payload) }
    suspend fun createTopLevelTask(payload: JsonObject): Task = offline.createTask(payload)
    suspend fun parseTaskRecurrence(text:String):RecurrenceParseResponse =
        api.parseRecurrence(buildJsonObject {
            put("text",text)
            put("userTimeZone",java.time.ZoneId.systemDefault().id)
        })
    suspend fun createDraftSubtask(parent:Task,title:String,description:String,dueDate:String?) =
        createSubtask(parent,title,description,dueDate)
    suspend fun createHabit(name: String) {
        createHabit(buildJsonObject {
            put("name", name.trim())
            put("icon", "✨")
            put("color", "#22c55e")
            put("targetCount", 1)
            put("recurrenceType", "DAILY")
        })
    }
    suspend fun loadNotes() = offline.notes()
    suspend fun loadNoteGroups() = offline.groups()
    suspend fun createNoteGroup(name: String, color: String) =
        offline.onlineWrite { api.createNoteGroup(buildJsonObject { put("name",name);put("color",color) }) }
    suspend fun updateNoteGroup(id:String,name:String,color:String) =
        offline.onlineWrite { api.updateNoteGroup(id,buildJsonObject { put("name",name);put("color",color) }) }
    suspend fun deleteNoteGroup(id:String) { offline.onlineWrite { api.deleteNoteGroup(id) } }
    suspend fun assignNoteGroup(id:String,groupId:String?) =
        offline.updateNote(id,buildJsonObject {
            if(groupId==null)put("groupId",JsonNull) else put("groupId",groupId)
        })
    suspend fun createNote(title: String, content: String,groupId:String?=null) =
        offline.createNote(buildJsonObject {
            put("title", title); put("content", content)
            if(groupId==null)put("groupId",JsonNull)else put("groupId",groupId)
        })
    suspend fun saveNote(id: String, title: String, content: String,groupId:String?=null) =
        offline.updateNote(id, buildJsonObject {
            put("title", title); put("content", content)
            if(groupId==null)put("groupId",JsonNull)else put("groupId",groupId)
        })
    suspend fun deleteNote(id: String) { offline.deleteNote(id) }
    suspend fun login(login: String, password: String):CurrentUser {
        AndroidNotificationDelivery.clearIdentity(context)
        val user=offline.auth(login,{api.login(LoginRequest(login,password))}){it.user}.user
        AndroidNotificationDelivery.enqueueRefresh(context)
        return user
    }
    suspend fun register(login: String, password: String, email: String, name: String, consent: Boolean):CurrentUser {
        AndroidNotificationDelivery.clearIdentity(context)
        val user=offline.auth(action={api.register(RegisterRequest(login,email,password,name.ifBlank { null },consent))}){it.user}.user
        AndroidNotificationDelivery.enqueueRefresh(context)
        return user
    }
    suspend fun logout() {
        offline.assertCanLogout()
        NoticeArchive.configure(context,NoticeOptions())
        AndroidNotificationDelivery.unregisterDevice(context)
        offline.logout { api.logout() }
    }
}

data class Workspace(val spheres: List<Sphere>, val tasks: List<Task>, val habits: List<Habit>)

fun Throwable.userMessage(): String {
    if (this is HttpException) {
        val raw = runCatching { response()?.errorBody()?.string().orEmpty() }.getOrDefault("")
        val message = runCatching { kotlinx.serialization.json.Json.parseToJsonElement(raw).jsonObject.let { it["error"] ?: it["message"] }?.jsonPrimitive?.content }.getOrNull()
        return message?.takeIf { it.isNotBlank() } ?: if (code() >= 500) "Сервис временно недоступен. Попробуйте ещё раз" else "Ошибка сервера: HTTP ${code()}"
    }
    return if (this is java.io.IOException) "Нет соединения с интернетом. Проверьте сеть и повторите попытку" else message ?: "Не удалось загрузить данные"
}
