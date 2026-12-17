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
import ru.planirovych.app.data.model.Task
import ru.planirovych.app.data.model.Habit

@Serializable
data class PlannerAchievementItem(val key:String="",val title:String="",val target:Int=1,val value:Int=0)
@Serializable
data class PlannerAchievementProgress(val level:Int=1,val tasks:Int=0,val subtasks:Int=0,val habitStreak:Int=0,val items:List<PlannerAchievementItem> = emptyList(),val finished:Boolean=false)

@Composable
internal fun NativeSaveCheck(onClick:()->Unit,dark:Boolean,enabled:Boolean=true){
    val green=if(dark)Color(0xFF69DEA1) else Color(0xFF16834E)
    IconButton(onClick=onClick,enabled=enabled,modifier=Modifier.size(34.dp)){
        Box(Modifier.size(34.dp).background(green.copy(alpha=.13f),CircleShape),contentAlignment=Alignment.Center){
            Icon(Icons.Default.Check,"Сохранить",tint=if(enabled)green else green.copy(alpha=.4f),modifier=Modifier.size(23.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativePlannerAchievements(model:PlannerMilestones,colors:WorkspaceColors){
    val progress=model.progress
    val failed=model.failed
    var expanded by remember(model){mutableStateOf(false)}
    val levelTitle=if(progress?.finished==true) "Все достижения выполнены" else "Уровень ${progress?.level ?: 1}"
    Surface(Modifier.fillMaxWidth().clickable{expanded=true},shadowElevation=4.dp,shape=RoundedCornerShape(20.dp),color=colors.card,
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
            AchievementBars(progress,colors)
            StrikeRow(model.strike,colors)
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
@Serializable data class StrikeStatus(val userId:String,val today:String,val qualified:Boolean,val streak:Int,val days:List<StrikeDay>)
@Serializable data class Reward(val id:String,val scope:String,val bonus:Int)
@Serializable data class HabitReward(val id:String,val title:String)
@Serializable data class PlannerRewards(val userId:String,val rewards:List<Reward>,val habitCompletions:List<HabitReward> = emptyList())
@Serializable data class GoalStep(val status:String)
@Serializable data class GoalSnapshot(val id:String,val title:String,val kind:String,val count:Int=0,val target:Int?=null,val tasks:List<GoalStep> = emptyList()){
    fun finished()=if(kind=="quantity")count>=(target?:Int.MAX_VALUE) else tasks.isNotEmpty() && tasks.all{it.status=="DONE"}
}

internal class PlannerMilestones {
    var progress by mutableStateOf<PlannerAchievementProgress?>(null)
    var strike by mutableStateOf<StrikeStatus?>(null)
    var failed by mutableStateOf(false)
    var retry by mutableIntStateOf(0)
    var goals:Set<String>?=null
    var score:Double?=null
    val queue=mutableStateListOf<PlannerNotice>()
}
internal data class PlannerNotice(val title:String,val detail:String,val symbol:String,val manual:Boolean=false)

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
            Box(Modifier.size(30.dp).background(if(day.qualified)colors.purple else colors.muted,CircleShape),
                contentAlignment=Alignment.Center){
                Text(label,fontSize=11.sp,color=if(day.qualified)Color.White else colors.secondaryText)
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
    LaunchedEffect(user.efficiencyScore,model){
        val old=model.score
        model.score=user.efficiencyScore
        if(old!=null)listOf(30,50,100).filter{old<it && user.efficiencyScore>=it}.forEach{
            enqueue("rating-$it",PlannerNotice("Новый рубеж","Рейтинг достиг $it%","⭐"))
        }
    }
    LaunchedEffect(model,state.tasks,state.habits,model.retry){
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
                    if(next.level>previous.level || next.finished && !previous.finished)
                        enqueue("level-${previous.level}",PlannerNotice("Уровень ${previous.level} пройден!",
                            if(next.finished)"Все достижения выполнены" else "Открыт уровень ${next.level}","🏆",true))
                    if(previous.level==next.level)next.items.forEach{item->
                        if(item.value>=item.target && previous.items.any{it.key==item.key && it.value<it.target})
                            enqueue("achievement-${next.level}-${item.key}",PlannerNotice("Новое достижение",item.title,"🏅"))
                    }
                }
            }
            refresh{
                val status=api.plannerStrike()
                if(status.userId==user.id){
                    model.strike=status
                    if(status.qualified)enqueue("strike-"+status.today,PlannerNotice("Ударный режим","Дней подряд · ${status.streak}","🔥",true))
                }
            }
            refresh{
                val result=api.plannerRewards()
                if(result.userId==user.id){
                    result.habitCompletions.forEach{enqueue("habit-"+it.id,PlannerNotice("Привычка выполнена!",it.title,"✅"))}
                    result.rewards.forEach{enqueue("tasks-"+it.id,PlannerNotice(
                        if(it.scope=="daily")"План на сегодня выполнен!" else "Все задачи выполнены!",
                        "+${it.bonus} к рейтингу","🎁"))}
                }
            }
            refresh{
                val goals=api.plannerGoals().filter{it.finished()}
                val previous=model.goals
                if(previous!=null)goals.filter{it.id !in previous}.forEach{enqueue("goal-"+it.id,PlannerNotice("Цель достигнута!",it.title,"🎯"))}
                model.goals=goals.map{it.id}.toSet()
            }
            delay(30000)
        }
    }
    val notice=model.queue.firstOrNull()
    if(notice!=null && state.completionNotice==null && !state.taskBusy)key(notice){
        val animation=remember{androidx.compose.animation.core.Animatable(0f)}
        val dismiss:()->Unit={if(model.queue.firstOrNull()===notice)model.queue.removeAt(0)}
        LaunchedEffect(notice){
            animation.animateTo(1f,androidx.compose.animation.core.tween(750))
            if(!notice.manual){delay(2800);dismiss()}
        }
        androidx.compose.ui.window.Dialog(onDismissRequest=dismiss){
            Surface(shape=RoundedCornerShape(26.dp),color=if(dark)Color(0xFF252837) else Color.White,shadowElevation=12.dp){
                Column(Modifier.fillMaxWidth().padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally,
                    verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Box(Modifier.fillMaxWidth().height(110.dp),contentAlignment=Alignment.Center){
                        Canvas(Modifier.fillMaxSize()){
                            val t=animation.value
                            repeat(32){i->
                                val angle=i*Math.PI/16
                                val radius=size.minDimension*t*(.55f+i%3*.15f)
                                drawCircle(if(i%2==0)Color(0xFF9068EF) else Color(0xFFFFB545),4.dp.toPx()*(1-t),
                                    center+androidx.compose.ui.geometry.Offset(kotlin.math.cos(angle).toFloat()*radius,kotlin.math.sin(angle).toFloat()*radius))
                            }
                        }
                        Text(notice.symbol,fontSize=(27+28*animation.value).sp)
                    }
                    Text(notice.title,fontWeight=FontWeight.Bold,fontSize=20.sp,color=if(dark)Color.White else Color(0xFF19233A))
                    Text(notice.detail,maxLines=4,color=if(dark)Color(0xFFCBC5EF) else Color(0xFF534975))
                    TextButton(onClick=dismiss){Text("Закрыть")}
                }
            }
        }
    }
    return model
}
