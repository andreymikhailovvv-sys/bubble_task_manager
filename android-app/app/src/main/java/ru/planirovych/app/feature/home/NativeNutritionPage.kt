package ru.planirovych.app.feature.home

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.NetworkModule
import ru.planirovych.app.data.model.generalAiMessage
import ru.planirovych.app.data.model.TaskAiChatMessage
import ru.planirovych.app.data.model.TaskAiFile
import java.time.*
import java.util.UUID

private val nuTabs=listOf("overview" to "Обзор","diary" to "Дневник питания","calendar" to "Календарь","dishes" to "Мои блюда")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeNutritionPage(userId:String?,timeZone:String?,dark:Boolean,active:Boolean,offline:Boolean,workspaceRevision:Long=0,vm:HomeViewModel?=null){
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    val scope=rememberCoroutineScope()
    val colors=remember(dark){nutritionColors(dark)}
    val zone=remember(timeZone){runCatching{ZoneId.of(timeZone?:ZoneId.systemDefault().id)}.getOrDefault(ZoneId.systemDefault())}
    var today by remember(zone){mutableStateOf(LocalDate.now(zone))}
    var day by remember(userId,zone){mutableStateOf(today)}
    var anchor by remember(userId,zone){mutableStateOf(today)}
    var mode by remember(userId){mutableStateOf("month")}
    var section by remember(userId){mutableStateOf("overview")}
    var revision by remember(userId){mutableIntStateOf(0)}
    var snapshot by remember(userId){mutableStateOf<JsonObject?>(null)}
    var snapshotDay by remember(userId){mutableStateOf<LocalDate?>(null)}
    var calendar by remember(userId){mutableStateOf<JsonObject?>(null)}
    var calendarKey by remember(userId){mutableStateOf("")}
    val noticePrefs=remember(context){context.getSharedPreferences("nutrition_goal_notices",android.content.Context.MODE_PRIVATE)}
    var notice by remember(userId){mutableStateOf<Pair<String,String>?>(null)}
    var waterBaseline by remember(userId){mutableStateOf<Triple<LocalDate,Double?,Double>?>(null)}
    var reminders by remember(userId){mutableStateOf<List<JsonObject>>(emptyList())}
    var loading by remember(userId){mutableStateOf(true)}
    var calendarLoading by remember(userId){mutableStateOf(false)}
    var pulling by remember(userId){mutableStateOf(false)}
    var error by remember(userId){mutableStateOf("")}
    var editorError by remember(userId){mutableStateOf("")}
    var editor by remember(userId){mutableStateOf<NutritionEditorRequest?>(null)}
    var metric by remember(userId){mutableStateOf<String?>(null)}
    var removeDish by remember(userId){mutableStateOf<JsonObject?>(null)}
    var saving by remember(userId){mutableStateOf(false)}
    var chat by remember(userId){mutableStateOf(false)}
    var chatMessages by remember(userId){mutableStateOf<List<JsonObject>>(emptyList())}
    var chatBusy by remember(userId){mutableStateOf(false)}
    var chatError by remember(userId){mutableStateOf("")}
    var autoApply by remember(userId){mutableStateOf(false)}
    var preferenceBusy by remember(userId){mutableStateOf(false)}
    var draft by remember(userId){mutableStateOf("")}
    var reply by remember(userId){mutableStateOf<ReplyTarget?>(null)}
    var voiceSend by remember(userId){mutableIntStateOf(0)}
    var photo by remember(userId){mutableStateOf<TaskAiFile?>(null)}
    var pendingMessage by remember(userId){mutableStateOf<TaskAiChatMessage?>(null)}
    var progressStatus by remember(userId){mutableStateOf("analyzing_request")}
    var streamText by remember(userId){mutableStateOf("")}
    var chatPulling by remember(userId){mutableStateOf(false)}
    var dayCompletedRevision by remember(userId){mutableIntStateOf(-1)}
    var calendarCompletedRevision by remember(userId){mutableIntStateOf(-1)}
    var photoBusy by remember(userId){mutableStateOf(false)}
    var lastRequest by remember(userId){mutableStateOf<Pair<String,String>?>(null)}
    val range=nuRange(anchor,mode)
    val period=range.first().toString()+":"+range.last()
    val displayed=snapshot.takeIf{snapshotDay==day}
    val displayedCalendar=calendar.takeIf{calendarKey==period}
    val canWrite=active&&!offline&&!userId.isNullOrBlank()
    fun refresh(){revision++}
    fun open(request:NutritionEditorRequest){if(canWrite&&!saving){editorError="";editor=request}}
    fun closeEditor(){if(!saving){editor=null;editorError=""}}
    suspend fun reloadHistory(){
        chatMessages=api.nutritionHistory().ecoItems("messages")
    }
    suspend fun reloadReminders(){reminders=api.nutritionReminders().ecoItems("notifications")}
    LaunchedEffect(active,userId,zone){
        if(!active||userId.isNullOrBlank())return@LaunchedEffect
        while(true){today=LocalDate.now(zone);delay(30_000)}
    }
    LaunchedEffect(today,section){if(section=="overview")day=today}
    LaunchedEffect(active,userId,day,revision,workspaceRevision,offline){
        if(!active)return@LaunchedEffect
        if(userId.isNullOrBlank()){snapshot=null;loading=false;error="Войдите в аккаунт Планировыча.";return@LaunchedEffect}
        if(offline){loading=false;pulling=false;error="Нет подключения. Изменения недоступны.";return@LaunchedEffect}
        val requestedRevision=revision
        val requestedDay=day
        loading=true;error=""
        try{
            check(api.me().user.id==userId){"Аккаунт изменился. Откройте приложение заново."}
            val data=api.nutritionDay(requestedDay.toString())
            snapshot=data;snapshotDay=requestedDay
            if(day==today){
                val goal=data.ecoObject("goals").nuNumber("waterMl")
                val total=data.ecoObject("total").nuNumber("waterMl")?:0.0
                val before=waterBaseline
                val key=userId+":"+day+":water"
                if(before!=null&&before.first==day&&goal!=null&&goal>0&&before.second==goal&&before.third<goal&&total>=goal&&!noticePrefs.getBoolean(key,false)){
                    noticePrefs.edit().putBoolean(key,true).apply()
                    notice="Цель по воде выполнена!" to "Вода: "+nuFmt(total)+" мл"
                }
                waterBaseline=Triple(day,goal,total)
            }
        }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c)}
        finally{loading=false;if(currentCoroutineContext().isActive)dayCompletedRevision=requestedRevision}
    }
    LaunchedEffect(active,userId,section,period,revision,workspaceRevision,offline){
        if(!active||section!="calendar"||offline||userId.isNullOrBlank())return@LaunchedEffect
        val requestedRevision=revision
        calendarLoading=true
        try{
            check(api.me().user.id==userId){"Аккаунт изменился"}
            calendar=api.nutritionCalendar(range.first().toString(),range.last().toString());calendarKey=period
        }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c)}
        finally{calendarLoading=false;if(currentCoroutineContext().isActive)calendarCompletedRevision=requestedRevision}
    }
    LaunchedEffect(pulling,revision,dayCompletedRevision,calendarCompletedRevision,section,offline,active){
        if(pulling&&(!active||offline||(dayCompletedRevision==revision&&(section!="calendar"||calendarCompletedRevision==revision))))pulling=false
    }
    LaunchedEffect(active,userId,revision,workspaceRevision,offline){
        if(!active||offline||userId.isNullOrBlank())return@LaunchedEffect
        try{
            check(api.me().user.id==userId)
            val strike=api.nutritionStrike()
            val key=userId+":"+strike.ecoText("today")+":strike"
            if(strike.ecoText("userId")==userId&&strike.ecoBool("qualified")&&!noticePrefs.getBoolean(key,false)){
                noticePrefs.edit().putBoolean(key,true).apply()
                notice="Ударный режим" to "Дневная цель по калориям выполнена."
            }
        }catch(c:CancellationException){throw c}catch(_:Exception){}
    }
    val lifecycle=androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(active,userId,revision,workspaceRevision,offline,lifecycle){
        if(!active||offline||userId.isNullOrBlank())return@LaunchedEffect
        lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED){
            while(true){
                try{check(api.me().user.id==userId);reloadReminders()}
                catch(c:CancellationException){throw c}catch(_:Exception){}
                delay(15_000)
            }
        }
    }
    LaunchedEffect(active,chat,userId,offline){
        if(!active||!chat||offline||userId.isNullOrBlank())return@LaunchedEffect
        try{check(api.me().user.id==userId);reloadHistory();autoApply=api.nutritionPreferences().ecoBool("autoApply")}
        catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
    }
    fun afterWrite(){
        editor=null;editorError="";error="";refresh()
    }
    fun submit(body:JsonObject){
        val request=editor?:return
        if(!canWrite||saving)return
        saving=true;editorError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                when{
                    request.proposal!=null->api.nutritionEditProposal(request.proposal.ecoText("id"),body)
                    request.type=="goals"->api.nutritionGoals(body)
                    request.type=="dish"->if(request.dish!=null)api.nutritionUpdateDish(request.dish.ecoText("id"),body) else api.nutritionSaveDish(body)
                    request.record!=null->api.nutritionUpdate(request.record.ecoText("id"),body)
                    else->api.nutritionCreate(body)
                }
                afterWrite()
                if(chat)try{reloadHistory()}catch(c:CancellationException){throw c}catch(_:Exception){chatError="Запись сохранена. Обновите чат."}
            }catch(c:CancellationException){throw c}catch(c:Exception){editorError=nuError(c)}
            finally{saving=false}
        }
    }
    fun entryAction(record:JsonObject,confirm:Boolean){
        if(!canWrite||saving)return
        saving=true;editorError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                if(confirm)api.nutritionConfirm(record.ecoText("id"),buildJsonObject{}) else api.nutritionDelete(record.ecoText("id"))
                afterWrite()
            }catch(c:CancellationException){throw c}catch(c:Exception){editorError=nuError(c)}
            finally{saving=false}
        }
    }
    fun proposalAction(proposal:JsonObject,action:String){
        if(!canWrite||saving)return
        saving=true;error="";chatError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                val next=api.nutritionProposalAction(proposal.ecoText("id"),action,buildJsonObject{put("expectedUpdatedAt",proposal.ecoText("updatedAt"))})
                chatMessages=chatMessages.map{message->JsonObject(message+("nutritionProposals" to JsonArray(message.ecoItems("nutritionProposals").map{if(it.ecoText("id")==next.ecoText("id"))next else it})))}
                reminders=reminders.filterNot{it.ecoObject("proposal").ecoText("id")==proposal.ecoText("id")}
                refresh()
            }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c);chatError=error;refresh()}
            finally{saving=false}
        }
    }
    fun editProposal(proposal:JsonObject){
        val payload=proposal.ecoObject("payload")?:return
        val d=runCatching{LocalDate.parse(payload.ecoText("day"))}.getOrDefault(day)
        open(NutritionEditorRequest(type=when(payload.ecoText("kind")){"goals"->"goals";"water"->"water";else->"food"},day=d,proposal=proposal))
    }
    fun moveRecord(record:JsonObject,target:LocalDate,time:String?){
        if(!canWrite||saving)return
        saving=true;error=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                api.nutritionSchedule(record.ecoText("id"),buildJsonObject{
                    put("day",target.toString());put("mealTime",time?.let(::JsonPrimitive)?:JsonNull)
                    put("expectedUpdatedAt",record.ecoText("updatedAt"))
                })
                refresh()
            }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c);refresh()}
            finally{saving=false}
        }
    }
    fun openRecord(record:JsonObject){
        open(NutritionEditorRequest(type=if(record.ecoText("kind")=="water")"water" else "food",
            day=runCatching{LocalDate.parse(record.ecoText("day"))}.getOrDefault(day),record=record))
    }
    val photoPicker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){uri->
        if(uri!=null&&canWrite&&!chatBusy){
            photoBusy=true;chatError=""
            scope.launch{
                try{
                    photo=withContext(Dispatchers.IO){
                        val mime=context.contentResolver.getType(uri).orEmpty()
                        require(mime in listOf("image/jpeg","image/png","image/webp")){"Выберите JPEG, PNG или WebP"}
                        val bytes=context.contentResolver.openInputStream(uri)?.use{input->
                            val output=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192)
                            while(true){val n=input.read(buffer);if(n<0)break;require(output.size()+n<=8*1024*1024){"Фото должно быть не больше 8 МБ"};output.write(buffer,0,n)}
                            output.toByteArray()
                        }?:throw IllegalStateException("Не удалось открыть фото")
                        require(bytes.isNotEmpty()){"Фото пустое"}
                        TaskAiFile("food."+when(mime){"image/png"->"png";"image/webp"->"webp";else->"jpg"},mime,bytes)
                    }
                    lastRequest=null
                }catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
                finally{photoBusy=false}
            }
        }
    }
    fun send(){
        if(!canWrite||chatBusy||photoBusy||chatPulling||(draft.isBlank()&&photo==null))return
        val question=draft.trim().ifBlank{"Распознай еду на фото и предложи запись в дневник."}
        val text=serializeTaskAiReply(question,reply)
        val attached=photo
        val queuedDraft=draft;val queuedReply=reply
        val display=serializeTaskAiReply(moduleMessageWithAttachments(question,listOfNotNull(attached)),reply)
        val fingerprint=text+"|"+day+"|"+(attached?.bytes?.contentHashCode()?:0)
        val requestId=lastRequest?.takeIf{it.first==fingerprint}?.second?:UUID.randomUUID().toString()
        lastRequest=fingerprint to requestId;chatBusy=true;chatError=""
        pendingMessage=TaskAiChatMessage(role="user",content=display)
        draft="";photo=null;reply=null;progressStatus="analyzing_request";streamText=""
        var committed=false
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                val result=readNutritionModuleStream(api,buildJsonObject{
                    put("question",text);put("clientRequestId",requestId);put("clientSurface","android")
                    put("projectId","nutrition-web-project");put("chatId","nutrition-web-chat")
                    put("projectTitle","Рационыч AI");put("chatTitle","Питание");put("nutritionDay",day.toString())
                    put("userTimeZone",zone.id);put("model","gpt-6-luna");put("history",JsonArray(emptyList()))
                    attached?.let{put("attachments",JsonArray(listOf(moduleFilePayload(it))))}
                },onProgress={progressStatus=it},onText={streamText=it})
                committed=true
                // Successful write has already been committed on the server. Never retry
                // a successful paid request simply because the history GET failed.
                draft="";photo=null;reply=null;lastRequest=null;refresh()
                try{if(userId!=null)vm?.refreshWorkspaceMetrics(userId)}catch(c:CancellationException){throw c}catch(_:Exception){}
                try{reloadHistory()}
                catch(c:CancellationException){throw c}catch(_:Exception){
                    chatMessages=chatMessages+listOf(buildJsonObject{put("id",requestId);put("role","user");put("content",display)},
                        buildJsonObject{put("id",requestId+"-answer");put("role","assistant");put("content",result.ecoText("answer"));put("nutritionProposals",result["nutritionProposals"]?:JsonArray(emptyList()))})
                    chatError="Ответ получен. История пока не обновилась."
                }
                pendingMessage=null;streamText=""
            }catch(c:CancellationException){throw c}catch(c:Exception){
                if(!committed){draft=queuedDraft;photo=attached;reply=queuedReply}
                chatError=nuError(c)
            }
            finally{chatBusy=false;pendingMessage=null;streamText=""}
        }
    }
    LaunchedEffect(voiceSend){if(voiceSend>0){voiceSend=0;send()}}
    BackHandler(enabled=active&&chat&&editor==null){if(!chatBusy)chat=false}
    if(!active)return
    val chatPalette=chatColors(dark)
    Column(Modifier.fillMaxSize().background(if(chat)chatPalette.bg else colors.background).padding(horizontal=14.dp)){
        Row(Modifier.fillMaxWidth().padding(top=10.dp,bottom=8.dp),verticalAlignment=Alignment.CenterVertically){
            Column(Modifier.weight(1f)){
                Text("РАЦИОНЫЧ AI",fontSize=10.sp,fontWeight=FontWeight.Bold,letterSpacing=1.1.sp,color=colors.gold)
                Text(if(chat)"Помощник по питанию" else "Питание под контролем",fontSize=19.sp,fontWeight=FontWeight.Bold,color=colors.text)
            }
            IconButton(enabled=!chatBusy,onClick={chat=!chat},modifier=Modifier.size(42.dp)){Icon(if(chat)Icons.Default.Close else Icons.Default.Forum,if(chat)"Закрыть чат" else "Рационыч AI",tint=colors.gold)}
        }
        if(chat){
            val listState=rememberLazyListState()
            LaunchedEffect(chatMessages.size,pendingMessage,chatBusy,streamText.isNotEmpty()){
                val count=chatMessages.size+(if(chatMessages.isEmpty())1 else 0)+(if(pendingMessage!=null)1 else 0)+(if(chatBusy)1 else 0)+(if(chatBusy&&streamText.isNotEmpty())1 else 0)
                if(count>0)listState.scrollToItem(count-1)
            }
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                Text("Автоприменение записей",fontSize=12.sp,color=colors.muted,modifier=Modifier.weight(1f))
                Switch(checked=autoApply,enabled=canWrite&&!preferenceBusy,onCheckedChange={enabled->
                    preferenceBusy=true;scope.launch{
                        try{check(api.me().user.id==userId);autoApply=api.nutritionSetPreferences(buildJsonObject{put("autoApply",enabled)}).ecoBool("autoApply")}
                        catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
                        finally{preferenceBusy=false}
                    }
                },colors=SwitchDefaults.colors(checkedTrackColor=colors.gold,checkedThumbColor=if(dark)Color(0xFF472537) else Color.White,checkedBorderColor=colors.gold,uncheckedTrackColor=if(dark)Color(0xFF3B3B42) else Color(0xFFE1DCE3),uncheckedThumbColor=if(dark)Color(0xFFCECAD2) else Color(0xFF736678),uncheckedBorderColor=if(dark)Color(0xFF918B99) else Color(0xFF938599)))
            }
            val c=chatPalette
            val speechInput=rememberAiChatSpeechInput(dark=dark,transcribe={bytes,duration->
                vm?.transcribeVoice(bytes,duration)?:throw IllegalStateException("Голосовой ввод недоступен")
            },onRecognized={spoken,immediate->draft=appendAiDictation(draft,spoken);lastRequest=null;if(immediate)voiceSend++},
                onError={chatError=it},quickLauncher=true)
            NativeModuleChatViewport(listState,chatPulling,onRefresh={
                if(canWrite&&!chatBusy&&!chatPulling){chatPulling=true;scope.launch{
                    try{check(api.me().user.id==userId);reloadHistory();autoApply=api.nutritionPreferences().ecoBool("autoApply");chatError=""}
                    catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}finally{chatPulling=false}
                }}
            },modifier=Modifier.weight(1f),composer={
                NativeModuleReply(reply,c){reply=null;lastRequest=null}
                NativeAiAttachmentTiles(listOfNotNull(photo),c){if(!chatBusy){photo=null;lastRequest=null}}
                if(chatError.isNotBlank())Text(chatError,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
                NativeModuleComposer(draft,{draft=it.take(8000);lastRequest=null},c,dark,canWrite&&!chatBusy&&!photoBusy&&!chatPulling,
                    draft.isNotBlank()||photo!=null,chatBusy,onAttach={photoPicker.launch("image/*")},onVoice=speechInput,onSend=::send)
            }){
                if(chatMessages.isEmpty())item{Text("Расскажите, что съели, прикрепите фото или попросите запланировать питание.",color=c.secondary,fontSize=13.sp)}
                itemsIndexed(chatMessages,key={index,raw->raw.ecoText("id").ifBlank{"nutrition-history-"+index}}){_,raw->
                    val message=generalAiMessage(moduleHistoryWithAttachments(raw))
                    TaskChatBubble(message,c,context,generalChat=true,proposalVm=vm,
                        nutritionOwner=userId,nutritionTimeZone=timeZone,nutritionActionsEnabled=canWrite,
                        onNutritionChanged={refresh()},actionBusy=chatBusy||saving,
                        onReply={reply=ReplyTarget(message.id.orEmpty(),message.role,message.content)})
                }
                pendingMessage?.let{message->item(key="pending-nutrition-user"){TaskChatBubble(message,c,context,onReply={},pending=true)}}
                if(chatBusy&&streamText.isNotEmpty())item(key="nutrition-stream"){TaskChatBubble(TaskAiChatMessage(role="assistant",content=streamText),c,context,onReply={},pending=true)}
                if(chatBusy)item(key="nutrition-progress"){NativeTaskAiProgressChip(progressStatus,c)}
            }
        }else{
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom=9.dp),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                nuTabs.forEach{(key,title)->
                    val chosen=section==key
                    Row(Modifier.clip(RoundedCornerShape(12.dp)).background(if(chosen)colors.gold.copy(alpha=.15f) else colors.panel)
                        .border(1.dp,if(chosen)colors.gold.copy(alpha=.55f) else colors.outline,RoundedCornerShape(12.dp))
                        .clickable{section=key;error="";if(key=="overview")day=today}.padding(horizontal=11.dp,vertical=9.dp),
                        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(5.dp)){
                        Icon(when(key){"overview"->Icons.Default.GridView;"diary"->Icons.Default.MenuBook;"calendar"->Icons.Default.CalendarToday;else->Icons.Default.Restaurant},null,Modifier.size(15.dp),tint=if(chosen)colors.gold else colors.muted)
                        Text(title,fontSize=12.sp,color=if(chosen)colors.gold else colors.text,fontWeight=FontWeight.SemiBold,maxLines=1)
                    }
                }
            }
            if(section=="diary"){
                Row(Modifier.fillMaxWidth().padding(bottom=6.dp),verticalAlignment=Alignment.CenterVertically){
                    IconButton(onClick={day=day.minusDays(1)}){Icon(Icons.Default.ChevronLeft,"Предыдущий день",tint=colors.muted)}
                    Box(Modifier.weight(1f)){NuDate(day.toString(),colors){d->day=LocalDate.parse(d)}}
                    IconButton(onClick={day=day.plusDays(1)}){Icon(Icons.Default.ChevronRight,"Следующий день",tint=colors.muted)}
                    TextButton(onClick={day=today}){Text("Сегодня",color=colors.gold,fontSize=11.sp)}
                }
            }
            if(section=="calendar")NuCalendarHeader(anchor,mode,today,colors,{anchor=it},{mode=it},{d,t,plan->open(NutritionEditorRequest(day=d,time=t,planned=plan))})
            if(error.isNotBlank())Text(error,fontSize=12.sp,color=MaterialTheme.colorScheme.error,modifier=Modifier.padding(vertical=4.dp))
            PullToRefreshBox(isRefreshing=pulling,onRefresh={if(canWrite&&!pulling&&!loading&&!calendarLoading){pulling=true;refresh()}},modifier=Modifier.weight(1f).fillMaxWidth()){
                LazyColumn(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(12.dp),contentPadding=PaddingValues(bottom=20.dp,top=3.dp)){
                    if(reminders.isNotEmpty())item{
                        EcoPanel(colors){
                            Text("Системные уведомления",fontWeight=FontWeight.Bold,color=colors.text)
                            reminders.forEach{notice->
                                Text(notice.ecoText("content"),fontSize=12.sp,color=colors.muted,modifier=Modifier.padding(vertical=5.dp))
                                notice.ecoObject("proposal")?.let{proposal->key(proposal.ecoText("id")){
                                    userId?.let{owner->NativeNutritionAiProposalCard(proposal,chatColors(dark),owner,timeZone,vm,canWrite&&!saving,{refresh()})}
                                }}
                            }
                        }
                    }
                    if(section=="calendar"){
                        if(displayedCalendar!=null)item{NuCalendarGrid(anchor,mode,today,displayedCalendar,colors,dark,
                            onDay={anchor=it;mode="day"},onOpen=::openRecord,onAdd={d,t,p->open(NutritionEditorRequest(day=d,time=t,planned=p))},
                            zone=zone,canMove=canWrite&&!saving,onMove=::moveRecord)}
                        else if(calendarLoading)item{NuLoading(colors)}
                    }else if(displayed==null){
                        if(loading)item{NuLoading(colors)}
                    }else{
                        val data=displayed;val goals=data.ecoObject("goals");val total=data.ecoObject("total");val entries=data.ecoItems("entries")
                        if(section=="overview"||section=="diary"){
                            if(section=="overview")item{
                                EcoPanel(colors){
                                    Text("ВАШ ДЕНЬ В БАЛАНСЕ",fontSize=10.sp,color=colors.gold,fontWeight=FontWeight.Bold)
                                    Spacer(Modifier.height(6.dp));Text("Дневник питания, вода и дневные цели",fontWeight=FontWeight.Bold,fontSize=18.sp,color=colors.text)
                                }
                            }
                            item{
                                Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
                                    NuMetricTile("Калории","ккал",total.nuNumber("calories"),goals.nuNumber("calories"),colors.gold,colors,Modifier.weight(1f)){metric="calories"}
                                    NuMetricTile("Вода","мл",total.nuNumber("waterMl"),goals.nuNumber("waterMl"),nutritionBlue(dark),colors,Modifier.weight(1f)){metric="waterMl"}
                                }
                            }
                            item{
                                EcoPanel(colors){
                                    Row(verticalAlignment=Alignment.CenterVertically){
                                        Text("Дневные цели",modifier=Modifier.weight(1f),fontWeight=FontWeight.Bold,color=colors.text)
                                        TextButton(enabled=canWrite,onClick={open(NutritionEditorRequest("goals",day))}){Text("Изменить цель",color=colors.gold,fontSize=12.sp)}
                                    }
                                    nutritionNutrients.drop(1).forEach{(k,label)->
                                        Row(Modifier.fillMaxWidth().clickable{metric=k}.padding(vertical=5.dp),verticalAlignment=Alignment.CenterVertically){
                                            Text(label,color=colors.muted,fontSize=12.sp,modifier=Modifier.weight(1f))
                                            Text(nuFmt(total.nuNumber(k))+" / "+nuFmt(goals.nuNumber(k)),fontSize=12.sp,color=colors.text)
                                        }
                                        LinearProgressIndicator(progress={nuProgress(total.nuNumber(k),goals.nuNumber(k))},modifier=Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(4.dp)),color=colors.gold,trackColor=colors.panel2)
                                    }
                                    if(data.ecoObject("missing").nuNumber("calories")?.let{it>0}==true)Text("В некоторых записях не указаны калории.",fontSize=11.sp,color=colors.muted,modifier=Modifier.padding(top=6.dp))
                                }
                            }
                            item{
                                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                    NuButton("+ Добавить еду",dark,canWrite,Modifier.weight(1f)){open(NutritionEditorRequest(day=day))}
                                    OutlinedButton(onClick={open(NutritionEditorRequest("water",day))},enabled=canWrite,modifier=Modifier.weight(1f),shape=RoundedCornerShape(50),border=BorderStroke(1.dp,colors.outline)){Text("+ Добавить воду",fontSize=12.sp,color=colors.gold)}
                                }
                            }
                            nutritionMeals.forEach{(key,title)->
                                val rows=entries.filter{it.ecoText("kind")=="food"&&it.ecoText("meal")==key&&(section=="diary"||!nuPlanned(it))}
                                item{
                                    EcoPanel(colors){
                                        Row(verticalAlignment=Alignment.CenterVertically){
                                            Column(Modifier.weight(1f)){
                                                Text(title,fontWeight=FontWeight.Bold,color=colors.text)
                                                val actual=rows.filterNot(::nuPlanned)
                                                Text(if(actual.isEmpty())"Нет записей" else if(actual.all{it.nuNumber("calories")==null})"Калории не указаны" else nuFmt(actual.sumOf{it.nuNumber("calories")?:0.0})+" ккал"+if(actual.any{it.nuNumber("calories")==null})" · неполные данные" else "",fontSize=11.sp,color=colors.muted)
                                            }
                                            IconButton(enabled=canWrite,onClick={open(NutritionEditorRequest(day=day,dish=buildJsonObject{put("meal",key)}))}){Icon(Icons.Default.Add,"Добавить еду: "+title,tint=colors.gold)}
                                        }
                                        rows.forEach{row->Spacer(Modifier.height(6.dp));NuRecordCard(row,colors,dark){openRecord(row)}}
                                    }
                                }
                            }
                            if(section=="diary")item{
                                EcoPanel(colors){
                                    Text("Вода",fontWeight=FontWeight.Bold,color=colors.text)
                                    val water=entries.filter{it.ecoText("kind")=="water"}
                                    if(water.isEmpty())Text("Нет записей воды",color=colors.muted,fontSize=12.sp)
                                    water.forEach{row->Spacer(Modifier.height(6.dp));NuRecordCard(row,colors,dark){openRecord(row)}}
                                }
                            }
                        }else if(section=="dishes"){
                            item{
                                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                    Text("Сохранённые блюда",modifier=Modifier.weight(1f),fontWeight=FontWeight.Bold,color=colors.text)
                                    NuButton("+ Добавить",dark,canWrite){open(NutritionEditorRequest("dish",day))}
                                }
                            }
                            item{NuExclusionsPanel(data.ecoItems("exclusions"),colors,dark,api,canWrite,userId,onChanged={refresh()})}
                            val dishes=data.ecoItems("dishes")
                            if(dishes.isEmpty())item{EcoPanel(colors){Text("Сохраняйте блюда и отдельные позиции из дневника.",color=colors.muted,fontSize=13.sp)}}
                            items(dishes){dish->
                                Row(verticalAlignment=Alignment.CenterVertically){
                                    Box(Modifier.weight(1f)){NuRecordCard(dish,colors,dark){open(NutritionEditorRequest(day=day,dish=dish))}}
                                    IconButton(enabled=canWrite&&!saving,onClick={open(NutritionEditorRequest("dish",day,dish=dish))}){Icon(Icons.Default.Edit,"Изменить блюдо",tint=colors.muted)}
                                    IconButton(enabled=canWrite&&!saving,onClick={removeDish=dish}){Icon(Icons.Default.Delete,"Удалить блюдо",tint=colors.muted)}
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if(editor!=null){
        val request=editor!!
        NutritionEditorSheet(request,displayed.ecoObject("goals"),displayed.ecoItems("dishes"),api,zone,dark,saving,editorError,
            onDismiss=::closeEditor,onSubmit=::submit,
            onDelete=request.record?.let{record->{entryAction(record,false)}},
            onConfirm=request.record?.takeIf{nuPlanned(it)}?.let{record->{entryAction(record,true)}})
    }
    if(notice!=null&&editor==null&&metric==null&&!chatBusy){
        val celebration=notice!!
        key(celebration){
            val animation=remember{androidx.compose.animation.core.Animatable(0f)}
            LaunchedEffect(celebration){
                animation.animateTo(1f,androidx.compose.animation.core.tween(750))
                delay(2700);notice=null
            }
            androidx.compose.ui.window.Dialog(onDismissRequest={notice=null}){
                Surface(shape=RoundedCornerShape(24.dp),color=colors.panel,shadowElevation=10.dp){
                    Column(Modifier.fillMaxWidth().padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(9.dp)){
                        Box(Modifier.fillMaxWidth().height(80.dp),contentAlignment=Alignment.Center){
                            Canvas(Modifier.fillMaxSize()){
                                val progress=animation.value
                                repeat(28){i->
                                    val angle=i*Math.PI/14
                                    val radius=size.minDimension*progress*(.38f+i%3*.09f)
                                    drawCircle(if(i%2==0)colors.gold else nutritionPrimary(dark),3.dp.toPx()*(1-progress),
                                        center+androidx.compose.ui.geometry.Offset(kotlin.math.cos(angle).toFloat()*radius,kotlin.math.sin(angle).toFloat()*radius))
                                }
                            }
                            Icon(if(celebration.first=="Ударный режим")Icons.Default.LocalFireDepartment else Icons.Default.WaterDrop,null,
                                Modifier.size((30+35*animation.value).dp),tint=colors.gold)
                        }
                        Text(celebration.first,fontSize=20.sp,fontWeight=FontWeight.Bold,color=colors.text)
                        Text(celebration.second,fontSize=13.sp,color=colors.muted)
                        NuButton("Готово",dark){notice=null}
                    }
                }
            }
        }
    }
    if(metric!=null&&displayed!=null)NuMetricSheet(metric!!,displayed,colors,dark,{metric=null},{row->metric=null;openRecord(row)})
    removeDish?.let{dish->AlertDialog(onDismissRequest={if(!saving)removeDish=null},title={Text("Удалить сохранённое блюдо?")},text={Text("Записи дневника сохранятся.")},
        confirmButton={TextButton(enabled=canWrite&&!saving,onClick={saving=true;scope.launch{
            try{check(api.me().user.id==userId);api.nutritionDeleteDish(dish.ecoText("id"));removeDish=null;refresh()}
            catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c);removeDish=null}finally{saving=false}
        }}){Text("Удалить")}},dismissButton={TextButton(onClick={removeDish=null}){Text("Отмена")}})}
}

