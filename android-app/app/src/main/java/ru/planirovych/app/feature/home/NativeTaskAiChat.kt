package ru.planirovych.app.feature.home

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.text.Html
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.RepeatMode
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.collect
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.geometry.Offset
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.util.Locale
import java.util.UUID
import ru.planirovych.app.data.model.*
import ru.planirovych.app.planik.PlanikLiveActivity

internal data class TaskChatColors(
    val bg:Color,val panel:Color,val text:Color,val secondary:Color,
    val border:Color,val user:Color,val userEnd:Color,val userText:Color,
    val assistant:Color,val assistantText:Color,val accent:Color
)
internal fun chatColors(dark:Boolean)=if(dark)TaskChatColors(
    // Mini App: dark slate thread, dark header, indigo-blue user messages
    Color(0xFF0D1628),Color(0xFF0B1222),Color(0xFFE2E8F0),
    Color(0xFF94A3B8),Color(0xFF364358),
    Color(0xFF1E3A8A),Color(0xFF312E81),Color(0xFFF8FAFC),
    Color(0xFF1E293B),Color(0xFFF1F5F9),Color(0xFFC4B5FD)
) else TaskChatColors(
    // Mini App: white header, pale thread, blue user, cyan AI responses
    Color(0xFFF8FAFC),Color.White,Color(0xFF172033),
    Color(0xFF64748B),Color(0xFFDBE3EF),
    Color(0xFF2563EB),Color(0xFF4F46E5),Color.White,
    Color(0xFFCFFAFE),Color(0xFF164E63),Color(0xFF6D28D9)
)

internal data class ReplyTarget(val id:String,val role:String,val content:String)

internal fun serializeTaskAiReply(question:String,target:ReplyTarget?):String{
    if(target==null)return question
    val payload=buildJsonObject{
        put("messageId",target.id)
        put("role",target.role)
        put("quotedText",target.content.take(12000))
        put("attachmentMessageId",target.id.ifBlank{null}?.let{JsonPrimitive(it)} ?: JsonNull)
        put("attachmentNames",JsonArray(emptyList()))
        put("generatedDocumentId",JsonNull)
    }
    return "[[PLANNER_AI_REPLY_BEGIN]]\n"+payload.toString()+
        "\n[[PLANNER_AI_REPLY_END]]\n"+question
}
internal fun messageDisplayContent(text:String):String {
    val end="\n[[PLANNER_AI_REPLY_END]]\n"
    if(text.startsWith("[[PLANNER_AI_REPLY_BEGIN]]\n")&&text.contains(end))
        return text.substringAfter(end)
    return text
}
internal fun isChatAttachmentAllowed(name:String):Boolean =
    Regex("(?i)\\.(pdf|docx|xls|xlsx|png|jpe?g|webp|gif|txt)$").containsMatchIn(name)

