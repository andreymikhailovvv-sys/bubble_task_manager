package ru.planirovych.app.feature.home

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.text.Html
import android.content.Intent
import android.content.Context
import android.net.Uri
import android.provider.CalendarContract
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.*
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.IntOffset
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.time.*
import java.time.format.DateTimeFormatter
import kotlinx.serialization.json.*
import ru.planirovych.app.data.model.*

private data class FocusColors(
    val bg: Color, val text: Color, val muted: Color, val border: Color,
    val card: Color, val teal: Color, val purple: Color, val red: Color,
)
private fun focusColors(dark: Boolean) = if (dark) FocusColors(
    Color(0xFF101B2D), Color(0xFFF1F5F9), Color(0xFFA5B4CA),
    Color(0xFF394A63), Color(0xFF1B2A40), Color(0xFF67E8F9),
    Color(0xFFC4B5FD), Color(0xFFFB7185)
) else FocusColors(
    Color.White, Color(0xFF10182A), Color(0xFF64748B),
    Color(0xFFDCE3ED), Color(0xFFFAFBFD), Color(0xFF0891B2),
    Color(0xFF7C3AED), Color(0xFFDB355C)
)
private enum class FocusOrder(val label: String) {
    URGENCY("По срочности"), IMPORTANCE("По важности"), NEWEST("Без фильтра")
}

