package ru.planirovych.app.feature.home

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.ui.platform.LocalView
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.rememberPagerState
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import ru.planirovych.app.planik.SettingsLink
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.time.LocalDate
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale
import java.util.UUID
import ru.planirovych.app.data.model.*
import ru.planirovych.app.ui.theme.ThemeMode
import ru.planirovych.app.planik.PhoneActions
import ru.planirovych.app.planik.PhoneGroup
import ru.planirovych.app.planik.PlanikWakeControls
import ru.planirovych.app.planik.rememberPlanikWake

internal enum class AuthMode { LOGIN, REGISTER }

@Composable
fun HomeScreen(vm: HomeViewModel, dark: Boolean,
    notificationTaskId:String?=null,openGeneralAi:Boolean=false,
    quickAiMode:String?=null,quickAiRequestId:Int=0,
    onQuickAiHandled:(Int)->Unit={},
    updateAvailable:Boolean=false,onCheckUpdates:()->Unit={},
    notificationHabitId:String?=null,notificationChatId:String?=null,
    notificationAccount:String?=null,notificationRequestId:Int=0,notificationTaskChat:Boolean=false,notificationLoanId:String?=null) {
    val state by vm.state.collectAsStateWithLifecycle()
    val themeMode by vm.themeMode.collectAsStateWithLifecycle()
    LaunchedEffect(vm) {
        ru.planirovych.app.notifications.HabitNotificationUpdates.events.collect { account ->
            if(vm.state.value.user?.id==account)vm.syncNotificationHabits()
        }
    }
    val pending by vm.deviceActions.collectAsStateWithLifecycle()
    pending?.takeIf{it.first==state.user?.id}?.let { request->
        val ctx=LocalContext.current
        var checking by remember(request){mutableStateOf(false)}
        var error by remember(request){mutableStateOf<String?>(null)}
        AlertDialog(onDismissRequest={vm.deviceActions.value=null},title={Text("Действия на телефоне")},
            text={Column(Modifier.verticalScroll(rememberScrollState())){
                error?.let{Text(it,color=MaterialTheme.colorScheme.error)}
                request.second.forEach { command->
                    Text(command.preview)
                    OutlinedButton(enabled=!checking,onClick={
                        checking=true
                        vm.verifyDevice(request.first){ok->
                            checking=false
                            if(vm.deviceActions.value===request){
                                error=if(ok)PhoneActions.run(ctx,request.first,command) else "Проверьте аккаунт"
                                if(error==null){
                                    val left=request.second-command
                                    vm.deviceActions.value=if(left.isEmpty())null else request.first to left
                                }
                            }
                        }
                    }){Text("Открыть в приложении")}
                }
            }},
            confirmButton={TextButton(onClick={vm.deviceActions.value=null}){Text("Закрыть")}})
    }
    val planikWake=rememberPlanikWake(state.user?.id,!state.loading && state.error==null)
    val context=LocalContext.current
    LaunchedEffect(vm) {
        ru.planirovych.app.planik.PlanikLiveUpdates.events.collect {
            vm.reconcileAfterPlanik().join()
            val chat=vm.generalAi.value
            chat.selectedProjectId?.let { vm.syncGeneralAiThread(it,chat.selectedChatId) }
            vm.taskAi.value.taskId?.let { vm.syncTaskAiHistory(it) }
        }
    }
    val focusManager=LocalFocusManager.current
    val softwareKeyboard=LocalSoftwareKeyboardController.current
    val density=LocalDensity.current
    val imeInsets=WindowInsets.ime
    val keyboardOpen=imeInsets.getBottom(density)>0
    // Do not mount a bottom sheet while the search IME is animating out.
    var pendingFocusTaskId by remember{mutableStateOf<String?>(null)}
    var settings by remember { mutableStateOf(false) }
    // Installation-local, one announcement for this feature release. No
    // microphone permission or assistant role is changed by the welcome.
    val releasePrefs=remember(context) { context.getSharedPreferences("android_release_announcements",android.content.Context.MODE_PRIVATE) }
    val upgraded=remember(context) {
        runCatching {
            @Suppress("DEPRECATION")
            val info=context.packageManager.getPackageInfo(context.packageName,0)
            info.lastUpdateTime>info.firstInstallTime
        }.getOrElse { releasePrefs.contains("android_release_1_0_27_seen") }
    }
    var planikIntroPending by remember {
        mutableStateOf(upgraded && !releasePrefs.getBoolean("android_release_1_0_43_seen",false))
    }
    LaunchedEffect(upgraded) {
        // Fresh installations must not see this announcement after a later maintenance update.
        if(!upgraded)releasePrefs.edit().putBoolean("android_release_1_0_43_seen",true).apply()
    }
    fun dismissPlanikIntro() {
        releasePrefs.edit().putBoolean("android_release_1_0_43_seen",true).apply()
        planikIntroPending=false
    }
    var wardrobeOpen by remember(state.user?.id) { mutableStateOf(false) }
    LaunchedEffect(state.user?.id){vm.refreshMascotWardrobe(state.user?.id)}
    var accountOpen by remember { mutableStateOf(false) }
    var workspaceSearchRequest by remember { mutableIntStateOf(0) }
    var taskChatCreditsOpen by remember { mutableStateOf(false) }
    var creationType by remember { mutableStateOf<TaskType?>(null) }
    var createHabit by remember { mutableStateOf(false) }
    var createNote by remember { mutableStateOf(false) }
    var notesRequest by remember { mutableIntStateOf(0) }
    var plannerMenuOpen by remember { mutableStateOf(false) }
    val navPrefs=remember(context){context.getSharedPreferences("workspace_navigation",android.content.Context.MODE_PRIVATE)}
    val navKey="tabs_"+state.user?.id.orEmpty()
    var tabOrder by remember(navKey){mutableStateOf(
        navPrefs.getString(navKey,"0,1,2,3").orEmpty().split(",").mapNotNull{it.toIntOrNull()}
            .filter{it in 0..6}.distinct().let{stored->if(0 in stored)stored else listOf(0)+stored}
            .let{stored->if(!navPrefs.getBoolean(navKey+"_nutrition_optional_v2",false)&&stored==listOf(0,1,2,3,6))listOf(0,1,2,3) else stored}
    )}
    // Migrate only the previous release's exact default order; preserve custom layouts.
    // Once migrated, an explicit choice to enable Nutrition is never removed.
    LaunchedEffect(navKey){
        if(state.user?.id!=null&&!navPrefs.getBoolean(navKey+"_nutrition_optional_v2",false)){
            navPrefs.edit().putString(navKey,tabOrder.joinToString(",")).putBoolean(navKey+"_nutrition_optional_v2",true).apply()
        }
    }
    val pagerState = rememberPagerState(initialPage=0,pageCount={7})
    val plannerScrimAlpha by animateFloatAsState(
        targetValue=if(plannerMenuOpen&&pagerState.currentPage in 0..1)
            if(dark).26f else .19f else 0f,
        animationSpec=tween(155),label="planner-action-scrim"
    )
    val pagerScope = rememberCoroutineScope()
    val sharedChat by vm.generalAi.collectAsStateWithLifecycle()
    var pendingVoiceText by remember { mutableStateOf<String?>(null) }
    var voiceAwaiting by remember { mutableStateOf(false) }
    var voiceError by remember { mutableStateOf<String?>(null) }
    // Voice launched by a widget is always the planner, independent of the
    // last open tab (including Economych).
    var voiceFromFinance by remember { mutableStateOf(false) }
    val voiceInput=rememberAiChatSpeechInput(
        dark=dark,transcribe=vm::transcribeVoice,
        onRecognized={spoken,sendImmediately->
            if(sendImmediately){
                pendingVoiceText=spoken
                voiceAwaiting=true
                vm.loadGeneralAi(state.user?.id)
            }
        },
        onError={message->voiceError=message;voiceAwaiting=false},
        // Reflect processing on the originating planner/finance FAB immediately
        // after Send, not only after the remote transcript is returned.
        onProcessingStart={voiceAwaiting=true},
        onProcessingCancelled={voiceAwaiting=false},
        quickLauncher=true,
        accent=if(voiceFromFinance)Color(0xFFF5A52E) else Color(0xFF8050DF),
        suggestions=if(voiceFromFinance)listOf(
            "Добавь расход", "Запиши доход", "Покажи расходы за месяц",
            "Создай долг", "Сколько денег на счетах?"
        )else listOf(
            "Создай задачу", "Добавь напоминание", "Перенеси встречу",
            "Создай привычку", "Запиши заметку", "Запиши расход",
            "Создай счёт", "Переведи деньги между счетами", "Создай долг"
        ),
        financialSuggestions=if(voiceFromFinance)emptySet() else setOf(
            "Запиши расход","Создай счёт","Переведи деньги между счетами","Создай долг")
    )
    // Open the shared Quick AI thread as soon as processing starts.
    LaunchedEffect(pendingVoiceText,sharedChat.projects,sharedChat.loading,sharedChat.busy){
        val spoken=pendingVoiceText?:return@LaunchedEffect
        if(sharedChat.loading)return@LaunchedEffect
        val quick=sharedChat.projects.firstOrNull{project->
            !project.isTelegram && project.chats.any{it.id==QUICK_AI_THREAD_ID}
        }
        if(quick==null){
            pendingVoiceText=null;voiceAwaiting=false
            voiceError="Общий чат с ИИ не найден. Обновите данные аккаунта."
            return@LaunchedEffect
        }
        if(sharedChat.busy||sharedChat.saving){
            pendingVoiceText=null;voiceAwaiting=false
            voiceError="Дождитесь предыдущего ответа ИИ."
            return@LaunchedEffect
        }
        pendingVoiceText=null
        val thread=quick.chats.first{it.id==QUICK_AI_THREAD_ID}
        vm.chooseGeneralAiChat(quick.id,QUICK_AI_THREAD_ID)
        vm.sendGeneralAi(quick.id,QUICK_AI_THREAD_ID,UUID.randomUUID().toString(),
            spoken,spoken,emptyList(),thread.model?:"gpt-6-luna",
            onDone={voiceAwaiting=false},
            onFailed={message->voiceAwaiting=false;voiceError=message}
        )
        pagerScope.launch{pagerState.scrollToPage(2)}
    }
    var requestPersonalChat by remember { mutableStateOf(false) }
    LaunchedEffect(requestPersonalChat,sharedChat.projects,sharedChat.loading,sharedChat.saving){
        if(requestPersonalChat && !sharedChat.loading && !sharedChat.saving){
            val personal=sharedChat.projects.firstOrNull{
                it.title==PERSONAL_AI_PROJECT_TITLE && !it.isTelegram
            } ?:sharedChat.projects.firstOrNull{!it.isTelegram}
            if(personal!=null){
                requestPersonalChat=false
                vm.createGeneralAiThread(personal.id)
            }
        }
    }
    var quickNavigationHandled by remember(openGeneralAi,quickAiRequestId,notificationRequestId){mutableStateOf(false)}
    LaunchedEffect(openGeneralAi,quickAiMode,quickAiRequestId,sharedChat.projects,state.loading,notificationRequestId,state.user?.id){
        if(notificationAccount!=null && state.user?.id!=notificationAccount)return@LaunchedEffect
        if(quickAiMode in listOf("live","wake_voice","assistant_chat"))return@LaunchedEffect
        if(quickAiMode=="voice" && quickAiRequestId>0 && !quickNavigationHandled && !state.loading){
            quickNavigationHandled=true
            onQuickAiHandled(quickAiRequestId)
            voiceFromFinance=false
            pagerState.scrollToPage(0)
            voiceInput()
        }else if((openGeneralAi || quickAiMode!=null) && quickAiMode!="voice" && !quickNavigationHandled){
            pagerState.scrollToPage(2)
            // Widget result and scheduled checkup alerts must open Quick Requests,
            // not whichever project conversation happened to be selected last.
            val chatId=notificationChatId?:QUICK_AI_THREAD_ID
            val quickProject=sharedChat.projects.firstOrNull{p->
                p.chats.any{it.id==chatId}
            }
            if(quickProject!=null){
                vm.chooseGeneralAiChat(quickProject.id,chatId)
                quickNavigationHandled=true
            }
        }
    }
    var authMode by remember { mutableStateOf<AuthMode?>(null) }
    var openedTaskId by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(pendingFocusTaskId){
        val target=pendingFocusTaskId ?: return@LaunchedEffect
        // Inset goes to zero when the keyboard has actually finished closing.
        // The timeout avoids a stuck tap on OEM keyboards that never report zero.
        withTimeoutOrNull(850L){
            snapshotFlow{imeInsets.getBottom(density)}.first{it==0}
        }
        if(pendingFocusTaskId==target){
            openedTaskId=target
            pendingFocusTaskId=null
        }
    }
    var newSubtaskParentId by remember { mutableStateOf<String?>(null) }
    // Keep the parent focus sheet mounted while its subtask dialog is open.
    var overlaySubtaskId by remember { mutableStateOf<String?>(null) }
    var overlayNewSubtaskParentId by remember { mutableStateOf<String?>(null) }
    // Only return to the parent if the subtask was entered from its focus sheet.
    // Direct timeline navigation must close back to the timeline.
    var subtaskReturnToTaskId by remember { mutableStateOf<String?>(null) }
    var taskAiChatId by remember { mutableStateOf<String?>(null) }
    var openedNotificationHabitId by remember(state.user?.id){mutableStateOf<String?>(null)}
    LaunchedEffect(quickAiRequestId){
        if(quickAiRequestId>0){
            // A widget should not be hidden behind an already-open task sheet.
            openedTaskId=null
            newSubtaskParentId=null
            overlaySubtaskId=null
            overlayNewSubtaskParentId=null
            subtaskReturnToTaskId=null
            taskAiChatId=null
            settings=false
        }
    }
    // Voice activation has a separate route from the widget: a project sync
    // must not cancel a pending recording or cause the chat composer to open it twice.
    val wakeProjectId=sharedChat.projects.firstOrNull { p -> p.chats.any { it.id==QUICK_AI_THREAD_ID } }?.id
    LaunchedEffect(quickAiMode,quickAiRequestId,notificationAccount,state.user?.id,state.loading,
        if(quickAiMode in listOf("live","assistant_chat"))wakeProjectId else null) {
        val mode=quickAiMode
        val account=state.user?.id
        if(mode !in listOf("live","wake_voice","assistant_chat") || state.loading || account==null ||
            notificationAccount!=account || quickNavigationHandled)return@LaunchedEffect
        if(mode in listOf("live","assistant_chat") && wakeProjectId==null) {
            vm.loadGeneralAi(account)
            return@LaunchedEffect
        }
        settings=false
        accountOpen=false
        wardrobeOpen=false
        creationType=null
        createHabit=false
        createNote=false
        pendingFocusTaskId=null
        openedTaskId=null
        newSubtaskParentId=null
        overlaySubtaskId=null
        overlayNewSubtaskParentId=null
        taskAiChatId=null
        subtaskReturnToTaskId=null
        openedNotificationHabitId=null
        plannerMenuOpen=false
        authMode=null
        voiceError=null
        focusManager.clearFocus(force=true)
        softwareKeyboard?.hide()
        if(mode=="assistant_chat") {
            val projectId=wakeProjectId ?: return@LaunchedEffect
            vm.chooseGeneralAiChat(projectId,QUICK_AI_THREAD_ID)
            pagerState.scrollToPage(2)
            vm.syncGeneralAiThread(projectId,QUICK_AI_THREAD_ID)
            quickNavigationHandled=true
            // Give the chat and workspace their navigation event before clearing it.
            delay(220)
            onQuickAiHandled(quickAiRequestId)
            return@LaunchedEffect
        } else if(mode=="live") {
            val projectId=wakeProjectId ?: return@LaunchedEffect
            vm.chooseGeneralAiChat(projectId,QUICK_AI_THREAD_ID)
            pagerState.scrollToPage(2)
            quickNavigationHandled=true
            context.startActivity(ru.planirovych.app.planik.PlanikLiveActivity.intent(context,
                projectId=projectId,chatId=QUICK_AI_THREAD_ID,expectedUserId=account))
        } else {
            voiceFromFinance=false
            pagerState.scrollToPage(0)
            delay(350)
            quickNavigationHandled=true
            voiceInput()
        }
        onQuickAiHandled(quickAiRequestId)
    }
    // Never resume a previously focused chat input just because the user
    // switched back to Chats AI. A widget's explicit text command is different.
    LaunchedEffect(pagerState.currentPage) {
        if(pagerState.currentPage!=2) {
            focusManager.clearFocus(force=true)
            softwareKeyboard?.hide()
        }
    }

    // Never leave the previous account's task editor open after login/logout.
    LaunchedEffect(state.user?.id) {
        openedTaskId = null
        newSubtaskParentId = null
        overlaySubtaskId = null
        overlayNewSubtaskParentId = null
        subtaskReturnToTaskId = null
        taskAiChatId = null
    }
    LaunchedEffect(notificationLoanId,notificationRequestId,state.user?.id,state.loading){
        if(!state.loading && notificationAccount==state.user?.id && !notificationLoanId.isNullOrBlank())pagerState.scrollToPage(3)
    }
    LaunchedEffect(notificationHabitId,notificationRequestId,state.user?.id,state.loading){
        if(!state.loading && notificationAccount==state.user?.id && !notificationHabitId.isNullOrBlank()){
            pagerState.scrollToPage(0)
            openedNotificationHabitId=notificationHabitId
        }
    }
    LaunchedEffect(notificationTaskId,state.user?.id,notificationRequestId,state.loading){
        if(!state.loading && !notificationTaskId.isNullOrBlank() && (notificationAccount==null || notificationAccount==state.user?.id)){
            if(notificationTaskChat){taskAiChatId=notificationTaskId;openedTaskId=null}else openedTaskId=notificationTaskId
            newSubtaskParentId=null
            overlaySubtaskId=null
            overlayNewSubtaskParentId=null
            subtaskReturnToTaskId=null
            pagerState.scrollToPage(0)
        }
    }

    Scaffold(contentWindowInsets = WindowInsets.safeDrawing,
        containerColor = MaterialTheme.colorScheme.background,
        floatingActionButton = {
            if(!state.loading && state.error==null &&
                pagerState.currentPage in 0..1){
                NativeHoldActionButton(
                    accent=if(dark)Color(0xFFA78BFA) else Color(0xFF6D28D9),
                    foreground=Color.White,
                    waiting=voiceAwaiting,onVoice={voiceFromFinance=false;voiceInput()},
                    onMenuVisibilityChange={plannerMenuOpen=it},
                    actions=listOf(
                        NativeHoldAction("Добавить задачу",Icons.Default.CheckCircle){creationType=TaskType.TASK},
                        NativeHoldAction("Добавить событие",Icons.Default.Event){creationType=TaskType.EVENT},
                        NativeHoldAction("Добавить напоминание",Icons.Default.Notifications){creationType=TaskType.REMINDER},
                        NativeHoldAction("Добавить привычку",Icons.Default.AutoAwesome){createHabit=true},
                        NativeHoldAction("Добавить заметку",Icons.Default.StickyNote2){createNote=true}
                    )
                )
            }
        },
        bottomBar = {
            // Scaffold already reserves the navigation-bar height in its content.
            // Keeping it while the IME is open double-offsets Quick AI composer.
            if(!state.loading && state.error == null && !keyboardOpen) {
                val tabs = listOf(
                    Triple("Общая",Icons.Default.Dashboard,"Общая"),
                    Triple("Таймлайн",Icons.Default.CalendarViewWeek,"Таймлайн"),
                    Triple("ИИ-чат",Icons.Default.Forum,"ИИ-чат"),
                    Triple("Экономыч",Icons.Default.MonetizationOn,"Экономыч AI, финансы"),
                    Triple("Заметки",Icons.Default.StickyNote2,"Заметки"),
                    Triple("Цели",Icons.Default.TrackChanges,"Цели"),
                    Triple("Рационыч",Icons.Default.Restaurant,"Рационыч AI, питание")
                )
                // One uninterrupted surface behind the five tabs AND the Android
                // gesture area. No extra border around the bottom system inset.
                val navBackground=if(dark)Color(0xFF222436) else Color.White
                Column(modifier=Modifier.fillMaxWidth().background(navBackground)) {
                  HorizontalDivider(thickness=1.dp,
                      color=if(dark)navBackground else Color(0xFFE4E8F0))
                  NavigationBar(
                    modifier=Modifier.height(66.dp),
                    containerColor=navBackground,
                    contentColor=if(dark)Color(0xFFE2E8F0) else Color(0xFF172238),
                    tonalElevation=0.dp,
                    windowInsets=WindowInsets(0,0,0,0)
                ) {
                    val visibleTabs=if(pagerState.currentPage in tabOrder)tabOrder else tabOrder+pagerState.currentPage
                    val showTabLabels=visibleTabs.size<=5
                    visibleTabs.forEach { index ->
                        val tab=tabs[index]
                        val tabLabel: (@Composable () -> Unit)?=if(showTabLabels) {
                            { Text(tab.first,fontSize=10.sp,maxLines=1) }
                        } else null
                        NavigationBarItem(
                            selected=pagerState.currentPage==index,
                            onClick={pagerScope.launch { pagerState.animateScrollToPage(index) }},
                            icon={Icon(tab.second,contentDescription=tab.third,
                                modifier=Modifier.size(if(showTabLabels)24.dp else 27.dp))},
                            label=tabLabel,
                            alwaysShowLabel=showTabLabels,
                            colors=NavigationBarItemDefaults.colors(
                                selectedIconColor=if(index==3) (if(dark) Color(0xFFF6B95F) else Color(0xFF9B5200)) else if(index==6) (if(dark)Color(0xFFF3A5C4) else Color(0xFFA52D60)) else if(dark)Color(0xFF86E7B2) else Color(0xFF116C45),
                                selectedTextColor=if(index==3)(if(dark)Color(0xFFF6B95F) else Color(0xFF9B5200)) else if(index==6) (if(dark)Color(0xFFF3A5C4) else Color(0xFFA52D60)) else if(dark)Color(0xFF86E7B2) else Color(0xFF116C45),
                                indicatorColor=if(index==3) (if(dark)Color(0xFF56371F) else Color(0xFFFFE4BF)) else if(index==6) (if(dark)Color(0xFF472537) else Color(0xFFF9D7E5)) else if(dark)Color(0xFF164534) else Color(0xFFD7F5E5),
                                unselectedIconColor=if(index==3) (if(dark)Color(0xFFD6A05B) else Color(0xFFB16D22)) else if(index==6) (if(dark)Color(0xFFD59AB4) else Color(0xFFA52D60)) else if(dark)Color(0xFF9CA3AF) else Color(0xFF55647E),
                                unselectedTextColor=if(dark)Color(0xFF9CA3AF) else Color(0xFF55647E)
                            ),
                        )
                    }
                  }
                  Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.navigationBars))
                }
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().blur(if(state.completionNotice!=null)12.dp else 0.dp)){
        when {
            state.loading -> NativeLoadingSkeleton(Modifier.padding(padding),dark)
            state.error != null -> ErrorState(state.error!!, vm::refresh, Modifier.padding(padding))
            else -> ModernWorkspace(
                vm, state, dark, vm::search, { settings = true },
                onAccount = { accountOpen = true },
                onOpenTask = { taskId ->
                    focusManager.clearFocus(force=true)
                    softwareKeyboard?.hide()
                    if(imeInsets.getBottom(density)>0){
                        pendingFocusTaskId=taskId
                    }else{
                        openedTaskId=taskId
                        pendingFocusTaskId=null
                    }
                    subtaskReturnToTaskId = null
                    newSubtaskParentId = null
                    overlaySubtaskId = null
                    overlayNewSubtaskParentId = null
                    vm.clearTaskError()
                },
                pagerState = pagerState,
                onOpenTaskAi = { taskId ->
                    if(state.tasks.any { it.id==taskId && it.parentTaskId==null }) {
                        openedTaskId=null
                        taskAiChatId=taskId
                    }
                },
                quickAiMode=quickAiMode,
                quickAiRequestId=quickAiRequestId,
                onQuickAiHandled=onQuickAiHandled,
                onQuickVoice={voiceFromFinance=true;voiceInput()},voiceAwaiting=voiceAwaiting,
                notesRequest=notesRequest,
                notificationLoanId=notificationLoanId?.takeIf{notificationAccount==state.user?.id},notificationRequestId=notificationRequestId,
                updateAvailable=updateAvailable,
                workspaceSearchRequest=workspaceSearchRequest,
                modifier = Modifier.padding(padding),
            )
        }
        // Dim the workspace behind the popup without intercepting drags on
        // the FAB. The popup and FAB remain above this drawing-only overlay.
        if(plannerScrimAlpha>0.001f){
            Box(Modifier.matchParentSize().background(
                Color.Black.copy(alpha=plannerScrimAlpha)))
        }
        }
    }
    voiceError?.let{message->
        AlertDialog(onDismissRequest={voiceError=null},
            title={Text("Голосовой запрос")},text={Text(message)},
            confirmButton={TextButton(onClick={voiceError=null}){Text("Понятно")}})
    }
    creationType?.let { type ->
        NativeQuickTaskCreateSheet(type=type,vm=vm,dark=dark,
            onClose={creationType=null})
    }
    state.habits.firstOrNull{it.id==openedNotificationHabitId}?.let{habit->
        NativeHabitDetailSheet(vm,habit,dark,onClose={openedNotificationHabitId=null})
    }
    if(createHabit) NativeHabitCreateSheet(vm=vm,dark=dark,
        onClose={createHabit=false})
    if(createNote) NativeQuickNoteCreateSheet(vm=vm,dark=dark,
        onClose={createNote=false})
    if (accountOpen) AndroidAccountSheet(state.user,dark,
        busy=state.profileBusy,error=state.profileError,
        onSave={name,username,email,password,onSaved->
            vm.updateProfile(name,username,email,password,onSaved)
        },
        onClose={accountOpen=false},onSettings={accountOpen=false;settings=true},
        onLogout={accountOpen=false;vm.logout { }})
    if (settings) SettingsSheet(
        state.user, dark, themeMode, vm::setThemeMode, { settings = false },
        { authMode = it; settings = false }, { vm.logout { settings = false } },
        updateAvailable=updateAvailable,onCheckUpdates={settings=false;onCheckUpdates()},
        onOpenWardrobe={settings=false;wardrobeOpen=true;vm.refreshMascotWardrobe(state.user?.id)},
        planikWake=planikWake,tabOrder=tabOrder,onTabOrder={order->
            tabOrder=order
            navPrefs.edit().putString(navKey,order.joinToString(",")).putBoolean(navKey+"_nutrition_optional_v2",true).apply()
            if(pagerState.currentPage !in order)pagerScope.launch{pagerState.scrollToPage(0)}
        },
    )
    if(wardrobeOpen) NativeMascotWardrobeDialog(vm,dark,state.user?.id){wardrobeOpen=false}
    authMode?.let { mode ->
        AuthDialog(mode, state.authBusy, state.authError, { authMode = null; vm.clearAuthError() }, vm::login, vm::register)
    }

    if(planikIntroPending && !state.loading && state.error==null && state.user?.id!=null &&
        quickAiMode==null && !openGeneralAi && notificationTaskId==null &&
        notificationHabitId==null && notificationLoanId==null && notificationChatId==null &&
        !settings && !wardrobeOpen && !accountOpen && authMode==null &&
        openedTaskId==null && taskAiChatId==null && !voiceAwaiting && voiceError==null) {
        PlanikReleaseIntro(onDismiss={dismissPlanikIntro()},onSettings={dismissPlanikIntro();settings=true})
    }

    var editingReminderId by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(openedTaskId) { if(editingReminderId!=openedTaskId)editingReminderId=null }
    val openedTask = state.tasks.firstOrNull { it.id == openedTaskId }
    val parent = when {
        newSubtaskParentId != null -> state.tasks.firstOrNull { it.id == newSubtaskParentId }
        openedTask?.parentTaskId != null -> state.tasks.firstOrNull { it.id == openedTask.parentTaskId }
        else -> null
    }
    val editorVisible = (openedTaskId != null && openedTask != null) ||
        (newSubtaskParentId != null && parent != null)
    if (editorVisible) {
        val back: () -> Unit = {
            editingReminderId=null
            openedTaskId = subtaskReturnToTaskId
            subtaskReturnToTaskId = null
            newSubtaskParentId = null
            vm.clearTaskError()
        }
        if(openedTask!=null && openedTask.taskType==TaskType.REMINDER && editingReminderId!=openedTask.id) {
            AlertDialog(onDismissRequest=back,title={Text("Напоминание")},
                text={Column(Modifier.heightIn(max=420.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                    Text(openedTask.title,fontSize=18.sp,fontWeight=FontWeight.SemiBold)
                    if(!openedTask.description.isNullOrBlank()) Text(android.text.Html.fromHtml(openedTask.description,android.text.Html.FROM_HTML_MODE_LEGACY).toString())
                    if(openedTask.dueDate!=null) Text(formatDate(openedTask.dueDate),color=MaterialTheme.colorScheme.onSurfaceVariant)
                }},confirmButton={TextButton(onClick=back){Text("Закрыть")}},
                dismissButton={TextButton(onClick={editingReminderId=openedTask.id}){Text("Изменить")}})
        } else if (openedTask != null && parent == null && openedTask.taskType != TaskType.REMINDER) {
            MiniAppTaskFocusSheet(
                task = openedTask,
                vm = vm,
                tasks = state.tasks,
                spheres = state.spheres,
                dark = dark,
                busy = state.taskBusy,
                error = state.taskError,
                onBack = back,
                onOpenSubtask = { childId ->
                    // Dialog overlays the existing focus sheet; no intermediate empty screen.
                    overlaySubtaskId = childId
                    overlayNewSubtaskParentId = null
                    vm.clearTaskError()
                },
                onNewSubtask = {
                    overlayNewSubtaskParentId = openedTask.id
                    overlaySubtaskId = null
                    vm.clearTaskError()
                },
                onSave = vm::saveTask,
                onChangeStatus = vm::changeStatus,
                onDelete = vm::deleteTask,
                onClearError = vm::clearTaskError,
                onOpenAiChat = {taskAiChatId=it},
            )
        } else if (parent != null) {
            MiniAppSubtaskEditorSheet(
                task = openedTask,
                parent = parent,
                dark = dark,
                vm = vm,
                busy = state.taskBusy,
                error = state.taskError,
                onBack = back,
                onOpenParent = {
                    // Direct entry from the timeline has no parent sheet beneath
                    // this dialog. Replace the child with the parent focus task.
                    openedTaskId = parent.id
                    newSubtaskParentId = null
                    subtaskReturnToTaskId = null
                    vm.clearTaskError()
                },
                onSave = vm::saveTask,
                onCreateSubtask = vm::createSubtask,
                onChangeStatus = vm::changeStatus,
                onDelete = vm::deleteTask,
                onClearError = vm::clearTaskError,
            )
        } else TaskEditorSheet(
            task = openedTask,
            parent = parent,
            tasks = state.tasks,
            spheres = state.spheres,
            busy = state.taskBusy,
            error = state.taskError,
            onBack = back,
            onOpenSubtask = { childId ->
                subtaskReturnToTaskId = openedTask?.id ?: parent?.id
                openedTaskId = childId
                newSubtaskParentId = null
                vm.clearTaskError()
            },
            onNewSubtask = {
                val root = openedTask ?: parent
                if (root != null) {
                    subtaskReturnToTaskId = root.id
                    newSubtaskParentId = root.id
                    openedTaskId = null
                    vm.clearTaskError()
                }
            },
            onSave = vm::saveTask,
            onCreateSubtask = vm::createSubtask,
            onChangeStatus = vm::changeStatus,
            onDelete = vm::deleteTask,
            onClearError = vm::clearTaskError,
        )
    }
    // Parent sheet stays alive underneath; closing only this dialog reveals it instantly.
    val overlayChild=overlaySubtaskId?.let{id->state.tasks.firstOrNull{it.id==id}}
    val overlayParent=when {
        overlayNewSubtaskParentId!=null ->
            state.tasks.firstOrNull{it.id==overlayNewSubtaskParentId}
        overlayChild?.parentTaskId!=null ->
            state.tasks.firstOrNull{it.id==overlayChild.parentTaskId}
        else -> null
    }
    if(overlayParent!=null && (overlayChild!=null || overlayNewSubtaskParentId!=null)){
        MiniAppSubtaskEditorSheet(
            task=overlayChild,parent=overlayParent,dark=dark,vm=vm,
            busy=state.taskBusy,error=state.taskError,
            onBack={
                overlaySubtaskId=null
                overlayNewSubtaskParentId=null
                vm.clearTaskError()
            },
            onOpenParent={
                // The parent focus sheet is already mounted under this dialog.
                // Reveal it directly, including for a child opened from its list.
                openedTaskId=overlayParent.id
                newSubtaskParentId=null
                subtaskReturnToTaskId=null
                overlaySubtaskId=null
                overlayNewSubtaskParentId=null
                vm.clearTaskError()
            },
            onSave=vm::saveTask,onCreateSubtask=vm::createSubtask,
            onChangeStatus=vm::changeStatus,onDelete=vm::deleteTask,
            onClearError=vm::clearTaskError
        )
    }
    state.completionNotice?.let { notice ->
        key(notice.serial) { NativeCompletionCelebration(notice,dark){vm.dismissCompletionNotice(notice.serial)} }
    }
    taskAiChatId?.let{id->
        state.tasks.firstOrNull{it.id==id}?.let{aiTask->
            NativeTaskAiChat(task=aiTask,vm=vm,dark=dark,
                onClose={taskAiChatId=null},
                onAccount={taskAiChatId=null;accountOpen=true},
                onSearch={taskAiChatId=null;workspaceSearchRequest++},
                onSettings={taskAiChatId=null;settings=true},
                onCredits={taskChatCreditsOpen=true},
                updateAvailable=updateAvailable,
                onOpenTaskReference={referenceId->
                    if(state.tasks.any{it.id==referenceId}){
                        taskAiChatId=null
                        openedTaskId=referenceId
                        subtaskReturnToTaskId=null
                        newSubtaskParentId=null
                        overlaySubtaskId=null
                        overlayNewSubtaskParentId=null
                        vm.clearTaskError()
                    }
                })
        }
    }
    if(taskChatCreditsOpen) NativeAiCreditsDialog(vm,state.user,dark){taskChatCreditsOpen=false}
}

