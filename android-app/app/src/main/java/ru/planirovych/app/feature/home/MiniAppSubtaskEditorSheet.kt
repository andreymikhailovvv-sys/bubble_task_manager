package ru.planirovych.app.feature.home

import android.app.DatePickerDialog
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.graphicsLayer
import android.app.TimePickerDialog
import android.content.Intent
import android.net.Uri
import android.provider.CalendarContract
import android.provider.OpenableColumns
import android.text.Html
import android.widget.Toast
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.time.*
import java.time.format.DateTimeFormatter
import ru.planirovych.app.data.model.*

/** The native equivalent of MiniApp's subtask editor, displayed as a centered
 *  dialog above the parent focus sheet rather than replacing that sheet.
 */
private data class ChildColors(val bg:Color,val ink:Color,val muted:Color,val line:Color,
    val panel:Color,val teal:Color,val purple:Color,val danger:Color)
private fun childColors(dark:Boolean)=if(dark)ChildColors(
    Color(0xFF111C30),Color(0xFFF1F5F9),Color(0xFFA5B4CA),Color(0xFF42516B),
    Color(0xFF17243A),Color(0xFF67E8F9),Color(0xFFC4B5FD),Color(0xFFFB7185))
else ChildColors(Color.White,Color(0xFF0F172A),Color(0xFF64748B),
    Color(0xFFD6DCE7),Color(0xFFFAFBFD),Color(0xFF0891B2),
    Color(0xFF7C3AED),Color(0xFFE11D48))

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MiniAppSubtaskEditorSheet(
    task:Task?, parent:Task, dark:Boolean, vm:HomeViewModel,
    busy:Boolean,error:String?,
    onBack:()->Unit, onOpenParent:()->Unit,
    onSave:(String,JsonObject,()->Unit)->Unit,
    onCreateSubtask:(String,String,String,String?,()->Unit)->Unit,
    onChangeStatus:(String,TaskStatus,()->Unit)->Unit,
    onDelete:(String,()->Unit)->Unit,onClearError:()->Unit
) {
    val c=remember(dark){childColors(dark)}
    val ctx=LocalContext.current
    if(task!=null && task.status==TaskStatus.DONE){
        CompletedTaskDialog(task,dark,busy,error,onBack){onChangeStatus(task.id,TaskStatus.TODO,onBack)}
        return
    }
    val vmState by vm.state.collectAsStateWithLifecycle()
    val scope=rememberCoroutineScope()
    val key=task?.id ?: "new-"+parent.id
    val isNew=task==null
    val pendingFiles=remember(key){mutableStateListOf<TaskCreationFile>()}
    var readingFile by remember(key){mutableStateOf(false)}
    val titleFocus=remember(key){FocusRequester()}
    val keyboard=LocalSoftwareKeyboardController.current
    var title by remember(key){mutableStateOf(task?.title.orEmpty())}
    val initialDescription=remember(key){task?.description.orEmpty()}
    var description by remember(key){mutableStateOf(initialDescription)}
    var dueDate by remember(key){mutableStateOf(task?.dueDate)}
    var location by remember(key){mutableStateOf(task?.location.orEmpty())}
    var descriptionExpanded by remember(key){mutableStateOf(false)}
    var pendingAction by remember(key){mutableStateOf<String?>(null)}
    var saving by remember(key){mutableStateOf(false)}
    val maxHeight=(LocalConfiguration.current.screenHeightDp*.79f).dp
    val closingScale=remember(key){Animatable(1f)}
    val closingAlpha=remember(key){Animatable(1f)}
    var closing by remember(key){mutableStateOf(false)}
    val animatedClose:()->Unit={
        if(!closing){
            closing=true
            keyboard?.hide()
            scope.launch {
                launch { closingScale.animateTo(.94f,tween(160)) }
                closingAlpha.animateTo(0f,tween(160))
                onBack()
            }
        }
    }

    val saveThen:((()->Unit)->Unit)={after->
        if(!busy && !saving && title.isNotBlank()) {
            if(isNew) {
                saving=true
                val created:()->Unit={saving=false;after()}
                if(pendingFiles.isEmpty())onCreateSubtask(parent.id,title.trim(),description.trim(),dueDate,created)
                else vm.createChildWithFiles(parent,title.trim(),description.trim(),dueDate,pendingFiles.toList(),created)
            } else if(task!=null) {
                val changes=buildJsonObject {
                    if(title.trim()!=task.title)put("title",title.trim())
                    if(description!=initialDescription){
                        if(description.isBlank())put("description",JsonNull)
                        else put("description",description)
                    }
                    if(dueDate!=task.dueDate){
                        if(dueDate==null)put("dueDate",JsonNull)
                        else put("dueDate",dueDate)
                    }
                }
                if(changes.isEmpty())after()
                else {
                    saving=true
                    onSave(task.id,changes){saving=false;after()}
                }
            }
        }
    }
    LaunchedEffect(busy,error){if(!busy && error!=null)saving=false}
    val datePicker={
        val old=childLocalDate(dueDate)?:LocalDateTime.now()
        DatePickerDialog(ctx,{_,year,month,day->
            TimePickerDialog(ctx,{_,hour,minute->
                dueDate=LocalDateTime.of(year,month+1,day,hour,minute)
                    .atZone(ZoneId.systemDefault()).toOffsetDateTime()
                    .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
            },old.hour,old.minute,true).show()
        },old.year,old.monthValue-1,old.dayOfMonth).show()
    }
    LaunchedEffect(task?.id){task?.id?.let(vm::loadTaskAttachments)}
    val filePicker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null)scope.launch{
            readingFile=true
            try{
                val file=withContext(Dispatchers.IO){readCreationFile(ctx,uri)}
                if(task==null)pendingFiles.add(file)
                else vm.uploadTaskAttachment(task.id,file.name,file.mime,file.bytes)
            }catch(cause:Throwable){
                Toast.makeText(ctx,cause.message ?: "Не удалось прочитать файл",Toast.LENGTH_LONG).show()
            }finally{readingFile=false}
        }
    }
    Dialog(
        onDismissRequest={if(isNew || title.isBlank())animatedClose() else saveThen(animatedClose)},
        properties=DialogProperties(usePlatformDefaultWidth=false)
    ) {
        // Unlike the activity, a Dialog owns a separate Window. Explicitly
        // resize that window for the IME; a full-height window left our footer
        // underneath the keyboard as soon as the user typed the subtask title.
        val hostView=LocalView.current
        val dialogWindow=((hostView as? DialogWindowProvider)
            ?: (hostView.parent as? DialogWindowProvider))?.window
        DisposableEffect(dialogWindow) {
            dialogWindow?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            onDispose {}
        }
        LaunchedEffect(key,isNew) {
            if(isNew) {
                withFrameNanos { }
                titleFocus.requestFocus()
                keyboard?.show()
            }
        }
        BoxWithConstraints(Modifier.fillMaxSize(),
            contentAlignment=Alignment.Center) {
            // Natural dialog height prevents large dead space. The editable
            // fields can shrink and scroll; the fixed footer cannot disappear.
            val visibleMaxHeight=minOf(maxHeight,this.maxHeight-16.dp)
                .coerceAtLeast(180.dp)
            Surface(
                modifier=Modifier.fillMaxWidth(.94f)
                    .heightIn(max=visibleMaxHeight).graphicsLayer {
                        scaleX=closingScale.value;scaleY=closingScale.value;alpha=closingAlpha.value
                    },
                shape=RoundedCornerShape(24.dp),
                color=c.bg,
                contentColor=c.ink,
                border=BorderStroke(1.dp,c.line),
                shadowElevation=16.dp
            ) {
                Column(Modifier.fillMaxWidth()) {
                    Column(Modifier.weight(1f,fill=false)
                        .verticalScroll(rememberScrollState())
                        .padding(start=16.dp,end=16.dp,top=18.dp,bottom=4.dp)) {
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.spacedBy(7.dp)){
                    BasicTextField(value=title,onValueChange={title=it;onClearError()},
                        modifier=Modifier.weight(1f)
                            .focusRequester(titleFocus).padding(top=4.dp,end=3.dp),
                        textStyle=TextStyle(color=c.ink,fontSize=24.sp,lineHeight=29.sp,
                            fontWeight=FontWeight.Bold),
                        maxLines=3,enabled=!busy,cursorBrush=SolidColor(c.purple),
                        keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.Sentences),
                        decorationBox={inner->
                            Box{
                                if(title.isBlank())Text("Название подзадачи",
                                    color=c.muted,fontSize=24.sp,fontWeight=FontWeight.Bold)
                                inner()
                            }
                        })
                    if(!isNew){
                        ChildRoundIcon(Icons.Default.EventAvailable,c,"Добавить в календарь"){
                            saveThen {
                                val intent=Intent(Intent.ACTION_INSERT)
                                    .setData(CalendarContract.Events.CONTENT_URI)
                                    .putExtra(CalendarContract.Events.TITLE,title.trim())
                                    .putExtra(CalendarContract.Events.DESCRIPTION,description)
                                childMillis(dueDate)?.let{
                                    intent.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,it)
                                    intent.putExtra(CalendarContract.EXTRA_EVENT_END_TIME,it+3600000L)
                                }
                                runCatching{ctx.startActivity(intent)}
                            }
                        }
                    }
                    if(!isNew)NativeSaveCheck(onClick={if(title.isNotBlank())saveThen(animatedClose)},dark=dark,enabled=!busy && title.isNotBlank(),trailingGap=false)
                    ChildRoundIcon(Icons.Default.Close,c,"Сохранить и закрыть"){
                        if(isNew || title.isBlank())animatedClose() else saveThen(animatedClose)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    Row(Modifier.clip(CircleShape)
                        .background(c.purple.copy(alpha=if(dark).17f else .10f))
                        .border(1.dp,c.purple.copy(alpha=.36f),CircleShape)
                        .clickable(enabled=!busy,onClick=datePicker)
                        .padding(horizontal=12.dp,vertical=10.dp),
                        verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Icon(Icons.Default.CalendarMonth,null,modifier=Modifier.size(17.dp),
                            tint=c.teal)
                        Text("Выбрать дату",fontSize=13.sp,fontWeight=FontWeight.SemiBold,
                            color=c.purple,maxLines=1)
                    }
                    Text(if(task?.aiMonitoringEnabled==true)"Ⓐ Дедлайн на усмотрении ИИ" else if(dueDate==null)"Срок не задан" else childRemaining(dueDate),
                        Modifier.weight(1f),
                        color=if(childMillis(dueDate)?.let{it<System.currentTimeMillis()}==true)
                            c.danger else c.muted,
                        fontSize=12.sp,fontWeight=FontWeight.SemiBold,maxLines=2)
                    if(dueDate!=null)IconButton(onClick={dueDate=null},
                        modifier=Modifier.size(26.dp)){
                        Icon(Icons.Default.Close,"Убрать срок",tint=c.muted,
                            modifier=Modifier.size(14.dp))
                    }
                }
                Spacer(Modifier.height(16.dp))
                Surface(color=c.bg,shape=RoundedCornerShape(16.dp),
                    border=BorderStroke(1.dp,if(dark)Color(0xFF504771) else Color(0xFFD6D2E5))){
                    NativeRichTextEditor(value=description,
                        onChange={description=it;onClearError()},dark=dark,
                        editorKey="child-inline-"+key,inline=true,
                        modifier=Modifier.fillMaxWidth().height(112.dp))
                }
                if(!isNew){
                    Spacer(Modifier.height(9.dp))
                    Row(Modifier.clip(CircleShape).background(c.panel)
                        .border(1.dp,c.line,CircleShape)
                        .clickable(enabled=!busy && !saving) {
                            // Save pending subtask edits, then navigate to the
                            // actual parent focus sheet instead of merely closing.
                            saveThen(onOpenParent)
                        }
                        .padding(horizontal=11.dp,vertical=7.dp),
                        verticalAlignment=Alignment.CenterVertically) {
                        Icon(Icons.Default.ArrowUpward,null,tint=c.teal,
                            modifier=Modifier.size(14.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Основная задача: "+parent.title,color=c.ink,fontSize=11.sp,
                            fontWeight=FontWeight.SemiBold,maxLines=1,
                            overflow=TextOverflow.Ellipsis)
                    }
                }
                Row(Modifier.padding(top=12.dp,bottom=10.dp),
                    verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.spacedBy(9.dp)){
                    val editAccent=if(dark)c.purple else c.teal
                    Row(Modifier.clip(CircleShape)
                        .background(if(dark)c.panel else c.bg)
                        .border(1.dp,editAccent.copy(alpha=.36f),CircleShape)
                        .clickable(enabled=!busy){descriptionExpanded=true}
                        .padding(horizontal=14.dp,vertical=10.dp),
                        verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Icon(Icons.Default.Edit,null,tint=editAccent,
                            modifier=Modifier.size(17.dp))
                        Text("Редактировать описание",fontSize=13.sp,
                            fontWeight=FontWeight.SemiBold,
                            color=if(dark)c.ink else c.teal)
                    }
                    ChildRoundIcon(Icons.Default.AttachFile,c,"Прикрепить файл"){
                        filePicker.launch(arrayOf("*/*"))
                    }
                }
                if(readingFile)LinearProgressIndicator(Modifier.fillMaxWidth())
                pendingFiles.forEachIndexed{index,file->
                    Row(verticalAlignment=Alignment.CenterVertically){
                        Text(file.name,Modifier.weight(1f),color=c.ink,maxLines=1,overflow=TextOverflow.Ellipsis)
                        IconButton(onClick={pendingFiles.removeAt(index)}){Icon(Icons.Default.Close,"Убрать файл")}
                    }
                }
                if(task!=null && vmState.attachmentTaskId==task.id){
                    if(vmState.taskAttachmentsBusy)LinearProgressIndicator(Modifier.fillMaxWidth())
                    vmState.taskAttachmentsError?.let{
                        Text(it,color=c.danger,fontSize=12.sp)
                    }
                    vmState.taskAttachments.forEach{attachment->
                        Row(Modifier.padding(bottom=6.dp).widthIn(max=194.dp)
                            .clip(CircleShape).background(c.panel)
                            .border(1.dp,c.line,CircleShape)
                            .padding(start=9.dp,end=3.dp),verticalAlignment=Alignment.CenterVertically){
                            Icon(Icons.Default.AttachFile,null,tint=c.purple,
                                modifier=Modifier.size(13.dp))
                            Spacer(Modifier.width(5.dp))
                            Text(attachment.name,Modifier.widthIn(max=125.dp)
                                .clickable{
                                    vm.openTaskAttachmentLink(task.id,attachment.id){url->
                                        runCatching{ctx.startActivity(
                                            Intent(Intent.ACTION_VIEW,Uri.parse(url)))}
                                    }
                                }.padding(vertical=8.dp),color=c.ink,
                                fontSize=11.sp,maxLines=1,softWrap=false,overflow=TextOverflow.Ellipsis)
                            IconButton(onClick={pendingAction="file:"+attachment.id},
                                enabled=!vmState.taskAttachmentsBusy,
                                modifier=Modifier.size(27.dp)) {
                                Icon(Icons.Default.Close,"Удалить вложение",tint=c.muted,
                                    modifier=Modifier.size(12.dp))
                            }
                        }
                    }
                }
                    }
                    // Sticky actions remain reachable when the IME shrinks the dialog.
                    Column(Modifier.fillMaxWidth().background(c.bg)
                        .padding(start=16.dp,end=16.dp,top=9.dp,bottom=14.dp)) {
                        if(isNew){
                            ChildAction("Создать подзадачу",Icons.Default.Add,Color(0xFF059669),
                                Modifier.fillMaxWidth(),
                                enabled=!busy && !readingFile && title.isNotBlank() && !saving){
                                saveThen(animatedClose)
                            }
                        }else if(task!=null){
                            Row(Modifier.fillMaxWidth(),
                                horizontalArrangement=Arrangement.spacedBy(9.dp)){
                                ChildAction(if(task.status==TaskStatus.DONE)"Вернуть" else "Выполнить",
                                    Icons.Default.CheckCircle,Color(0xFF059669),
                                    Modifier.weight(1.9f),enabled=!busy){
                                    if(task.status==TaskStatus.DONE)
                                        saveThen{onChangeStatus(task.id,TaskStatus.TODO,animatedClose)}
                                    else pendingAction="complete"
                                }
                                ChildAction("Удалить",Icons.Default.DeleteOutline,c.danger,
                                    Modifier.weight(.9f),enabled=!busy,outlined=true){
                                    pendingAction="delete"
                                }
                            }
                        }
                        error?.let{Text(it,color=c.danger,
                            modifier=Modifier.padding(top=8.dp),fontSize=12.sp)}
                    }
                }
            }
        }
    }
    if(descriptionExpanded) NativeRichDescriptionDialog(
        title="Описание подзадачи",value=description,dark=dark,
        editorKey=key,onChange={description=it;onClearError()},
        onClose={descriptionExpanded=false}
    )
    pendingAction?.let{action->
        val isFile=action.startsWith("file:")
        AlertDialog(onDismissRequest={pendingAction=null},
            title={Text(if(isFile)"Удалить вложение?"
                else if(action=="delete")"Удалить подзадачу?" else "Выполнить подзадачу?")},
            text={Text(if(isFile)"Вложение будет удалено."
                else "Подзадача: "+(task?.title ?: title))},
            confirmButton={
                TextButton(onClick={
                    pendingAction=null
                    if(isFile && task!=null)vm.removeTaskAttachment(task.id,action.removePrefix("file:"))
                    else if(task!=null && action=="delete")onDelete(task.id,animatedClose)
                    else if(task!=null)saveThen{onChangeStatus(task.id,TaskStatus.DONE,animatedClose)}
                }){Text(if(isFile || action=="delete")"Удалить" else "Выполнить")}
            },dismissButton={TextButton(onClick={pendingAction=null}){Text("Отмена")}})
    }
}
@Composable private fun ChildRoundIcon(
    icon:androidx.compose.ui.graphics.vector.ImageVector,c:ChildColors,
    label:String,onClick:()->Unit
){
    Box(Modifier.size(34.dp).clip(CircleShape).background(c.bg)
        .border(1.dp,c.teal.copy(alpha=.3f),CircleShape)
        .clickable(onClick=onClick),contentAlignment=Alignment.Center){
        Icon(icon,label,tint=c.teal,modifier=Modifier.size(17.dp))
    }
}
@Composable private fun ChildAction(
    label:String,icon:androidx.compose.ui.graphics.vector.ImageVector,
    color:Color,modifier:Modifier,enabled:Boolean,outlined:Boolean=false,
    onClick:()->Unit
){
    Row(modifier.height(44.dp).clip(CircleShape)
        .background(if(outlined)Color.Transparent else color)
        .then(if(outlined)Modifier.border(1.dp,color.copy(alpha=.58f),CircleShape)
            else Modifier)
        .clickable(enabled=enabled,onClick=onClick)
        .alpha(if(enabled)1f else .45f),
        horizontalArrangement=Arrangement.Center,verticalAlignment=Alignment.CenterVertically){
        val foreground=if(outlined)color else Color.White
        Icon(icon,null,tint=foreground,modifier=Modifier.size(18.dp))
        Spacer(Modifier.width(6.dp))
        Text(label,color=foreground,fontSize=14.sp,fontWeight=FontWeight.Bold)
    }
}
private fun childReadDescription(text:String)=
    if(Regex("<[a-zA-Z][^>]*>").containsMatchIn(text))
        Html.fromHtml(text,Html.FROM_HTML_MODE_COMPACT).toString().trimEnd()
    else text
private fun childLocalDate(value:String?):LocalDateTime?{
    if(value.isNullOrBlank())return null
    return runCatching{OffsetDateTime.parse(value).atZoneSameInstant(
        ZoneId.systemDefault()).toLocalDateTime()}
        .recoverCatching{Instant.parse(value).atZone(ZoneId.systemDefault()).toLocalDateTime()}
        .getOrNull()
}
private fun childMillis(value:String?)=childLocalDate(value)?.atZone(ZoneId.systemDefault())
    ?.toInstant()?.toEpochMilli()
private fun childRemaining(value:String?):String{
    val millis=childMillis(value) ?: return "Срок не задан"
    val delta=millis-System.currentTimeMillis()
    val minutes=(kotlin.math.abs(delta)/60000).coerceAtLeast(1L)
    val hours=minutes/60
    return if(hours>0)
        hours.toString()+" ч"+if(delta<0)" назад" else ""
    else minutes.toString()+" мин"+if(delta<0)" назад" else ""
}
