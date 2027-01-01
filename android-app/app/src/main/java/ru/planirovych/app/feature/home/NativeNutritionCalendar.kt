package ru.planirovych.app.feature.home

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.draw.alpha
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonObject
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
internal fun NuRing(value:Double?,goal:Double?,color:Color,colors:EcoColors,compact:Boolean=false,large:Boolean=false){
    val progress=nuProgress(value,goal)
    Box(Modifier.size(if(compact)13.dp else if(large)94.dp else 66.dp),contentAlignment=Alignment.Center){
        CircularProgressIndicator(progress={progress},modifier=Modifier.fillMaxSize(),color=color,
            strokeWidth=if(compact)1.8.dp else if(large)7.dp else 5.dp,trackColor=color.copy(alpha=.18f))
        if(nuComplete(value,goal))Icon(Icons.Default.Check,"Цель выполнена",Modifier.size(if(compact)9.dp else if(large)32.dp else 27.dp),tint=color)
        else if(!compact)Text(if(goal==null||goal<=0)"—" else ((progress*100).toInt()).toString()+"%",color=colors.text,fontWeight=FontWeight.Bold,fontSize=if(large)18.sp else 14.sp)
    }
}
@Composable
internal fun NuCalendarHeader(anchor:LocalDate,mode:String,today:LocalDate,colors:EcoColors,
    onAnchor:(LocalDate)->Unit,onMode:(String)->Unit,onAdd:(LocalDate,String?,Boolean)->Unit){
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
        fun move(n:Long)=when(mode){"month"->anchor.plusMonths(n);"week"->anchor.plusWeeks(n);else->anchor.plusDays(n)}
        IconButton(onClick={onAnchor(move(-1))}){Icon(Icons.Default.ChevronLeft,"Назад",tint=colors.muted)}
        Text(if(mode=="month")anchor.format(DateTimeFormatter.ofPattern("LLLL yyyy",Locale.forLanguageTag("ru-RU"))) else if(mode=="week")nuDayLabel(nuRange(anchor,mode).first())+" – "+nuDayLabel(nuRange(anchor,mode).last()) else nuDayLabel(anchor),
            modifier=Modifier.weight(1f),fontWeight=FontWeight.Bold,color=colors.text,fontSize=15.sp)
        IconButton(onClick={onAnchor(move(1))}){Icon(Icons.Default.ChevronRight,"Вперёд",tint=colors.muted)}
        NuAddMenu(anchor,null,today,colors,onAdd)
    }
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp),verticalAlignment=Alignment.CenterVertically){
        Row(Modifier.weight(1f).clip(RoundedCornerShape(11.dp)).background(colors.panel2).border(1.dp,colors.outline,RoundedCornerShape(11.dp)).padding(3.dp)){
            listOf("month" to "Месяц","week" to "Неделя","day" to "День").forEach{(key,title)->
                Box(Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(if(mode==key)colors.panel else Color.Transparent)
                    .clickable{onMode(key)}.padding(vertical=8.dp),contentAlignment=Alignment.Center){
                    Text(title,color=if(mode==key)colors.gold else colors.muted,fontSize=12.sp,fontWeight=FontWeight.SemiBold)
                }
            }
        }
        TextButton(onClick={onAnchor(today)}){Text("Сегодня",fontSize=11.sp,color=colors.gold)}
    }
}
@Composable
private fun NuAddMenu(day:LocalDate,time:String?,today:LocalDate,colors:EcoColors,onAdd:(LocalDate,String?,Boolean)->Unit){
    var expanded by remember(day,time){mutableStateOf(false)}
    Box{
        IconButton(onClick={expanded=true},modifier=Modifier.size(32.dp)){Icon(Icons.Default.Add,"Добавить или запланировать еду",tint=colors.gold)}
        DropdownMenu(expanded=expanded,onDismissRequest={expanded=false}){
            DropdownMenuItem(text={Text("Добавить еду")},onClick={expanded=false;onAdd(day,time,false)})
            DropdownMenuItem(text={Text("Запланировать еду")},enabled=!day.isBefore(today),onClick={expanded=false;onAdd(day,time,true)})
        }
    }
}
@Composable
internal fun NuCalendarGrid(anchor:LocalDate,mode:String,today:LocalDate,data:JsonObject,colors:EcoColors,dark:Boolean,
    onDay:(LocalDate)->Unit,onOpen:(JsonObject)->Unit,onAdd:(LocalDate,String?,Boolean)->Unit,
    zone:ZoneId=ZoneId.systemDefault(),canMove:Boolean=true,onMove:(JsonObject,LocalDate,String?)->Unit={_,_,_->}){
    var now by remember(zone){mutableStateOf(LocalDateTime.now(zone))}
    LaunchedEffect(zone){while(true){now=LocalDateTime.now(zone);delay(15_000)}}
    val targets=remember(anchor,mode){mutableStateMapOf<String,Rect>()}
    var dragId by remember(anchor,mode){mutableStateOf<String?>(null)}
    var dragPoint by remember(anchor,mode){mutableStateOf(Offset.Zero)}
    val latestMove by rememberUpdatedState(onMove)
    val latestCanMove by rememberUpdatedState(canMove)
    fun targetAt(point:Offset):String?=targets.entries.firstOrNull{(_,rect)->
        if(mode=="week")rect.width>0f&&point.x>=rect.left&&point.x<rect.right&&point.y>=rect.top&&point.y<=rect.bottom else rect.contains(point)
    }?.key
    fun finish(record:JsonObject,point:Offset){
        val target=targetAt(point);dragId=null
        if(!latestCanMove||target==null)return
        val oldDay=record.ecoText("day")
        val oldTime=record.ecoText("mealTime").ifBlank{null}
        if(mode=="week"){
            if(target!=oldDay)latestMove(record,LocalDate.parse(target),oldTime)
        }else if(mode=="day"){
            val bounds=targets[target]?:return
            val fraction=((point.y-bounds.top)/bounds.height.coerceAtLeast(1f)).coerceIn(0f,.999f)
            val minute=(fraction*4).toInt()*15
            val time=target.padStart(2,'0')+":"+minute.toString().padStart(2,'0')
            if(time!=oldTime)latestMove(record,anchor,time)
        }
    }
    @Composable fun DragChip(record:JsonObject){
        val id=record.ecoText("id")
        key(id){
            var coordinates by remember{mutableStateOf<LayoutCoordinates?>(null)}
            val currentFinish by rememberUpdatedState<(JsonObject,Offset)->Unit>(::finish)
            val currentRecord by rememberUpdatedState(record)
            val gesture=if(canMove)Modifier.onGloballyPositioned{coordinates=it}.pointerInput(id,anchor,mode){
                var point=Offset.Zero
                detectDragGesturesAfterLongPress(
                    onDragStart={local->
                        point=coordinates?.takeIf{it.isAttached}?.localToRoot(local)?:Offset.Zero
                        dragPoint=point;dragId=id
                    },
                    onDrag={change,amount->change.consume();point+=amount;dragPoint=point},
                    onDragCancel={dragId=null},
                    onDragEnd={currentFinish(currentRecord,point)}
                )
            } else Modifier
            NuCalendarChip(record,colors,now,gesture.alpha(if(dragId==id).45f else 1f)){if(dragId==null)onOpen(record)}
        }
    }
    val days=nuRange(anchor,mode)
    val entries=remember(data){data.ecoItems("entries").groupBy{it.ecoText("day")}}
    val totals=data.ecoObject("totals");val goals=data.ecoObject("goals")
    @Composable fun Rings(day:LocalDate){
        val total=totals.ecoObject(day.toString())
        Row(horizontalArrangement=Arrangement.spacedBy(2.dp)){
            NuRing(total.nuNumber("calories"),goals.nuNumber("calories"),colors.gold,colors,true)
            NuRing(total.nuNumber("waterMl"),goals.nuNumber("waterMl"),nutritionBlue(dark),colors,true)
        }
    }
    if(mode=="month"){
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)){
            Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                listOf("Пн","Вт","Ср","Чт","Пт","Сб","Вс").forEach{label->Box(Modifier.weight(1f),contentAlignment=Alignment.Center){Text(label,fontSize=10.sp,color=colors.muted,fontWeight=FontWeight.Bold)}}
            }
            repeat(6){row->
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(3.dp)){
                    repeat(7){col->
                        val d=days[row*7+col];val records=entries[d.toString()].orEmpty()
                        val shape=RoundedCornerShape(12.dp)
                        Column(Modifier.weight(1f).height(116.dp).clip(shape).background(colors.panel)
                            .border(1.dp,if(d==today)colors.gold else colors.outline,shape).clickable{onDay(d)}.padding(3.dp),
                            horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(3.dp)){
                            Box(Modifier.size(20.dp).clip(CircleShape).background(if(d==today)colors.gold.copy(alpha=.18f) else Color.Transparent),contentAlignment=Alignment.Center){
                                Text(d.dayOfMonth.toString(),fontSize=11.sp,fontWeight=FontWeight.Bold,color=if(d.month!=anchor.month)colors.muted else colors.text)
                            }
                            Rings(d)
                            records.take(3).forEach{record->
                                Box(Modifier.fillMaxWidth().height(17.dp).clip(RoundedCornerShape(4.dp))
                                    .background(nuCalendarRecordBrush(record,colors,now))
                                    .border(.7.dp,nuCalendarRecordBorder(record,colors,now),RoundedCornerShape(4.dp)).padding(horizontal=2.dp),contentAlignment=Alignment.CenterStart){
                                    Text(record.ecoText("name"),maxLines=1,overflow=TextOverflow.Ellipsis,fontSize=8.sp,lineHeight=10.sp,color=if(nuCalendarPast(record,now))colors.muted else colors.text,fontWeight=if(nuPlanned(record)||nuCalendarPast(record,now))FontWeight.Normal else FontWeight.Medium)
                                }
                            }
                            if(records.size>3)Text("Ещё "+(records.size-3),fontSize=8.sp,color=colors.muted,maxLines=1)
                        }
                    }
                }
            }
        }
    }else if(mode=="week"){
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(7.dp)){
            days.forEach{d->
                Column(Modifier.width(124.dp).onGloballyPositioned{targets[d.toString()]=it.boundsInRoot()}.clip(RoundedCornerShape(13.dp)).background(colors.panel)
                    .border(1.dp,if(dragId!=null&&targetAt(dragPoint)==d.toString())colors.gold else if(d==today)colors.gold else colors.outline,RoundedCornerShape(13.dp)).padding(6.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
                    Row(verticalAlignment=Alignment.CenterVertically){
                        Text(nuDayLabel(d),fontSize=11.sp,fontWeight=FontWeight.Bold,color=colors.text,modifier=Modifier.weight(1f).clickable{onDay(d)})
                        NuAddMenu(d,null,today,colors,onAdd)
                    }
                    Rings(d)
                    entries[d.toString()].orEmpty().forEach{record->DragChip(record)}
                    if(entries[d.toString()].isNullOrEmpty())Text("Нет записей",fontSize=10.sp,color=colors.muted)
                }
            }
        }
    }else{
        val d=anchor;val records=entries[d.toString()].orEmpty()
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Text(nuDayLabel(d),modifier=Modifier.weight(1f),color=colors.text,fontWeight=FontWeight.Bold);Rings(d);NuAddMenu(d,null,today,colors,onAdd)}
        val untimed=records.filter{it.ecoText("mealTime").isBlank()}
        if(untimed.isNotEmpty()){Text("Без времени",fontSize=11.sp,color=colors.muted);untimed.forEach{DragChip(it)}}
        // Same readable vertical time-axis pattern as Planner's native day.
        val hours=(0..23).filter{hour->hour in 6..22||records.any{it.ecoText("mealTime").take(2).toIntOrNull()==hour}}
        Column(verticalArrangement=Arrangement.spacedBy(3.dp)){
            hours.forEach{hour->
                val time=hour.toString().padStart(2,'0')+":00"
                Row(Modifier.fillMaxWidth().heightIn(min=37.dp).onGloballyPositioned{targets[hour.toString()]=it.boundsInRoot()}
                    .background(if(dragId!=null&&targetAt(dragPoint)==hour.toString())colors.gold.copy(alpha=.12f) else Color.Transparent,RoundedCornerShape(8.dp)),verticalAlignment=Alignment.Top,horizontalArrangement=Arrangement.spacedBy(7.dp)){
                    Text(time,Modifier.width(43.dp).padding(top=8.dp),fontSize=11.sp,color=colors.muted)
                    Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)){
                        HorizontalDivider(color=colors.outline)
                        records.filter{it.ecoText("mealTime").take(2).toIntOrNull()==hour}.forEach{record->DragChip(record)}
                    }
                    NuAddMenu(d,time,today,colors,onAdd)
                }
            }
        }
    }
}
// Opaque surfaces are deliberately brighter than the calendar in dark mode,
 // with a solid rose outline in light mode. Planned meals retain gray contours.