@Composable
fun NativeTaskAiChat(task:Task,vm:HomeViewModel,dark:Boolean,onClose:()->Unit,
    onOpenTaskReference:((String)->Unit)={}){
    val c=remember(dark){chatColors(dark)}
    val ctx=LocalContext.current
    val planikLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { vm.reconcileAfterPlanik() }
    val ui by vm.taskAi.collectAsStateWithLifecycle()
    val home by vm.state.collectAsStateWithLifecycle()
    val wardrobe by vm.mascotWardrobe.collectAsStateWithLifecycle()
    LaunchedEffect(home.user?.id){if(showChatMascot)vm.refreshMascotWardrobe(home.user?.id)}
    val taskTitles=remember(home.tasks){home.tasks.associate{it.id to it.title}}
    val completedTaskIds=remember(home.tasks){
        home.tasks.filter{it.status==TaskStatus.DONE}.map{it.id}.toSet()
    }
    val scope=rememberCoroutineScope()
    val listState= rememberLazyListState()
    var draft by remember(task.id){mutableStateOf("")}
    var model by rememberSaveable(task.id){mutableStateOf("gpt-6-luna")}
    var showCapabilities by remember(task.id){mutableStateOf(false)}
    var modelMenu by remember{mutableStateOf(false)}
    var reply by remember{mutableStateOf<ReplyTarget?>(null)}
    val files=remember(task.id){mutableStateListOf<TaskAiFile>()}
    var attaching by remember{mutableStateOf(false)}
    var sendingId by remember(task.id){mutableStateOf<String?>(null)}
    var sendingQuestion by remember(task.id){mutableStateOf<String?>(null)}
    var sendingDisplay by remember(task.id){mutableStateOf<String?>(null)}
    var attachmentError by remember(task.id){mutableStateOf<String?>(null)}
    var pendingRetry by remember(task.id){mutableStateOf(false)}
    var voiceSendSerial by remember(task.id){mutableIntStateOf(0)}
    val speechInput=rememberAiChatSpeechInput(
        dark=dark,transcribe=vm::transcribeVoice,
        onRecognized={spoken,sendImmediately->
            draft=appendAiDictation(draft,spoken)
            attachmentError=null
            pendingRetry=false
            if(sendImmediately)voiceSendSerial++
        },
        onError={message->attachmentError=message}
    )
    // The composer is a draft, not a progress indicator. Keep an exact snapshot
    // only for recovery after a failed request.
    var queuedDraft by remember(task.id){mutableStateOf<String?>(null)}
    var queuedFiles by remember(task.id){mutableStateOf<List<TaskAiFile>>(emptyList())}
    var queuedReply by remember(task.id){mutableStateOf<ReplyTarget?>(null)}
    val busy=ui.taskId==task.id && ui.busy
    // Scheduled AI actions are independent of autonomous monitoring.
    val triggers=if(ui.taskId==task.id)
        ui.monitoringTriggers else emptyList()
    val monitoringStatuses=if(ui.taskId==task.id)
        ui.monitoringStatuses else emptyList()
    var monitoringPanelOpen by remember(task.id){mutableStateOf(false)}
    var cancellingTriggerId by remember(task.id){mutableStateOf<String?>(null)}
    var currentTime by remember(task.id){mutableLongStateOf(System.currentTimeMillis())}
    val messages=if(ui.taskId==task.id)ui.messages else emptyList()
    val error=if(ui.taskId==task.id)ui.error else null
    val modelOptions=listOf(
        "gpt-6-luna" to "GPT-6 Luna",
        "gpt-6.1-terra" to "GPT-6.1 Terra",
        "gpt-6.1-sol" to "GPT-6.1 Sol"
    )
    val canMonitor=task.taskType==TaskType.TASK &&
        task.parentTaskId==null && !task.isCollaborative
    val displayModel=if(task.aiMonitoringEnabled)
        task.aiMonitoringModel?:"gpt-6-luna" else model
    val modelLabel=modelOptions.firstOrNull{it.first==displayModel}
        ?.second?:"GPT-6 Luna"
    LaunchedEffect(task.id,task.aiMonitoringEnabled,task.aiMonitoringModel){
        if(task.aiMonitoringEnabled)model=task.aiMonitoringModel?:"gpt-6-luna"
    }
    fun changeMonitoring(enabled:Boolean){
        if(!canMonitor || home.taskBusy)return
        vm.saveTask(task.id,kotlinx.serialization.json.buildJsonObject{
            put("aiMonitoringEnabled",enabled)
            put("aiMonitoringModel",if(enabled)model else displayModel)
        }){
            vm.refreshTaskAiMonitoring(task.id)
        }
    }
    LaunchedEffect(task.id){
        vm.openTaskAi(task.id)
        while(isActive){
            delay(4000)
            vm.syncTaskAiHistory(task.id)
        }
    }
    DisposableEffect(task.id){onDispose{vm.closeTaskAi()}}
    LaunchedEffect(task.id){
        while(isActive){
            vm.refreshTaskAiMonitoring(task.id)
            currentTime=System.currentTimeMillis()
            delay(30_000)
        }
    }
    val picker=rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ){uris->
        if(uris.isNotEmpty())scope.launch{
            attaching=true
            attachmentError=null
            try {
                val loaded=withContext(Dispatchers.IO) {
                    uris.map{uri->
                        val name=ctx.contentResolver.query(
                            uri,arrayOf(OpenableColumns.DISPLAY_NAME),
                            null,null,null)?.use{
                                if(it.moveToFirst())it.getString(0) else null
                            } ?: uri.lastPathSegment?.substringAfterLast('/') ?: "Файл"
                        if(!isChatAttachmentAllowed(name))
                            throw IllegalArgumentException("Поддерживаются PDF, DOCX, XLS/XLSX, TXT и изображения.")
                        val bytes=ctx.contentResolver.openInputStream(uri)?.use{it.readBytes()}
                            ?: throw IllegalStateException("Файл недоступен")
                        if(bytes.isEmpty()||bytes.size>8*1024*1024)
                            throw IllegalArgumentException("Размер каждого файла: от 1 байта до 8 МБ.")
                        TaskAiFile(name,ctx.contentResolver.getType(uri)
                            ?: "application/octet-stream",bytes)
                    }
                }
                if(files.size+loaded.size>3)
                    attachmentError="Можно прикрепить не более трёх файлов."
                else files.addAll(loaded)
            }catch(e:Throwable){
                attachmentError=e.message?:"Не удалось прикрепить файл"
            }finally{attaching=false}
        }
    }
    fun sendMessage(){
        if(busy||attaching||(draft.isBlank()&&files.isEmpty()))return
        val question=draft.trim().ifBlank{
            "Пользователь отправил сообщение с вложением. Проанализируй содержимое файлов."
        }
        val outgoing=serializeTaskAiReply(question,reply)
        val fileNames=files.map{it.name}
        val display=serializeTaskAiReply(if(fileNames.isEmpty())question else
            question+"\n\n📎 Файлы: "+fileNames.joinToString(", "),reply)
        val id=if(pendingRetry&&sendingQuestion==outgoing) sendingId
            ?:UUID.randomUUID().toString() else UUID.randomUUID().toString()
        sendingId=id
        sendingQuestion=outgoing
        sendingDisplay=display
        pendingRetry=false
        val fileSnapshot=files.toList()
        queuedDraft=draft
        queuedFiles=fileSnapshot
        queuedReply=reply
        // Clear immediately after dispatch, like MiniApp's clearDraft().
        // The request payload, uploads and optimistic bubble use snapshots.
        draft=""
        files.clear()
        reply=null
        vm.sendTaskAi(task.id,id,outgoing,model,fileSnapshot,
            userMessage=display){
            queuedDraft=null
            queuedFiles=emptyList()
            queuedReply=null
            sendingId=null
            sendingQuestion=null
            sendingDisplay=null
            pendingRetry=false
        }
    }
    LaunchedEffect(ui.busy,ui.error,ui.taskId){
        if(!ui.busy&&ui.error!=null&&ui.taskId==task.id){
            pendingRetry=true
            // An unsuccessful send must not silently discard the user's input.
            if(draft.isBlank())queuedDraft?.let{draft=it}
            if(files.isEmpty())files.addAll(queuedFiles)
            if(reply==null)reply=queuedReply
        }
    }
    // The existing history must appear at its last message immediately.
    // Do not animate through the entire transcript on first opening.
    var headerHidden by remember(task.id){mutableStateOf(false)}
    var composerHeightPx by remember(task.id){mutableIntStateOf(0)}
    val composerBottomPadding=with(LocalDensity.current){
        if(composerHeightPx>0)composerHeightPx.toDp()+48.dp else 132.dp
    }
    var historyPositioned by remember(task.id){mutableStateOf(false)}
    LaunchedEffect(task.id){
        var previousIndex:Int?=null
        var previousOffset=0
        var movement=0
        snapshotFlow{
            Triple(listState.firstVisibleItemIndex,
                listState.firstVisibleItemScrollOffset,
                listState.isScrollInProgress)
        }.distinctUntilChanged().collect{(index,offset,isScrolling)->
            val oldIndex=previousIndex
            if(oldIndex!=null && historyPositioned && isScrolling){
                val delta=if(index==oldIndex)offset-previousOffset
                    else (index-oldIndex).coerceIn(-3,3)*36
                if(delta!=0){
                    movement=if((delta>0 && movement<0) ||
                        (delta<0 && movement>0))0 else movement
                    movement=(movement+delta).coerceIn(-80,80)
                    if(movement>18){headerHidden=true;movement=0}
                    else if(movement< -18){headerHidden=false;movement=0}
                }
            }else if(!isScrolling)movement=0
            previousIndex=index
            previousOffset=offset
        }
    }
    var lastItemCount by remember(task.id){mutableIntStateOf(0)}
    val latestAssistant=messages.lastOrNull{it.role=="assistant"}?.let{it.id to it.content}
    var previousAssistant by remember(task.id){
        mutableStateOf<Pair<String?,String>?>(null)
    }
    LaunchedEffect(task.id,ui.taskId,ui.loading,messages.size,busy,sendingDisplay,
        monitoringStatuses.size,triggers.size,ui.lastActionReports.size,latestAssistant){
        if(ui.taskId!=task.id || ui.loading)return@LaunchedEffect
        val currentCount=messages.size+
            (if(ui.lastActionReports.isNotEmpty())1 else 0)+
            (if(monitoringStatuses.isNotEmpty())1 else 0)+
            (if(triggers.isNotEmpty())1 else 0)+
            (if(busy&&sendingDisplay!=null)1 else 0)+(if(busy)1 else 0)+
            (if(busy&&ui.streamText.isNotEmpty())1 else 0)
        val receivedAssistant=latestAssistant!=null && latestAssistant!=previousAssistant
        if(!historyPositioned){
            if(currentCount>0)listState.scrollToItem(currentCount-1)
            historyPositioned=true
        }else if(currentCount>0 && receivedAssistant){
            // Incoming AI responses should always become visible, independent
            // of the old scroll position and any progress-card replacement.
            listState.scrollToItem(currentCount-1)
        }else if(currentCount>lastItemCount && currentCount>0){
            val lastVisible=listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1
            val nearBottom=lastVisible >= (lastItemCount-2).coerceAtLeast(0)
            if(busy || nearBottom)listState.scrollToItem(currentCount-1)
        }
        previousAssistant=latestAssistant
        lastItemCount=currentCount
    }

    LaunchedEffect(voiceSendSerial){
        if(voiceSendSerial>0)sendMessage()
    }
    Dialog(onDismissRequest=onClose,
        properties=DialogProperties(usePlatformDefaultWidth=false)){
        Surface(Modifier.fillMaxSize().imePadding(),color=c.bg,
            shape=RoundedCornerShape(0.dp)){
            Column(Modifier.fillMaxSize().background(
                Brush.verticalGradient(if(dark)
                    listOf(c.bg,Color(0xFF101B30))
                    else listOf(Color(0xFFF2F7FF),Color(0xFFF0F4FF),Color(0xFFEDF5FF))
                ))){
                AnimatedVisibility(
                    visible=!headerHidden,
                    enter=expandVertically(animationSpec=tween(170))+fadeIn(),
                    exit=shrinkVertically(animationSpec=tween(150))+fadeOut()
                ){
                Row(Modifier.fillMaxWidth()
                    .background(c.panel.copy(alpha=if(dark).86f else .93f))
                    .padding(horizontal=10.dp,vertical=8.dp),
                    verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.spacedBy(7.dp)){
                    val controlBg=if(dark)Color(0xE11B2A43) else Color(0xF2FFFFFF)
                    val controlBorder=if(dark)Color(0xFF3B4C67) else Color(0xFFDCE3EF)
                    Box(Modifier.weight(1.04f)){
                        Row(Modifier.fillMaxWidth().height(53.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(controlBg)
                            .border(1.dp,controlBorder,RoundedCornerShape(14.dp))
                            .clickable(enabled=!task.aiMonitoringEnabled){modelMenu=true}
                            .padding(horizontal=9.dp),
                            verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            Box(Modifier.size(8.dp).background(Color(0xFFA779ED),CircleShape))
                            Column(Modifier.weight(1f),
                                verticalArrangement=Arrangement.spacedBy(3.dp)){
                                Text("МОДЕЛЬ ИИ",color=c.secondary,fontSize=9.sp,
                                    fontWeight=FontWeight.Bold)
                                Text(modelLabel,color=c.text,fontSize=12.sp,
                                    maxLines=1,overflow=TextOverflow.Ellipsis,
                                    fontWeight=FontWeight.Bold)
                            }
                            Icon(Icons.Default.ExpandMore,null,tint=c.secondary,
                                modifier=Modifier.size(15.dp))
                        }
                        DropdownMenu(expanded=modelMenu && !task.aiMonitoringEnabled,
                            onDismissRequest={modelMenu=false}){
                            modelOptions.forEach{(key,title)->
                                DropdownMenuItem(text={Text(title)},
                                    onClick={model=key;modelMenu=false},
                                    trailingIcon={if(model==key)
                                        Icon(Icons.Default.Check,null,tint=c.accent)})
                            }
                        }
                    }
                    Row(Modifier.weight(1.2f).height(53.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(controlBg)
                        .border(1.dp,controlBorder,RoundedCornerShape(14.dp))
                        .clickable(enabled=canMonitor){
                            vm.refreshTaskAiMonitoring(task.id)
                            monitoringPanelOpen=true
                        }
                        .padding(start=9.dp,end=3.dp),
                        verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.spacedBy(3.dp)){
                        Column(Modifier.weight(1f),
                            verticalArrangement=Arrangement.spacedBy(3.dp)){
                            Text("РЕЖИМ",fontSize=9.sp,color=c.secondary,
                                fontWeight=FontWeight.Bold)
                            Text(if(task.aiMonitoringEnabled)"Автомониторинг" else "По запросу",
                                fontSize=11.sp,color=c.text,fontWeight=FontWeight.Bold,
                                maxLines=1,overflow=TextOverflow.Ellipsis)
                        }
                        Switch(checked=task.aiMonitoringEnabled,
                            onCheckedChange={changeMonitoring(it)},
                            enabled=canMonitor&&!home.taskBusy,
                            modifier=Modifier.scale(.72f).width(39.dp))
                    }
                    IconButton(onClick={showCapabilities=true},modifier=Modifier.size(32.dp)) {
                        Icon(Icons.Default.AutoAwesome,"Возможности ИИ",tint=c.accent,modifier=Modifier.size(19.dp))
                    }
                    Box(Modifier.size(33.dp).clip(CircleShape)
                        .background(controlBg).border(1.dp,controlBorder,CircleShape)
                        .clickable(onClick=onClose),contentAlignment=Alignment.Center){
                        Icon(Icons.Default.Close,"Закрыть чат задачи",tint=c.text,
                            modifier=Modifier.size(19.dp))
                    }
                }
                }
                Box(Modifier.weight(1f)){
                    if(ui.taskId==task.id && ui.loading){
                        CircularProgressIndicator(Modifier.align(Alignment.Center))
                    }else if(messages.isEmpty()&&!busy){
                        Column(Modifier.align(Alignment.Center).padding(25.dp),
                            horizontalAlignment=Alignment.CenterHorizontally,
                            verticalArrangement=Arrangement.spacedBy(12.dp)){
                            Icon(Icons.Default.AutoAwesome,null,tint=c.accent,
                                modifier=Modifier.size(42.dp))
                            Text("Начните разговор о задаче",
                                color=c.text,fontWeight=FontWeight.Bold)
                            Text("ИИ видит контекст задачи и может помогать с её выполнением.",
                                color=c.secondary,fontSize=12.sp,
                                textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                            TextButton(onClick={showCapabilities=true}){Text("Возможности ИИ",color=c.accent)}
                        }
                    }
                    LazyColumn(state=listState,
                        modifier=Modifier.fillMaxSize().alpha(if(historyPositioned)1f else 0f),
                        contentPadding=PaddingValues(start=12.dp,end=12.dp,
                            top=12.dp,bottom=composerBottomPadding),
                        verticalArrangement=Arrangement.spacedBy(12.dp)){
                        items(messages,key={m->m.id?:m.role+"-"+messages.indexOf(m)}){
                            message->
                            if(message.messageKind=="MONITOR_ACTION"){
                                NativeMonitoringActionPill(message.content,c)
                            }else TaskChatBubble(message,c,ctx,
                                onReply={reply=ReplyTarget(message.id.orEmpty(),
                                    message.role,message.content)},
                                proposalVm=vm,
                                actionTaskId=task.id,actionTaskModel=model,
                                onProposalAction={id,action,indices,finished->
                                    vm.applyTaskAiProposal(task.id,id,action,indices,finished)
                                },
                                actionBusy=ui.actionBusy,
                                taskTitles=taskTitles,completedTaskIds=completedTaskIds,
                                onOpenTaskReference=onOpenTaskReference,
                                onOpenDocument={id->vm.getTaskAiDocumentLink(id){url->
                                    val parsed=Uri.parse(url)
                                    if(parsed.scheme=="https"||parsed.scheme=="http")
                                        runCatching{ctx.startActivity(
                                            Intent(Intent.ACTION_VIEW,parsed))}
                                }},
                                onResolveDocumentLink={id,ready->
                                    vm.getTaskAiDocumentLink(id,ready)
                                })
                        }
                        if(ui.lastActionReports.isNotEmpty())item(key="ai-last-actions"){
                            Column(verticalArrangement=Arrangement.spacedBy(6.dp)){
                                ui.lastActionReports.forEach{report->
                                    NativeMonitoringActionPill(report,c)
                                }
                            }
                        }
                        if(monitoringStatuses.isNotEmpty())item(key="monitoring-status-cards"){
                            NativeMonitoringStatusChips(monitoringStatuses,c)
                        }
                        if(triggers.isNotEmpty())item(key="monitoring-active-triggers"){
                            NativeMonitoringTriggerChips(triggers,currentTime,c,cancellingTriggerId){triggerId->
                                if(cancellingTriggerId==null){
                                    cancellingTriggerId=triggerId
                                    vm.cancelTaskAiMonitoringTrigger(task.id,triggerId){
                                        cancellingTriggerId=null
                                    }
                                }
                            }
                        }
                        if(busy&&sendingDisplay!=null)item(key="pending-user"){
                            TaskChatBubble(TaskAiChatMessage(role="user",
                                content=sendingDisplay.orEmpty()),c,ctx,
                                onReply={},pending=true)
                        }
                        if(busy&&ui.streamText.isNotEmpty())item(key="assistant-stream"){
                            TaskChatBubble(TaskAiChatMessage(role="assistant",content=ui.streamText),c,ctx,
                                onReply={},pending=true)
                        }
                        if(busy)item(key="assistant-thinking"){
                            NativeTaskAiProgressChip(ui.progressStatus?:"analyzing_request",c)
                        }
                    }
                // The launcher shares the website SVG/CSS and does not take
                // space inside the existing three-button Compose composer.
                val composerHeight = with(LocalDensity.current) {
                    composerHeightPx.toDp()
                }
                if(showChatMascot)PlanikNativeLauncher(
                    enabled = !busy,
                    dark = dark,
                    skinId = wardrobe?.plannerSkin(home.user?.id) ?: "classic",
                    mode = nativeChatMascotMode(busy,ui.streamText.isNotBlank(),ui.progressStatus),
                    modifier = Modifier.align(Alignment.BottomEnd)
                        .padding(end = 0.dp, bottom = (composerHeight - 29.dp).coerceAtLeast(0.dp)),
                    onClick = {
                        planikLauncher.launch(PlanikLiveActivity.intent(
                            ctx, taskId = task.id, expectedUserId = home.user?.id
                        ))
                    }
                )

                Column(Modifier.align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(start=12.dp,end=12.dp,bottom=10.dp)
                    .onSizeChanged{composerHeightPx=it.height},
                    verticalArrangement=Arrangement.spacedBy(7.dp)){
                    if(reply!=null){
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp))
                            .background(c.accent.copy(alpha=.11f)).padding(9.dp),
                            verticalAlignment=Alignment.CenterVertically){
                            Icon(Icons.Default.Reply,null,tint=c.accent,
                                modifier=Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(messageDisplayContent(reply!!.content),
                                Modifier.weight(1f),color=c.secondary,maxLines=2,
                                overflow=TextOverflow.Ellipsis,fontSize=11.sp)
                            IconButton(onClick={reply=null},
                                modifier=Modifier.size(25.dp)){
                                Icon(Icons.Default.Close,"Отменить ответ",
                                    tint=c.secondary,modifier=Modifier.size(15.dp))
                            }
                        }
                    }
                    if(files.isNotEmpty()){
                        NativeAiAttachmentTiles(files.toList(),c){file->
                            if(!busy)files.remove(file)
                        }
                    }
                    (attachmentError?:error)?.let{message->
                        Row(verticalAlignment=Alignment.CenterVertically){
                            Text(message,Modifier.weight(1f),fontSize=11.sp,
                                color=Color(0xFFFB7185),maxLines=4)
                            IconButton(onClick={
                                attachmentError=null;vm.clearTaskAiError()
                            },modifier=Modifier.size(26.dp)){
                                Icon(Icons.Default.Close,null,tint=c.secondary,
                                    modifier=Modifier.size(14.dp))
                            }
                        }
                    }
                    NativeAiComposerBar(
                        value=draft,
                        onValueChange={draft=it;pendingRetry=false},
                        enabled=!busy,colors=c,placeholder="Сообщение ИИ…",
                        background=if(dark)c.panel else Color.White,
                        controlBorder=c.border,
                        controlSpacing=5.dp,compact=true,leading={
                        Box(Modifier.size(44.dp).clip(CircleShape)
                            .background(Color.Transparent)
                            .clickable(enabled=!busy&&!attaching){
                                picker.launch(arrayOf("*/*"))
                            },contentAlignment=Alignment.Center){
                            TaskChatPaperclip(c.accent)
                        }
                        }
                    ) {
                        AiChatMicrophoneButton(
                            enabled=!busy&&!attaching,
                            background=Color.Transparent,
                            border=Color.Transparent,tint=c.accent,onClick=speechInput
                        )
                        val canSend=!busy&&!attaching&&(draft.isNotBlank()||files.isNotEmpty())
                        Box(Modifier.size(44.dp).clip(CircleShape)
                            .background(if(canSend)Brush.horizontalGradient(
                                listOf(Color(0xFFB58BEF),Color(0xFFA477E8)))
                                else Brush.linearGradient(listOf(c.border,c.border)))
                            .clickable(enabled=canSend){sendMessage()},
                            contentAlignment=Alignment.Center){
                            if(busy)CircularProgressIndicator(Modifier.size(19.dp),
                                strokeWidth=2.dp,color=Color.White)
                            else Icon(Icons.Default.ArrowUpward,"Отправить сообщение",tint=Color.White,modifier=Modifier.size(23.dp))
                        }
                    }
                    if(pendingRetry && !busy){
                        Text("Ответ мог сохраниться на сервере. При повторе используется тот же ID запроса.",
                            color=c.secondary,fontSize=10.sp)
                    }
                }
                }
            }
        }
    }
    if(showCapabilities)NativeCapabilitiesDialog(CapabilitiesKind.TASK,dark){showCapabilities=false}
    if(monitoringPanelOpen){
        AlertDialog(onDismissRequest={monitoringPanelOpen=false},
            containerColor=c.panel,
            title={Text("Автомониторинг",color=c.text,fontWeight=FontWeight.Bold)},
            text={
                Column(Modifier.heightIn(max=430.dp)
                    .verticalScroll(rememberScrollState()),
                    verticalArrangement=Arrangement.spacedBy(10.dp)){
                    Text(if(task.aiMonitoringEnabled)
                        "Автомониторинг задачи включён"
                        else "Автомониторинг задачи выключен",
                        color=c.secondary,fontSize=12.sp)
                    if(monitoringStatuses.isEmpty())Text("Пока нет статусов.",
                        color=c.secondary,fontSize=12.sp)
                    monitoringStatuses.forEach{status->
                        Column(Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.bg).padding(11.dp)){
                            Text(status.label,color=c.text,
                                fontSize=12.sp,fontWeight=FontWeight.SemiBold)
                            status.detail?.takeIf{it.isNotBlank()}?.let{
                                Text(it,color=c.secondary,fontSize=11.sp)
                            }
                            status.createdAt?.let{
                                Text(it.take(16).replace('T',' '),
                                    color=c.secondary,fontSize=10.sp)
                            }
                        }
                    }
                }
            },
            confirmButton={TextButton(onClick={monitoringPanelOpen=false}){
                Text("Закрыть")
            }})
    }
}

