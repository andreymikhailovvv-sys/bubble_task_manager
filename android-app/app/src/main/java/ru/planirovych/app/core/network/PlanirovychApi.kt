package ru.planirovych.app.core.network

import kotlinx.serialization.json.JsonObject
import retrofit2.http.DELETE
import retrofit2.http.PATCH
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Headers
import retrofit2.http.PUT
import retrofit2.http.Streaming
import okhttp3.ResponseBody
import ru.planirovych.app.data.model.*

interface PlanirovychApi {
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/android/tool-result") suspend fun deviceResult(@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/android/notification-analysis") suspend fun analyzeNotices(@Body payload:JsonObject):JsonObject
    @GET("api/mascot-wardrobe") suspend fun mascotWardrobe():MascotWardrobeState
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/mascot-wardrobe") suspend fun equipMascotSkin(@Body payload:JsonObject):MascotWardrobeState
    @retrofit2.http.Headers("Cache-Control: no-cache, no-store")
    @GET("api/workspace/changes")
    suspend fun workspaceChanges(@Query("cursor") cursor:String): JsonObject

    @GET("api/auth/me") suspend fun me(): UserResponse
    @POST("api/auth/login") suspend fun login(@Body request: LoginRequest): UserResponse
    @POST("api/auth/register") suspend fun register(@Body request: RegisterRequest): UserResponse
    @POST("api/auth/logout") suspend fun logout(): OkResponse
    @PATCH("api/user/profile") suspend fun updateProfile(@Body payload: JsonObject): UserResponse
    @GET("api/spheres") suspend fun spheres(): List<Sphere>
    @POST("api/spheres") suspend fun createSphere(@Body payload: JsonObject): Sphere
    @PATCH("api/spheres/{id}") suspend fun updateSphere(@Path("id") id:String,@Body payload:JsonObject): Sphere
    @DELETE("api/spheres/{id}") suspend fun deleteSphere(@Path("id") id:String): OkResponse
    @GET("api/tasks") suspend fun tasks(): List<Task>
    @GET("api/planner/strike") suspend fun plannerStrike(): ru.planirovych.app.feature.home.StrikeStatus
    @GET("api/planner/task-completion-rewards") suspend fun plannerRewards(): ru.planirovych.app.feature.home.PlannerRewards
    @GET("api/goals") suspend fun plannerGoals(): List<ru.planirovych.app.feature.home.GoalSnapshot>
    @POST("api/goals") suspend fun createPlannerGoal(@Body body:JsonObject):ru.planirovych.app.feature.home.GoalSnapshot
    @PATCH("api/goals/{id}") suspend fun updatePlannerGoal(@Path("id") id:String,@Body body:JsonObject):ru.planirovych.app.feature.home.GoalSnapshot
    @DELETE("api/goals/{id}") suspend fun deletePlannerGoal(@Path("id") id:String):OkResponse
    @POST("api/goals/{id}/adjust") suspend fun adjustPlannerGoal(@Path("id") id:String,@Body body:JsonObject):ru.planirovych.app.feature.home.GoalSnapshot
    @POST("api/goals/{id}/tasks") suspend fun addPlannerGoalTasks(@Path("id") id:String,@Body body:JsonObject):ru.planirovych.app.feature.home.GoalSnapshot
    @DELETE("api/goals/{id}/tasks/{taskId}") suspend fun detachPlannerGoalTask(@Path("id") id:String,@Path("taskId") taskId:String):ru.planirovych.app.feature.home.GoalSnapshot
    @GET("api/planner/achievements") suspend fun plannerAchievements(): ru.planirovych.app.feature.home.PlannerAchievementProgress
    @POST("api/ai/parse-recurrence")
    suspend fun parseRecurrence(@Body payload: JsonObject): RecurrenceParseResponse
    @PATCH("api/tasks/{id}") suspend fun updateTask(@Path("id") id: String, @Body changes: JsonObject): Task
    @POST("api/tasks") suspend fun createTask(@Body payload: JsonObject): Task
    @DELETE("api/tasks/{id}") suspend fun deleteTask(@Path("id") id: String, @Query("scope") scope: String = "me"): OkResponse

    // Shared task management and threaded comments use the same routes as Mini App.
    @PATCH("api/tasks/{id}/collaboration")
    suspend fun updateTaskCollaboration(@Path("id") id: String, @Body payload: JsonObject): JsonObject
    @DELETE("api/tasks/{id}/collaboration/members/{userId}")
    suspend fun removeTaskCollaborator(@Path("id") id: String, @Path("userId") userId: String): OkResponse
    @DELETE("api/tasks/{id}/collaboration")
    suspend fun disableTaskCollaboration(@Path("id") id: String): OkResponse
    @GET("api/tasks/{id}/comments")
    suspend fun taskComments(@Path("id") id: String): TaskCommentsResponse
    @POST("api/tasks/{id}/comments")
    suspend fun createTaskComment(@Path("id") id: String, @Body payload: JsonObject): TaskComment
    @POST("api/tasks/{id}/comments/read")
    suspend fun markTaskCommentsRead(@Path("id") id: String, @Body payload: JsonObject): JsonObject

    @GET("api/tasks/{id}/attachments")
    suspend fun taskAttachments(@Path("id") id: String): List<TaskAttachment>
    @POST("api/tasks/{id}/attachments")
    suspend fun addTaskAttachment(@Path("id") id: String, @Body payload: JsonObject): TaskAttachment
    @DELETE("api/tasks/{id}/attachments/{attachmentId}")
    suspend fun removeTaskAttachment(@Path("id") id: String,
        @Path("attachmentId") attachmentId: String): OkResponse
    @POST("api/tasks/{id}/attachments/{attachmentId}/download-link")
    suspend fun taskAttachmentLink(@Path("id") id: String,
        @Path("attachmentId") attachmentId: String): TaskAttachmentLink
    // The native general chat uses the exact same project tree and thread API
    // as the web client and Telegram Mini App.
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/system-notifications/{id}/android-action")
    suspend fun androidNotificationAction(@Path("id") id:String,@Body body:JsonObject):JsonObject
    @GET("api/system-notifications?android=1")
    suspend fun systemNotifications():AndroidSystemNotificationFeed
    @POST("api/system-notifications/android-devices")
    suspend fun registerAndroidPushDevice(@Body data: JsonObject):OkResponse
    @retrofit2.http.HTTP(method="DELETE", path="api/system-notifications/android-devices", hasBody=true)
    suspend fun unregisterAndroidPushDevice(@Body data:JsonObject):OkResponse

    @GET("api/ai-chat/projects")
    suspend fun generalAiProjects():JsonObject
    @PUT("api/ai-chat/projects")
    suspend fun saveGeneralAiProjects(@Body payload:JsonObject):JsonObject
    @GET("api/ai-chat/projects/{projectId}/chats/{chatId}/messages")
    suspend fun generalAiThread(@Path("projectId") projectId:String,
        @Path("chatId") chatId:String):JsonObject
    // Native Retrofit requests do not send browser Fetch Metadata by default.
    // Mark the direct first-party request for the endpoint's same-origin guard.
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/ai/audio/transcribe")
    suspend fun transcribeVoice(@Body payload:JsonObject):JsonObject
    @GET("api/ai-general-chat")
    suspend fun generalAiQuickHistory(@Query("userTimeZone") timeZone:String):JsonObject
    @Streaming
    @Headers("Accept: application/x-ndjson","Sec-Fetch-Site: same-origin")
    @POST("api/ai-chat")
    suspend fun streamGeneralAi(@Body payload:JsonObject):ResponseBody

    @GET("api/tasks/{id}/ai-chat")
    suspend fun taskAiHistory(@Path("id") taskId:String,
        @Query("userTimeZone") userTimeZone:String): JsonObject
    @POST("api/tasks/{id}/ai-chat")
    suspend fun sendTaskAi(@Path("id") taskId:String,@Body payload:JsonObject): JsonObject
    @Streaming
    @Headers("Accept: application/x-ndjson")
    @POST("api/tasks/{id}/ai-chat")
    suspend fun streamTaskAi(@Path("id") taskId:String,@Body payload:JsonObject):ResponseBody
    @GET("api/tasks/{id}/monitoring/triggers")
    suspend fun taskMonitoringTriggers(@Path("id") taskId:String):List<TaskMonitoringTrigger>
    @DELETE("api/tasks/{id}/monitoring/triggers/{triggerId}")
    suspend fun cancelTaskMonitoringTrigger(@Path("id") taskId:String,
        @Path("triggerId") triggerId:String):JsonObject
    @GET("api/tasks/{id}/monitoring/statuses")
    suspend fun taskMonitoringStatuses(@Path("id") taskId:String):List<TaskMonitoringStatus>

    // Existing Economic server approval / undo flow, also used by general AI.
    @GET("api/economic/assistant/proposals/{id}")
    suspend fun economicProposal(@Path("id") id:String):JsonObject
    @GET("api/economic/assistant/options")
    suspend fun economicProposalOptions():JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/economic/assistant/proposals/{id}")
    suspend fun editEconomicProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @GET("api/economic/assistant/preferences")
    suspend fun economicPreferences():JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/economic/assistant/preferences")
    suspend fun setEconomicPreferences(@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/economic/assistant/proposals/{id}/approve")
    suspend fun approveEconomicProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/economic/assistant/proposals/{id}/reject")
    suspend fun rejectEconomicProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/economic/assistant/proposals/{id}/undo")
    suspend fun undoEconomicProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @GET("api/ai/task-proposals/{id}")
    suspend fun getTaskAiProposal(@Path("id") id:String):JsonObject
    @GET("api/ai/task-proposals/options")
    suspend fun taskChipOptions():JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PATCH("api/ai/task-proposals/{id}")
    suspend fun editTaskAiProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @GET("api/ai/task-proposals/preferences")
    suspend fun getTaskAiProposalPreferences():JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PATCH("api/ai/task-proposals/preferences")
    suspend fun setTaskAiProposalPreferences(@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/ai/task-proposals/{id}/approve")
    suspend fun approveTaskAiProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/ai/task-proposals/{id}/reject")
    suspend fun rejectTaskAiProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/ai/task-proposals/{id}/undo")
    suspend fun undoTaskAiProposal(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @POST("api/ai-documents/{id}/download-link")
    suspend fun taskAiDocumentLink(@Path("id") id:String):JsonObject
    @GET("api/credit-packs")
    suspend fun creditPacks():AiCreditCatalog
    @GET("api/credits/statistics")
    suspend fun creditUsage():AiCreditUsageResponse
    @POST("api/payments/yookassa/credit-packs/{packKey}")
    suspend fun startCreditPurchase(@Path("packKey") packKey:String,
        @Body payload:JsonObject):AiCreditPurchaseStart
    @GET("api/payments/yookassa/purchases/{id}")
    suspend fun creditPurchaseStatus(@Path("id") purchaseId:String):AiCreditPurchaseStatus

    // Same first-party user-confirmed Telegram and mail actions as Mini App.
    // No message is sent merely because a model returned a draft.
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/telegram-user-client/chat/send-targets")
    suspend fun telegramSendTargets(@Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/telegram-user-client/chat/quick-send")
    suspend fun telegramQuickSend(@Body payload:JsonObject):JsonObject
    @GET("api/telegram-user-client/chat/quick-send/{requestId}")
    suspend fun telegramQuickSendStatus(@Path("requestId") requestId:String):JsonObject

    @GET("api/assistant-settings-proposals/{id}")
    suspend fun assistantSettingsProposal(@Path("id") id:String):JsonObject
    @POST("api/assistant-settings-proposals/{id}/apply")
    suspend fun applyAssistantSettingsProposal(@Path("id") id:String):JsonObject
    @POST("api/telegram-user-client/assistant/inbox/{id}/send-reply")
    suspend fun sendTelegramSuggestedReply(@Path("id") id:String,@Body payload:JsonObject):JsonObject
    @POST("api/mail-assistant/inbox/{id}/send-reply")
    suspend fun sendMailSuggestedReply(@Path("id") id:String,@Body payload:JsonObject):JsonObject

    @GET("api/mail-assistant/accounts")
    suspend fun mailAccounts():JsonObject
    @GET("api/mail-assistant/recent-recipients")
    suspend fun mailRecentRecipients():JsonObject
    @GET("api/mail-assistant/drafts/{draftId}")
    suspend fun mailDraftStatus(@Path("draftId") draftId:String):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/mail-assistant/drafts/{draftId}/send")
    suspend fun mailSendDraft(@Path("draftId") draftId:String,
        @Body payload:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/mail-assistant/quick-rewrite")
    suspend fun mailRewriteText(@Body payload:JsonObject):JsonObject

    @GET("api/habits") suspend fun habits(): List<Habit>
    @GET("api/habits?includeCompleted=1") suspend fun allHabits(): List<Habit>
    @POST("api/habits") suspend fun createHabit(@Body payload: JsonObject): Habit
    @POST("api/habits/{id}/complete") suspend fun completeHabit(@Path("id") id: String, @Body payload: JsonObject): Habit
    @GET("api/habits/{id}/history") suspend fun habitHistory(@Path("id") id: String): List<HabitStat>
    @PATCH("api/habits/{id}") suspend fun updateHabit(@Path("id") id: String,@Body payload: JsonObject): Habit
    @POST("api/habits/{id}/uncomplete") suspend fun uncompleteHabit(@Path("id") id: String,@Body payload: JsonObject): Habit
    @POST("api/habits/{id}/finish") suspend fun finishHabit(@Path("id") id: String): JsonObject
    @DELETE("api/habits/{id}") suspend fun deleteHabit(@Path("id") id: String): JsonObject
    @GET("api/note-groups") suspend fun noteGroups(): List<StandaloneNoteGroup>
    @POST("api/note-groups") suspend fun createNoteGroup(@Body payload: JsonObject): StandaloneNoteGroup
    @PATCH("api/note-groups/{id}") suspend fun updateNoteGroup(@Path("id") id: String,@Body payload: JsonObject): StandaloneNoteGroup
    @DELETE("api/note-groups/{id}") suspend fun deleteNoteGroup(@Path("id") id: String): OkResponse
    @GET("api/notes") suspend fun notes(): List<StandaloneNote>
    @POST("api/notes") suspend fun createNote(@Body payload: JsonObject): StandaloneNote
    @PATCH("api/notes/{id}") suspend fun updateNote(@Path("id") id: String, @Body payload: JsonObject): StandaloneNote
    @DELETE("api/notes/{id}") suspend fun deleteNote(@Path("id") id: String): OkResponse

    // First-party finance endpoints. The native UI shares the server ledger,
    // authentication cookie jar, and validation with the website and Mini App.
    // Native nutrition uses the same authenticated account and server validation.
    @GET("api/nutrition/entries/{id}") suspend fun nutritionEntry(@Path("id") id:String):JsonObject
    @GET("api/nutrition/exclusions") suspend fun nutritionExclusions():JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/nutrition/exclusions") suspend fun nutritionRememberExclusion(@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @DELETE("api/nutrition/exclusions/{id}") suspend fun nutritionDeleteExclusion(@Path("id") id:String):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/nutrition/check-exclusions") suspend fun nutritionCheckExclusions(@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/nutrition/entries/{id}/schedule") suspend fun nutritionSchedule(@Path("id") id:String,@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/nutrition/dishes/{id}") suspend fun nutritionUpdateDish(@Path("id") id:String,@Body body:JsonObject):JsonObject
    @GET("api/nutrition/day") suspend fun nutritionDay(@Query("day") day:String):JsonObject
    @GET("api/nutrition/calendar") suspend fun nutritionCalendar(@Query("start") start:String,@Query("end") end:String):JsonObject
    @GET("api/nutrition/catalog") suspend fun nutritionCatalog(@Query("q") query:String,@Query("offset") offset:Int=0,@Query("saved") saved:Int=1):JsonObject
    @GET("api/nutrition/reminders") suspend fun nutritionReminders():JsonObject
    @GET("api/nutrition/strike") suspend fun nutritionStrike():JsonObject
    @GET("api/nutrition/chat/history") suspend fun nutritionHistory():JsonObject
    @GET("api/nutrition/preferences") suspend fun nutritionPreferences():JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/nutrition/preferences") suspend fun nutritionSetPreferences(@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/nutrition/entries") suspend fun nutritionCreate(@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/nutrition/entries/{id}") suspend fun nutritionUpdate(@Path("id") id:String,@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @DELETE("api/nutrition/entries/{id}") suspend fun nutritionDelete(@Path("id") id:String):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/nutrition/entries/{id}/confirm") suspend fun nutritionConfirm(@Path("id") id:String,@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/nutrition/goals") suspend fun nutritionGoals(@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/nutrition/dishes") suspend fun nutritionSaveDish(@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @DELETE("api/nutrition/dishes/{id}") suspend fun nutritionDeleteDish(@Path("id") id:String):JsonObject
    @GET("api/nutrition/proposals/{id}") suspend fun nutritionProposal(@Path("id") id:String):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PUT("api/nutrition/proposals/{id}") suspend fun nutritionEditProposal(@Path("id") id:String,@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/nutrition/proposals/{id}/{action}") suspend fun nutritionProposalAction(@Path("id") id:String,@Path("action") action:String,@Body body:JsonObject):JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/ai-chat") suspend fun nutritionAsk(@Body body:JsonObject):JsonObject

    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/economic/assistant/chat") suspend fun economicAsk(@Body body:JsonObject):JsonObject

    @Streaming
    @Headers("Accept: application/x-ndjson","Sec-Fetch-Site: same-origin")
    @POST("api/ai-chat") suspend fun nutritionAskStream(@Body body:JsonObject):ResponseBody
    @Streaming
    @Headers("Accept: text/event-stream","Sec-Fetch-Site: same-origin")
    @POST("api/economic/assistant/chat") suspend fun economicAskStream(@Body body:JsonObject):ResponseBody

    @GET("api/economic/session") suspend fun economicSession(): JsonObject
    @GET("api/economic/snapshot") suspend fun economicSnapshot(): JsonObject
    @GET("api/economic/report/operations")
    suspend fun reportOperations(
        @Query("start") start: String, @Query("end") end: String,
        @Query("kind") kind: String, @Query("category") category: String,
        @Query("cursor") cursor: String?
    ): JsonObject
    @GET("api/economic/report")
    suspend fun economicReport(
        @Query("period") period: String = "month",
        @Query("offset") offset: Int = 0,
        @Query("start") start: String? = null,
        @Query("end") end: String? = null
    ): JsonObject
    @GET("api/economic/operations/{id}") suspend fun economicOperation(@Path("id") id:String):JsonObject
    @GET("api/economic/operations")
    suspend fun economicOperations(
        @Query("kind") kind: String? = null,
        @Query("accountId") accountId: String? = null,
        @Query("category") category: String? = null,
        @Query("cursor") cursor: String? = null
    ): JsonObject
    // Cookie-authenticated native writes need the same-origin metadata expected
    // by the Economic CSRF guard. Do not relax the server-side origin check.
    @Headers("Sec-Fetch-Site: same-origin")
    @POST("api/economic/{resource}")
    suspend fun economicCreate(@Path("resource") resource: String, @Body body: JsonObject): JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @PATCH("api/economic/{resource}/{id}")
    suspend fun economicUpdate(@Path("resource") resource: String, @Path("id") id: String,
        @Body body: JsonObject): JsonObject
    @Headers("Sec-Fetch-Site: same-origin")
    @DELETE("api/economic/{resource}/{id}")
    suspend fun economicDelete(@Path("resource") resource: String, @Path("id") id: String): JsonObject
}