@Composable
private fun NativeCompletionCelebration(notice:TaskCompletionNotice,dark:Boolean,onDismiss:()->Unit) {
    val scale=remember { Animatable(.84f) }
    val opacity=remember { Animatable(0f) }
    var filled by remember(notice.serial){mutableStateOf(false)}
    val fraction by animateFloatAsState((if(filled)notice.after else notice.before).toFloat()/notice.total.coerceAtLeast(1),tween(750),label="completion progress")
    val rating by animateFloatAsState((if(filled)notice.newScore else notice.oldScore).toFloat().coerceIn(0f,100f),tween(850),label="rating")
    val shine=remember { Animatable(-1f) }
    Dialog(onDismissRequest=onDismiss,properties=DialogProperties(usePlatformDefaultWidth=false)) {
        val view=LocalView.current
        val window=(view.parent as? DialogWindowProvider)?.window
        DisposableEffect(window) {
            window?.setDimAmount(.35f)
            if(android.os.Build.VERSION.SDK_INT>=31) {
                window?.addFlags(android.view.WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                window?.let { win -> win.attributes=win.attributes.apply { blurBehindRadius=24 } }
            }
            onDispose {}
        }
        Surface(Modifier.padding(28.dp).widthIn(max=360.dp).graphicsLayer {
            scaleX=scale.value;scaleY=scale.value;alpha=opacity.value
        },shape=RoundedCornerShape(28.dp),color=if(dark)Color(0xFF252837) else Color.White) {
            Box(Modifier.fillMaxWidth()){
            Column(Modifier.fillMaxWidth().padding(horizontal=22.dp,vertical=18.dp),horizontalAlignment=Alignment.CenterHorizontally,
                verticalArrangement=Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Default.CheckCircle,null,tint=Color(0xFF35C879),modifier=Modifier.size(52.dp))
                Text(if(notice.subtask)"Подзадача выполнена!" else "Задача выполнена!",fontSize=21.sp,
                    fontWeight=FontWeight.Bold,color=if(dark)Color.White else Color(0xFF202438))
                Text(notice.title,fontSize=14.sp,color=if(dark)Color(0xFFBEC1CE) else Color(0xFF647181),
                    textAlign=androidx.compose.ui.text.style.TextAlign.Center,maxLines=3,overflow=TextOverflow.Ellipsis)
                Text(notice.scopeLabel,fontSize=13.sp,color=if(dark)Color(0xFFBEC1CE) else Color(0xFF647181))
                Text("${if(filled)notice.after else notice.before} / ${notice.total}",fontSize=24.sp,fontWeight=FontWeight.Bold,
                    color=if(dark)Color.White else Color(0xFF202438))
                Box(Modifier.fillMaxWidth().height(9.dp).clip(CircleShape).background(Color(0xFF35C879).copy(alpha=.17f))){
                    Box(Modifier.fillMaxWidth(fraction.coerceIn(0f,1f)).fillMaxHeight().clip(CircleShape)
                        .background(Color(0xFF35C879))){
                        Canvas(Modifier.fillMaxSize()){
                            val x=shine.value*size.width
                            drawRect(androidx.compose.ui.graphics.Brush.horizontalGradient(
                                listOf(Color.Transparent,Color.White.copy(alpha=.65f),Color.Transparent),
                                startX=x-size.width*.25f,endX=x+size.width*.25f))
                        }
                    }
                }
                Text("Рейтинг · %.1f → %.1f%%".format(notice.oldScore,notice.newScore),
                    color=if(dark)Color(0xFFC4B5FD) else Color(0xFF6D28D9),fontSize=14.sp)
                Box(Modifier.fillMaxWidth().height(8.dp).background(Color(0x227C55EE),CircleShape)){
                    Box(Modifier.fillMaxWidth(rating/100f).fillMaxHeight().background(Color(0xFF9469EE),CircleShape))
                }
            }
            IconButton(onClick=onDismiss,modifier=Modifier.align(Alignment.TopEnd).padding(5.dp).size(34.dp)){
                Icon(Icons.Default.Close,"Закрыть",tint=if(dark)Color.White else Color(0xFF202438),modifier=Modifier.size(20.dp))
            }
            }
        }
        LaunchedEffect(notice.serial) {
            launch { scale.animateTo(1f,tween(260)) }
            opacity.animateTo(1f,tween(180))
            delay(220)
            filled=true
            launch { shine.animateTo(1.3f,tween(1150)) }
            delay(1750)
            opacity.animateTo(0f,tween(180))
            onDismiss()
        }
    }
}

