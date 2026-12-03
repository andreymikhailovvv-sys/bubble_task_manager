package ru.planirovych.app.feature.home

import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.*
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collect
import androidx.compose.animation.core.animateFloatAsState
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.UUID
import ru.planirovych.app.data.model.*
import ru.planirovych.app.planik.PlanikLiveActivity

private val GENERAL_PROJECT_COLORS=listOf("#8b5cf6","#06b6d4","#22c55e","#f97316",
    "#ec4899","#6366f1","#14b8a6","#f43f5e")
private val GENERAL_PROJECT_ICONS=listOf("✨","🤖","🧠","🚀","📌","🗂️","💬","⚡","🌙","🎯","🧩","🪄")
private fun nativeProjectColor(value:String):Color=runCatching{
    Color(android.graphics.Color.parseColor(value))
}.getOrDefault(Color(0xFF8B5CF6))

/** Same bubbles, attachment rules, streamed progress and reply format as the task AI chat.
 * The general chat has a separate server project tree and its own sidebar.
 */
@Composable
internal fun NativeGeneralAiChatPage(
    vm:HomeViewModel,userId:String?,dark:Boolean,tasks:List<Task>,
    quickAiMode:String?=null,quickAiRequestId:Int=0,
    onQuickAiHandled:(Int)->Unit={},
    chatVisible:Boolean=true,onExit:()->Unit,
    onOpenTask:(String)->Unit={},
    onOpenTaskAi:(String)->Unit={}
){
    val state by vm.generalAi.collectAsStateWithLifecycle()
    val wardrobe by vm.mascotWardrobe.collectAsStateWithLifecycle()
    var financeVariant by remember(userId){mutableStateOf(false)}
    var financeMode by remember(userId){mutableStateOf("idle")}
    var mascotLeaving by remember(userId){mutableStateOf(false)}
    val financeSkin=wardrobe?.takeIf{it.userId==userId}?.selected?.get("economic") ?: "classic"
    val plannerSkin=wardrobe?.plannerSkin(userId) ?: "classic"
    val currentFinanceSkin by rememberUpdatedState(financeSkin)
    val currentPlannerSkin by rememberUpdatedState(plannerSkin)
    val mascotOpacity by animateFloatAsState(if(mascotLeaving)0f else 1f,tween(180),label="finance mascot swap")
    LaunchedEffect(userId,chatVisible){
        if(!chatVisible)return@LaunchedEffect
        try{
            vm.financialGesture.collect{gesture->
                mascotLeaving=true;delay(180)
                financeVariant=true;financeMode="idle";mascotLeaving=false
                delay(if(currentFinanceSkin in setOf("king","banker"))1600 else 560)
                financeMode=gesture;delay(4200)
                mascotLeaving=true;delay(180)
                financeMode="idle";financeVariant=false;mascotLeaving=false
                delay(if(currentPlannerSkin=="pirate")1600 else 560)
            }
        }finally{financeVariant=false;financeMode="idle";mascotLeaving=false}
    }
    LaunchedEffect(userId,chatVisible){if(chatVisible)vm.refreshMascotWardrobe(userId)}
    val c=remember(dark){chatColors(dark)}
    val context=LocalContext.current
    val planikLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { vm.reconcileAfterPlanik() }
    val scope=rememberCoroutineScope()
    val listState=rememberLazyListState()
    val draftFocus=remember{FocusRequester()}
    val keyboard=LocalSoftwareKeyboardController.current
    var handledQuickLaunch by remember { mutableIntStateOf(0) }
    var showCapabilities by remember(userId){mutableStateOf(false)}
    var menuOpen by remember{mutableStateOf(false)}
    var modelMenu by remember{mutableStateOf(false)}
    var chatMenu by remember{mutableStateOf(false)}
    var draft by remember{mutableStateOf("")}
    var reply by remember{mutableStateOf<GeneralReply?>(null)}
    val files=remember{mutableStateListOf<TaskAiFile>()}
    var attaching by remember{mutableStateOf(false)}
    var attachError by remember{mutableStateOf<String?>(null)}
    var historyPositioned by remember{mutableStateOf(false)}
    var headerCollapsed by remember{mutableStateOf(false)}
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        // Returning from the dedicated Realtime Activity can restore a stale
        // scroll-hide state. Always re-anchor the chat toolbar within the
        // Scaffold's safeDrawing insets when the native screen resumes.
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) headerCollapsed = false
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    var lastVisibleCount by remember{mutableIntStateOf(0)}
    var composerHeightPx by remember{mutableIntStateOf(0)}
    var lastRequestId by remember{mutableStateOf<String?>(null)}
    var lastOutgoing by remember{mutableStateOf("")}
    var queuedDraft by remember{mutableStateOf("")}
    var queuedFiles by remember{mutableStateOf<List<TaskAiFile>>(emptyList())}
    var queuedReply by remember{mutableStateOf<GeneralReply?>(null)}
    var lastRequestHadError by remember{mutableStateOf(false)}
    var projectEdit by remember{mutableStateOf<GeneralAiProject?>(null)}
    var projectForm by remember{mutableStateOf(false)}
    var renameTarget by remember{mutableStateOf<GeneralAiThread?>(null)}
    var deleteProject by remember{mutableStateOf<GeneralAiProject?>(null)}
    var deleteThread by remember{mutableStateOf<GeneralAiThread?>(null)}
    val project=state.project
    val thread=state.chat
    LaunchedEffect(thread?.id){headerCollapsed=false}
    val isTelegram=project?.isTelegram==true || thread?.id?.startsWith("telegram-ai-assistant:")==true
    val messages=remember(thread?.id,thread?.messages){
        thread?.messages.orEmpty().map(::generalAiMessage)
    }
    val isBusy=state.busy||state.saving
    val model=thread?.model?:"gpt-6-luna"
    val modelOptions=listOf(
        "gpt-6-luna" to "GPT-6 Luna",
        "gpt-6.1-terra" to "GPT-6.1 Terra",
        "gpt-6.1-sol" to "GPT-6.1 Sol"
    )
    val modelLabel=modelOptions.firstOrNull{it.first==model}?.second?:"GPT-6 Luna"
    val taskTitles=remember(tasks){tasks.associate{it.id to it.title}}
    val completedTaskIds=remember(tasks){
        tasks.filter{it.status==TaskStatus.DONE}.map{it.id}.toSet()
    }
    var voiceSendSerial by remember { mutableIntStateOf(0) }
    val speechInput=rememberAiChatSpeechInput(
        dark=dark,transcribe=vm::transcribeVoice,
        onRecognized={spoken,sendImmediately->
            draft=appendAiDictation(draft,spoken)
            attachError=null
            lastRequestHadError=false
            if(sendImmediately)voiceSendSerial++
        },
        onError={message->attachError=message},
        quickLauncher=true,
        accent=Color(0xFF8050DF),
        suggestions=listOf(
            "Создай задачу", "Добавь напоминание", "Перенеси встречу",
            "Создай привычку", "Запиши заметку",
            "Запиши расход", "Создай счёт", "Сделай перевод", "Создай долг"
        ),
        financialSuggestions=setOf(
            "Запиши расход","Создай счёт","Сделай перевод","Создай долг")
    )
    LaunchedEffect(quickAiRequestId,quickAiMode,chatVisible,thread?.id,state.loading){
        if(quickAiMode==null || quickAiRequestId<=0 ||
            handledQuickLaunch==quickAiRequestId ||
            !chatVisible || state.loading || thread?.id!=QUICK_AI_THREAD_ID ||
            isTelegram)return@LaunchedEffect
        // Wait for the current tab and its composer to be laid out.
        delay(140)
        if(quickAiMode=="voice"){
            handledQuickLaunch=quickAiRequestId
            onQuickAiHandled(quickAiRequestId)
            speechInput()
        }else if(quickAiMode=="assistant_chat"){
            menuOpen=false;modelMenu=false;chatMenu=false
            projectForm=false;projectEdit=null;renameTarget=null
            deleteProject=null;deleteThread=null;attachError=null
            headerCollapsed=false;reply=null
            keyboard?.hide()
            handledQuickLaunch=quickAiRequestId
        }else if(quickAiMode=="text"){
            handledQuickLaunch=quickAiRequestId
            onQuickAiHandled(quickAiRequestId)
            draftFocus.requestFocus()
            keyboard?.show()
        }
    }

    LaunchedEffect(userId){vm.loadGeneralAi(userId)}
    LaunchedEffect(project?.id,thread?.id,userId){
        if(userId==null)return@LaunchedEffect
        historyPositioned=false
        reply=null
        if(project!=null&&thread!=null){
            vm.syncGeneralAiThread(project.id,thread.id)
            while(isActive){
                delay(4500)
                vm.syncGeneralAiThread(project.id,thread.id)
            }
        }
    }
    val latestAssistant=messages.lastOrNull{it.role=="assistant"}?.let{it.id to it.content}
    var previousAssistant by remember(thread?.id){
        mutableStateOf<Pair<String?,String>?>(null)
    }
    LaunchedEffect(thread?.id,messages.size,state.pendingMessage,state.busy,latestAssistant,chatVisible){
        val count=messages.size+(if(state.pendingMessage!=null)1 else 0)+
            (if(state.busy)1 else 0)+(if(state.busy&&state.streamText.isNotEmpty())1 else 0)
        val receivedAssistant=latestAssistant!=null && latestAssistant!=previousAssistant
        if(chatVisible && state.busy && thread?.id==QUICK_AI_THREAD_ID && count>0){
            listState.scrollToItem(count-1)
            historyPositioned=true
        }else if(!historyPositioned){
            if(count>0)listState.scrollToItem(count-1)
            historyPositioned=true
        }else if(count>0 && receivedAssistant){
            // Always reveal a newly received assistant response, even if the
            // user was previously scrolled up or a progress row disappeared.
            listState.scrollToItem(count-1)
        }else if(count>lastVisibleCount && count>0){
            val last=listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index?:-1
            if(state.busy || last>=lastVisibleCount-2)listState.scrollToItem(count-1)
        }
        previousAssistant=latestAssistant
        lastVisibleCount=count
    }
    LaunchedEffect(thread?.id){
        var previousIndex:Int?=null
        var previousOffset=0
        var movement=0
        snapshotFlow{
            Triple(listState.firstVisibleItemIndex,
                listState.firstVisibleItemScrollOffset,listState.isScrollInProgress)
        }.collect{(index,offset,scrolling)->
            val oldIndex=previousIndex
            if(scrolling && historyPositioned && oldIndex!=null){
                val delta=if(index==oldIndex)offset-previousOffset
                    else (index-oldIndex).coerceIn(-3,3)*36
                if(delta!=0){
                    if((delta>0&&movement<0)||(delta<0&&movement>0))movement=0
                    movement=(movement+delta).coerceIn(-80,80)
                    if(movement>22){headerCollapsed=true;movement=0}
                    if(movement< -22){headerCollapsed=false;movement=0}
                }
            }else if(!scrolling)movement=0
            previousIndex=index;previousOffset=offset
        }
    }
    LaunchedEffect(state.busy,state.error){
        if(!state.busy&&state.error!=null&&queuedDraft.isNotBlank()){
            if(draft.isBlank())draft=queuedDraft
            if(files.isEmpty())files.addAll(queuedFiles)
            if(reply==null)reply=queuedReply
            lastRequestHadError=true
        }
    }

    val picker=rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ){uris->
        if(uris.isNotEmpty())scope.launch{
            attaching=true;attachError=null
            try{
                val selected=withContext(Dispatchers.IO){
                    uris.map{uri->
                        val name=context.contentResolver.query(uri,
                            arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{
                            if(it.moveToFirst())it.getString(0) else null
                        }?:uri.lastPathSegment?.substringAfterLast('/')?:"Файл"
                        if(!isChatAttachmentAllowed(name))
                            throw IllegalArgumentException("Можно прикреплять PDF, документы и изображения.")
                        val bytes=context.contentResolver.openInputStream(uri)?.use{
                            it.readBytes()
                        }?:throw IllegalArgumentException("Не удалось открыть файл.")
                        if(bytes.isEmpty()||bytes.size>8*1024*1024)
                            throw IllegalArgumentException("Размер файла не должен превышать 8 МБ.")
                        TaskAiFile(name,context.contentResolver.getType(uri)
                            ?:"application/octet-stream",bytes)
                    }
                }
                if(files.size+selected.size>3)attachError="Не больше трёх файлов."
                else files.addAll(selected)
            }catch(t:Throwable){attachError=t.message?:"Ошибка вложения"}
            finally{attaching=false}
        }
    }
    fun send(){
        val selectedProject=project?:return
        val selectedThread=thread?:return
        if(isBusy||isTelegram||(draft.isBlank()&&files.isEmpty()))return
        val question=draft.trim().ifBlank{
            "Пользователь отправил вложение. Проанализируй содержимое файлов."
        }
        val outgoing=serializeTaskAiReply(question,
            reply?.let{ReplyTarget(it.id,it.role,it.content)})
        val display=serializeTaskAiReply(
            question+(if(files.isEmpty())"" else "\n\n📎 Файлы: "+
                files.joinToString(", "){it.name}),
            reply?.let{ReplyTarget(it.id,it.role,it.content)})
        val id=if(lastRequestHadError&&outgoing==lastOutgoing)
            lastRequestId?:UUID.randomUUID().toString()
            else UUID.randomUUID().toString()
        lastRequestId=id;lastOutgoing=outgoing;lastRequestHadError=false
        queuedDraft=draft;queuedFiles=files.toList();queuedReply=reply
        draft="";files.clear();reply=null
        vm.sendGeneralAi(selectedProject.id,selectedThread.id,id,outgoing,
            display,queuedFiles,model,onDone={
                queuedDraft="";queuedFiles=emptyList();queuedReply=null
                lastRequestId=null;lastOutgoing=""
                lastRequestHadError=false
            })
    }

    LaunchedEffect(voiceSendSerial){
        if(voiceSendSerial>0)send()
    }
    // MainActivity uses adjustResize and Scaffold's content is already resized by
    // the keyboard. A second imePadding here subtracted the IME height again,
    // leaving a screen-sized blank gap below the composer.
    Box(Modifier.fillMaxSize().background(
        Brush.verticalGradient(if(dark)
            listOf(c.bg,Color(0xFF101B30))
            else listOf(Color(0xFFF2F7FF),Color(0xFFF0F4FF),Color(0xFFEDF5FF))
        ))){
        Box(Modifier.fillMaxSize()){
            val headerBg=if(dark)Color(0xDD101B2F) else Color(0xEAF7F9FD)
            val controlBg=if(dark)Color(0xC71B2A43) else Color(0xEDFFFFFF)
            val controlBorder=if(dark)Color(0xFF3B4C67) else Color(0xFFDCE3EF)
            // Scroll away like the Mini App. Translucent frosted surfaces let the
            // conversation remain subtly visible beneath the compact controls.
            AnimatedVisibility(visible=!headerCollapsed,
                modifier=Modifier.align(Alignment.TopCenter).zIndex(2f),
                enter=expandVertically(animationSpec=tween(180))+fadeIn(),
                exit=shrinkVertically(animationSpec=tween(160))+fadeOut()){
                Row(Modifier.fillMaxWidth()
                    .background(headerBg)
                    .border(width=.5.dp,color=controlBorder.copy(alpha=.4f))
                    .padding(horizontal=10.dp,vertical=8.dp),
                    horizontalArrangement=Arrangement.spacedBy(7.dp),
                    verticalAlignment=Alignment.CenterVertically){
                    Box(Modifier.size(39.dp).clip(CircleShape)
                        .background(controlBg).border(1.dp,controlBorder,CircleShape)
                        .clickable{
                            menuOpen=true;vm.refreshGeneralAi()
                        },contentAlignment=Alignment.Center){
                        Icon(Icons.Default.Menu,"Проекты",tint=c.text,modifier=Modifier.size(20.dp))
                    }
                    IconButton(onClick={keyboard?.hide();showCapabilities=true},modifier=Modifier.size(32.dp)) {
                        Icon(Icons.Default.AutoAwesome,"Возможности ИИ",tint=c.accent,modifier=Modifier.size(19.dp))
                    }
                    Box(Modifier.weight(1.18f)){
                        Row(Modifier.fillMaxWidth().height(53.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(controlBg)
                            .border(1.dp,controlBorder,RoundedCornerShape(14.dp))
                            .clickable{chatMenu=true}
                            .padding(horizontal=8.dp),
                            verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            Icon(Icons.Default.ChatBubbleOutline,null,tint=c.accent,
                                modifier=Modifier.size(17.dp))
                            Column(Modifier.weight(1f),
                                verticalArrangement=Arrangement.spacedBy(3.dp)){
                                Text("ЧАТ",color=c.secondary,fontSize=9.sp,
                                    fontWeight=FontWeight.Bold,letterSpacing=.6.sp)
                                Text(thread?.title?:"Быстрые запросы",
                                    color=c.text,fontSize=12.sp,fontWeight=FontWeight.Bold,
                                    maxLines=1,overflow=TextOverflow.Ellipsis)
                            }
                            if(thread?.id==QUICK_AI_THREAD_ID)
                                Icon(Icons.Default.Star,"Чат по умолчанию",tint=Color(0xFFFBBF24),modifier=Modifier.size(15.dp))
                            Icon(Icons.Default.ExpandMore,null,tint=c.secondary,
                                modifier=Modifier.size(16.dp))
                        }
                        DropdownMenu(expanded=chatMenu,onDismissRequest={chatMenu=false},
                            modifier=Modifier.background(controlBg)){
                            project?.chats.orEmpty().forEach{item->
                                DropdownMenuItem(text={Row(verticalAlignment=Alignment.CenterVertically){
                                    Text(item.title,color=c.text,maxLines=1,overflow=TextOverflow.Ellipsis)
                                    if(item.id==QUICK_AI_THREAD_ID){
                                        Spacer(Modifier.width(6.dp))
                                        Icon(Icons.Default.Star,"Чат по умолчанию",tint=Color(0xFFFBBF24),modifier=Modifier.size(15.dp))
                                    }
                                }},
                                    leadingIcon={Icon(Icons.Default.ChatBubbleOutline,null,
                                        tint=if(thread?.id==item.id)c.accent else c.secondary)},
                                    trailingIcon={if(thread?.id==item.id)
                                        Icon(Icons.Default.Check,null,tint=c.accent)},
                                    onClick={
                                        project?.id?.let{vm.chooseGeneralAiChat(it,item.id)}
                                        chatMenu=false
                                    })
                            }
                            if(!isTelegram){
                                HorizontalDivider()
                                DropdownMenuItem(text={Text("Создать чат",color=c.text)},
                                    leadingIcon={Icon(Icons.Default.Add,null,tint=c.accent)},
                                    onClick={
                                        project?.id?.let(vm::createGeneralAiThread)
                                        chatMenu=false
                                    })
                            }
                            val selected=thread
                            val editable=selected!=null &&
                                selected.id!=QUICK_AI_THREAD_ID &&
                                !selected.id.startsWith("telegram-ai-assistant:") &&
                                !selected.id.startsWith("mail-ai-assistant:") && !isTelegram
                            if(editable && selected!=null){
                                DropdownMenuItem(text={Text("Переименовать",color=c.text)},
                                    leadingIcon={Icon(Icons.Default.Edit,null,tint=c.secondary)},
                                    onClick={renameTarget=selected;chatMenu=false})
                                DropdownMenuItem(text={Text("Удалить чат",color=c.text)},
                                    enabled=(project?.chats?.size?:0)>1,
                                    leadingIcon={Icon(Icons.Default.DeleteOutline,null,tint=c.secondary)},
                                    onClick={deleteThread=selected;chatMenu=false})
                            }
                        }
                    }
                    Box(Modifier.weight(1f)){
                        Row(Modifier.fillMaxWidth().height(53.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(controlBg)
                            .border(1.dp,controlBorder,RoundedCornerShape(14.dp))
                            .clickable(enabled=!isTelegram&&!state.saving){modelMenu=true}
                            .padding(horizontal=8.dp),
                            verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(7.dp)){
                            Box(Modifier.size(9.dp).background(Color(0xFFA779ED),CircleShape))
                            Column(Modifier.weight(1f),
                                verticalArrangement=Arrangement.spacedBy(3.dp)){
                                Text("МОДЕЛЬ ИИ",color=c.secondary,fontSize=9.sp,
                                    fontWeight=FontWeight.Bold,letterSpacing=.6.sp)
                                Text(modelLabel,color=c.text,fontSize=12.sp,
                                    fontWeight=FontWeight.Bold,maxLines=1,
                                    overflow=TextOverflow.Ellipsis)
                            }
                            Icon(Icons.Default.ExpandMore,null,tint=c.secondary,
                                modifier=Modifier.size(16.dp))
                        }
                        DropdownMenu(expanded=modelMenu,onDismissRequest={modelMenu=false},
                            modifier=Modifier.background(controlBg)){
                            modelOptions.forEach{(key,label)->
                                DropdownMenuItem(text={Text(label,color=c.text)},
                                    trailingIcon={if(model==key)
                                        Icon(Icons.Default.Check,null,tint=c.accent)},
                                    onClick={
                                        project?.id?.let{pid->thread?.id?.let{tid->
                                            vm.setGeneralAiModel(pid,tid,key)
                                        }}
                                        modelMenu=false
                                    })
                            }
                        }
                    }
                }
            }
            Box(Modifier.fillMaxSize()){
                if(state.loading && messages.isEmpty()){
                    CircularProgressIndicator(Modifier.align(Alignment.Center))
                }else if(messages.isEmpty()&&!state.busy){
                    Column(Modifier.align(Alignment.Center)
                        .padding(25.dp),
                        horizontalAlignment=Alignment.CenterHorizontally,
                        verticalArrangement=Arrangement.spacedBy(11.dp)){
                        Icon(Icons.Default.AutoAwesome,null,tint=c.accent,
                            modifier=Modifier.size(38.dp))
                        Text("ИИ готов помочь",color=c.text,
                            fontSize=18.sp,fontWeight=FontWeight.Bold)
                        Text("Задайте вопрос, обсудите идею или попросите составить план.",
                            color=c.secondary,fontSize=12.sp,
                            textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                        TextButton(onClick={keyboard?.hide();showCapabilities=true}){Text("Возможности ИИ",color=c.accent)}
                    }
                }
                val bottomPadding=with(LocalDensity.current){
                    if(composerHeightPx>0)composerHeightPx.toDp()+48.dp else 132.dp
                }
                LazyColumn(state=listState,
                    modifier=Modifier.fillMaxSize().alpha(if(historyPositioned)1f else 0f),
                    contentPadding=PaddingValues(start=12.dp,end=12.dp,
                        top=82.dp,bottom=bottomPadding),
                    verticalArrangement=Arrangement.spacedBy(11.dp)){
                    items(messages,key={m->m.id?:
                        m.role+"-"+messages.indexOf(m)} ){message->
                        Column(verticalArrangement=Arrangement.spacedBy(5.dp)){
                            TaskChatBubble(message,c,context,
                                generalChat=true,taskTitles=taskTitles,
                                completedTaskIds=completedTaskIds,
                                onOpenTaskReference=onOpenTask,
                                onOpenMonitoredTaskAi=if(thread?.id==QUICK_AI_THREAD_ID)
                                    onOpenTaskAi else null,
                                onReply={reply=GeneralReply(message.id.orEmpty(),
                                    message.role,message.content)},
                                proposalVm=vm,
                                onProposalAction={id,action,indices,finished->
                                    vm.applyGeneralAiProposal(id,action,indices,finished)
                                },actionBusy=isBusy,
                                onOpenDocument={id->
                                    vm.generalAiDocumentLink(id){url->
                                        runCatching{context.startActivity(
                                            Intent(Intent.ACTION_VIEW,Uri.parse(url)))}
                                    }
                                },
                                onResolveDocumentLink={id,ready->
                                    vm.generalAiDocumentLink(id,ready)
                                })
 
                        }
                    }
                    if(state.pendingMessage!=null)item(key="pending-general-user"){
                        TaskChatBubble(state.pendingMessage!!,c,context,
                            generalChat=true,taskTitles=taskTitles,
                                completedTaskIds=completedTaskIds,
                            onOpenTaskReference=onOpenTask,
                            onReply={},pending=true)
                    }
                    if(state.busy&&state.streamText.isNotEmpty())item(key="general-ai-stream"){
                        TaskChatBubble(TaskAiChatMessage(role="assistant",content=state.streamText),c,context,
                            generalChat=true,taskTitles=taskTitles,
                                completedTaskIds=completedTaskIds,
                            onOpenTaskReference=onOpenTask,
                            onReply={},pending=true)
                    }
                    if(state.busy)item(key="general-ai-progress"){
                        NativeTaskAiProgressChip(state.progressStatus
                            ?:"analyzing_request",c)
                    }
                }

                // Identical animated SVG launcher, floating ABOVE the
                // unchanged native paperclip / dictation / send composer.
                if (!isTelegram && thread != null) {
                    val composerHeight = with(LocalDensity.current) {
                        composerHeightPx.toDp()
                    }
                    PlanikNativeLauncher(
                        enabled = !isBusy,
                        dark = dark,
                        skinId = if(financeVariant)financeSkin else plannerSkin,
                        variant = if(financeVariant)"economic" else "planner",
                        sharedArtwork = true,
                        mode = if(financeVariant)financeMode else nativeChatMascotMode(state.busy,state.streamText.isNotBlank(),state.progressStatus),
                        modifier = Modifier.align(Alignment.BottomEnd).alpha(mascotOpacity)
                            .padding(end = 0.dp, bottom = (composerHeight - 29.dp).coerceAtLeast(0.dp)),
                        onClick = {
                            planikLauncher.launch(PlanikLiveActivity.intent(
                                context, projectId = project?.id, chatId = thread.id,
                                expectedUserId = userId
                            ))
                        }
                    )
                }

                Column(Modifier.align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(start=10.dp,end=10.dp,bottom=10.dp)
                    .onSizeChanged{composerHeightPx=it.height},
                    verticalArrangement=Arrangement.spacedBy(7.dp)){
                    reply?.let{target->
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(c.accent.copy(alpha=.12f))
                            .padding(horizontal=10.dp,vertical=6.dp),
                            verticalAlignment=Alignment.CenterVertically){
                            Icon(Icons.Default.Reply,null,tint=c.accent,
                                modifier=Modifier.size(16.dp))
                            Spacer(Modifier.width(7.dp))
                            Text(target.content,Modifier.weight(1f),color=c.secondary,
                                fontSize=11.sp,maxLines=2,
                                overflow=TextOverflow.Ellipsis)
                            IconButton(onClick={reply=null},modifier=Modifier.size(28.dp)){
                                Icon(Icons.Default.Close,"Отменить ответ",
                                    tint=c.secondary,modifier=Modifier.size(15.dp))
                            }
                        }
                    }
                    if(files.isNotEmpty()){
                        NativeAiAttachmentTiles(files.toList(),c){file->
                            if(!isBusy)files.remove(file)
                        }
                    }
                    (attachError?:state.error)?.let{msg->
                        Text(msg,color=Color(0xFFFB7185),fontSize=11.sp)
                    }
                    NativeAiComposerBar(
                        value=draft,
                        onValueChange={draft=it;lastRequestHadError=false},
                        enabled=!isBusy&&!isTelegram,colors=c,
                        placeholder=if(isTelegram)
                            "Чат Telegram управляется ассистентом"
                            else "Напишите сообщение…",
                        background=if(dark)c.panel else Color.White,
                        controlBorder=c.border,
                        focusModifier=Modifier.focusRequester(draftFocus),
                        controlSpacing=5.dp
                    ) {
                        Box(Modifier.size(44.dp).clip(CircleShape)
                            .background(if(dark)Color(0xFF253349) else Color.White)
                            .border(1.dp,c.border.copy(alpha=.88f),CircleShape)
                            .clickable(enabled=!isBusy&&!attaching&&!isTelegram){
                                picker.launch(arrayOf("*/*"))
                            },contentAlignment=Alignment.Center){
                            TaskChatPaperclip(c.secondary)
                        }
                        AiChatMicrophoneButton(
                            enabled=!isBusy&&!isTelegram&&!attaching,
                            background=if(dark)Color(0xFF253349) else Color(0xFFF8FAFC),
                            border=c.border,tint=c.secondary,onClick=speechInput
                        )
                        val canSend=!isBusy&&!attaching&&!isTelegram&&
                            (draft.isNotBlank()||files.isNotEmpty())
                        Box(Modifier.size(44.dp).clip(CircleShape)
                            .background(if(canSend) Brush.horizontalGradient(
                                listOf(Color(0xFFB58BEF),Color(0xFFA477E8)))
                                else Brush.linearGradient(listOf(c.border,c.border)))
                            .clickable(enabled=canSend){send()},
                            contentAlignment=Alignment.Center){
                            if(state.busy)CircularProgressIndicator(
                                Modifier.size(19.dp),strokeWidth=2.dp,color=Color.White)
                            else MiniAppAiSendIcon(Color.White)
                        }
                    }
                }
            }
        }

        // Keep the overlay mounted for the exit animation. Mini App slides
        // the drawer from the left rather than showing it instantaneously.
        AnimatedVisibility(visible=menuOpen,
            enter=fadeIn(animationSpec=tween(200)),
            exit=fadeOut(animationSpec=tween(180))){
            Box(Modifier.fillMaxSize().background(Color.Black.copy(
                alpha=if(dark).64f else .32f)).clickable { menuOpen=false })
        }
        AnimatedVisibility(
            visible=menuOpen,modifier=Modifier.align(Alignment.CenterStart),
            enter=slideInHorizontally(
                initialOffsetX={-it},
                animationSpec=tween(290,easing=FastOutSlowInEasing)),
            exit=slideOutHorizontally(
                targetOffsetX={-it},
                animationSpec=tween(245,easing=FastOutSlowInEasing))
        ){
            Surface(Modifier.fillMaxHeight().fillMaxWidth(.86f).widthIn(max=375.dp),
                color=Color.Transparent,shadowElevation=18.dp,
                shape=RoundedCornerShape(topEnd=22.dp,bottomEnd=22.dp)){
                Column(Modifier.fillMaxSize()
                    .background(Brush.verticalGradient(
                        if(dark)listOf(Color(0xFF121B30),Color(0xFF0C1426))
                        else listOf(Color.White,Color(0xFFF8FAFC))))
                    .verticalScroll(rememberScrollState())
                    .padding(13.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Row(Modifier.fillMaxWidth(),
                        verticalAlignment=Alignment.CenterVertically){
                        Text("Проекты",Modifier.weight(1f),
                            color=c.text,fontWeight=FontWeight.Bold,fontSize=19.sp)
                        IconButton(onClick={menuOpen=false}){
                            Icon(Icons.Default.Close,"Закрыть меню",tint=c.text)
                        }
                    }
                    Row(Modifier.fillMaxWidth(),
                        horizontalArrangement=Arrangement.SpaceBetween,
                        verticalAlignment=Alignment.CenterVertically){
                        Text("ПРОЕКТЫ",color=c.accent,
                            fontWeight=FontWeight.Bold,letterSpacing=1.8.sp,
                            fontSize=11.sp)
                        SmallFloatingAdd(color=Color(0xFF7C3AED),enabled=!isBusy){
                            projectEdit=null;projectForm=true
                        }
                    }
                    state.projects.forEachIndexed{index,p->
                        val current=project?.id==p.id
                        AiSidebarGradientCard(
                            active=current,accent=nativeProjectColor(p.color),
                            dark=dark,modifier=Modifier.fillMaxWidth()){
                                Row(Modifier.fillMaxWidth().clickable{
                                    vm.chooseGeneralAiChat(p.id,p.chats.firstOrNull()?.id
                                        ?:QUICK_AI_THREAD_ID)
                                    menuOpen=false
                                },verticalAlignment=Alignment.CenterVertically){
                                    Box(Modifier.size(41.dp).clip(RoundedCornerShape(15.dp))
                                        .background(nativeProjectColor(p.color)),
                                        contentAlignment=Alignment.Center){
                                        GeneralAiProjectGlyph(p.icon,23.dp)
                                    }
                                    Spacer(Modifier.width(9.dp))
                                    Text(p.title,Modifier.weight(1f),
                                        color=if(dark)Color(0xFFF8FAFC)else Color(0xFF0F172A),
                                        fontWeight=FontWeight.Bold,fontSize=14.sp,
                                        maxLines=2)
                                }
                                Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
                                    AiSidebarAction("Настроить",Icons.Default.Settings,
                                        c,enabled=index!=0&&!p.isTelegram&&!isBusy){
                                        projectEdit=p;projectForm=true
                                    }
                                    AiSidebarAction("Удалить",Icons.Default.DeleteOutline,
                                        c,danger=true,enabled=index!=0&&!p.isTelegram&&
                                            state.projects.size>1&&!isBusy){
                                        deleteProject=p
                                    }
                                }
                        }
                    }
                }
            }
        }
    }

    if(showCapabilities && chatVisible)NativeCapabilitiesDialog(CapabilitiesKind.GENERAL,dark){showCapabilities=false}
    if(projectForm){
        GeneralAiProjectForm(
            initial=projectEdit,c=c,busy=state.saving,onClose={projectForm=false},
            onSave={title,color,icon->
                val initial=projectEdit
                if(initial==null)vm.createGeneralAiProject(title,color,icon)
                else vm.editGeneralAiProject(initial.id,title,color,icon)
                projectForm=false;menuOpen=false
            })
    }
    renameTarget?.let{target->
        var rename by remember(target.id){mutableStateOf(target.title)}
        AlertDialog(onDismissRequest={renameTarget=null},
            title={Text("Переименовать чат")},
            text={OutlinedTextField(rename,onValueChange={rename=it},
                keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.Sentences),
                modifier=Modifier.fillMaxWidth(),singleLine=true,
                label={Text("Название")})},
            confirmButton={TextButton(onClick={
                project?.id?.let{vm.renameGeneralAiThread(it,target.id,rename)}
                renameTarget=null
            }){Text("Сохранить")}},
            dismissButton={TextButton(onClick={renameTarget=null}){Text("Отмена")}})
    }
    deleteProject?.let{target->
        AlertDialog(onDismissRequest={deleteProject=null},
            title={Text("Удалить проект?")},
            text={Text("Проект «${target.title}» и его чаты будут удалены.")},
            confirmButton={TextButton(onClick={
                vm.deleteGeneralAiProject(target.id);deleteProject=null
            }){Text("Удалить")}},
            dismissButton={TextButton(onClick={deleteProject=null}){Text("Отмена")}})
    }
    deleteThread?.let{target->
        AlertDialog(onDismissRequest={deleteThread=null},
            title={Text("Удалить чат?")},
            text={Text("«${target.title}»: переписка будет удалена из проекта.")},
            confirmButton={TextButton(onClick={
                project?.id?.let{vm.deleteGeneralAiThread(it,target.id)}
                deleteThread=null
            }){Text("Удалить")}},
            dismissButton={TextButton(onClick={deleteThread=null}){Text("Отмена")}})
    }
}
private data class GeneralReply(val id:String,val role:String,val content:String)
private fun GeneralAiProject?.orIsTelegram():Boolean=this?.isTelegram==true

@Composable private fun SmallFloatingAdd(color:Color,enabled:Boolean,onClick:()->Unit){
    Box(Modifier.size(35.dp).clip(CircleShape)
        .background(if(enabled)color else Color.Gray)
        .clickable(enabled=enabled,onClick=onClick),contentAlignment=Alignment.Center){
        Icon(Icons.Default.Add,"Добавить",tint=Color.White,
            modifier=Modifier.size(20.dp))
    }
}
@Composable private fun AiSidebarAction(label:String,
    icon:androidx.compose.ui.graphics.vector.ImageVector,
    c:TaskChatColors,danger:Boolean=false,enabled:Boolean=true,onClick:()->Unit){
    Row(Modifier.clip(CircleShape)
        .background(c.panel)
        .border(1.dp,c.border,CircleShape)
        .clickable(enabled=enabled,onClick=onClick)
        .padding(horizontal=11.dp,vertical=7.dp),
        verticalAlignment=Alignment.CenterVertically,
        horizontalArrangement=Arrangement.spacedBy(5.dp)){
        Icon(icon,null,modifier=Modifier.size(14.dp),
            tint=if(!enabled)c.secondary.copy(alpha=.35f)
                else if(danger)Color(0xFFDB2777)else c.text)
        Text(label,fontSize=10.sp,
            color=if(!enabled)c.secondary.copy(alpha=.35f)
                else if(danger)Color(0xFFDB2777)else c.text,
            fontWeight=FontWeight.SemiBold)
    }
}

@Composable
private fun GeneralAiProjectForm(initial:GeneralAiProject?,
    c:TaskChatColors,busy:Boolean,onClose:()->Unit,
    onSave:(String,String,String)->Unit){
    var title by remember(initial?.id){mutableStateOf(initial?.title?:"Новый проект")}
    var color by remember(initial?.id){mutableStateOf(initial?.color?:"#8b5cf6")}
    var icon by remember(initial?.id){mutableStateOf(initial?.icon?:"✨")}
    Dialog(onDismissRequest=onClose){
        Surface(shape=RoundedCornerShape(22.dp),color=c.panel){
            Column(Modifier.padding(17.dp).verticalScroll(rememberScrollState()),
                verticalArrangement=Arrangement.spacedBy(12.dp)){
                Text(if(initial==null)"Новый проект" else "Настройка проекта",
                    color=c.text,fontSize=18.sp,fontWeight=FontWeight.Bold)
                OutlinedTextField(value=title,onValueChange={title=it},
                    keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.Sentences),
                    modifier=Modifier.fillMaxWidth(),
                    label={Text("Название")},singleLine=true)
                Text("Цвет",color=c.secondary,fontSize=12.sp)
                Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
                    GENERAL_PROJECT_COLORS.forEach{swatch->
                        Box(Modifier.size(30.dp).clip(CircleShape)
                            .background(nativeProjectColor(swatch))
                            .border(if(color==swatch)3.dp else 1.dp,
                                if(color==swatch)c.text else Color.Transparent,CircleShape)
                            .clickable{color=swatch})
                    }
                }
                Text("Иконка",color=c.secondary,fontSize=12.sp)
                GENERAL_PROJECT_ICONS.chunked(6).forEach{row->
                    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        row.forEach{option->
                            Box(Modifier.size(39.dp).clip(RoundedCornerShape(9.dp))
                                .background(if(icon==option)c.accent.copy(alpha=.23f)
                                    else c.bg)
                                .border(1.dp,if(icon==option)c.accent else c.border,
                                    RoundedCornerShape(9.dp))
                                .clickable{icon=option},contentAlignment=Alignment.Center){
                                Text(option,fontSize=20.sp)
                            }
                        }
                    }
                }
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End){
                    TextButton(onClick=onClose){Text("Отмена")}
                    Button(onClick={onSave(title,color,icon)},
                        enabled=!busy&&title.isNotBlank()){
                        Text(if(initial==null)"Создать" else "Сохранить")
                    }
                }
            }
        }
    }
}