/** Focus view aligned to the current Mini App; subtask editor stays unchanged. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MiniAppTaskFocusSheet(
    task: Task, tasks: List<Task>, spheres: List<Sphere>, dark: Boolean,
    vm: HomeViewModel,
    busy: Boolean, error: String?,
    onBack: () -> Unit, onOpenSubtask: (String) -> Unit, onNewSubtask: () -> Unit,
    onSave: (String, JsonObject, () -> Unit) -> Unit,
    onChangeStatus: (String, TaskStatus, () -> Unit) -> Unit,
    onDelete: (String, () -> Unit) -> Unit, onClearError: () -> Unit,
    onOpenAiChat:(String)->Unit,
) {
    if(task.status==TaskStatus.DONE){
        CompletedTaskDialog(task,dark,busy,error,onBack){onChangeStatus(task.id,TaskStatus.TODO,onBack)}
        return
    }
    val c=remember(dark){focusColors(dark)}
    // In the light Mini App, editing and adding use teal; the dark theme keeps purple.
    val utilityAccent=if(dark)c.purple else c.teal
    val utilityText=if(dark)c.text else c.teal
    val ctx=LocalContext.current
    val state by vm.state.collectAsStateWithLifecycle()
    val scope=rememberCoroutineScope()
    var title by remember(task.id){mutableStateOf(task.title)}
    val initialDescription=remember(task.id){task.description.orEmpty()}
    var description by remember(task.id){mutableStateOf(initialDescription)}
    var dueDate by remember(task.id){mutableStateOf(task.dueDate)}
    var sphereId by remember(task.id){mutableStateOf(task.sphereId)}
    var importance by remember(task.id){mutableIntStateOf(task.importance.coerceIn(1,5))}
    var notifyMinutes by remember(task.id){mutableStateOf(task.notifyBeforeMinutes)}
    var recurring by remember(task.id){mutableStateOf(task.isRecurring)}
    var recurrenceText by remember(task.id){mutableStateOf(task.recurrenceText.orEmpty())}
    var recurrenceRule by remember(task.id){mutableStateOf(task.recurrenceJson)}
    var recurrenceSummary by remember(task.id){mutableStateOf(task.recurrenceSummary)}
    var recurrenceUntil by remember(task.id){mutableStateOf(task.recurrenceUntil)}
    var recurrenceError by remember(task.id){mutableStateOf<String?>(null)}
    var showDone by remember(task.id){mutableStateOf(false)}
    var order by remember(task.id){mutableStateOf(FocusOrder.URGENCY)}
    var orderOpen by remember{mutableStateOf(false)}
    var settingsOpen by remember{mutableStateOf(false)}
    var collaborationOpen by remember(task.id){mutableStateOf(false)}
    var commentSubtaskId by remember(task.id){mutableStateOf<String?>(null)}
    var sectorMenu by remember{mutableStateOf(false)}
    var notifyMenu by remember{mutableStateOf(false)}
    var descriptionExpanded by remember{mutableStateOf(false)}
    val resizeDensity=LocalDensity.current
    val imeVisible=WindowInsets.ime.getBottom(resizeDensity)>0
    val descriptionSizePrefs=remember(ctx) {
        ctx.getSharedPreferences("task_focus_description_sizes",Context.MODE_PRIVATE)
    }
    val descriptionSizeKey=remember(task.id){"height_${task.id}"}
    var descriptionHeight by remember(task.id) {
        mutableStateOf(
            descriptionSizePrefs.getFloat(descriptionSizeKey,136f)
                .coerceIn(98f,340f).dp
        )
    }
    var confirmation by remember{mutableStateOf<String?>(null)}
    var saving by remember{mutableStateOf(false)}
    // Capture the sheet's initial natural height, before any description resizing.
    // Subsequent drag updates only change the inner scrollable content.
    val maxSheetHeight = (LocalConfiguration.current.screenHeightDp * .83f).dp
    var initialSheetHeight by remember(task.id){mutableStateOf<Dp?>(null)}

    val saveThen: ((()->Unit)->Unit)={after->
        if(!busy && !saving && title.isNotBlank()) {
            val changes=buildJsonObject {
                if(title.trim()!=task.title)put("title",title.trim())
                if(description!=initialDescription) {
                    if(description.isBlank())put("description",JsonNull) else put("description",description)
                }
                if(dueDate!=task.dueDate) {
                    if(dueDate==null)put("dueDate",JsonNull)else put("dueDate",dueDate)
                }
                if(sphereId!=task.sphereId) {
                    if(sphereId==null)put("sphereId",JsonNull)else put("sphereId",sphereId)
                }
                if(importance!=task.importance)put("importance",importance)
                if(notifyMinutes!=task.notifyBeforeMinutes) {
                    if(notifyMinutes==null)put("notifyBeforeMinutes",JsonNull)
                    else put("notifyBeforeMinutes",notifyMinutes)
                }
                if(recurring != task.isRecurring)put("isRecurring",recurring)
                if(!recurring && task.isRecurring){
                    put("recurrenceText",JsonNull)
                    put("recurrenceJson",JsonNull)
                    put("recurrenceSummary",JsonNull)
                    put("recurrenceUntil",JsonNull)
                }else if(recurring){
                    if(recurrenceText!=task.recurrenceText.orEmpty())
                        put("recurrenceText",recurrenceText)
                    if(recurrenceRule!=task.recurrenceJson)
                        put("recurrenceJson",recurrenceRule?:JsonNull)
                    if(recurrenceSummary!=task.recurrenceSummary)
                        put("recurrenceSummary",recurrenceSummary?.let(::JsonPrimitive) ?: JsonNull)
                    if(recurrenceUntil!=task.recurrenceUntil)
                        put("recurrenceUntil",recurrenceUntil?.let(::JsonPrimitive) ?: JsonNull)
                }
            }
            if(changes.isEmpty())after()
            else {
                saving=true
                onSave(task.id,changes) { saving=false;after() }
            }
        }
    }
    LaunchedEffect(busy,error) {
        if(!busy && error!=null) saving=false
    }
    val selectDueDate={
        val old=focusDate(dueDate) ?: LocalDateTime.now()
        DatePickerDialog(ctx,{_,year,month,day->
            TimePickerDialog(ctx,{_,hour,minute->
                dueDate=LocalDateTime.of(year,month+1,day,hour,minute)
                    .atZone(ZoneId.systemDefault()).toOffsetDateTime()
                    .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
            },old.hour,old.minute,true).show()
        },old.year,old.monthValue-1,old.dayOfMonth).show()
    }

    LaunchedEffect(task.id){vm.loadTaskAttachments(task.id)}
    val pickFile=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null){
            scope.launch {
                try {
                    val data=withContext(Dispatchers.IO){
                        val bytes=ctx.contentResolver.openInputStream(uri)?.use{it.readBytes()}
                            ?: throw IllegalStateException("Не удалось открыть файл")
                        val name=ctx.contentResolver.query(uri,
                            arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{
                                if(it.moveToFirst())it.getString(0) else null
                            }?.takeIf{it.isNotBlank()} ?: "Вложение"
                        Triple(name,ctx.contentResolver.getType(uri) ?: "application/octet-stream",bytes)
                    }
                    vm.uploadTaskAttachment(task.id,data.first,data.second,data.third)
                } catch(cause:Throwable){
                    Toast.makeText(ctx,cause.message ?: "Не удалось прочитать файл",Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    ModalBottomSheet(onDismissRequest={if(title.isBlank())onBack() else saveThen(onBack)},
        containerColor=c.bg,contentColor=c.text,
        shape=RoundedCornerShape(topStart=30.dp,topEnd=30.dp),
        sheetGesturesEnabled=true,
        dragHandle={ BottomSheetDefaults.DragHandle(color=c.muted) },
        sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)){
        // First measure at the natural content height (the pre-regression behavior),
        // then lock that measured height so resizing the description never lifts
        // or stretches the whole bottom sheet.
        Column(Modifier.fillMaxWidth()
            .then(initialSheetHeight?.let { Modifier.height(it.coerceAtMost(maxSheetHeight)) }
                ?: Modifier.heightIn(max=maxSheetHeight))
            .onSizeChanged { size ->
                if(initialSheetHeight==null && size.height>0) {
                    initialSheetHeight=with(resizeDensity) {
                        size.height.toDp().coerceAtMost(maxSheetHeight)
                    }
                }
            }
            .imePadding()){
            Row(Modifier.fillMaxWidth()
                .padding(start=18.dp,end=18.dp,top=4.dp,bottom=12.dp),
                verticalAlignment=Alignment.Top,
                horizontalArrangement=Arrangement.SpaceBetween){
                BasicTextField(value=title,onValueChange={title=it;onClearError()},
                    modifier=Modifier.weight(1f).padding(top=4.dp,end=7.dp),
                    enabled=!busy,maxLines=2,
                    keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.Sentences),
                    textStyle=TextStyle(color=c.text,fontSize=24.sp,
                        fontWeight=FontWeight.Bold,lineHeight=29.sp),
                    cursorBrush=SolidColor(c.purple),
                    decorationBox={inner->
                        Box {
                            if(title.isEmpty())Text("Название задачи",color=c.muted,
                                fontSize=24.sp)
                            inner()
                        }
                    })
                Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
                    FocusRoundIcon(Icons.Default.EventAvailable,c,"В календарь"){
                        saveThen {
                            val intent=Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI)
                                .putExtra(CalendarContract.Events.TITLE,title.trim())
                                .putExtra(CalendarContract.Events.DESCRIPTION,description)
                            focusEpoch(dueDate)?.let{
                                intent.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,it)
                                intent.putExtra(CalendarContract.EXTRA_EVENT_END_TIME,it+3600000L)
                            }
                            runCatching{ctx.startActivity(intent)}
                        }
                    }
                    FocusRoundIcon(Icons.Default.Settings,c,"Настройки"){settingsOpen=true}
                    FocusRoundIcon(Icons.Default.Close,c,"Сохранить и закрыть"){
                        if(title.isBlank())onBack() else saveThen(onBack)
                    }
                }
            }
            Column(Modifier.weight(1f,fill=initialSheetHeight!=null)
                .verticalScroll(rememberScrollState())
                .padding(horizontal=18.dp).padding(bottom=20.dp)){
                // Keep title and system buttons at the very top. Collaboration
                // controls belong between the title and due-date selector.
                if(task.isCollaborative){
                    Row(Modifier.padding(top=2.dp,bottom=12.dp)
                        .clip(CircleShape)
                        .background(Color(0xFFF59E0B).copy(alpha=.10f))
                        .border(1.dp,Color(0xFFF59E0B).copy(alpha=.45f),CircleShape)
                        .clickable {collaborationOpen=true}
                        .padding(horizontal=13.dp,vertical=8.dp),
                        verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.spacedBy(7.dp)){
                        Icon(Icons.Default.Groups,null,
                            tint=Color(0xFFF59E0B),modifier=Modifier.size(16.dp))
                        Text("Совместная задача",color=Color(0xFFF59E0B),
                            fontSize=12.sp,fontWeight=FontWeight.Bold)
                        Icon(Icons.Default.ChevronRight,null,
                            tint=Color(0xFFF59E0B),modifier=Modifier.size(15.dp))
                    }
                }
                Row(verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.spacedBy(9.dp),
                    modifier=Modifier.fillMaxWidth().padding(top=2.dp,bottom=17.dp)){
                    Row(Modifier.clip(CircleShape)
                        .background(c.purple.copy(alpha=if(dark).17f else .10f))
                        .border(1.dp,c.purple.copy(alpha=.36f),CircleShape)
                        .clickable(enabled=!busy,onClick=selectDueDate)
                        .padding(horizontal=12.dp,vertical=10.dp),
                        verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Icon(Icons.Default.CalendarMonth,null,
                            modifier=Modifier.size(17.dp),tint=c.teal)
                        Text(if(dueDate==null)"Выбрать дату" else "Заменить дату",fontSize=13.sp,
                            fontWeight=FontWeight.SemiBold,color=c.purple,
                            maxLines=1)
                    }
                    val expired=focusEpoch(dueDate)?.let{it<System.currentTimeMillis()}==true
                    Text(if(task.aiMonitoringEnabled)"Ⓐ Дедлайн на усмотрении ИИ" else if(dueDate==null)"Дедлайн не задан" else focusRelative(dueDate),
                        Modifier.weight(1f),
                        fontWeight=FontWeight.SemiBold,fontSize=12.sp,
                        color=if(expired)c.red else c.muted,maxLines=2)
                }
                HorizontalDivider(color=c.border)
                Spacer(Modifier.height(18.dp))
                Text("Описание",color=c.text,fontSize=16.sp,
                    fontWeight=FontWeight.Bold)
                Spacer(Modifier.height(12.dp))
                // Reserve space beneath the field for the bottom half of the resize grip.
                Box(Modifier.fillMaxWidth().padding(bottom=10.dp)){
                    Surface(modifier=Modifier.fillMaxWidth(),
                        shape=RoundedCornerShape(18.dp),color=c.bg,
                        border=BorderStroke(1.dp,c.border)){
                        NativeRichTextEditor(
                            value=description,onChange={description=it;onClearError()},
                            dark=dark,editorKey="focus-inline-"+task.id,
                            inline=true,modifier=Modifier.fillMaxWidth()
                                .height(descriptionHeight)
                        )
                    }
                    // A real drag handle, independent of the sheet swipe and description editor.
                    Box(Modifier.align(Alignment.BottomCenter).offset(y=10.dp)
                        .size(width=46.dp,height=20.dp)
                        .clip(CircleShape).background(c.card)
                        .border(1.dp,c.border,CircleShape)
                        .pointerInput(task.id,resizeDensity) {
                            val saveSize={
                                descriptionSizePrefs.edit()
                                    .putFloat(descriptionSizeKey,descriptionHeight.value).apply()
                            }
                            detectVerticalDragGestures(
                                onDragEnd=saveSize,
                                onDragCancel=saveSize,
                                onVerticalDrag={change,delta->
                                    change.consume()
                                    descriptionHeight=(descriptionHeight+
                                        with(resizeDensity){delta.toDp()})
                                        .coerceIn(98.dp,340.dp)
                                }
                            )
                        },
                        contentAlignment=Alignment.Center){
                        Column(verticalArrangement=Arrangement.spacedBy(3.dp)){
                            repeat(2){
                                Row(horizontalArrangement=Arrangement.spacedBy(3.dp)){
                                    repeat(3){
                                        Box(Modifier.size(3.dp)
                                            .background(c.muted,CircleShape))
                                    }
                                }
                            }
                        }
                    }
                }
                Row(Modifier.fillMaxWidth().padding(top=10.dp,bottom=15.dp),
                    verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.spacedBy(9.dp)){
                    Row(Modifier.clip(CircleShape)
                        .background(if(dark)c.card else c.bg)
                        .border(1.dp,utilityAccent.copy(alpha=.36f),CircleShape)
                        .clickable(enabled=!busy){descriptionExpanded=true}
                        .padding(horizontal=14.dp,vertical=10.dp),
                        verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Icon(Icons.Default.Edit,null,tint=utilityAccent,
                            modifier=Modifier.size(17.dp))
                        Text("Редактировать описание",fontSize=13.sp,
                            fontWeight=FontWeight.SemiBold,color=utilityText)
                    }
                    FocusRoundIcon(Icons.Default.AttachFile,c,"Прикрепить файл"){
                        pickFile.launch(arrayOf("*/*"))
                    }
                }

                if(state.attachmentTaskId==task.id){
                    if(state.taskAttachmentsBusy)LinearProgressIndicator(Modifier.fillMaxWidth())
                    state.taskAttachmentsError?.let {
                        Text(it,color=c.red,fontSize=12.sp,modifier=Modifier.padding(bottom=6.dp))
                    }
                    // Each file is a compact chip, not a full-width filename.
                    state.taskAttachments.forEach{attachment->
                        Row(Modifier.padding(bottom=6.dp)
                            .widthIn(max=194.dp)
                            .clip(CircleShape).background(c.card)
                            .border(1.dp,c.border,CircleShape)
                            .padding(start=9.dp,end=3.dp),
                            verticalAlignment=Alignment.CenterVertically){
                            Icon(Icons.Default.AttachFile,null,tint=c.purple,
                                modifier=Modifier.size(13.dp))
                            Spacer(Modifier.width(5.dp))
                            Text(attachment.name,
                                modifier=Modifier.widthIn(max=125.dp)
                                    .clickable {
                                        vm.openTaskAttachmentLink(task.id,attachment.id){ url ->
                                            runCatching { ctx.startActivity(
                                                Intent(Intent.ACTION_VIEW,Uri.parse(url))) }
                                        }
                                    }.padding(vertical=8.dp),
                                fontSize=11.sp,color=c.text,maxLines=1,
                                softWrap=false,overflow=TextOverflow.Ellipsis)
                            IconButton(onClick={confirmation="file:"+attachment.id},
                                enabled=!state.taskAttachmentsBusy,
                                modifier=Modifier.size(27.dp)){
                                Icon(Icons.Default.Close,"Удалить вложение",
                                    tint=c.muted,modifier=Modifier.size(12.dp))
                            }
                        }
                    }
                }
                Row(Modifier.fillMaxWidth().padding(top=3.dp),
                    horizontalArrangement=Arrangement.spacedBy(9.dp)){
                    FocusAction("Выполнить",Icons.Default.CheckCircle,Color(0xFF059669),
                        Modifier.weight(1.9f),enabled=!busy){confirmation="complete"}
                    FocusAction("Удалить",Icons.Default.DeleteOutline,c.red,
                        Modifier.weight(.9f),enabled=!busy,outlined=true){
                        confirmation="delete"
                    }
                }
                if(task.taskType!=TaskType.EVENT && !imeVisible){
                    Spacer(Modifier.height(9.dp))
                    FocusAction("Открыть диалог с ИИ",Icons.Default.SmartToy,c.purple,
                        Modifier.fillMaxWidth(),enabled=!busy,
                        gradient=Brush.horizontalGradient(listOf(
                            Color(0xFFAF4BF3),Color(0xFF6559EE))),
                        shine=true){
                        saveThen { onOpenAiChat(task.id) }
                    }
                    Spacer(Modifier.height(21.dp))
                    HorizontalDivider(color=c.border)
                    Spacer(Modifier.height(17.dp))
                    Row(Modifier.fillMaxWidth(),
                        horizontalArrangement=Arrangement.spacedBy(7.dp),
                        verticalAlignment=Alignment.CenterVertically){
                        Text("Подзадачи",color=c.text,fontSize=14.sp,
                            fontWeight=FontWeight.SemiBold)
                        Row(Modifier.clip(CircleShape)
                            .background(if(dark)c.card else c.bg)
                            .border(1.dp,utilityAccent.copy(alpha=.38f),CircleShape)
                            .clickable(enabled=!busy){saveThen(onNewSubtask)}
                            .padding(horizontal=11.dp,vertical=10.dp),
                            verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            Icon(Icons.Default.Add,null,tint=utilityAccent,
                                modifier=Modifier.size(17.dp))
                            Text("Добавить",color=utilityText,
                                fontSize=12.sp,maxLines=1,softWrap=false,
                                fontWeight=FontWeight.SemiBold)
                        }
                        Spacer(Modifier.weight(1f))
                        Box{
                            Box(Modifier.clip(CircleShape).background(Color(0xFF0284C7))
                                .clickable{orderOpen=true}.padding(horizontal=13.dp,vertical=10.dp)){
                                Text("Фильтровать",color=Color.White,fontSize=12.sp,
                                    fontWeight=FontWeight.Bold)
                            }
                            DropdownMenu(expanded=orderOpen,onDismissRequest={orderOpen=false}){
                                FocusOrder.entries.forEach{option->
                                    DropdownMenuItem(text={Text(option.label)},onClick={
                                        order=option;orderOpen=false
                                    })
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(11.dp))
                    val completedCount=tasks.count{it.parentTaskId==task.id &&
                        it.status==TaskStatus.DONE}
                    val completing=remember(task.id){mutableStateListOf<String>()}
                    val animationScope=rememberCoroutineScope()
                    val subtasks=tasks.filter{it.parentTaskId==task.id}
                        .filter{showDone || it.status!=TaskStatus.DONE}
                        .sortedWith(compareBy<Task>{it.status==TaskStatus.DONE}
                            .thenComparator{a,b->when(order){
                                FocusOrder.URGENCY->compareValues(
                                    focusEpoch(a.dueDate) ?: Long.MAX_VALUE,
                                    focusEpoch(b.dueDate) ?: Long.MAX_VALUE)
                                FocusOrder.IMPORTANCE->compareValues(b.importance,a.importance)
                                FocusOrder.NEWEST->compareValues(b.createdAt ?: "",a.createdAt ?: "")
                            }})
                    if(subtasks.isEmpty())Text(if(showDone)"Пока нет подзадач" else
                        "Активных подзадач пока нет",color=c.muted,fontSize=12.sp)
                    subtasks.forEach{item->
                        key(item.id) {
                            AnimatedVisibility(visible=item.id !in completing,
                                exit=fadeOut(tween(220))+shrinkVertically(tween(280))) {
                                Column {
                                    FocusSubtask(item,c,busy||completing.isNotEmpty(),collaborative=task.isCollaborative,
                                        onToggle={
                                            if(item.status==TaskStatus.DONE)onChangeStatus(item.id,TaskStatus.TODO){}
                                            else if(!busy && completing.isEmpty()) {
                                                completing.add(item.id)
                                                animationScope.launch {
                                                    delay(280)
                                                    onChangeStatus(item.id,TaskStatus.DONE){completing.remove(item.id)}
                                                    delay(1500)
                                                    completing.remove(item.id)
                                                }
                                            }
                                        },
                                        onOpen={saveThen{onOpenSubtask(item.id)}},
                                        onComments={commentSubtaskId=item.id})
                                    Spacer(Modifier.height(8.dp))
                                }
                            }
                        }
                    }
                    LaunchedEffect(busy,error){if(!busy&&error!=null)completing.clear()}
                    if(completedCount>0){
                        Box(Modifier.fillMaxWidth().padding(top=12.dp,bottom=6.dp),
                            contentAlignment=Alignment.Center){
                            Row(Modifier.clip(CircleShape)
                                .background(c.purple.copy(alpha=if(dark).15f else .08f))
                                .border(1.dp,c.purple.copy(alpha=.35f),CircleShape)
                                .clickable{showDone=!showDone}
                                .padding(horizontal=15.dp,vertical=11.dp),
                                verticalAlignment=Alignment.CenterVertically,
                                horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                Icon(if(showDone)Icons.Default.VisibilityOff
                                    else Icons.Default.Visibility,
                                    null,tint=c.purple,modifier=Modifier.size(18.dp))
                                Text(if(showDone)"Скрыть выполненные ($completedCount)"
                                    else "Показать выполненные ($completedCount)",
                                    color=c.purple,fontSize=13.sp,
                                    fontWeight=FontWeight.SemiBold)
                            }
                        }
                    }
                }
                error?.let{Text(it,color=c.red,fontSize=12.sp,
                    modifier=Modifier.padding(top=12.dp))}
            }
            // When editing the title, never bury the AI action under the IME.
            // Otherwise it remains in its original position before subtasks.
            if(imeVisible && task.taskType!=TaskType.EVENT){
                Box(Modifier.fillMaxWidth()
                    .padding(start=18.dp,end=18.dp,top=5.dp,bottom=8.dp)){
                    FocusAction("Открыть диалог с ИИ",
                        Icons.Default.SmartToy,c.purple,Modifier.fillMaxWidth(),
                        enabled=!busy,
                        gradient=Brush.horizontalGradient(listOf(
                            Color(0xFFAF4BF3),Color(0xFF6559EE))),
                        shine=true){
                        saveThen { onOpenAiChat(task.id) }
                    }
                }
            }
        }
    }
    if(collaborationOpen && task.isCollaborative) {
        NativeCollaborationSettingsDialog(task=task,dark=dark,vm=vm,
            onClose={collaborationOpen=false})
    }
    commentSubtaskId?.let{id->
        tasks.firstOrNull{it.id==id}?.let{child->
            NativeSubtaskCommentsDialog(subtask=child,dark=dark,vm=vm,
                onClose={commentSubtaskId=null})
        }
    }
    if(settingsOpen) FocusTaskSettingsDialog(
        colors=c,
        task=task,
        sectors=spheres,
        selectedSector=sphereId,
        onSector={sphereId=it},
        notifyBefore=notifyMinutes,
        onNotify={notifyMinutes=it},
        recurring=recurring,
        onRecurring={
            recurring=it
            if(!it){recurrenceText="";recurrenceRule=null
                recurrenceSummary=null;recurrenceUntil=null}
        },
        recurrenceText=recurrenceText,
        recurrenceRule=recurrenceRule,
        recurrenceSummary=recurrenceSummary,
        recurrenceError=recurrenceError,
        onRecurrenceText={recurrenceText=it;recurrenceError=null},
        onManualRecurrence={rule,summary->
            if(recurrenceRule != rule)dueDate=null
            recurrenceRule=rule;recurrenceText=summary
            recurrenceSummary=summary;recurrenceUntil=(rule["until"] as? JsonPrimitive)?.contentOrNull
            recurrenceError=null
        },
        onParseRecurrence={
            vm.parseCreationRecurrence(recurrenceText){result->
                recurrenceRule=result.schedule
                recurrenceSummary=result.summary
                recurrenceUntil=(result.schedule["until"] as? JsonPrimitive)?.contentOrNull
                dueDate=result.nextDueDate
                recurrenceError=null
            }
        },
        recurrenceBusy=state.recurrenceLoading,
        timeZone=state.user?.timeZone,
        dark=dark,
        importance=importance,
        onImportance={importance=it},
        onClose={settingsOpen=false},
    )
    if(descriptionExpanded) NativeRichDescriptionDialog(
        title="Описание задачи",value=description,dark=dark,
        editorKey=task.id,onChange={description=it;onClearError()},
        onClose={descriptionExpanded=false}
    )
    confirmation?.let{action->
        val isFile=action.startsWith("file:")
        AlertDialog(onDismissRequest={confirmation=null},
            title={Text(if(isFile)"Удалить вложение?" else if(action=="delete")
                "Удалить задачу?" else "Выполнить задачу?")},
            text={Text(if(isFile)"Вложение будет удалено из задачи."
                else if(task.isCollaborative && task.collaborationOwner)
                    "Вы создатель. Применить действие только к своей копии или ко всем участникам?"
                else (if(action=="delete")"Удалить «" else "Выполнить «")+task.title+"»?")},
            confirmButton={
                if(task.isCollaborative && task.collaborationOwner && !isFile){
                    Column(horizontalAlignment=Alignment.End){
                        TextButton(onClick={
                            confirmation=null
                            if(action=="delete")onDelete(task.id,onBack)
                            else saveThen{onChangeStatus(task.id,TaskStatus.DONE,onBack)}
                        }){Text(if(action=="delete")"Удалить только у меня" else "Выполнить только у меня")}
                        TextButton(onClick={
                            confirmation=null
                            if(action=="delete")vm.deleteSharedTask(task.id,"all",onBack)
                            else saveThen{vm.changeSharedTaskStatus(
                                task.id,TaskStatus.DONE,"all",onBack)}
                        }){Text(if(action=="delete")"Удалить у всех" else "Выполнить у всех",
                            color=if(action=="delete")c.red else Color(0xFF059669))}
                    }
                } else TextButton(onClick={
                    confirmation=null
                    if(isFile)vm.removeTaskAttachment(task.id,action.removePrefix("file:"))
                    else if(action=="delete")onDelete(task.id,onBack)
                    else saveThen{onChangeStatus(task.id,TaskStatus.DONE,onBack)}
                }){Text(if(isFile || action=="delete")"Удалить" else "Выполнить")}
            },
            dismissButton={TextButton(onClick={confirmation=null}){Text("Отмена")}}
        )
    }
}