@Composable private fun Loading(modifier: Modifier) = Box(modifier.fillMaxSize(), contentAlignment=Alignment.Center) { Column(horizontalAlignment=Alignment.CenterHorizontally, verticalArrangement=Arrangement.spacedBy(14.dp)) { CircularProgressIndicator(); Text("Загружаем Планировыч…", fontWeight=FontWeight.SemiBold) } }
@Composable private fun ErrorState(message:String, retry:()->Unit, modifier:Modifier) = Box(modifier.fillMaxSize().padding(24.dp), contentAlignment=Alignment.Center) { Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.errorContainer), shape=RoundedCornerShape(24.dp)) { Column(Modifier.padding(24.dp), horizontalAlignment=Alignment.CenterHorizontally, verticalArrangement=Arrangement.spacedBy(14.dp)) { Icon(Icons.Default.CloudOff,null); Text(message); Button(retry) { Icon(Icons.Default.Refresh,null); Spacer(Modifier.width(8.dp)); Text("Повторить") } } } }

@Composable
private fun Workspace(
    state: HomeState,
    search: (String) -> Unit,
    settings: () -> Unit,
    onOpenTask: (String) -> Unit,
    modifier: Modifier,
) {
    val spheres = remember(state.spheres) { state.spheres.associateBy { it.id } }
    val query = state.query.trim().lowercase(Locale.getDefault())
    val tasks = remember(state.tasks, query) {
        state.tasks
            .asSequence()
            .filter { it.parentTaskId == null && it.status != TaskStatus.DONE }
            .filter {
                query.isEmpty() ||
                    it.title.lowercase(Locale.getDefault()).contains(query) ||
                    it.description.orEmpty().lowercase(Locale.getDefault()).contains(query)
            }
            .sortedWith(compareBy<Task> { taskSortTime(it.dueDate) }.thenByDescending { it.importance })
            .toList()
    }
    val children = remember(state.tasks) { state.tasks.groupBy { it.parentTaskId } }
    LazyColumn(
        modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { Header(state, search, settings) }
        item { HabitsCard(state.habits) }
        item { Text("Задачи", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        if (tasks.isEmpty()) {
            item {
                EmptyCard(if (query.isNotEmpty()) "По вашему запросу ничего не найдено" else "Активных задач пока нет")
            }
        } else {
            items(tasks, key = { it.id }) { task ->
                TaskCard(task, spheres[task.sphereId], children[task.id].orEmpty()) {
                    onOpenTask(task.id)
                }
            }
        }
        item { Spacer(Modifier.height(6.dp)) }
    }
}

@Composable private fun Header(state:HomeState, search:(String)->Unit, settings:()->Unit) {
    Surface(shape=RoundedCornerShape(20.dp), tonalElevation=4.dp, shadowElevation=4.dp, border=BorderStroke(1.dp,MaterialTheme.colorScheme.outline.copy(.65f))) {
        Column(Modifier.padding(10.dp), verticalArrangement=Arrangement.spacedBy(9.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically, horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(state.query, search, Modifier.weight(1f), placeholder={Text("Поиск по задачам")}, leadingIcon={Icon(Icons.Default.Search,null)}, singleLine=true, shape=RoundedCornerShape(14.dp))
                IconButton(settings, Modifier.clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant)) { Icon(Icons.Default.Settings,"Настройки", tint=Color(0xFFF59E0B)) }
            }
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                Metric(Icons.Default.AutoAwesome, if(state.user?.subscriptionLimit != null) "Лимит ИИ" else "ИИ-кредиты", state.user?.aiBalanceLabel ?: "0", Color(0xFF22B8CF), Modifier.weight(1f))
                Metric(Icons.Default.Star, "Эффективность", "${state.user?.efficiencyScore?.toInt() ?: 0}/100", Color(0xFF8B5CF6), Modifier.weight(1f))
            }
        }
    }
}
@Composable private fun Metric(icon:androidx.compose.ui.graphics.vector.ImageVector,label:String,value:String,color:Color,modifier:Modifier){ Surface(modifier,shape=RoundedCornerShape(13.dp),color=color.copy(.12f),border=BorderStroke(1.dp,color.copy(.3f))){Row(Modifier.padding(10.dp),verticalAlignment=Alignment.CenterVertically){Icon(icon,null,tint=color);Spacer(Modifier.width(7.dp));Column{Text(label,style=MaterialTheme.typography.labelSmall);Text(value,fontWeight=FontWeight.Bold)}}}}