private fun nuCalendarRecordBrush(record:JsonObject,colors:EcoColors,now:LocalDateTime):Brush{
    val dark=colors.text.red>.5f
    return Brush.verticalGradient(when{
        nuCalendarPast(record,now)->if(dark)listOf(Color(0xFF353539),Color(0xFF2C2C30)) else listOf(Color(0xFFF0EFF1),Color(0xFFE6E4E7))
        nuPlanned(record)->if(dark)listOf(Color(0xFF414147),Color(0xFF37373D)) else listOf(Color(0xFFF6F4F7),Color(0xFFECE9EE))
        dark->listOf(Color(0xFF624052),Color(0xFF49303E))
        else->listOf(Color(0xFFFFF5F9),Color(0xFFFADBE8))
    })
}
private fun nuCalendarRecordBorder(record:JsonObject,colors:EcoColors,now:LocalDateTime):Color=
    if(nuCalendarPast(record,now))colors.outline else if(nuPlanned(record))colors.muted.copy(alpha=.75f) else colors.gold.copy(alpha=.60f)

@Composable
private fun NuCalendarChip(record:JsonObject,colors:EcoColors,now:LocalDateTime,modifier:Modifier=Modifier,onOpen:()->Unit){
    val muted=nuPlanned(record)||nuCalendarPast(record,now)
    Row(modifier.fillMaxWidth().heightIn(min=34.dp).clip(RoundedCornerShape(9.dp))
        .background(nuCalendarRecordBrush(record,colors,now))
        .border(1.dp,nuCalendarRecordBorder(record,colors,now),RoundedCornerShape(9.dp))
        .clickable(onClick=onOpen).padding(horizontal=7.dp,vertical=5.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){
        Box(Modifier.width(3.dp).height(25.dp).clip(RoundedCornerShape(3.dp)).background(if(muted)colors.muted else colors.gold))
        Column(Modifier.weight(1f)){
            Text(record.ecoText("mealTime").ifBlank{"Без времени"}+if(nuPlanned(record))" · план" else "",fontSize=10.sp,color=if(muted)colors.muted else colors.gold)
            Text(record.ecoText("name"),fontSize=12.sp,color=if(nuCalendarPast(record,now))colors.muted else colors.text,maxLines=1,overflow=TextOverflow.Ellipsis,fontWeight=FontWeight.SemiBold)
        }
    }
}