@Composable
internal fun TaskChatBubble(message:TaskAiChatMessage,c:TaskChatColors,
    context:Context,onReply:()->Unit,pending:Boolean=false,
    onProposalAction:(String,String,List<Int>?,(JsonObject?)->Unit)->Unit=
        {_,_,_,finished->finished(null)},
    actionBusy:Boolean=false,
    onOpenDocument:(String)->Unit={},
    onResolveDocumentLink:(String,(String)->Unit)->Unit={_,_->},
    generalChat:Boolean=false,proposalVm:HomeViewModel?=null,
    taskTitles:Map<String,String> = emptyMap(),
    completedTaskIds:Set<String> = emptySet(),
    onOpenTaskReference:((String)->Unit)?=null,
    onOpenMonitoredTaskAi:((String)->Unit)?=null,
    actionTaskId:String?=null,actionTaskModel:String="gpt-6-luna"){
    val billingProfile = proposalVm?.state?.collectAsStateWithLifecycle()?.value?.user
    val isUser=message.role=="user"
    val rawContent=messageDisplayContent(message.content)
    val (content,attachmentNames)=splitNativeAiMessageAttachments(rawContent)
    // Preview can end halfway through a **bold** delimiter. Hide the stray
    // marker and close the open pair only for formatted rendering.
    val previewContent=if(pending && !isUser){
        val prefix=if(content.endsWith("*") && !content.endsWith("**"))
            content.dropLast(1) else content
        if((prefix.split("**").size-1) % 2 == 1){
            if(prefix.endsWith("**")) prefix.dropLast(2) else prefix+"**"
        }else prefix
    }else content
    Row(Modifier.fillMaxWidth(),
        horizontalArrangement=if(isUser)Arrangement.End else Arrangement.Start){
        // Shared 5%-smaller message geometry for AI/user in both chat surfaces.
        Column(Modifier.widthIn(max=365.dp)
            .fillMaxWidth(.92f),
            horizontalAlignment=if(isUser)Alignment.End else Alignment.Start,
            verticalArrangement=Arrangement.spacedBy(3.dp)){
            val bubbleShape=RoundedCornerShape(
                topStart=22.dp,topEnd=22.dp,
                bottomEnd=if(isUser)8.dp else 22.dp,
                bottomStart=if(isUser)22.dp else 8.dp)
            // Mini App has filled bubbles; neither messages nor the dialog
            // have violet outlines. Only action/monitor chips keep soft edges.
            Column(Modifier.fillMaxWidth().clip(bubbleShape).background(
                    brush=if(isUser)Brush.linearGradient(listOf(c.user,c.userEnd))
                        else Brush.linearGradient(listOf(c.assistant,c.assistant))
                ).padding(horizontal=14.dp,vertical=12.dp),
                verticalArrangement=Arrangement.spacedBy(7.dp)){
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,
                        verticalAlignment=Alignment.CenterVertically){
                        Text(message.authorName ?: if(isUser)"Вы" else "ИИ",
                            color=if(isUser)c.userText.copy(alpha=.93f)
                                else c.assistantText.copy(alpha=.88f),
                            fontSize=12.sp,fontWeight=FontWeight.Bold)
                        if(pending)Text(if(isUser)"Отправляется…" else "ИИ отвечает…",
                            color=if(isUser)c.userText.copy(alpha=.7f)else c.secondary,
                            fontSize=9.sp)
                        else IconButton(onClick={
                            val clipboard=context.getSystemService(
                                Context.CLIPBOARD_SERVICE) as ClipboardManager
                            clipboard.setPrimaryClip(ClipData.newPlainText("Чат Планировыч",content))
                            Toast.makeText(context,"Скопировано",Toast.LENGTH_SHORT).show()
                        },modifier=Modifier.size(25.dp)){
                            Icon(Icons.Default.ContentCopy,"Копировать",
                                tint=if(isUser)c.userText.copy(alpha=.76f)
                                    else c.secondary,modifier=Modifier.size(14.dp))
                        }
                    }
                    if(!isUser) NativeAiFormattedMessage(
                        text=previewContent,textColor=c.assistantText,
                        linkColor=if(c.bg.red>.5f)Color(0xFF0369A1) else Color(0xFF67E8F9),
                        fontSize=14.sp,
                        taskTitles=taskTitles,
                        completedTaskIds=completedTaskIds,
                        onOpenTaskReference=onOpenTaskReference)
                    else Text(content,color=c.userText,fontSize=14.sp,lineHeight=22.sp)
                    if(attachmentNames.isNotEmpty()){
                        NativeAiMessageAttachmentTiles(attachmentNames,c)
                    }
                    message.monitoringTaskId?.takeIf{
                        generalChat && onOpenMonitoredTaskAi!=null
                    }?.let{monitoredTaskId->
                        // Same compact white/ink chip as the AI task references.
                        val light=c.assistantText.red<.5f
                        val chipBg=if(light)Color.White else Color(0xFF1B4255)
                        val chipInk=if(light)Color(0xFF172238) else Color(0xFFE0F7FF)
                        val frame=RoundedCornerShape(18.dp)
                        Row(Modifier.widthIn(max=310.dp)
                            .alpha(if(monitoredTaskId in completedTaskIds).62f else 1f)
                            .clip(frame).background(chipBg)
                            .border(1.dp,if(light)Color(0xFFDCE5EE)
                                else Color(0xFF35778C),frame)
                            .clickable{onOpenMonitoredTaskAi?.invoke(monitoredTaskId)}
                            .padding(horizontal=9.dp,vertical=5.dp),
                            verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(5.dp)){
                            Text("↗",fontSize=12.sp,color=chipInk,
                                fontWeight=FontWeight.Bold)
                            Text("Ответить в чате задачи",color=chipInk,
                                fontWeight=FontWeight.SemiBold,fontSize=10.sp,
                                textDecoration=if(monitoredTaskId in completedTaskIds)
                                    androidx.compose.ui.text.style.TextDecoration.LineThrough
                                    else androidx.compose.ui.text.style.TextDecoration.None,
                                maxLines=1,overflow=TextOverflow.Ellipsis)
                        }
                    }
                    if(message.messageKind=="MONITOR_ACTION"){
                        Text("Действие автомониторинга",color=c.secondary,fontSize=10.sp)
                    }
                    if(!isUser && (message.webSearchUsed || message.webSources.isNotEmpty())){
                        HorizontalDivider(color=c.border.copy(alpha=.5f))
                        Row(verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(5.dp)){
                            Icon(Icons.Default.Public,null,tint=c.secondary,
                                modifier=Modifier.size(13.dp))
                            Text("Поиск в интернете",color=c.assistantText,
                                fontSize=11.sp,fontWeight=FontWeight.SemiBold)
                        }
                        // MiniApp WebCitations: small underlined numbered links,
                        // not a full-width list of article titles.
                        val validSources=message.webSources.filter{(_,url)->
                            Uri.parse(url).scheme.equals("https",ignoreCase=true)
                        }
                        if(validSources.isEmpty()){
                            Text("Поиск выполнен, но сервис не передал ссылки на источники.",
                                color=c.secondary,fontSize=11.sp,lineHeight=15.sp)
                        }else{
                            FlowRow(horizontalArrangement=Arrangement.spacedBy(10.dp),
                                verticalArrangement=Arrangement.spacedBy(4.dp)){
                                validSources.forEachIndexed{index,(_,url)->
                                    Text("[${index+1}]",
                                        modifier=Modifier.clickable {
                                            runCatching{context.startActivity(
                                                Intent(Intent.ACTION_VIEW,Uri.parse(url)))}
                                        },
                                        color=c.assistantText,fontSize=12.sp,
                                        textDecoration=androidx.compose.ui.text.style.TextDecoration.Underline,
                                        maxLines=1)
                                }
                            }
                        }
                    }
                    message.taskProposal?.let{proposal->
                        proposalVm?.let{NativeAiTaskProposalCard(
                            proposal,c,actionBusy,it,onProposalAction)}
                    }
                    if(generalChat && !isUser && !pending) {
                        message.economicProposals?.forEach { entry ->
                            (entry as? JsonObject)?.let { proposal ->
                                proposalVm?.let { vm ->
                                    NativeEconomicAiProposalCard(proposal,c,vm)
                                }
                            }
                        }
                    }
                    message.generatedDocument?.let{doc->
                        val id=(doc["id"] as? JsonPrimitive)?.contentOrNull
                        val fileName=(doc["fileName"] as? JsonPrimitive)?.contentOrNull
                            ?: "Документ ИИ"
                        if(id!=null){
                            val mimeType=(doc["mimeType"] as? JsonPrimitive)?.contentOrNull.orEmpty()
                            if(mimeType.startsWith("image/")){
                                NativeAiGeneratedImageCard(id,fileName,onResolveDocumentLink)
                            }else{
                                OutlinedButton(onClick={onOpenDocument(id)},
                                    shape=RoundedCornerShape(10.dp)){
                                    Icon(Icons.Default.FileDownload,null,
                                        modifier=Modifier.size(15.dp))
                                    Spacer(Modifier.width(5.dp))
                                    Text(fileName,fontSize=11.sp,maxLines=1)
                                }
                            }
                        }
                    }
                    // Native action cards share MiniApp's server-side
                    // drafts, confirmation and idempotency checks.
                    if(!isUser && !pending) proposalVm?.let { actions ->
                        message.telegramSendDraft?.let {
                            NativeTelegramSendCard(actions,it,c)
                        }
                        message.telegramReadDraft?.let {
                            NativeTelegramReadCard(actions,it,c,actionTaskId,actionTaskModel)
                        }
                        if(generalChat){
                            message.assistantSettingsProposalId?.let{NativeAssistantSettingsChip(actions,it,c)}
                            message.telegramSuggestedReply?.let{NativeAssistantReplyChip(actions,it,false,c)}
                            message.mailSuggestedReply?.let{NativeAssistantReplyChip(actions,it,true,c)}
                        }
                        message.mailSendDraft?.let {
                            NativeMailSendCard(actions,it,c)
                        }
                    }
                    message.creditsSpentMilli?.takeIf{it>0 && billingProfile?.subscriptionLimit == null}?.let{
                        Text("ИИ-кредиты: "+String.format(Locale.US,"%.3f",it/1000.0),
                            color=c.secondary,fontSize=9.sp)
                    }
                }
            if(!pending){
                Row(Modifier.padding(top=5.dp),
                    horizontalArrangement=Arrangement.spacedBy(13.dp),
                    verticalAlignment=Alignment.CenterVertically){
                    Row(Modifier.clip(CircleShape).clickable(onClick=onReply)
                        .padding(horizontal=3.dp,vertical=4.dp),
                        verticalAlignment=Alignment.CenterVertically){
                        TaskChatThinArrow(color=c.secondary,forward=false)
                        Spacer(Modifier.width(4.dp))
                        Text("Ответить",fontSize=10.sp,color=c.secondary)
                    }
                    Row(Modifier.clip(CircleShape).clickable {
                        val share=Intent(Intent.ACTION_SEND).apply{
                            type="text/plain"
                            putExtra(Intent.EXTRA_TEXT,content)
                        }
                        runCatching{context.startActivity(
                            Intent.createChooser(share,"Переслать сообщение"))}
                    }.padding(horizontal=3.dp,vertical=4.dp),
                        verticalAlignment=Alignment.CenterVertically){
                        TaskChatThinArrow(color=c.secondary,forward=true)
                        Spacer(Modifier.width(4.dp))
                        Text("Переслать",fontSize=10.sp,color=c.secondary)
                    }
                }
            }
        }
    }
}
private fun Color.isDarkColor():Boolean =
    (red*.299f+green*.587f+blue*.114f)<.52f