/** Mirrors MiniApp recurrence semantics. Weekdays use JS day numbers (0=Sunday). */
private fun habitScheduledOn(habit: Habit, date: LocalDate): Boolean {
    if (habit.isArchived || habit.isAutoCompleted) return false
    val created = habit.createdAt?.let { raw ->
        runCatching { Instant.parse(raw).atZone(ZoneId.systemDefault()).toLocalDate() }
            .recoverCatching { OffsetDateTime.parse(raw).atZoneSameInstant(ZoneId.systemDefault()).toLocalDate() }
            .getOrNull()
    } ?: date
    if (date.isBefore(created)) return false
    if (habit.durationMode == HabitDurationMode.UNTIL_DATE &&
        habit.endDate?.take(10)?.let { date.toString() > it } == true) return false
    return when (habit.recurrenceType) {
        HabitRecurrenceType.DAILY -> true
        HabitRecurrenceType.WEEKDAYS -> habit.weekdays.contains(date.dayOfWeek.value % 7)
        HabitRecurrenceType.INTERVAL ->
            ChronoUnit.DAYS.between(created, date) %
                (habit.intervalDays ?: 1).coerceAtLeast(1) == 0L
    }
}
private fun nextHabitWeekday(habit: Habit, today: LocalDate): String {
    val weekdayLabels = listOf("вс", "пн", "вт", "ср", "чт", "пт", "сб")
    for (offset in 1L..370L) {
        val date = today.plusDays(offset)
        if (habitScheduledOn(habit, date)) return weekdayLabels[date.dayOfWeek.value % 7]
    }
    return "—"
}

