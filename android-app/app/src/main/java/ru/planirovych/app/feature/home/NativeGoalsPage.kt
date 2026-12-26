package ru.planirovych.app.feature.home

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.NetworkModule
import ru.planirovych.app.data.model.*
import ru.planirovych.app.data.repository.userMessage
import java.time.*
import java.time.format.DateTimeFormatter

private val goalIcons=linkedMapOf(
    "target" to "🎯","flag" to "🚩","trophy" to "🏆","graduation-cap" to "🎓",
    "dumbbell" to "🏋️","briefcase-business" to "💼","piggy-bank" to "🐷",
    "heart" to "❤️","plane" to "✈️","book-open" to "📖","house" to "🏠","rocket" to "🚀"
)
private fun GoalSnapshot.doneCount()=if(kind=="quantity")count else tasks.count{it.status=="DONE"}
private fun GoalSnapshot.totalCount()=if(kind=="quantity")target?:0 else tasks.size
private fun goalFraction(goal:GoalSnapshot)=if(goal.totalCount()>0)
    (goal.doneCount().toFloat()/goal.totalCount()).coerceIn(0f,1f) else 0f
private fun goalZone(user:CurrentUser?)=runCatching{ZoneId.of(user?.timeZone?:ZoneId.systemDefault().id)}.getOrDefault(ZoneId.systemDefault())
private val goalDateFormat=DateTimeFormatter.ofPattern("dd.MM.yyyy · HH:mm")
private fun goalDateLabel(value:String,zone:ZoneId)=runCatching{Instant.parse(value).atZone(zone).format(goalDateFormat)}.getOrDefault("Срок не указан")