@Composable
private fun TaskChatThinArrow(color:Color,forward:Boolean){
    // Deliberately thin 1.4dp stroke, like the Mini App's Lucide reply/share
    // actions. No filled icon button or circular outline.
    Canvas(Modifier.size(16.dp)){
        val direction=if(forward)1f else -1f
        val tip=if(forward).82f else .18f
        val body=if(forward).54f else .46f
        val center=.51f
        val stroke=1.4.dp.toPx()
        drawLine(color,Offset(tip*size.width,center*size.height),
            Offset(body*size.width,.23f*size.height),
            strokeWidth=stroke,cap=StrokeCap.Round)
        drawLine(color,Offset(tip*size.width,center*size.height),
            Offset(body*size.width,.79f*size.height),
            strokeWidth=stroke,cap=StrokeCap.Round)
        drawLine(color,Offset(tip*size.width,center*size.height),
            Offset((.18f+(.64f)*(1-direction)/2f)*size.width,
                center*size.height),
            strokeWidth=stroke,cap=StrokeCap.Round)
    }
}

private val TASK_AI_PROGRESS_LABELS=mapOf(
    "analyzing_request" to "Анализирую запрос",
    "using_chat_history" to "Учитываю историю диалога",
    "searching_subtasks" to "Ищу нужную подзадачу",
    "analyzing_subtasks" to "Анализирую подзадачи",
    "reading_subtask" to "Изучаю детали подзадачи",
    "searching_files" to "Ищу нужный файл",
    "reading_file" to "Изучаю содержимое файла",
    "reading_attachment" to "Изучаю вложение",
    "searching_tasks" to "Ищу задачи",
    "listing_tasks" to "Собираю список задач",
    "reading_task" to "Изучаю задачу",
    "searching_web" to "Ищу в интернете",
    "analyzing_web_results" to "Изучаю найденные источники",
    "analyzing_retrieved_context" to "Анализирую найденные данные",
    "forming_answer" to "Формирую ответ",
    "applying_changes" to "Вношу изменения",
    "generating_image" to "Создаю изображение",
    "editing_image" to "Редактирую изображение",
    "editing_document" to "Редактирую документ"
)