@Composable private fun HabitsCard(habits: List<Habit>) {
    val today = LocalDate.now()
    val dayKey = today.toString()
    val active = habits.filter { !it.isAutoCompleted && !it.isArchived }
    val dueToday = active.filter { habitScheduledOn(it, today) }.sortedWith(
        compareBy<Habit> { it.stats.filter { stat -> stat.dateKey == dayKey }.sumOf { stat -> stat.amount } >= it.targetCount }
            .thenBy { it.createdAt ?: "" }
    )
    val otherDays = active.filterNot { habitScheduledOn(it, today) }
    val complete = dueToday.count { habit ->
        habit.stats.filter { it.dateKey == dayKey }.sumOf { it.amount } >= habit.targetCount
    }
    Surface(shape = RoundedCornerShape(22.dp), tonalElevation = 2.dp,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = .6f))) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically) {
                Text("Привычки", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Surface(shape = CircleShape, color = MaterialTheme.colorScheme.secondary.copy(alpha = .12f)) {
                    Text("Выполнено $complete из ${dueToday.size}",
                        Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        style = MaterialTheme.typography.labelSmall)
                }
            }
            if (active.isEmpty()) {
                Text("Привычек пока нет", color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(9.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    items(dueToday, key = { it.id }) { habit ->
                        Box(Modifier.animateItem()) {
                            HabitBubble(habit, dayKey, scheduledToday = true)
                        }
                    }
                    if (dueToday.isNotEmpty() && otherDays.isNotEmpty()) {
                        item(key = "other-days-divider") {
                            Box(Modifier.padding(horizontal = 3.dp).width(1.dp).height(41.dp)
                                .background(MaterialTheme.colorScheme.outline.copy(alpha = .48f)))
                        }
                    }
                    items(otherDays, key = { it.id }) { habit ->
                        Box(Modifier.animateItem()) {
                            HabitBubble(habit, dayKey, scheduledToday = false,
                                nextWeekday = nextHabitWeekday(habit, today))
                        }
                    }
                }
            }
        }
    }
}