@Composable
internal fun NativeGoalsPage(state:HomeState,vm:HomeViewModel,dark:Boolean,active:Boolean,onOpenTask:(String)->Unit){
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    val owner=state.user?.id
    val zone=goalZone(state.user)
    val colors=workspaceColors(dark)
    val scope=rememberCoroutineScope()
    var goals by remember(owner){mutableStateOf(emptyList<GoalSnapshot>())}
    var loading by remember(owner){mutableStateOf(true)}
    var busy by remember(owner){mutableStateOf(false)}
    var error by remember(owner){mutableStateOf("")}
    var revision by remember(owner){mutableIntStateOf(0)}
    var selected by remember(owner){mutableStateOf<String?>(null)}
    var editorOpen by remember(owner){mutableStateOf(false)}
    var editing by remember(owner){mutableStateOf<GoalSnapshot?>(null)}
    var deleteConfirm by remember(owner){mutableStateOf(false)}
    LaunchedEffect(active,owner,state.tasks,revision,busy){
        if(!active || owner==null || busy)return@LaunchedEffect
        while(true){
            try{
                goals=api.plannerGoals()
                error=""
            }catch(cancel:CancellationException){throw cancel}
            catch(cause:Exception){error=cause.userMessage()}
            finally{loading=false}
            delay(20_000)
        }
    }
    fun replace(goal:GoalSnapshot){
        goals=if(goals.any{it.id==goal.id})goals.map{if(it.id==goal.id)goal else it} else listOf(goal)+goals
    }
    fun run(action:suspend ()->Unit){
        if(busy || owner==null)return
        busy=true;error=""
        scope.launch{
            try{action();revision++}
            catch(cancel:CancellationException){throw cancel}
            catch(cause:Exception){error=cause.userMessage()}
            finally{busy=false}
        }
    }
    fun adjust(goal:GoalSnapshot,delta:Int)=run{
        val updated=api.adjustPlannerGoal(goal.id,buildJsonObject{put("delta",delta)})
        replace(updated)
        if(!goal.finished() && updated.finished())vm.refreshWorkspaceInPlace()
    }
    LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(15.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
        item{
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                Column(Modifier.weight(1f)){
                    Text("Цели",fontSize=25.sp,fontWeight=FontWeight.Bold,color=colors.text)
                    Text("Долгосрочные результаты и этапы",fontSize=12.sp,color=colors.muted)
                }
                FilledTonalButton(onClick={editing=null;editorOpen=true},enabled=!busy){
                    Icon(Icons.Default.Add,null,Modifier.size(18.dp));Text("Цель")
                }
            }
        }
        if(error.isNotBlank())item{Text(error,color=MaterialTheme.colorScheme.error,fontSize=13.sp)}
        if(loading && goals.isEmpty())item{LinearProgressIndicator(Modifier.fillMaxWidth())}
        else if(goals.isEmpty())item{Text("Целей пока нет. Создайте первую цель.",color=colors.muted)}
        items(goals,key={it.id}){goal->
            Surface(Modifier.fillMaxWidth().clickable{selected=goal.id},shape=RoundedCornerShape(20.dp),
                color=colors.card,border=BorderStroke(1.dp,colors.panelBorder)){
                Column(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                        Text(goalIcons[goal.icon]?:"🎯",fontSize=24.sp)
                        Column(Modifier.weight(1f)){
                            Text(goal.title,fontSize=17.sp,fontWeight=FontWeight.SemiBold,color=colors.text)
                            Text((state.spheres.find{it.id==goal.sphereId}?.name?:"Без сектора")+" · "+
                                if(goal.kind=="quantity")"Количественная" else "Этапная",fontSize=12.sp,color=colors.muted)
                        }
                        Icon(Icons.Default.ChevronRight,"Открыть цель",tint=colors.muted)
                    }
                    GoalProgressLine(goal,colors)
                    Text(goalDateLabel(goal.dueDate,zone),fontSize=12.sp,color=colors.muted)
                    if(goal.kind=="quantity"){
                        Row(verticalAlignment=Alignment.CenterVertically){
                            Text(goal.actionLabel.orEmpty(),Modifier.weight(1f),color=colors.text,fontSize=13.sp)
                            IconButton(onClick={adjust(goal,-1)},enabled=!busy&&goal.count>0){Icon(Icons.Default.Remove,"Уменьшить")}
                            IconButton(onClick={adjust(goal,1)},enabled=!busy&&goal.count<(goal.target?:0)){Icon(Icons.Default.Add,"Увеличить")}
                        }
                    }
                }
            }
        }
    }
    val current=goals.find{it.id==selected}
    if(current!=null && !editorOpen){
        var amount by remember(current.id){mutableStateOf("1")}
        var stageTitle by remember(current.id){mutableStateOf("")}
        var attachOpen by remember(current.id){mutableStateOf(false)}
        val candidates=state.tasks.filter{it.parentTaskId==null && !it.isCollaborative && !it.isRecurring &&
            it.taskType==TaskType.TASK && it.status!=TaskStatus.DONE && it.sphereId==current.sphereId && it.goalId==null &&
            current.tasks.none{step->step.id==it.id}}
        Dialog(onDismissRequest={if(!busy)selected=null}){
            Surface(shape=RoundedCornerShape(22.dp),color=colors.card,border=BorderStroke(1.dp,colors.panelBorder)){
                Column(Modifier.fillMaxWidth().heightIn(max=640.dp).verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement=Arrangement.spacedBy(10.dp)){
                    Row(verticalAlignment=Alignment.CenterVertically){
                        Text(current.title,Modifier.weight(1f),fontSize=19.sp,fontWeight=FontWeight.Bold,color=colors.text)
                        IconButton(onClick={selected=null},enabled=!busy){Icon(Icons.Default.Close,"Закрыть")}
                    }
                    if(!current.description.isNullOrBlank())Text(androidx.core.text.HtmlCompat.fromHtml(current.description,0).toString(),color=colors.text,fontSize=14.sp)
                    GoalProgressLine(current,colors)
                    Text(goalDateLabel(current.dueDate,zone),color=colors.muted,fontSize=12.sp)
                    if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
                    if(current.kind=="quantity"){
                        val delta=amount.toIntOrNull()?.takeIf{it in 1..1_000_000_000}
                        OutlinedTextField(amount,{amount=it.filter(Char::isDigit).take(10)},label={Text("Количество за раз")},
                            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),singleLine=true,modifier=Modifier.fillMaxWidth())
                        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                            OutlinedButton(onClick={delta?.let{adjust(current,-it)}},enabled=!busy&&delta!=null&&current.count>0,modifier=Modifier.weight(1f)){Text("− Вычесть")}
                            Button(onClick={delta?.let{adjust(current,it)}},enabled=!busy&&delta!=null&&current.count<(current.target?:0),modifier=Modifier.weight(1f)){Text("+ Прибавить")}
                        }
                    }else{
                        if(current.tasks.isEmpty())Text("Добавьте этапы, чтобы отслеживать прогресс.",fontSize=13.sp,color=colors.muted)
                        current.tasks.forEach{step->
                            val task=state.tasks.find{it.id==step.id}
                            Row(verticalAlignment=Alignment.CenterVertically){
                                Box(Modifier.weight(1f)){
                                    if(task!=null)ModernTaskCard(task,state.spheres.find{it.id==task.sphereId},colors,dark,
                                        showImportance=true,busy=busy,onOpen={selected=null;onOpenTask(task.id)},
                                        onComplete={vm.changeStatus(task.id,if(task.status==TaskStatus.DONE)TaskStatus.TODO else TaskStatus.DONE){revision++}})
                                    else Text(step.title,color=colors.text,modifier=Modifier.padding(8.dp).clickable{selected=null;onOpenTask(step.id)})
                                }
                                IconButton(onClick={run{replace(api.detachPlannerGoalTask(current.id,step.id));vm.refreshWorkspaceInPlace()}},enabled=!busy){
                                    Icon(Icons.Default.LinkOff,"Отвязать этап",tint=colors.muted)
                                }
                            }
                        }
                        Box{
                            OutlinedButton(onClick={attachOpen=true},enabled=!busy&&candidates.isNotEmpty(),modifier=Modifier.fillMaxWidth()){Text("Добавить существующую задачу")}
                            DropdownMenu(expanded=attachOpen,onDismissRequest={attachOpen=false}){
                                candidates.forEach{task->DropdownMenuItem(text={Text(task.title)},onClick={
                                    attachOpen=false;run{replace(api.addPlannerGoalTasks(current.id,buildJsonObject{
                                        put("taskIds",buildJsonArray{add(JsonPrimitive(task.id))})
                                    }));vm.refreshWorkspaceInPlace()}
                                })}
                            }
                        }
                        OutlinedTextField(stageTitle,{stageTitle=it.take(180)},label={Text("Название нового этапа")},modifier=Modifier.fillMaxWidth())
                        FilledTonalButton(onClick={run{replace(api.addPlannerGoalTasks(current.id,buildJsonObject{
                            put("taskTitles",buildJsonArray{add(JsonPrimitive(stageTitle.trim()))})
                        }));stageTitle="";vm.refreshWorkspaceInPlace()}},enabled=!busy&&stageTitle.isNotBlank(),modifier=Modifier.fillMaxWidth()){
                            Text("Создать задачу")
                        }
                    }
                    Row(verticalAlignment=Alignment.CenterVertically){
                        TextButton(onClick={deleteConfirm=true},enabled=!busy){Text("Удалить",color=MaterialTheme.colorScheme.error)}
                        Spacer(Modifier.weight(1f))
                        FilledTonalButton(onClick={editing=current;editorOpen=true},enabled=!busy){Text("Настроить")}
                    }
                }
            }
        }
        if(deleteConfirm)AlertDialog(onDismissRequest={deleteConfirm=false},title={Text("Удалить цель?")},
            text={Text("Связанные задачи сохранятся.")},
            confirmButton={TextButton(onClick={deleteConfirm=false;run{api.deletePlannerGoal(current.id);goals=goals.filterNot{it.id==current.id};selected=null;vm.refreshWorkspaceInPlace()}}){Text("Удалить",color=MaterialTheme.colorScheme.error)}},
            dismissButton={TextButton(onClick={deleteConfirm=false}){Text("Отмена")}})
    }
    if(editorOpen)GoalEditor(editing,state.spheres,zone,dark,busy,error,onClose={if(!busy)editorOpen=false},onSave={body->
        run{
            val saved=editing?.let{api.updatePlannerGoal(it.id,body)}?:api.createPlannerGoal(body)
            replace(saved);editorOpen=false;selected=saved.id;vm.refreshWorkspaceInPlace()
        }
    })
}