// Mini App's compact settings popover, anchored near the upper right of the focus sheet.
@Composable
private fun FocusTaskSettingsDialog(
    colors: FocusColors,
    task: Task,
    sectors: List<Sphere>,
    selectedSector: String?,
    onSector: (String?) -> Unit,
    notifyBefore: Int?,
    onNotify: (Int?) -> Unit,
    recurring:Boolean,
    onRecurring:(Boolean)->Unit,
    recurrenceText:String,
    recurrenceRule:JsonObject?,
    recurrenceSummary:String?,
    recurrenceError:String?,
    onRecurrenceText:(String)->Unit,
    onManualRecurrence:(JsonObject,String)->Unit,
    onParseRecurrence:()->Unit,
    recurrenceBusy:Boolean,
    timeZone:String?,
    dark:Boolean,
    importance: Int,
    onImportance: (Int) -> Unit,
    onClose: () -> Unit,
) {
    var sectorMenu by remember { mutableStateOf(false) }
    var notifyMenu by remember { mutableStateOf(false) }
    val c = colors
    Dialog(onDismissRequest=onClose,
        properties=DialogProperties(usePlatformDefaultWidth=false)) {
        Box(Modifier.fillMaxSize().padding(top=64.dp,end=12.dp,start=12.dp),
            contentAlignment=Alignment.TopEnd) {
            Surface(
                modifier=Modifier.widthIn(max=355.dp).heightIn(max=550.dp),
                shape=RoundedCornerShape(23.dp),
                color=c.bg,
                border=BorderStroke(1.dp,c.purple.copy(alpha=.40f)),
                shadowElevation=20.dp,
            ) {
                Column(Modifier.verticalScroll(rememberScrollState()).padding(15.dp),
                    verticalArrangement=Arrangement.spacedBy(14.dp)) {
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.SpaceBetween) {
                        Text(if(task.taskType==TaskType.EVENT)"Настройки события" else
                            "Настройки задачи",fontSize=15.sp,
                            color=c.text,fontWeight=FontWeight.Bold)
                        Row(verticalAlignment=Alignment.CenterVertically){
                            NativeSaveCheck(onClick=onClose,dark=dark)
                            FocusRoundIcon(Icons.Default.Close,c,"Закрыть настройки",onClose)
                        }
                    }
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text("Сектор",color=c.muted,fontSize=11.sp,
                                fontWeight=FontWeight.SemiBold)
                            Spacer(Modifier.height(5.dp))
                            Box {
                                Row(Modifier.fillMaxWidth().height(39.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(c.card)
                                    .border(1.dp,c.border,RoundedCornerShape(12.dp))
                                    .clickable{sectorMenu=true}
                                    .padding(horizontal=9.dp),
                                    verticalAlignment=Alignment.CenterVertically) {
                                    val sphere=sectors.firstOrNull{it.id==selectedSector}
                                    sphere?.let {
                                        Box(Modifier.size(8.dp).clip(CircleShape)
                                            .background(runCatching{
                                                Color(android.graphics.Color.parseColor(it.color))
                                            }.getOrDefault(c.purple)))
                                        Spacer(Modifier.width(5.dp))
                                    }
                                    Text(sphere?.name ?: "Без сектора",
                                        Modifier.weight(1f),fontSize=11.sp,
                                        maxLines=1,overflow=TextOverflow.Ellipsis,color=c.text)
                                    Icon(Icons.Default.ExpandMore,null,tint=c.muted,
                                        modifier=Modifier.size(14.dp))
                                }
                                DropdownMenu(expanded=sectorMenu,onDismissRequest={sectorMenu=false}) {
                                    DropdownMenuItem(text={Text("Без сектора")},onClick={
                                        onSector(null);sectorMenu=false
                                    })
                                    sectors.forEach { sphere->
                                        DropdownMenuItem(text={Text(sphere.name)},onClick={
                                            onSector(sphere.id);sectorMenu=false
                                        })
                                    }
                                }
                            }
                        }
                        Column(Modifier.weight(1f)) {
                            Text("Уведомлять за",color=c.muted,fontSize=11.sp,
                                fontWeight=FontWeight.SemiBold)
                            Spacer(Modifier.height(5.dp))
                            Box {
                                Row(Modifier.fillMaxWidth().height(39.dp)
                                    .clip(RoundedCornerShape(12.dp)).background(c.card)
                                    .border(1.dp,c.border,RoundedCornerShape(12.dp))
                                    .clickable(enabled=!task.isRecurring){notifyMenu=true}
                                    .padding(horizontal=9.dp),
                                    verticalAlignment=Alignment.CenterVertically) {
                                    Text(when(notifyBefore){
                                        null -> "Не уведомлять"
                                        0 -> "В дедлайн"
                                        60 -> "За час"
                                        1440 -> "За сутки"
                                        else -> "За ${notifyBefore} мин"
                                    },Modifier.weight(1f),fontSize=11.sp,color=c.text,
                                        maxLines=1,overflow=TextOverflow.Ellipsis)
                                    Icon(Icons.Default.ExpandMore,null,tint=c.muted,
                                        modifier=Modifier.size(14.dp))
                                }
                                DropdownMenu(expanded=notifyMenu,onDismissRequest={notifyMenu=false}) {
                                    listOf(null,0,5,10,15,30,60,120,1440).forEach { minutes ->
                                        DropdownMenuItem(text={Text(when(minutes){
                                            null -> "Не уведомлять"
                                            0 -> "В момент дедлайна"
                                            60 -> "За 1 час"
                                            120 -> "За 2 часа"
                                            1440 -> "За сутки"
                                            else -> "За ${minutes} минут"
                                        })},onClick={onNotify(minutes);notifyMenu=false})
                                    }
                                }
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                        Checkbox(checked=recurring,onCheckedChange=onRecurring,
                            modifier=Modifier.size(30.dp))
                        Spacer(Modifier.width(7.dp))
                        Text("повторять",color=c.text,fontSize=13.sp,
                            modifier=Modifier.clickable{onRecurring(!recurring)})
                    }
                    if(recurring){
                        NativeTaskRecurrenceEditor(
                            rule=recurrenceRule,summary=recurrenceSummary,
                            prompt=recurrenceText,onPrompt=onRecurrenceText,
                            onManual=onManualRecurrence,onParse=onParseRecurrence,
                            parsing=recurrenceBusy,error=recurrenceError,
                            isEvent=task.taskType==TaskType.EVENT,dark=dark,timeZone=timeZone
                        )
                    }
                    if(task.taskType!=TaskType.EVENT) {
                        Text("Важность: ${importance}",color=c.muted,fontSize=12.sp,
                            fontWeight=FontWeight.SemiBold)
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(7.dp)) {
                            (1..5).forEach { level ->
                                Box(Modifier.weight(1f).height(39.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(if(level==importance)c.purple else c.card)
                                    .border(1.dp,if(level==importance)c.purple else c.border,
                                        RoundedCornerShape(11.dp))
                                    .clickable{onImportance(level)},
                                    contentAlignment=Alignment.Center) {
                                    Text(level.toString(),fontSize=13.sp,
                                        fontWeight=FontWeight.Bold,
                                        color=if(level==importance)Color.White else c.text)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable private fun FocusRoundIcon(icon:androidx.compose.ui.graphics.vector.ImageVector,
    c:FocusColors,label:String,click:()->Unit){
    Box(Modifier.size(34.dp).clip(CircleShape).background(c.bg)
        .border(1.dp,c.teal.copy(alpha=.25f),CircleShape).clickable(onClick=click),
        contentAlignment=Alignment.Center){
        Icon(icon,label,modifier=Modifier.size(19.dp),tint=c.teal)
    }
}
@Composable private fun FocusAction(text:String,
    icon:androidx.compose.ui.graphics.vector.ImageVector,color:Color,
    modifier:Modifier,enabled:Boolean,gradient:Brush?=null,
    outlined:Boolean=false,shine:Boolean=false,click:()->Unit){
    val shineModifier=if(shine){
        val transition=rememberInfiniteTransition(label="focus-ai-shine")
        val phase by transition.animateFloat(
            initialValue=-.6f,targetValue=1.6f,
            animationSpec=infiniteRepeatable(
                animation=tween(durationMillis=2700,easing=LinearEasing),
                repeatMode=RepeatMode.Restart),
            label="focus-ai-shine-position")
        Modifier.drawWithContent {
            drawContent()
            val centerX=size.width*phase
            val beamWidth=size.width*.30f
            drawRect(brush=Brush.linearGradient(
                colors=listOf(Color.Transparent,Color.White.copy(alpha=.17f),
                    Color.Transparent),
                start=Offset(centerX-beamWidth,0f),
                end=Offset(centerX+beamWidth,size.height)))
        }
    } else Modifier
    Row(modifier.height(44.dp).clip(CircleShape)
        .then(when {
            outlined -> Modifier.background(Color.Transparent)
                .border(1.dp,color.copy(alpha=.58f),CircleShape)
            gradient!=null -> Modifier.background(gradient)
            else -> Modifier.background(color)
        })
        .then(if(shine)Modifier.border(1.dp,
            Color.White.copy(alpha=.42f),CircleShape) else Modifier)
        .then(shineModifier)
        .clickable(enabled=enabled,onClick=click)
        .alpha(if(enabled)1f else .52f),
        horizontalArrangement=Arrangement.Center,verticalAlignment=Alignment.CenterVertically){
        val foreground=if(outlined)color else Color.White
        Icon(icon,null,tint=foreground,modifier=Modifier.size(18.dp))
        Spacer(Modifier.width(7.dp))
        Text(text,color=foreground,fontSize=14.sp,
            fontWeight=FontWeight.Bold,maxLines=1)
    }
}
@Composable private fun FocusSubtask(task:Task,c:FocusColors,busy:Boolean,
    collaborative:Boolean=false,onToggle:()->Unit,onOpen:()->Unit,
    onComments:()->Unit={}){
    Surface(shape=RoundedCornerShape(15.dp),color=c.card,
        border=BorderStroke(1.dp,c.border),shadowElevation=1.dp){
        Row(Modifier.fillMaxWidth().heightIn(min=58.dp)
            .padding(horizontal=10.dp),verticalAlignment=Alignment.CenterVertically){
            Box(Modifier.size(33.dp).clickable(enabled=!busy,onClick=onToggle),
                contentAlignment=Alignment.Center){
                Box(Modifier.size(20.dp).clip(RoundedCornerShape(6.dp))
                    .border(1.5.dp,if(c.teal==Color(0xFF0891B2))c.teal else c.purple,RoundedCornerShape(6.dp))
                    .background(if(task.status==TaskStatus.DONE)(if(c.teal==Color(0xFF0891B2))c.teal else c.purple) else (if(c.teal==Color(0xFF0891B2))c.teal else c.purple).copy(alpha=.06f)),
                    contentAlignment=Alignment.Center){
                    if(task.status==TaskStatus.DONE)Icon(Icons.Default.Check,null,
                        tint=Color.White,modifier=Modifier.size(15.dp))
                }
            }
            Spacer(Modifier.width(7.dp))
            Text(task.title,Modifier.weight(1f).clickable(enabled=!busy,onClick=onOpen)
                .padding(vertical=12.dp),fontWeight=FontWeight.SemiBold,fontSize=14.sp,
                maxLines=1,overflow=TextOverflow.Ellipsis,
                color=if(task.status==TaskStatus.DONE)c.muted else c.text,
                textDecoration=if(task.status==TaskStatus.DONE)
                    TextDecoration.LineThrough else TextDecoration.None)
            if(task.aiMonitoringEnabled) Text("Ⓐ ИИ",fontSize=11.sp,color=c.purple) else task.dueDate?.let{
                Spacer(Modifier.width(5.dp))
                Text(focusSubtaskRemaining(it),
                    fontSize=11.sp,fontWeight=FontWeight.SemiBold,maxLines=1,
                    color=if((focusEpoch(it)?:Long.MAX_VALUE)<System.currentTimeMillis())c.red else c.purple,
                    modifier=Modifier.clickable(onClick=onOpen))
            }
            if(collaborative){
                task.creatorName?.let{name->
                    Spacer(Modifier.width(6.dp))
                    Box(Modifier.size(30.dp).clip(CircleShape)
                        .background(memberColor(task.creatorColor)),contentAlignment=Alignment.Center){
                        Text(name.trim().firstOrNull()?.uppercaseChar()?.toString()?:"?",
                            color=Color.White,fontSize=12.sp,fontWeight=FontWeight.Bold)
                    }
                }
                Spacer(Modifier.width(5.dp))
                Box(Modifier.size(32.dp).clickable(enabled=!busy,onClick=onComments),
                    contentAlignment=Alignment.Center){
                    Icon(Icons.Default.ChatBubbleOutline,"Комментарии к подзадаче",
                        tint=c.muted,modifier=Modifier.size(19.dp))
                    if(task.unreadCommentCount>0){
                        Box(Modifier.align(Alignment.TopEnd).size(15.dp)
                            .background(c.purple,CircleShape),contentAlignment=Alignment.Center){
                            Text(if(task.unreadCommentCount>9)"9+" else task.unreadCommentCount.toString(),
                                color=Color.White,fontSize=8.sp,fontWeight=FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}
private fun focusDate(value:String?):LocalDateTime?{
    if(value.isNullOrBlank())return null
    return runCatching{OffsetDateTime.parse(value).atZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime()}
        .recoverCatching{Instant.parse(value).atZone(ZoneId.systemDefault()).toLocalDateTime()}.getOrNull()
}
private fun focusEpoch(value:String?):Long?=focusDate(value)
    ?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli()
private fun focusRelative(value:String?):String{
    val end=focusEpoch(value)?:return "Срок не задан"
    val diff=end-System.currentTimeMillis()
    val abs=kotlin.math.round(kotlin.math.abs(diff)/60000.0).toLong()
    if(abs<1)return if(diff>=0)"Дедлайн прямо сейчас" else "Просрочено только что"
    val days=abs/1440
    val hours=(abs%1440)/60
    val minutes=abs%60
    val parts=mutableListOf<String>()
    if(days>0)parts.add(days.toString()+"д")
    if(hours>0)parts.add(hours.toString()+"ч")
    if(minutes>0 && days==0L)parts.add(minutes.toString()+"м")
    return (if(diff<0)"Просрочено на " else "Через ")+parts.joinToString(" ")
}
private fun focusSubtaskRemaining(value:String):String{
    val diff=(focusEpoch(value)?:return "")-System.currentTimeMillis()
    val hrs=kotlin.math.abs(diff)/3600000
    val mins=(kotlin.math.abs(diff)%3600000)/60000
    return (if(hrs==0L)mins.coerceAtLeast(1).toString()+" м" else hrs.toString()+" ч")+
        if(diff<0)" назад" else ""
}

/** Show the same readable description as Mini App; untouched rich text stays intact. */
private fun focusReadableDescription(raw: String): String =
    if(Regex("<[a-zA-Z][^>]*>").containsMatchIn(raw))
        Html.fromHtml(raw, Html.FROM_HTML_MODE_COMPACT).toString().trimEnd()
    else raw

/** Completed records never mount an editor, so IME, accessibility and back cannot save edits. */
@Composable
internal fun CompletedTaskDialog(task:Task,dark:Boolean,busy:Boolean,error:String?,close:()->Unit,restore:()->Unit){
    val c=focusColors(dark)
    val plain=remember(task.description){
        android.text.Html.fromHtml(task.description.orEmpty(),android.text.Html.FROM_HTML_MODE_LEGACY).toString()
    }
    Dialog(onDismissRequest=close){
        Surface(shape=RoundedCornerShape(24.dp),color=c.bg,shadowElevation=8.dp){
            Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                Row(verticalAlignment=Alignment.CenterVertically){
                    Text(if(task.parentTaskId==null)"Задача выполнена" else "Подзадача выполнена",
                        Modifier.weight(1f),color=c.muted,fontSize=13.sp)
                    NativeSaveCheck(close,dark)
                    FocusRoundIcon(Icons.Default.Close,c,"Закрыть",close)
                }
                Column(Modifier.weight(1f,fill=false).verticalScroll(rememberScrollState()),
                    verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(task.title,color=c.text,fontSize=20.sp,fontWeight=FontWeight.Bold)
                    task.dueDate?.let{Text(focusRelative(it),color=c.muted)}
                    if(plain.isNotBlank())Text(plain,color=c.muted)
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){
                        IconButton(enabled=false,onClick={}){Icon(Icons.Default.EventAvailable,"Календарь",tint=c.muted)}
                        IconButton(enabled=false,onClick={}){Icon(Icons.Default.Settings,"Настройки",tint=c.muted)}
                        IconButton(enabled=false,onClick={}){Icon(Icons.Default.AttachFile,"Вложения",tint=c.muted)}
                        IconButton(enabled=false,onClick={}){Icon(Icons.Default.DeleteOutline,"Удалить",tint=c.muted)}
                    }
                    error?.let{Text(it,color=c.red)}
                }
                Button(onClick=restore,enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Вернуть в работу")}
            }
        }
    }
}
