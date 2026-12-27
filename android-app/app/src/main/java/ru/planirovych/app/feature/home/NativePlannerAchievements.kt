package ru.planirovych.app.feature.home

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.serialization.Serializable
import ru.planirovych.app.core.network.NetworkModule
import androidx.lifecycle.repeatOnLifecycle
import ru.planirovych.app.data.model.Habit
import java.time.LocalDate

@Serializable
data class PlannerAchievementItem(val key:String="",val title:String="",val target:Int=1,val value:Int=0)
@Serializable
data class PlannerAchievementProgress(val level:Int=1,val tasks:Int=0,val subtasks:Int=0,val habitStreak:Int=0,val items:List<PlannerAchievementItem> = emptyList(),val finished:Boolean=false,
    val levels:List<AchievementLevel> = emptyList(),val activatedAt:String="")
@Serializable data class AchievementLevel(val level:Int,val title:String,val items:List<PlannerAchievementItem>,
    val rewards:List<LevelReward> = emptyList(),val status:String="locked")
@Serializable data class LevelReward(val variant:String,val kind:String,val name:String)

@Composable
internal fun NativeSaveCheck(onClick:()->Unit,dark:Boolean,enabled:Boolean=true,trailingGap:Boolean=true){
    val green=if(dark)Color(0xFF69DEA1) else Color(0xFF16834E)
    IconButton(onClick=onClick,enabled=enabled,modifier=Modifier.size(34.dp)){
        Box(Modifier.size(34.dp).background(green.copy(alpha=.13f),CircleShape),contentAlignment=Alignment.Center){
            Icon(Icons.Default.Check,"Сохранить",tint=if(enabled)green else green.copy(alpha=.4f),modifier=Modifier.size(23.dp))
        }
    }
    if(trailingGap) Spacer(Modifier.width(14.dp))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativePlannerAchievements(model:PlannerMilestones,colors:WorkspaceColors){
    val progress=model.progress
    val failed=model.failed
    var expanded by remember(model){mutableStateOf(false)}
    val levelTitle=if(progress?.finished==true) "Все достижения выполнены" else "Уровень ${progress?.level ?: 1}"
    Surface(Modifier.fillMaxWidth().dashboardCardShadow(RoundedCornerShape(20.dp),light=colors.card==Color.White).tileTap{expanded=true},shape=RoundedCornerShape(20.dp),color=colors.card,
        border=BorderStroke(1.dp,colors.panelBorder)){
        Column(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(11.dp)){
            Row(verticalAlignment=Alignment.CenterVertically){
                Icon(Icons.Default.AutoAwesome,null,tint=colors.purple,modifier=Modifier.size(19.dp))
                Spacer(Modifier.width(7.dp))
                Text("Достижения",Modifier.weight(1f),color=colors.text,fontSize=16.sp,fontWeight=FontWeight.Bold)
                Text(levelTitle,color=colors.purple,fontSize=12.sp)
                Icon(Icons.Default.ChevronRight,null,tint=colors.purple)
            }
            AchievementBars(progress,colors)
            StrikeRow(model.strike,colors)
            if(failed)Text("Не удалось обновить прогресс",color=colors.secondaryText,fontSize=12.sp)
        }
    }
    if(expanded)ModalBottomSheet(onDismissRequest={expanded=false},
        sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),containerColor=colors.panel){
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=20.dp).padding(bottom=32.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
            Text("Достижения · $levelTitle",fontSize=22.sp,fontWeight=FontWeight.Bold,color=colors.text)
            StrikeRow(model.strike,colors)
            if(progress==null || progress.levels.isEmpty())AchievementBars(progress,colors)
            else {
                var openLevel by remember(progress.level){mutableIntStateOf(progress.level)}
                progress.levels.sortedBy{it.level}.forEach{level->
                    val open=openLevel==level.level
                    val status=when(level.status){
                        "completed"->"Пройден"
                        "active"->"Текущий уровень"
                        else->"Пока закрыт"
                    }
                    Surface(shape=RoundedCornerShape(18.dp),color=colors.card,shadowElevation=3.dp,
                        border=BorderStroke(1.dp,if(open)colors.purple else colors.panelBorder)){
                        Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
                            Row(Modifier.fillMaxWidth().tileTap{openLevel=if(open)0 else level.level},
                                verticalAlignment=Alignment.CenterVertically){
                                Column(Modifier.weight(1f)){
                                    Text("Уровень ${level.level} · $status",color=colors.secondaryText,fontSize=12.sp)
                                    Text(level.title,color=colors.text,fontWeight=FontWeight.Bold,fontSize=16.sp)
                                }
                                Icon(if(open)Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,
                                    if(open)"Свернуть" else "Показать условия и награды",tint=colors.purple)
                            }
                            if(open){
                                AchievementBars(progress.copy(items=level.items),colors)
                                if(level.rewards.isNotEmpty()){
                                    HorizontalDivider(color=colors.panelBorder)
                                    Text("Награды",color=colors.text,fontWeight=FontWeight.Bold)
                                    level.rewards.forEach{reward->
                                        val owner=if(reward.variant=="economic")"Экономыч" else "Планик"
                                        val kind=if(reward.kind=="skin")"Скин" else "Аксессуар"
                                        Text("${reward.name} · $kind · $owner",color=colors.secondaryText,fontSize=13.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Text(if(progress?.finished==true) "Вы прошли все десять уровней." else "Учитываются новые выполнения после открытия уровня. Непрерывная серия привычки переносится между уровнями.",color=colors.secondaryText,fontSize=13.sp)
            Text("За каждое достижение начисляется рейтинг один раз. После трёх достижений автоматически открывается следующий уровень.",color=colors.text,fontSize=14.sp)
            if(failed)TextButton(onClick={model.retry++}){Text("Повторить")}
        }
    }
}

@Composable
private fun AchievementBars(progress:PlannerAchievementProgress?,colors:WorkspaceColors){
    val rows=progress?.items?.takeIf{it.isNotEmpty()}?.map{Triple(it.title,it.value,it.target.coerceAtLeast(1))} ?: listOf(Triple("Выполнить 5 задач",progress?.tasks,5),Triple("Выполнить 10 подзадач",progress?.subtasks,10),
        Triple("Серия из 10 дней в любой привычке",progress?.habitStreak,10))
    rows.forEach{(label,value,target)->
        val count=value?.coerceIn(0,target)
        val accent=if(count==target)Color(0xFF35B977) else colors.purple
        Column(verticalArrangement=Arrangement.spacedBy(5.dp)){
            Row(verticalAlignment=Alignment.CenterVertically){
                Text(label,Modifier.weight(1f),fontSize=12.sp,color=colors.text)
                Text(if(count==null)"…" else "$count / $target",fontSize=12.sp,fontWeight=FontWeight.Bold,color=accent)
            }
            val fraction by androidx.compose.animation.core.animateFloatAsState((count?:0).toFloat()/target,label="achievement")
            Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(colors.panelBorder)){
                Box(Modifier.fillMaxWidth(fraction).fillMaxHeight().background(accent,CircleShape))
            }
        }
    }
}

@Serializable data class StrikeDay(val key:String,val qualified:Boolean)
@Serializable data class StrikeStatus(val userId:String,val today:String,val qualified:Boolean,val streak:Int,val days:List<StrikeDay>,val checkpoint:Int?=null,val daysUntil:Int?=null)
@Serializable data class Reward(val id:String,val scope:String,val bonus:Int)
@Serializable data class HabitReward(val id:String,val title:String)
@Serializable data class PlannerRewards(val userId:String,val rewards:List<Reward>,val habitCompletions:List<HabitReward> = emptyList())
@Serializable data class GoalStep(val status:String,val id:String="",val title:String="",val sphereId:String?=null,val dueDate:String?=null)
@Serializable data class GoalSnapshot(val id:String,val title:String,val kind:String,val count:Int=0,val target:Int?=null,val tasks:List<GoalStep> = emptyList(),val icon:String="target",val description:String?=null,val sphereId:String?=null,val dueDate:String="",val actionLabel:String?=null){
    fun finished()=if(kind=="quantity")count>=(target?:Int.MAX_VALUE) else tasks.isNotEmpty() && tasks.all{it.status=="DONE"}
}

internal class PlannerMilestones {
    var progress by mutableStateOf<PlannerAchievementProgress?>(null)
    var strike by mutableStateOf<StrikeStatus?>(null)
    var failed by mutableStateOf(false)
    var retry by mutableIntStateOf(0)
    var unfinishedGoals:Set<String>?=null
    var score:Double?=null
    var previousHabits:List<Habit>?=null
    val queue=mutableStateListOf<PlannerNotice>()
}
internal data class PlannerNotice(val title:String,val detail:String,val symbol:String,val manual:Boolean=false,
    val level:AchievementLevel?=null,val strike:StrikeStatus?=null,
    val before:Int=0,val after:Int=1,val total:Int=1)

// Compare accepted snapshots. Opening the app, editing a target or ticking
// yesterday in the calendar must not count as a completion today.
internal fun dailyHabitNotices(previous:List<Habit>?, current:List<Habit>, today:LocalDate):List<Pair<String,PlannerNotice>> {
    if(previous.isNullOrEmpty())return emptyList()
    val key=today.toString()
    fun Habit.amount()=stats.filter{it.dateKey==key}.sumOf{it.amount}
    fun Habit.done()=amount()>=targetCount.coerceAtLeast(1)
    val old=previous.associateBy{it.id}
    val crossed=current.filter { habit ->
        val before=old[habit.id] ?: return@filter false
        habitScheduledToday(before,today) && !habit.isArchived &&
            (habit.isAutoCompleted || habitScheduledToday(habit,today)) &&
            before.targetCount==habit.targetCount && !before.done() && habit.done() &&
            habit.stats.none{it.dateKey==key && it.autoCompleted}
    }
    if(crossed.isEmpty())return emptyList()
    val notices=crossed.map { habit ->
        "habit-day-$key-${habit.id}" to PlannerNotice("Привычка на сегодня выполнена!",habit.name,"✅",
            before=old.getValue(habit.id).amount(),after=habit.targetCount,total=habit.targetCount)
    }.toMutableList()
    // A final repetition can retire a habit in the same response.
    val planned=current.filter{habitScheduledToday(it,today) || it in crossed}
    if(planned.isNotEmpty() && planned.all{it.done()}){
        notices.add("habits-all-$key" to PlannerNotice("Все привычки на сегодня выполнены!",
            "Дневной план закрыт","🏆",before=planned.size-crossed.size,after=planned.size,total=planned.size))
    }
    return notices
}

@Composable
private fun StrikeRow(status:StrikeStatus?,colors:WorkspaceColors){
    Row(verticalAlignment=Alignment.CenterVertically){
        Text("Ударный режим",Modifier.weight(1f),fontWeight=FontWeight.Bold,color=colors.text)
        Text(status?.let{"🔥 ${it.streak} дн. подряд"}?:"—",color=colors.secondaryText,fontSize=12.sp)
    }
    if(status!=null)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){
        status.days.forEach{day->
            val label=remember(day.key){runCatching{java.time.LocalDate.parse(day.key).dayOfWeek
                .getDisplayName(java.time.format.TextStyle.SHORT,java.util.Locale("ru"))}.getOrDefault("·")}
            Box(Modifier.size(30.dp).background(if(day.qualified)Color(0xFF16834E) else colors.muted,CircleShape),
                contentAlignment=Alignment.Center){
                Text(if(day.key==status.today && day.qualified)"✓" else label,fontSize=11.sp,color=if(day.qualified)Color.White else colors.secondaryText)
            }
        }
    }
}

@Composable
internal fun rememberPlannerMilestones(state:HomeState,dark:Boolean):PlannerMilestones{
    val user=state.user
    val model=remember(user?.id){PlannerMilestones()}
    if(user==null)return model
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    val seen=remember(user.id){context.getSharedPreferences("planner-rewards-"+user.id,0)}
    fun enqueue(key:String,notice:PlannerNotice){
        if(!seen.contains(key)){
            seen.edit().putBoolean(key,true).apply()
            model.queue.add(notice)
        }
    }
    LaunchedEffect(model,state.habits,state.loading){
        if(!state.loading){
            dailyHabitNotices(model.previousHabits,state.habits,LocalDate.now()).forEach{(key,notice)->enqueue(key,notice)}
            model.previousHabits=state.habits
        }
    }
    LaunchedEffect(user.efficiencyScore,model){
        val old=model.score
        model.score=user.efficiencyScore
        if(old!=null)listOf(30,50,100).filter{old<it && user.efficiencyScore>=it}.forEach{
            enqueue("rating-$it",PlannerNotice("Новый рубеж","Рейтинг достиг $it%","⭐"))
        }
    }
    val lifecycle=androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(model,state.tasks,state.habits,model.retry,lifecycle){
        lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED){
        suspend fun refresh(action:suspend ()->Unit){
            try{action()}catch(e:CancellationException){throw e}catch(_:Exception){ /* retry on next poll */ }
        }
        while(true){
            refresh{
                val previous=model.progress
                val next=try{api.plannerAchievements()}catch(e:Exception){model.failed=true;throw e}
                model.progress=next
                model.failed=false
                if(previous!=null){
                    if(next.level>previous.level || next.finished && !previous.finished){
                        val level=next.levels.find{it.level==previous.level}
                        enqueue("level-${previous.level}",PlannerNotice("Уровень ${previous.level} пройден!",
                            level?.title?:"Все испытания пройдены","🏆",manual=true,level=level))
                    }else if(previous.level==next.level && previous.activatedAt==next.activatedAt){
                        next.items.forEach{item->
                            val old=previous.items.find{it.key==item.key && it.target==item.target}
                            if(old!=null && item.value>old.value && old.value<item.target){
                                val value=item.value.coerceAtMost(item.target)
                                enqueue("achievement-${next.level}-${item.key}-$value",
                                    PlannerNotice(if(value==item.target)"Новое достижение" else "Прогресс достижения",
                                        item.title,"🏅",before=old.value,after=value,total=item.target))
                            }
                        }
                    }
                }
            }
            refresh{
                val status=api.plannerStrike()
                if(status.userId==user.id){
                    model.strike=status
                    if(status.qualified)enqueue("strike-"+status.today,PlannerNotice("Ударный режим","Вы сегодня эффективны, так держать!","🔥",true,strike=status))
                }
            }
            refresh{
                val result=api.plannerRewards()
                if(result.userId==user.id){
                    result.habitCompletions.forEach{enqueue("habit-"+it.id,PlannerNotice("Привычка завершена!",it.title,"✅"))}
                    result.rewards.forEach{enqueue("tasks-"+it.id,PlannerNotice(
                        if(it.scope=="daily")"План на сегодня выполнен!" else "Все задачи выполнены!",
                        "+${it.bonus} к рейтингу","🎁"))}
                }
            }
            refresh{
                val allGoals=api.plannerGoals()
                val goals=allGoals.filter{it.finished()}
                val previous=model.unfinishedGoals
                if(previous!=null)goals.filter{it.id in previous}.forEach{enqueue("goal-"+it.id,PlannerNotice("Цель достигнута!",it.title,"🎯"))}
                model.unfinishedGoals=allGoals.filterNot{it.finished()}.map{it.id}.toSet()
            }
            delay(30000)
        }
        }
    }
    val notice=model.queue.firstOrNull()
    if(notice!=null && state.completionNotice==null && !state.taskBusy)key(notice){
        val animation=remember{androidx.compose.animation.core.Animatable(0f)}
        val fill=remember{androidx.compose.animation.core.Animatable(0f)}
        val ink=if(dark)Color.White else Color(0xFF19233A)
        val rows=notice.level?.items.orEmpty()
        val dismiss:()->Unit={if(model.queue.firstOrNull()===notice)model.queue.removeAt(0)}
        LaunchedEffect(notice){
            fill.animateTo(1f,androidx.compose.animation.core.tween(540*rows.size.coerceAtLeast(1)))
            animation.animateTo(1f,androidx.compose.animation.core.tween(750))
            if(!notice.manual){delay(2800);dismiss()}
        }
        androidx.compose.ui.window.Dialog(onDismissRequest={if(!notice.manual)dismiss()}){
            Surface(shape=RoundedCornerShape(26.dp),color=if(dark)Color(0xFF252837) else Color.White,shadowElevation=12.dp){
                Box(Modifier.fillMaxWidth()){
                Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=20.dp,vertical=16.dp),horizontalAlignment=Alignment.CenterHorizontally,
                    verticalArrangement=Arrangement.spacedBy(10.dp)){
                    Box(Modifier.fillMaxWidth().height(84.dp),contentAlignment=Alignment.Center){
                        Canvas(Modifier.fillMaxSize()){
                            val t=animation.value
                            if(t<=0f)return@Canvas
                            repeat(if(notice.strike?.checkpoint!=null)56 else 32){i->
                                val angle=i*Math.PI/16
                                val radius=size.minDimension*t*(.55f+i%3*.15f)
                                drawCircle(if(i%2==0)Color(0xFF9068EF) else Color(0xFFFFB545),4.dp.toPx()*(1-t),
                                    center+androidx.compose.ui.geometry.Offset(kotlin.math.cos(angle).toFloat()*radius,kotlin.math.sin(angle).toFloat()*radius))
                            }
                        }
                        Text(notice.symbol,fontSize=(27+28*animation.value).sp)
                    }
                    Text(notice.title,fontWeight=FontWeight.Bold,fontSize=19.sp,color=ink,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                    Text(notice.detail,maxLines=4,fontSize=14.sp,textAlign=androidx.compose.ui.text.style.TextAlign.Center,color=if(dark)Color(0xFFCBC5EF) else Color(0xFF534975))
                    if(notice.strike!=null){
                        StrikeRow(notice.strike,workspaceColors(dark))
                        val days=notice.strike.daysUntil
                        if(notice.strike.checkpoint!=null)Text("Новый рекорд серии · ${notice.strike.checkpoint} дн.",color=ink)
                        else if(days!=null)Text("До следующего рубежа · $days дн.",color=ink)
                    }else if(rows.isNotEmpty()){
                        rows.forEachIndexed{index,item->
                            val fraction=(fill.value*rows.size-index).coerceIn(0f,1f)
                            Text(item.title,color=ink,fontSize=13.sp)
                            NoticeProgress(fraction)
                        }
                        androidx.compose.animation.AnimatedVisibility(visible=fill.value>=1f){
                            Column{
                                notice.level?.rewards.orEmpty().forEach{reward->
                                    val owner=if(reward.variant=="economic")"Экономыч" else "Планик"
                                    val kind=if(reward.kind=="skin")"образ" else "аксессуар"
                                    Text("$owner · $kind · ${reward.name}",color=ink,fontSize=14.sp)
                                }
                            }
                        }
                    }else{
                        val value=notice.before+(notice.after-notice.before)*fill.value
                        NoticeProgress(value/notice.total.coerceAtLeast(1))
                        if(notice.total>1)Text("${value.toInt()} / ${notice.total}",color=ink)
                    }
                }
                IconButton(onClick=dismiss,modifier=Modifier.align(Alignment.TopEnd).padding(5.dp).size(34.dp)){
                    Icon(Icons.Default.Close,"Закрыть",tint=ink,modifier=Modifier.size(20.dp))
                }
                }
            }
        }
    }
    return model
}

@Composable
private fun NoticeProgress(value:Float){
    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
        Box(Modifier.weight(1f).height(7.dp).background(Color(0x337A62E5),CircleShape)){
            Box(Modifier.fillMaxWidth(value.coerceIn(0f,1f)).fillMaxHeight().background(
                if(value>=1f)Color(0xFF32AD75) else Color(0xFF8962E7),CircleShape))
        }
        if(value>=1f)Icon(Icons.Default.Check,"Выполнено",tint=Color(0xFF32AD75))
        else Spacer(Modifier.size(24.dp))
    }
}