internal fun nativeAiProgressLabel(status:String):String =
    TASK_AI_PROGRESS_LABELS[status.substringBefore(':')] ?: when {
        status.startsWith("searching_notes") -> "Ищу заметки"
        status.startsWith("reading_note") -> "Изучаю заметку"
        status.startsWith("searching_workspace") -> "Ищу информацию"
        else -> "Обрабатываю запрос"
    }

@Composable
internal fun NativeTaskAiProgressChip(status:String,c:TaskChatColors){
    val title=nativeAiProgressLabel(status)
    val cyan=if(c.bg==Color(0xFF0D1628))Color(0xFF67E8F9) else Color(0xFF0891B2)
    val transition=rememberInfiniteTransition(label="ai-status-shimmer")
    val sweep by transition.animateFloat(initialValue=0f,targetValue=3f,
        animationSpec=infiniteRepeatable(tween(1250),RepeatMode.Restart),
        label="status-segment")
    Column {
    Row(Modifier.fillMaxWidth().padding(start=7.dp,top=11.dp,bottom=11.dp),
        verticalAlignment=Alignment.CenterVertically,
        horizontalArrangement=Arrangement.spacedBy(11.dp)){
        Box(Modifier.size(38.dp).clip(CircleShape)
            .background(cyan.copy(alpha=.16f)),
            contentAlignment=Alignment.Center){
            Icon(Icons.Default.AutoAwesome,null,
                tint=cyan,modifier=Modifier.size(21.dp))
        }
        Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(title,color=c.text,fontSize=14.sp,
                fontWeight=FontWeight.Bold,lineHeight=19.sp)
            Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){
                repeat(3){index->
                    val intensity=(1f-kotlin.math.abs(sweep-index))
                        .coerceIn(0f,1f)
                    Box(Modifier.width(30.dp).height(4.dp)
                        .clip(CircleShape)
                        .background(cyan.copy(alpha=.2f+.8f*intensity)))
                }
            }
        }
    }
    if(status=="generating_image" || status=="editing_image"){
        NativeAiImageGeneratingCard()
    }
    }
}