@Composable private fun HabitBubble(habit: Habit, today: String, scheduledToday: Boolean,
    nextWeekday: String = "") {
    val amount = if (scheduledToday) habit.stats.filter { it.dateKey == today }.sumOf { it.amount } else 0
    val target = habit.targetCount.coerceAtLeast(1)
    val progress = (amount.toFloat() / target).coerceIn(0f, 1f)
    val baseColor = parseColor(habit.color, MaterialTheme.colorScheme.primary)
    val circleColor = if (scheduledToday) baseColor else MaterialTheme.colorScheme.outline
    val bg = if (!scheduledToday) MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .68f)
        else baseColor.copy(alpha = .13f)
    val contentColor = MaterialTheme.colorScheme.onSurfaceVariant
    Column(Modifier.width(72.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.width(72.dp).height(70.dp), contentAlignment = Alignment.BottomCenter) {
            Box(Modifier.align(Alignment.BottomCenter).size(60.dp)) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    shape = CircleShape,
                    color = bg,
                    border = BorderStroke(2.dp, circleColor.copy(alpha = if (scheduledToday) .2f else .6f)),
                    shadowElevation = if (scheduledToday) 2.dp else 0.dp
                ) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(habit.icon, modifier = Modifier
                                    .habitEmojiCompletionFilter(scheduledToday && amount>=target)
                                    .alpha(if (!scheduledToday) .24f else if (amount>=target) .72f else 1f),
                                style = MaterialTheme.typography.titleLarge)
                            Text("${amount.coerceAtMost(target)}/$target",
                                color = contentColor.copy(alpha = if (scheduledToday) 1f else .65f),
                                style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                        }
                    }
                }
                if (progress > 0f) {
                    Canvas(Modifier.fillMaxSize()) {
                        val ringWidth = 2.dp.toPx()
                        drawArc(color = baseColor,
                            startAngle = -90f, sweepAngle = progress * 360f,
                            useCenter = false, topLeft = Offset(ringWidth / 2f, ringWidth / 2f),
                            size = Size(size.width - ringWidth, size.height - ringWidth),
                            style = Stroke(width = ringWidth, cap = StrokeCap.Butt))
                    }
                }
            }
            if (!scheduledToday) {
                Surface(
                    modifier = Modifier.align(Alignment.TopEnd).offset(x = 2.dp, y = 0.dp),
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = .6f)),
                    shadowElevation = 1.dp
                ) {
                    Text(nextWeekday, Modifier.padding(horizontal = 6.dp, vertical = 3.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.Bold)
                }
            }
        }
        Text(habit.name, Modifier.padding(top = 5.dp),
            style = MaterialTheme.typography.labelSmall,
            color = if (scheduledToday) MaterialTheme.colorScheme.onSurface
                else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Compact, clickable card following the Telegram MiniApp list, without status chips. */
@Composable
private fun TaskCard(task: Task, sphere: Sphere?, children: List<Task>, onClick: () -> Unit) {
    val isEvent = task.taskType == TaskType.EVENT
    val stripe = if (isEvent) Color(0xFFF59E0B)
        else sphere?.let { parseColor(it.color, Color(0xFF64748B)) } ?: Color(0xFF64748B)
    val complete = children.count { it.status == TaskStatus.DONE }
    val overdue = !isEvent && task.dueDate?.let { taskSortTime(it) < System.currentTimeMillis() } == true
    Surface(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.64f),
        border = BorderStroke(1.dp, if (overdue) Color(0xFFEF4444).copy(alpha = .5f) else stripe.copy(alpha = .36f)),
        shadowElevation = 2.dp,
    ) {
        Row(Modifier.fillMaxWidth().heightIn(min = 74.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(if (isEvent) 2.dp else 4.dp).height(74.dp).background(stripe))
            Column(
                Modifier.weight(1f).padding(horizontal = 13.dp, vertical = 11.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    task.title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    (if (isEvent) "Событие: " else "Дедлайн: ") + formatDate(task.dueDate),
                    color = if (overdue) Color(0xFFEF4444) else MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.labelMedium,
                )
            }
            if (children.isNotEmpty()) {
                Box(Modifier.padding(end = 14.dp).size(29.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(
                        progress = { complete.toFloat() / children.size },
                        modifier = Modifier.fillMaxSize(),
                        color = Color(0xFF22C55E),
                        trackColor = MaterialTheme.colorScheme.outlineVariant,
                        strokeWidth = 3.dp,
                    )
                    Text(
                        complete.toString(),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

private fun taskSortTime(value: String?): Long {
    if (value.isNullOrBlank()) return Long.MAX_VALUE
    return runCatching { OffsetDateTime.parse(value).toInstant().toEpochMilli() }
        .getOrElse { Long.MAX_VALUE }
}

@Composable private fun EmptyCard(text:String){Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(20.dp),color=MaterialTheme.colorScheme.surfaceVariant){Column(Modifier.padding(28.dp).fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally){Icon(Icons.Default.CheckCircle,null,tint=MaterialTheme.colorScheme.primary);Spacer(Modifier.height(8.dp));Text(text)}}}

@Composable
private fun PlanikReleaseIntro(onDismiss:()->Unit,onSettings:()->Unit) {
    val colors=MaterialTheme.colorScheme
    AlertDialog(
        onDismissRequest=onDismiss,
        shape=RoundedCornerShape(26.dp),
        icon={
            Surface(shape=RoundedCornerShape(16.dp),color=colors.primaryContainer){
                Row(Modifier.padding(horizontal=14.dp,vertical=7.dp),
                    verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    Icon(Icons.Default.AutoAwesome,null,Modifier.size(18.dp))
                    Text("Версия ${ru.planirovych.app.BuildConfig.VERSION_NAME}",style=MaterialTheme.typography.labelLarge)
                }
            }
        },
        title={Text("Что нового в Планировыче",fontWeight=FontWeight.Bold,
            style=MaterialTheme.typography.headlineSmall)},
        text={
            Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)){
                listOf(
                    Triple(Icons.Default.Restaurant,"Рационыч AI теперь в приложении",
                        "Дневник питания, калории, БЖУ, вода, каталог продуктов, планы и помощник по питанию. Данные общие с сайтом."),
                    Triple(Icons.Default.Dashboard,"Как включить Рационыча",
                        "Откройте Настройки → Нижняя панель → Добавить Рационыч → Готово. По умолчанию модуль скрыт, чтобы не перегружать навигацию."),
                    Triple(Icons.Default.Forum,"ИИ-чат для каждого модуля",
                        "В Рационыче и Экономыче есть свои чаты. В общем ИИ-чате можно попросить Планика записать еду или воду.")
                ).forEach { (icon,heading,description) ->
                    Surface(shape=RoundedCornerShape(16.dp),color=colors.surfaceContainerHigh,
                        contentColor=colors.onSurface,shadowElevation=2.dp,
                        border=androidx.compose.foundation.BorderStroke(1.dp,colors.outlineVariant)){
                        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
                            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                Icon(icon,null,Modifier.size(20.dp),tint=colors.primary)
                                Text(heading,style=MaterialTheme.typography.titleSmall,fontWeight=FontWeight.SemiBold)
                            }
                            Text(description,style=MaterialTheme.typography.bodyMedium,color=colors.onSurfaceVariant)
                        }
                    }
                }
                Text("Если на нижней панели больше пяти вкладок, остаются только значки. Настройки вкладок можно менять в любое время.",
                    style=MaterialTheme.typography.bodyMedium,color=colors.onSurface)
            }
        },
        confirmButton={Button(onClick=onSettings){Text("Настроить")}},
        dismissButton={TextButton(onClick=onDismiss){Text("Понятно")}}
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettingsSheet(
    user: CurrentUser?,
    dark: Boolean,
    mode: ThemeMode,
    setMode: (ThemeMode) -> Unit,
    close: () -> Unit,
    auth: (AuthMode) -> Unit,
    logout: () -> Unit,
    updateAvailable:Boolean=false,onCheckUpdates:()->Unit={},onOpenWardrobe:()->Unit={},
    planikWake:PlanikWakeControls,
    tabOrder:List<Int>,onTabOrder:(List<Int>)->Unit
) {
    val owner=user?.takeUnless{it.isGuest}?.id
    var noticeSection by remember(owner){mutableStateOf<Boolean?>(null)}
    val canAutoRecord=user?.canAutoRecord==true
    var noticePlanRequired by remember(owner){mutableStateOf(false)}
    if(noticePlanRequired) AlertDialog(onDismissRequest={noticePlanRequired=false},title={Text("Нужна подписка Про")},text={Text("Автозапись финансов и задач доступна на тарифах Про и Максимум.")},confirmButton={TextButton(onClick={noticePlanRequired=false}){Text("Понятно")}})
    if(owner!=null && canAutoRecord && noticeSection!=null){
        ru.planirovych.app.planik.NoticeSettings(owner,noticeSection==true){noticeSection=null}
        return
    }
    var chooseTheme by remember { mutableStateOf(false) }
    if(chooseTheme)AlertDialog(onDismissRequest={chooseTheme=false},title={Text("Тема приложения")},
        text={Column{
            ThemeMode.entries.forEach { option ->
                Row(Modifier.fillMaxWidth().clickable { setMode(option);chooseTheme=false }.heightIn(min=48.dp),
                    verticalAlignment=Alignment.CenterVertically){
                    RadioButton(mode==option,null)
                    Spacer(Modifier.width(10.dp))
                    when(option){
                        ThemeMode.SYSTEM->Text("Как на телефоне")
                        ThemeMode.LIGHT->Text("Светлая")
                        ThemeMode.DARK->Text("Тёмная")
                    }
                }
            }
        }},confirmButton={TextButton(onClick={chooseTheme=false}){Text("Закрыть")}})
    var navigationSettings by remember { mutableStateOf(false) }
    if(navigationSettings){
        NavigationSettingsSheet(tabOrder,onTabOrder){navigationSettings=false}
        return
    }
    var planikSettings by remember { mutableStateOf(false) }
    var systemAssistantSettings by remember { mutableStateOf(false) }
    if(systemAssistantSettings) {
        PlanikSystemSettingsSheet(planikWake,user?.takeUnless{it.isGuest}?.id) { systemAssistantSettings=false }
        return
    }
    if(planikSettings) {
        PlanikVoiceSettingsSheet(planikWake) { planikSettings=false }
        return
    }
    // Open at the content's natural expanded height rather than the
    // half-screen anchor. It remains a wrap-content sheet, not fullscreen.
    val sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)
    ModalBottomSheet(onDismissRequest=close,sheetState=sheetState) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=20.dp,vertical=12.dp),
            verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Text("Настройки",style=MaterialTheme.typography.headlineSmall,
                fontWeight=FontWeight.Bold)
            Text("Планик",style=MaterialTheme.typography.titleSmall,color=MaterialTheme.colorScheme.primary)
            SettingsLink(Icons.Default.Mic,"Эй, Планик",
                if(planikWake.enabled)planikWake.status else "Голосовой вызов выключен"){ planikSettings=true }
            SettingsLink(Icons.Default.AutoAwesome,"Системный ассистент",
                if(!planikWake.systemEnabled)"Вызов кнопкой или жестом выключен"
                else if(planikWake.systemSelected)"Активен" else "Назначьте помощником Android"){ systemAssistantSettings=true }

            Text("Анализ уведомлений",style=MaterialTheme.typography.titleSmall,color=MaterialTheme.colorScheme.primary)
            val context=LocalContext.current
            val options=remember(owner){ru.planirovych.app.planik.NoticeArchive.options(context).takeIf{it.owner==owner}}
            fun state(active:Boolean,count:Int)=when{
                owner==null->"Войдите в аккаунт"
                !canAutoRecord->"Доступно с подписки Про"
                !active->"Выключено"
                !ru.planirovych.app.planik.NoticeArchive.granted(context)->"Нужен доступ Android"
                count==0->"Выберите приложения"
                else->"Включено · приложений $count"
            }
            SettingsLink(Icons.Default.Notifications,"Автозапись задач",
                state(options?.tasks==true,options?.taskApps?.size?:0),owner!=null){if(canAutoRecord)noticeSection=false else noticePlanRequired=true}
            SettingsLink(Icons.Default.AccountBalanceWallet,"Автозапись финансов",
                state(options?.finance==true,options?.financeApps?.size?:0),owner!=null){if(canAutoRecord)noticeSection=true else noticePlanRequired=true}

            Text("Оформление",style=MaterialTheme.typography.titleSmall,color=MaterialTheme.colorScheme.primary)
            SettingsLink(Icons.Default.SettingsBrightness,"Тема приложения",
                if(mode==ThemeMode.SYSTEM)"Как на телефоне" else if(dark)"Тёмная" else "Светлая"){chooseTheme=true}
            SettingsLink(Icons.Default.Dashboard,"Нижняя панель","Порядок вкладок"){navigationSettings=true}
            SettingsLink(Icons.Default.Palette,"Аксессуары и скины Планика","Внешний вид помощника",user?.id!=null,onOpenWardrobe)

            Text("Приложение",style=MaterialTheme.typography.titleSmall,color=MaterialTheme.colorScheme.primary)
            ru.planirovych.app.diagnostics.DiagnosticSettings()
            SettingsLink(Icons.Default.SystemUpdate,"Обновления",
                if(updateAvailable)"Доступна новая версия" else "Проверить версию",onClick=onCheckUpdates)
            Text(user?.displayName ?: "Профиль",style=MaterialTheme.typography.titleSmall,color=MaterialTheme.colorScheme.primary)
            if(user?.hasAccount==true) {
                SettingsLink(Icons.Default.Logout,"Выйти","Аккаунт Планировыча",onClick=logout)
            } else {
                Row(horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                    Button({auth(AuthMode.LOGIN)},Modifier.weight(1f)){Text("Войти")}
                    OutlinedButton({auth(AuthMode.REGISTER)},Modifier.weight(1f)){
                        Text("Регистрация")
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NavigationSettingsSheet(order:List<Int>,onChange:(List<Int>)->Unit,close:()->Unit){
    val names=listOf("Общая","Таймлайн","ИИ-чат","Экономыч","Заметки","Цели","Рационыч")
    ModalBottomSheet(onDismissRequest=close,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)){
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text("Нижняя панель",style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold)
            Text("Меняйте порядок вкладок, скрывайте ненужные и добавляйте Заметки, Цели или Рационыч. Общая вкладка остаётся доступной.")
            order.forEachIndexed{index,id->
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                    Text(names[id],Modifier.weight(1f))
                    IconButton(enabled=index>0,onClick={onChange(order.toMutableList().apply{add(index-1,removeAt(index))})}){
                        Icon(Icons.Default.KeyboardArrowUp,"Выше")
                    }
                    IconButton(enabled=index<order.lastIndex,onClick={onChange(order.toMutableList().apply{add(index+1,removeAt(index))})}){
                        Icon(Icons.Default.KeyboardArrowDown,"Ниже")
                    }
                    if(id!=0)IconButton(onClick={onChange(order.filter{it!=id})}){Icon(Icons.Default.Close,"Убрать "+names[id])}
                }
            }
            (1..6).filter{it !in order}.forEach{id->
                OutlinedButton(onClick={onChange(order+id)},modifier=Modifier.fillMaxWidth()){
                    Icon(Icons.Default.Add,null);Text("Добавить "+names[id])
                }
            }
            TextButton(onClick={onChange(listOf(0,1,2,3))}){Text("Восстановить по умолчанию")}
            Button(onClick=close,modifier=Modifier.fillMaxWidth()){Text("Готово")}
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlanikVoiceSettingsSheet(wake:PlanikWakeControls,close:()->Unit) {
    val sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)
    ModalBottomSheet(onDismissRequest=close,sheetState=sheetState) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=20.dp,vertical=12.dp),
            verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                Text("Эй, Планик",Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold)
                TextButton(onClick=close){Text("Назад")}
            }
            Row(verticalAlignment=Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Голосовой вызов")
                    Text(wake.status,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(checked=wake.enabled,enabled=wake.available||wake.enabled,onCheckedChange=wake.onChange)
            }
            Text("Действие при вызове",style=MaterialTheme.typography.titleSmall)
            listOf("live" to "Живое общение", "voice" to "Голосовой ввод").forEach { (value,label) ->
                Row(Modifier.fillMaxWidth().clickable(enabled=wake.enabled) { wake.onAction(value) },
                    verticalAlignment=Alignment.CenterVertically) {
                    RadioButton(selected=wake.action==value,enabled=wake.enabled,onClick={wake.onAction(value)})
                    Text(label)
                }
            }
            Text("Режим работы",style=MaterialTheme.typography.titleSmall)
            listOf(
                Triple("app","Только в приложении","Локальное распознавание «Эй, Планик» только в открытом Планировыче."),
                Triple("background","Фоновый режим","Локальное распознавание в других приложениях. Пауза на блокировке, восстановление после разблокировки.")
            ).forEach { (value,label,description) ->
                Row(Modifier.fillMaxWidth().clickable(enabled=wake.enabled) { wake.onListeningMode(value) },
                    verticalAlignment=Alignment.CenterVertically) {
                    RadioButton(selected=wake.listeningMode==value,enabled=wake.enabled,onClick={wake.onListeningMode(value)})
                    Column(Modifier.weight(1f).padding(vertical=6.dp)) {
                        Text(label)
                        Text(description,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            Text("Русская локальная модель загружается один раз (~45 МБ).",
                style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(wake.listeningMode=="background") {
                OutlinedButton(onClick=wake.onAutoOpen,enabled=wake.enabled,modifier=Modifier.fillMaxWidth()) {
                    Text(if(wake.autoOpen)"Автооткрытие разрешено · Настройки" else "Разрешить автооткрытие приложения")
                }
                if(!wake.autoOpen)Text("Без разрешения останется тихое уведомление по кодовой фразе.",
                    style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlanikSystemSettingsSheet(wake:PlanikWakeControls,owner:String?,close:()->Unit) {
    var phone by remember(owner){mutableStateOf(false)}
    val context=LocalContext.current
    val sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)
    ModalBottomSheet(onDismissRequest=close,sheetState=sheetState) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=20.dp,vertical=12.dp),
            verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                Text("Системный ассистент",Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold)
                TextButton(onClick=close){Text("Назад")}
            }
            Text("Голосовой ассистент",style=MaterialTheme.typography.titleMedium)
            Row(verticalAlignment=Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Вызов системной кнопкой или жестом")
                    Text("Работает независимо от «Эй, Планик».",style=MaterialTheme.typography.bodySmall)
                }
                Switch(checked=wake.systemEnabled,enabled=wake.available||wake.systemEnabled,onCheckedChange=wake.onSystemEnabled)
            }
            Text("Действие при вызове",style=MaterialTheme.typography.titleSmall)
            listOf("live" to "Живое общение","voice" to "Голосовой ввод").forEach { (value,label) ->
                Row(Modifier.fillMaxWidth().clickable(enabled=wake.systemEnabled){wake.onSystemAction(value)},
                    verticalAlignment=Alignment.CenterVertically) {
                    RadioButton(selected=wake.systemAction==value,enabled=wake.systemEnabled,onClick={wake.onSystemAction(value)})
                    Text(label)
                }
            }
            Text(if(wake.systemSelected)"Планировыч выбран системным голосовым ассистентом." else "Назначьте Планировыч помощником Android вместо текущего ассистента.",
                style=MaterialTheme.typography.bodySmall)
            OutlinedButton(onClick=wake.onSystemSettings,enabled=wake.systemEnabled||wake.systemSelected,modifier=Modifier.fillMaxWidth()) {
                Text(if(wake.systemSelected)"Сменить системного ассистента" else "Назначить Планировыч ассистентом")
            }
            Text("Системный вызов сам по себе не требует постоянного микрофона. Для голосовой фразы включите «Эй, Планик» отдельно.",
                style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(owner!=null){
                SettingsLink(Icons.Default.PhoneAndroid,"Управление телефоном",
                    if(phone)"Свернуть" else "Действия и разрешения"){phone=!phone}
                if(phone){
                    Text("Скажите своими словами в голосовом вводе или напишите в общем чате. Часы, календарь и приложения запускаются сразу. Для звонков и SMS можно назвать контакт или номер. Звонки, SMS и письма требуют подтверждения. Событие сохраните в календаре телефона.",
                        style=MaterialTheme.typography.bodySmall)
                    PhoneGroup.entries.forEach { group->
                        var enabled by remember(owner,group){mutableStateOf(PhoneActions.enabled(context,owner,group))}
                        Surface(shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.surfaceContainerHigh,
                            shadowElevation=2.dp,border=androidx.compose.foundation.BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant)){
                            Row(Modifier.fillMaxWidth().padding(12.dp),verticalAlignment=Alignment.CenterVertically){
                                Column(Modifier.weight(1f).padding(end=8.dp)){
                                    Text(group.label)
                                    Text(group.example,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Switch(checked=enabled,onCheckedChange={value->
                                    PhoneActions.set(context,owner,group,value)
                                    enabled=value
                                })
                            }
                        }
                    }
                    var contactsGranted by remember{mutableStateOf(ru.planirovych.app.planik.DeviceContacts.granted(context))}
                    val contactsPermission=androidx.activity.compose.rememberLauncherForActivityResult(
                        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()){contactsGranted=it}
                    androidx.lifecycle.compose.LifecycleResumeEffect(owner){
                        contactsGranted=ru.planirovych.app.planik.DeviceContacts.granted(context)
                        onPauseOrDispose {}
                    }
                    Text("Поиск по имени выполняется на телефоне. Модель получает имена совпавших контактов и последние три цифры номеров.",style=MaterialTheme.typography.bodySmall)
                    if(!contactsGranted)OutlinedButton(onClick={contactsPermission.launch(android.Manifest.permission.READ_CONTACTS)}){
                        Text("Разрешить поиск по контактам")
                    } else Text("Поиск по контактам разрешён",style=MaterialTheme.typography.bodySmall)
                    var granted by remember{mutableStateOf(PhoneActions.calendarAccess(context))}
                    val permission=androidx.activity.compose.rememberLauncherForActivityResult(
                        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()){granted=it}
                    Text("Для переноса встреч в Планировыч по запросу модель получит названия и время событий. Для добавления в календарь телефона доступ на чтение не нужен.",
                        style=MaterialTheme.typography.bodySmall)
                    if(!granted)OutlinedButton(onClick={permission.launch(android.Manifest.permission.READ_CALENDAR)}){
                        Text("Разрешить чтение календаря")
                    } else Text("Чтение календаря разрешено",style=MaterialTheme.typography.bodySmall)
                }
            }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AndroidAccountSheet(
    user:CurrentUser?,dark:Boolean,busy:Boolean,error:String?,
    onSave:(String,String,String,String,()->Unit)->Unit,
    onClose:()->Unit,onSettings:()->Unit,onLogout:()->Unit
) {
    var name by remember(user?.id) { mutableStateOf(user?.name ?: "") }
    var username by remember(user?.id) { mutableStateOf(user?.username ?: "") }
    var email by remember(user?.id) { mutableStateOf(user?.email ?: "") }
    var password by remember(user?.id) { mutableStateOf("") }
    ModalBottomSheet(onDismissRequest=onClose) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())
            .imePadding().padding(start=20.dp,end=20.dp,bottom=32.dp),
            verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Text("Управление аккаунтом",style=MaterialTheme.typography.headlineSmall,
                fontWeight=FontWeight.Bold)
            Text(user?.displayName ?: "Профиль",fontWeight=FontWeight.SemiBold)
            if(user?.hasAccount==true) {
                OutlinedTextField(value=name,onValueChange={name=it},
                    label={Text("Имя")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                OutlinedTextField(value=username,onValueChange={username=it},
                    label={Text("Логин")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                OutlinedTextField(value=email,onValueChange={email=it},
                    label={Text("Электронная почта")},modifier=Modifier.fillMaxWidth(),
                    singleLine=true)
                OutlinedTextField(value=password,onValueChange={password=it},
                    label={Text("Текущий пароль (для смены почты)")},
                    modifier=Modifier.fillMaxWidth(),singleLine=true,
                    visualTransformation=androidx.compose.ui.text.input.PasswordVisualTransformation())
                error?.let {
                    Text(it,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
                }
                Button(onClick={onSave(name,username,email,password,onClose)},
                    modifier=Modifier.fillMaxWidth(),
                    enabled=!busy && username.trim().length>=3 && email.isNotBlank()) {
                    if(busy) CircularProgressIndicator(
                        Modifier.size(18.dp),strokeWidth=2.dp)
                    else Text("Сохранить данные аккаунта")
                }
                Text("При смене почты может потребоваться подтверждение по электронной почте.",
                    style=MaterialTheme.typography.bodySmall,
                    color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
            HorizontalDivider()
            Text((if(user?.subscriptionLimit != null) "Лимит ИИ: " else "ИИ-кредиты: ")+(user?.aiBalanceLabel ?: "0"),
                fontWeight=FontWeight.Medium)
            OutlinedButton(onClick=onSettings,modifier=Modifier.fillMaxWidth()) {
                Icon(Icons.Default.Settings,null)
                Spacer(Modifier.width(8.dp))
                Text("Настройки приложения")
            }
            if(user?.hasAccount==true) {
                OutlinedButton(onClick=onLogout,modifier=Modifier.fillMaxWidth()) {
                    Text("Выйти из аккаунта")
                }
            }
        }
    }
}

@Composable internal fun AuthDialog(mode:AuthMode,busy:Boolean,error:String?,close:()->Unit,login:(String,String,()->Unit)->Unit,register:(String,String,String,String,Boolean,()->Unit)->Unit){var username by remember{mutableStateOf("")};var password by remember{mutableStateOf("")};var email by remember{mutableStateOf("")};var name by remember{mutableStateOf("")};var consent by remember{mutableStateOf(false)};val context=LocalContext.current;AlertDialog(onDismissRequest={if(!busy)close()},title={Text(if(mode==AuthMode.LOGIN)"Вход в аккаунт" else "Регистрация")},text={Column(verticalArrangement=Arrangement.spacedBy(10.dp)){OutlinedTextField(username,{username=it},label={Text(if(mode==AuthMode.LOGIN)"Логин или email" else "Логин")},singleLine=true);if(mode==AuthMode.REGISTER){OutlinedTextField(email,{email=it},label={Text("Электронная почта (обязательно)")},singleLine=true);OutlinedTextField(name,{name=it},label={Text("Имя")},singleLine=true);Text("100 пробных ИИ-кредитов начисляются после подтверждения почты.",style=MaterialTheme.typography.bodySmall)};OutlinedTextField(password,{password=it},label={Text("Пароль")},singleLine=true);if(mode==AuthMode.LOGIN)TextButton({context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://planirovych.ru/auth/email?mode=forgot")))}){Text("Забыли пароль?")};if(mode==AuthMode.REGISTER){Row(verticalAlignment=Alignment.Top){Checkbox(consent,{consent=it});Text("Я согласен на обработку персональных данных",Modifier.padding(top=12.dp))};TextButton({context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://planirovych.ru/legal/consent")))}){Text("Прочитать согласие")};Row{TextButton({context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://planirovych.ru/legal/terms")))}){Text("Условия")};TextButton({context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://planirovych.ru/legal/privacy")))}){Text("Конфиденциальность")}}};error?.let{Text(it,color=MaterialTheme.colorScheme.error)}}},confirmButton={Button(onClick={if(mode==AuthMode.LOGIN){login(username,password,close)}else{register(username,password,email,name,consent,close)}},enabled=!busy&&username.isNotBlank()&&password.isNotBlank()&&(mode==AuthMode.LOGIN||(consent&&android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()))){if(busy)CircularProgressIndicator(Modifier.size(18.dp),strokeWidth=2.dp)else Text(if(mode==AuthMode.LOGIN)"Войти" else "Зарегистрироваться")}},dismissButton={TextButton(close,enabled=!busy){Text("Отмена")}})}
private fun parseColor(value:String,fallback:Color)=runCatching{Color(android.graphics.Color.parseColor(value))}.getOrDefault(fallback)
private fun statusText(status:TaskStatus)=when(status){TaskStatus.TODO->"К выполнению";TaskStatus.IN_PROGRESS->"В работе";TaskStatus.DONE->"Готово"}
private fun formatDate(value:String?):String{if(value.isNullOrBlank())return "Без срока";return try{OffsetDateTime.parse(value).format(DateTimeFormatter.ofPattern("d MMM, HH:mm",Locale("ru")))}catch(_:DateTimeParseException){value.take(10)}}