@Composable
private fun NuLoading(colors:EcoColors){
    Box(Modifier.fillMaxWidth().padding(24.dp),contentAlignment=Alignment.Center){CircularProgressIndicator(color=colors.gold)}
}
@Composable
private fun NuMetricTile(title:String,unit:String,value:Double?,goal:Double?,color:Color,colors:EcoColors,modifier:Modifier,onClick:()->Unit){
    EcoPanel(colors,modifier.clickable(onClick=onClick)){
        Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(2.dp)){
            Text(title,color=colors.muted,fontSize=12.sp)
            NuRing(value,goal,color,colors,large=true)
            Text(nuFmt(value)+" / "+nuFmt(goal)+" "+unit,fontWeight=FontWeight.Bold,color=colors.text,fontSize=12.sp,maxLines=1)
        }
    }
}
@Composable
internal fun NuRecordCard(record:JsonObject,colors:EcoColors,dark:Boolean,onClick:()->Unit){
    val planned=nuPlanned(record);val water=record.ecoText("kind")=="water"
    val shape=RoundedCornerShape(12.dp)
    Row(Modifier.fillMaxWidth().dashboardCardShadow(shape,light=!dark&&!planned).clip(shape)
        .background(if(planned)Brush.verticalGradient(listOf(colors.panel2,colors.panel2)) else if(dark)Brush.verticalGradient(listOf(Color(0xFF38383C),Color(0xFF2C2C30))) else Brush.verticalGradient(listOf(Color.White,Color.White)))
        .border(1.dp,if(planned)colors.muted.copy(alpha=.65f) else colors.outline,shape)
        .clickable(onClick=onClick).padding(horizontal=11.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(9.dp)){
        Icon(if(water)Icons.Default.WaterDrop else if(planned)Icons.Default.Schedule else Icons.Default.Restaurant,null,Modifier.size(19.dp),tint=if(water)nutritionBlue(dark) else if(planned)colors.muted else colors.gold)
        Column(Modifier.weight(1f)){
            Text(if(water)"Вода" else record.ecoText("name"),fontWeight=FontWeight.SemiBold,fontSize=13.sp,color=colors.text,maxLines=2,overflow=TextOverflow.Ellipsis)
            if(planned)Text("Запланировано · "+record.ecoText("mealTime"),fontSize=10.sp,color=colors.muted)
            if(record.ecoText("description").isNotBlank())Text(record.ecoText("description"),fontSize=11.sp,color=colors.muted,maxLines=2,overflow=TextOverflow.Ellipsis)
            Text(if(water)nuFmt(record.nuNumber("waterMl"))+" мл" else listOf(record.ecoText("mealTime"),record.nuNumber("grams")?.let{nuFmt(it)+" г"}.orEmpty(),nuFmt(record.nuNumber("calories"))+" ккал","Б "+nuFmt(record.nuNumber("protein"))+" · Ж "+nuFmt(record.nuNumber("fat"))+" · У "+nuFmt(record.nuNumber("carbs"))).filter{it.isNotBlank()}.joinToString(" · "),fontSize=11.sp,color=colors.muted,maxLines=2,overflow=TextOverflow.Ellipsis)
        }
        Icon(Icons.Default.ChevronRight,"Открыть",Modifier.size(16.dp),tint=colors.muted)
    }
}
@Composable
internal fun NuProposalCard(proposal:JsonObject,colors:EcoColors,dark:Boolean,enabled:Boolean,onEdit:()->Unit,onAction:(String)->Unit,onOpen:(()->Unit)?=null){
    val payload=proposal.ecoObject("payload");val status=proposal.ecoText("status")
    val kind=payload.ecoText("kind")
    val title=when{kind=="goals"->"Дневные цели";kind=="water"->"Запись воды";payload.ecoBool("planned")->"Запланировать еду";payload.ecoText("planEntryId").isNotBlank()->"Подтвердить приём пищи";else->"Запись питания"}
    val frame=RoundedCornerShape(14.dp)
    val bg=if(dark)Color(0xFF33232D) else Color.White
    Column(Modifier.fillMaxWidth().clip(frame).background(bg).border(1.dp,colors.gold.copy(alpha=.55f),frame).padding(12.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(7.dp)){
            Icon(Icons.Default.Restaurant,null,Modifier.size(17.dp),tint=colors.gold)
            Text(title,fontWeight=FontWeight.Bold,color=colors.gold,fontSize=13.sp,modifier=Modifier.weight(1f))
        }
        Text(when(status){"PENDING"->"Ожидает подтверждения";"APPLIED"->"Применено";"UNDONE"->"Отменено";"REJECTED"->"Отклонено";else->status},fontSize=11.sp,color=colors.muted)
        if(kind=="goals")nutritionGoals.forEach{(key,label)->Text(label+": "+nuFmt(payload.nuNumber(key)),fontSize=12.sp,color=colors.text)}
        else if(kind=="water")Text(nuFmt(payload.nuNumber("waterMl"))+" мл · "+payload.ecoText("day"),color=colors.text,fontSize=13.sp)
        else{
            Text(payload.ecoText("name"),modifier=if(status=="APPLIED"&&onOpen!=null)Modifier.clickable(onClick=onOpen).padding(vertical=4.dp) else Modifier,color=colors.text,fontWeight=FontWeight.SemiBold,fontSize=14.sp)
            if(payload.ecoText("description").isNotBlank())Text(payload.ecoText("description"),color=colors.muted,fontSize=12.sp)
            Text(payload.ecoText("day")+" · "+payload.ecoText("mealTime")+" · "+nuFmt(payload.nuNumber("grams"))+" г",color=colors.muted,fontSize=11.sp)
            Text(nuFmt(payload.nuNumber("calories"))+" ккал · Б "+nuFmt(payload.nuNumber("protein"))+" · Ж "+nuFmt(payload.nuNumber("fat"))+" · У "+nuFmt(payload.nuNumber("carbs")),color=colors.muted,fontSize=11.sp)
            payload.ecoItems("positions").forEach{position->
                Text(position.ecoText("name")+" · "+nuFmt(position.nuNumber("grams"))+" г",fontSize=11.sp,color=colors.muted)
                if(position.ecoText("description").isNotBlank())Text(position.ecoText("description"),fontSize=11.sp,color=colors.muted)
            }
        }
        if(status=="PENDING"){
            OutlinedButton(enabled=enabled,onClick=onEdit,modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(50),
                border=BorderStroke(1.dp,colors.gold.copy(alpha=.45f))){
                Icon(Icons.Default.Edit,null,Modifier.size(15.dp),tint=colors.gold);Spacer(Modifier.width(5.dp));Text("Изменить",color=colors.gold,fontSize=12.sp)
            }
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                Button(onClick={onAction("apply")},enabled=enabled,modifier=Modifier.weight(1f),shape=RoundedCornerShape(50),
                    colors=ButtonDefaults.buttonColors(containerColor=colors.gold,contentColor=if(dark)Color(0xFF472537) else Color.White),
                    contentPadding=PaddingValues(horizontal=6.dp)){
                    Icon(Icons.Default.Check,null,Modifier.size(15.dp));Spacer(Modifier.width(3.dp));Text("Применить",fontSize=11.sp)
                }
                OutlinedButton(onClick={onAction("reject")},enabled=enabled,modifier=Modifier.weight(1f),shape=RoundedCornerShape(50),
                    border=BorderStroke(1.dp,colors.outline),contentPadding=PaddingValues(horizontal=5.dp)){
                    Icon(Icons.Default.Close,null,Modifier.size(14.dp),tint=colors.muted);Spacer(Modifier.width(3.dp));Text("Отклонить",color=colors.text,fontSize=11.sp)
                }
            }
        }else if(status=="APPLIED"){
            if(onOpen!=null)OutlinedButton(enabled=enabled,onClick=onOpen,modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(50),border=BorderStroke(1.dp,colors.gold)){
                Text("Открыть запись",color=colors.gold,fontSize=12.sp);Icon(Icons.Default.ChevronRight,null,Modifier.size(16.dp),tint=colors.gold)
            }
            OutlinedButton(enabled=enabled,onClick={onAction("undo")},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(50),
                border=BorderStroke(1.dp,colors.outline)){Text("Отменить",color=colors.gold,fontSize=12.sp)}
        }
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NuMetricSheet(metric:String,data:JsonObject,colors:EcoColors,dark:Boolean,onDismiss:()->Unit,onOpen:(JsonObject)->Unit){
    val title=nutritionGoals.firstOrNull{it.first==metric}?.second.orEmpty()
    val total=data.ecoObject("total").nuNumber(metric);val goal=data.ecoObject("goals").nuNumber(metric)
    val records=data.ecoItems("entries").filter{!nuPlanned(it)&&(if(metric=="waterMl")it.ecoText("kind")=="water" else it.ecoText("kind")=="food")}
    ModalBottomSheet(onDismissRequest=onDismiss,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),containerColor=colors.panel,contentColor=colors.text){
        LazyColumn(Modifier.fillMaxWidth().heightIn(max=530.dp).navigationBarsPadding().padding(horizontal=16.dp),verticalArrangement=Arrangement.spacedBy(8.dp),contentPadding=PaddingValues(bottom=16.dp)){
            item{Text(title,fontSize=20.sp,fontWeight=FontWeight.Bold);Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){NuRing(total,goal,if(metric=="waterMl")nutritionBlue(dark) else colors.gold,colors);Text(nuFmt(total)+" / "+nuFmt(goal),color=colors.text,fontWeight=FontWeight.Bold)}}
            items(records){row->NuRecordCard(row,colors,dark){onOpen(row)}}
            if(records.isEmpty())item{Text("Нет записей",color=colors.muted)}
        }
    }
}