@Composable
private fun GoalProgressLine(goal:GoalSnapshot,colors:WorkspaceColors){
    val fraction=goalFraction(goal)
    Row(verticalAlignment=Alignment.CenterVertically){
        Text("${goal.doneCount()} / ${goal.totalCount()} "+if(goal.kind=="quantity")goal.actionLabel.orEmpty() else "задач",
            Modifier.weight(1f),fontWeight=FontWeight.SemiBold,fontSize=14.sp,color=colors.text)
        Text(java.text.NumberFormat.getPercentInstance(java.util.Locale.forLanguageTag("ru")).apply{maximumFractionDigits=2}.format(fraction),
            fontSize=13.sp,color=colors.muted)
    }
    LinearProgressIndicator(progress={fraction},modifier=Modifier.fillMaxWidth().height(7.dp),color=Color(0xFF32AD75),trackColor=colors.panelBorder)
}

@Composable
private fun GoalEditor(goal:GoalSnapshot?,spheres:List<Sphere>,zone:ZoneId,dark:Boolean,busy:Boolean,error:String,
    onClose:()->Unit,onSave:(JsonObject)->Unit){
    val context=LocalContext.current
    val colors=workspaceColors(dark)
    var title by remember(goal?.id){mutableStateOf(goal?.title.orEmpty())}
    var description by remember(goal?.id){mutableStateOf(goal?.description.orEmpty())}
    var icon by remember(goal?.id){mutableStateOf(goal?.icon?:"target")}
    var sphereId by remember(goal?.id){mutableStateOf(goal?.sphereId)}
    var kind by remember(goal?.id){mutableStateOf(goal?.kind?:"quantity")}
    var action by remember(goal?.id){mutableStateOf(goal?.actionLabel.orEmpty())}
    var target by remember(goal?.id){mutableStateOf(goal?.target?.toString().orEmpty())}
    var due by remember(goal?.id){mutableStateOf(runCatching{Instant.parse(goal?.dueDate.orEmpty()).atZone(zone).toLocalDateTime()}.getOrNull())}
    var sectorOpen by remember{mutableStateOf(false)}
    var rich by remember{mutableStateOf(false)}
    var help by remember{mutableStateOf(false)}
    val quantity=target.toIntOrNull()?.takeIf{it in 1..1_000_000_000}
    val valid=title.isNotBlank()&&due!=null&&(kind=="stages"||action.isNotBlank()&&quantity!=null)
    Dialog(onDismissRequest=onClose){
        Surface(shape=RoundedCornerShape(22.dp),color=colors.card,border=BorderStroke(1.dp,colors.panelBorder)){
            Column(Modifier.fillMaxWidth().heightIn(max=660.dp).verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
                Row(verticalAlignment=Alignment.CenterVertically){
                    Text(if(goal==null)"Новая цель" else "Настройки цели",Modifier.weight(1f),fontSize=19.sp,fontWeight=FontWeight.Bold,color=colors.text)
                    IconButton(onClick=onClose,enabled=!busy){Icon(Icons.Default.Close,"Закрыть")}
                }
                OutlinedTextField(title,{title=it.take(180)},label={Text("Название цели")},modifier=Modifier.fillMaxWidth())
                OutlinedButton(onClick={rich=true},modifier=Modifier.fillMaxWidth()){Text(if(description.isBlank())"Добавить описание" else "Редактировать описание")}
                Text("Иконка цели",fontSize=13.sp,color=colors.muted)
                goalIcons.entries.chunked(6).forEach{row->
                    Row(horizontalArrangement=Arrangement.spacedBy(3.dp)){
                        row.forEach{(key,symbol)->
                            FilterChip(selected=icon==key,onClick={icon=key},label={Text(symbol,fontSize=18.sp)},modifier=Modifier.weight(1f))
                        }
                    }
                }
                Box{
                    OutlinedButton(onClick={sectorOpen=true},enabled=goal?.tasks.isNullOrEmpty(),modifier=Modifier.fillMaxWidth()){
                        Text(spheres.find{it.id==sphereId}?.name?:"Без сектора")
                    }
                    DropdownMenu(expanded=sectorOpen,onDismissRequest={sectorOpen=false}){
                        DropdownMenuItem(text={Text("Без сектора")},onClick={sphereId=null;sectorOpen=false})
                        spheres.forEach{s->DropdownMenuItem(text={Text(s.name)},onClick={sphereId=s.id;sectorOpen=false})}
                    }
                }
                Text("Дата достижения",fontSize=13.sp,color=colors.muted)
                OutlinedButton(onClick={
                    val initial=due?:LocalDateTime.now(zone)
                    DatePickerDialog(context,{_,y,m,d->due=LocalDateTime.of(LocalDate.of(y,m+1,d),initial.toLocalTime().withSecond(0).withNano(0))},initial.year,initial.monthValue-1,initial.dayOfMonth).show()
                },modifier=Modifier.fillMaxWidth()){Text(due?.format(DateTimeFormatter.ofPattern("dd.MM.yyyy"))?:"Выбрать дату")}
                OutlinedButton(onClick={
                    val initial=due?:LocalDateTime.now(zone)
                    TimePickerDialog(context,{_,h,m->due=initial.withHour(h).withMinute(m).withSecond(0).withNano(0)},initial.hour,initial.minute,true).show()
                },enabled=due!=null,modifier=Modifier.fillMaxWidth()){Text(due?.format(DateTimeFormatter.ofPattern("HH:mm"))?:"Время")}
                Row(verticalAlignment=Alignment.CenterVertically){
                    Text("Вид цели",Modifier.weight(1f),fontSize=13.sp,color=colors.muted)
                    IconButton(onClick={help=true}){Icon(Icons.Default.HelpOutline,"Виды целей")}
                }
                Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    FilterChip(selected=kind=="quantity",onClick={kind="quantity"},enabled=goal==null||kind=="quantity",label={Text("Количественная")})
                    FilterChip(selected=kind=="stages",onClick={kind="stages"},enabled=goal==null||kind=="stages",label={Text("Этапная")})
                }
                if(kind=="quantity"){
                    OutlinedTextField(action,{action=it.take(100)},label={Text("Действие")},modifier=Modifier.fillMaxWidth())
                    OutlinedTextField(target,{target=it.filter(Char::isDigit).take(10)},label={Text("Количество")},
                        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),modifier=Modifier.fillMaxWidth())
                }
                if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
                Button(enabled=valid&&!busy,onClick={
                    val deadline=due?:return@Button
                    onSave(buildJsonObject{
                        put("title",title.trim());put("icon",icon);put("description",if(description.isBlank())JsonNull else JsonPrimitive(description))
                        put("sphereId",sphereId?.let(::JsonPrimitive)?:JsonNull)
                        put("dueDate",deadline.atZone(zone).toInstant().toString());put("kind",kind)
                        put("actionLabel",if(kind=="quantity")JsonPrimitive(action.trim()) else JsonNull)
                        put("target",if(kind=="quantity"&&quantity!=null)JsonPrimitive(quantity) else JsonNull)
                    })
                },modifier=Modifier.fillMaxWidth()){Text(if(busy)"Сохранение…" else "Сохранить")}
            }
        }
    }
    if(rich)NativeRichDescriptionDialog("Описание цели",description,dark,"goal-"+(goal?.id?:"new"),{description=it},{rich=false})
    if(help)AlertDialog(onDismissRequest={help=false},title={Text("Виды целей")},
        text={Text("Количественная: задайте действие и нужное количество, затем прибавляйте выполненное. Этапная: объедините задачи из сектора цели; прогресс рассчитывается по выполненным задачам.")},
        confirmButton={TextButton(onClick={help=false}){Text("Понятно")}})
}
