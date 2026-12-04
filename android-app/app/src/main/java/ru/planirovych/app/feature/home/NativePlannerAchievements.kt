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
    IconButton(onClick=onClick,enabled=enabled,modifier=Modifier.size(40.dp)){
        Box(Modifier.size(34.dp).background(green.copy(alpha=.13f),CircleShape),contentAlignment=Alignment.Center){
            Icon(Icons.Default.Check,"Сохранить",tint=if(enabled)green else green.copy(alpha=.4f),modifier=Modifier.size(23.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativePlannerAchievements(userId:String?,tasks:List<Task>,habits:List<Habit>,colors:WorkspaceColors,dark:Boolean,active:Boolean,refreshing:Boolean){
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    var progress by remember(userId){mutableStateOf<PlannerAchievementProgress?>(null)}
    var failed by remember(userId){mutableStateOf(false)}
    var expanded by remember(userId){mutableStateOf(false)}
    var retry by remember(userId){mutableIntStateOf(0)}
    LaunchedEffect(userId,tasks,habits,active,refreshing,retry){
        if(userId==null || !active || refreshing)return@LaunchedEffect
        while(true){
            try{progress=api.plannerAchievements();failed=false}
            catch(e:CancellationException){throw e}
            catch(e:Exception){failed=true}
            delay(30000)
        }
    }
    val levelTitle=if(progress?.finished==true) "Все достижения выполнены" else "Уровень ${progress?.level ?: 1}"
    Surface(Modifier.fillMaxWidth().clickable{expanded=true},shape=RoundedCornerShape(20.dp),color=colors.card,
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
            if(failed)Text("Не удалось обновить прогресс",color=colors.secondaryText,fontSize=12.sp)
        }
    }
    if(expanded)ModalBottomSheet(onDismissRequest={expanded=false},
        sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),containerColor=colors.panel){
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=20.dp).padding(bottom=32.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
            Text("Достижения · $levelTitle",fontSize=22.sp,fontWeight=FontWeight.Bold,color=colors.text)
            AchievementBars(progress,colors)
            Text(if(progress?.finished==true) "Вы прошли все десять уровней." else "Учитываются новые выполнения после открытия уровня. Непрерывная серия привычки переносится между уровнями.",color=colors.secondaryText,fontSize=13.sp)
            Text("За каждое достижение начисляется рейтинг один раз. После трёх достижений автоматически открывается следующий уровень.",color=colors.text,fontSize=14.sp)
            if(failed)TextButton(onClick={retry++}){Text("Повторить")}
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