@Composable
private fun NativeMonitoringActionPill(content:String,c:TaskChatColors){
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.Start){
        Row(Modifier.widthIn(max=330.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(c.accent.copy(alpha=.09f))
            .border(1.dp,c.accent.copy(alpha=.2f),RoundedCornerShape(13.dp))
            .padding(horizontal=11.dp,vertical=9.dp),
            verticalAlignment=Alignment.Top,
            horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Icon(Icons.Default.AutoAwesome,null,tint=c.accent,
                modifier=Modifier.size(15.dp))
            Column(verticalArrangement=Arrangement.spacedBy(2.dp)){
                Text("Действие ИИ",color=c.accent,fontWeight=FontWeight.Bold,
                    fontSize=10.sp)
                Text(content,color=c.text,fontSize=12.sp,lineHeight=17.sp)
            }
        }
    }
}
@Composable
private fun NativeMonitoringStatusChips(
    statuses:List<TaskMonitoringStatus>,c:TaskChatColors
){
    Column(verticalArrangement=Arrangement.spacedBy(6.dp)){
        statuses.sortedByDescending{it.createdAt.orEmpty()}.take(3).forEach{status->
            Row(Modifier.fillMaxWidth(),
                horizontalArrangement=Arrangement.Start){
                Row(Modifier.widthIn(max=335.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(c.accent.copy(alpha=.08f))
                    .border(1.dp,c.accent.copy(alpha=.17f),
                        RoundedCornerShape(13.dp))
                    .padding(horizontal=11.dp,vertical=8.dp),
                    verticalAlignment=Alignment.Top,
                    horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    Icon(Icons.Default.CheckCircleOutline,null,
                        tint=c.accent,modifier=Modifier.size(15.dp))
                    Column(verticalArrangement=Arrangement.spacedBy(2.dp)){
                        Text(status.label,color=c.text,fontSize=12.sp,
                            fontWeight=FontWeight.SemiBold)
                        status.detail?.takeIf{it.isNotBlank()}?.let{
                            Text(it,color=c.secondary,fontSize=11.sp,maxLines=4)
                        }
                    }
                }
            }
        }
    }
}
@Composable
private fun NativeMonitoringTriggerChips(
    triggers:List<TaskMonitoringTrigger>,now:Long,c:TaskChatColors,
    cancellingTriggerId:String?,onCancel:(String)->Unit
){
    val dark=c.bg==Color(0xFF0D1628)
    Column(verticalArrangement=Arrangement.spacedBy(7.dp)){
        triggers.take(3).forEachIndexed{index,trigger->
            val due=runCatching{
                java.time.Instant.parse(trigger.dueAt).toEpochMilli()
            }.recoverCatching{
                java.time.OffsetDateTime.parse(trigger.dueAt).toInstant().toEpochMilli()
            }.getOrDefault(now)
            val minutes=((due-now+59_999)/60_000).coerceAtLeast(0)
            val timeText=when{
                minutes>=60->(minutes/60).toString()+" ч"+
                    (if(minutes%60>0)" "+(minutes%60).toString()+" мин" else "")
                minutes>0->minutes.toString()+" мин"
                else->"скоро"
            }
            val accent=when(index){
                0->if(dark)Color(0xFF5CC3BA)else Color(0xFF0F766E)
                1->if(dark)Color(0xFFB9A0DD)else Color(0xFF7351A9)
                else->if(dark)Color(0xFFD7AE74)else Color(0xFF986827)
            }
            val title=trigger.title?.takeIf{it.isNotBlank()}?: "Уточнить по задаче"
            var detailsOpen by remember(trigger.id){mutableStateOf(false)}
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.Start){
                Box{
                    Row(
                        Modifier.clip(CircleShape)
                            .background(accent.copy(alpha=if(dark).14f else .09f))
                            .border(1.dp,accent.copy(alpha=.27f),CircleShape)
                            .clickable{detailsOpen=true}
                            .padding(horizontal=11.dp,vertical=7.dp),
                        horizontalArrangement=Arrangement.spacedBy(6.dp),
                        verticalAlignment=Alignment.CenterVertically
                    ){
                        Icon(Icons.Default.Schedule,null,tint=accent,
                            modifier=Modifier.size(13.dp))
                        Text(title,modifier=Modifier.widthIn(max=195.dp),
                            color=accent,fontSize=11.sp,
                            fontWeight=FontWeight.SemiBold,maxLines=1,
                            overflow=TextOverflow.Ellipsis)
                        Text("· "+timeText,color=accent.copy(alpha=.82f),
                            fontSize=11.sp,maxLines=1)
                        IconButton(
                            onClick={detailsOpen=false;onCancel(trigger.id)},
                            enabled=cancellingTriggerId==null,
                            modifier=Modifier.size(20.dp)
                        ){
                            if(cancellingTriggerId==trigger.id){
                                CircularProgressIndicator(
                                    modifier=Modifier.size(11.dp),
                                    strokeWidth=1.5.dp,color=accent
                                )
                            }else{
                                Icon(Icons.Default.Close,
                                    contentDescription="Отменить: "+title,
                                    modifier=Modifier.size(12.dp),
                                    tint=accent.copy(alpha=.73f))
                            }
                        }
                    }
                    DropdownMenu(
                        expanded=detailsOpen,onDismissRequest={detailsOpen=false},
                        modifier=Modifier.widthIn(max=305.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(c.panel)
                    ){
                        Column(Modifier.padding(horizontal=14.dp,vertical=10.dp)){
                            Text(title,color=c.text,fontSize=13.sp,
                                fontWeight=FontWeight.SemiBold)
                            Spacer(Modifier.height(6.dp))
                            Text(trigger.description?.takeIf{it.isNotBlank()}
                                ?:trigger.question,color=c.secondary,
                                fontSize=12.sp,lineHeight=17.sp)
                            Spacer(Modifier.height(7.dp))
                            Text("Запланировано на "+
                                runCatching{
                                    java.time.Instant.ofEpochMilli(due)
                                        .atZone(java.time.ZoneId.systemDefault())
                                        .format(java.time.format.DateTimeFormatter.ofPattern("d MMM, HH:mm",Locale("ru")))
                                }.getOrDefault(trigger.dueAt),
                                color=c.secondary.copy(alpha=.8f),fontSize=10.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun TaskChatPaperclip(tint:Color){
    // Lucide-style Paperclip, matching MiniAiChatComposer.tsx: Paperclip 17px.
    // Unlike Material AttachFile the line is fine and the orientation is clean.
    Canvas(Modifier.size(18.dp)){
        val x=size.width/24f
        val y=size.height/24f
        val path=Path().apply{
            moveTo(21.44f*x,11.05f*y)
            lineTo(12.25f*x,20.24f*y)
            cubicTo(9.91f*x,22.58f*y,6.09f*x,22.58f*y,3.76f*x,20.24f*y)
            cubicTo(1.42f*x,17.90f*y,1.42f*x,14.09f*y,3.76f*x,11.75f*y)
            lineTo(12.95f*x,2.56f*y)
            cubicTo(14.51f*x,1.0f*y,17.05f*x,1.0f*y,18.61f*x,2.56f*y)
            cubicTo(20.17f*x,4.12f*y,20.17f*x,6.66f*y,18.61f*x,8.22f*y)
            lineTo(9.41f*x,17.41f*y)
            cubicTo(8.63f*x,18.19f*y,7.36f*x,18.19f*y,6.59f*x,17.41f*y)
            cubicTo(5.80f*x,16.63f*y,5.80f*x,15.36f*y,6.59f*x,14.58f*y)
            lineTo(15.07f*x,6.10f*y)
        }
        drawPath(path,tint,style=Stroke(width=1.7.dp.toPx(),
            cap=StrokeCap.Round,join=StrokeJoin.Round))
    }
}

private fun JsonObject.assistantString(key:String)= (this[key] as? JsonPrimitive)?.contentOrNull.orEmpty()
private val assistantRuleNames=mapOf("summaryInstructions" to "Правила сводок","suggestWhen" to "Когда предлагать ответы","suggestHow" to "Как предлагать ответы","autoReplyWhen" to "Когда отвечать автоматически","autoReplyHow" to "Как отвечать автоматически","taskCreationWhen" to "Когда создавать задачи","replyMode" to "Режим ответов")
@Composable private fun NativeAssistantSettingsChip(vm:HomeViewModel,id:String,c:TaskChatColors){
    var proposal by remember(id){mutableStateOf<JsonObject?>(null)}
    var busy by remember(id){mutableStateOf(false)}
    var error by remember(id){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    LaunchedEffect(id){runCatching{vm.assistantSettingsProposal(id)}.onSuccess{proposal=it}.onFailure{error="Не удалось загрузить изменения"}}
    Column(Modifier.fillMaxWidth().border(1.dp,c.border,RoundedCornerShape(12.dp)).padding(10.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
        Text("Настройки ассистента",color=c.text,fontWeight=FontWeight.SemiBold)
        proposal?.let{p->
            Text(p.assistantString("targetLabel"),color=c.secondary,fontSize=11.sp)
            (p["changes"] as? JsonArray).orEmpty().forEach{entry->
                val change=entry as? JsonObject
                if(change!=null){
                    Text(assistantRuleNames[change.assistantString("field")]?:change.assistantString("field"),color=c.text,fontSize=12.sp)
                    Text("Было: "+change.assistantString("before"),color=c.secondary,fontSize=11.sp)
                    Text("Станет: "+change.assistantString("after"),color=c.text,fontSize=12.sp)
                }
            }
            val status=p.assistantString("status")
            OutlinedButton(enabled=!busy&&status=="PENDING",onClick={busy=true;scope.launch{try{proposal=vm.applyAssistantSettingsProposal(id)}catch(e:Exception){error="Не удалось применить настройки"}finally{busy=false}}}){
                Text(when(status){"APPLIED"->"✓ Применено";"CONFLICT"->"Настройки уже изменились";else->"Подтвердить изменения"})
            }
        }
        if(error.isNotEmpty())Text(error,color=c.secondary,fontSize=11.sp)
    }
}
@Composable private fun NativeAssistantReplyChip(vm:HomeViewModel,reply:JsonObject,mail:Boolean,c:TaskChatColors){
    val id=reply.assistantString("eventId")
    var text by remember(id,reply.assistantString("text")){mutableStateOf(reply.assistantString("text"))}
    var status by remember(id,reply.assistantString("status")){mutableStateOf(reply.assistantString("status"))}
    var busy by remember(id){mutableStateOf(false)}
    var error by remember(id){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    val pending=status=="PENDING"||(!mail&&status=="FAILED")
    Column(Modifier.fillMaxWidth().border(1.dp,c.border,RoundedCornerShape(12.dp)).padding(10.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
        Text(if(mail)"Ответ на письмо" else "Ответ в Telegram",color=c.text,fontWeight=FontWeight.SemiBold)
        if(mail){Text(reply.assistantString("recipient"),color=c.secondary,fontSize=11.sp);Text(reply.assistantString("subject"),color=c.secondary,fontSize=11.sp)}
        if(pending)OutlinedTextField(value=text,onValueChange={text=it},enabled=!busy,modifier=Modifier.fillMaxWidth()) else Text(text,color=c.text,fontSize=12.sp)
        OutlinedButton(enabled=pending&&!busy&&text.isNotBlank(),onClick={busy=true;scope.launch{try{val response=vm.sendSuggestedReply(id,text,mail);status=response.assistantString("status").ifBlank{"UNKNOWN"}}catch(e:Exception){error="Не удалось подтвердить отправку. Проверьте историю.";status="UNKNOWN"}finally{busy=false}}}){
            Text(when(status){"SENT"->"✓ Отправлено";"UNKNOWN"->"Статус неизвестен";"SENDING"->"Отправляется";else->"Принять и отправить"})
        }
        if(error.isNotEmpty())Text(error,color=c.secondary,fontSize=11.sp)
    }
}
