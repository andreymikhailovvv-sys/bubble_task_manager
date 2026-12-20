package ru.planirovych.app.feature.home

import android.app.TimePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.serialization.json.*
import java.time.ZoneId
import java.time.LocalDate
import java.time.Month
import java.util.Locale

/**
 * Manual recurrence uses exactly the same FREQ/slots/Timezone JSON as desktop.
 * Shared by creation and existing-task settings; neither requires an AI call.
 */
@Composable
internal fun NativeTaskRecurrenceEditor(
    rule:JsonObject?,
    summary:String?,
    prompt:String,
    onPrompt:(String)->Unit,
    onManual:(JsonObject,String)->Unit,
    onParse:()->Unit,
    parsing:Boolean,
    error:String?=null,
    isEvent:Boolean=false,
    dark:Boolean,
    manualOnly:Boolean=false,
    accent:Color?=null,
    timeZone:String?=null
) {
    val ctx=LocalContext.current
    val savedSlots=remember(rule){(rule?.get("slots") as? JsonArray)
        ?.mapNotNull{it as? JsonObject}.orEmpty()}
    val savedPeriod=remember(rule){
        (rule?.get("rrule") as? JsonPrimitive)?.contentOrNull
            ?.substringAfter("FREQ=")?.substringBefore(';')
            ?.takeIf{it in listOf("DAILY","WEEKLY","MONTHLY","YEARLY")}
            ?:"DAILY"
    }
    var mode by remember{mutableStateOf(if(manualOnly||savedSlots.isNotEmpty())"manual"
        else if(rule!=null)"ai" else "manual")}
    var period by remember{mutableStateOf(savedPeriod)}
    val times=remember{mutableStateListOf<String>().also{list->
        list.addAll(if(savedPeriod=="DAILY")savedSlots.mapNotNull{
            (it["time"] as? JsonPrimitive)?.contentOrNull
        }.ifEmpty{listOf("09:00")} else listOf(
            (savedSlots.firstOrNull()?.get("time") as? JsonPrimitive)
                ?.contentOrNull ?: "09:00"))
    }}
    val days=remember{mutableStateListOf<Int>().also{list->
        list.addAll(savedSlots.mapNotNull{
            val field=if(savedPeriod=="WEEKLY")"weekday" else "monthDay"
            (it[field] as? JsonPrimitive)?.intOrNull
        }.ifEmpty{listOf(1)})
    }}
    val annualSlots=remember {
        val zone=runCatching{ZoneId.of(timeZone.orEmpty())}.getOrDefault(ZoneId.systemDefault())
        val today=LocalDate.now(zone)
        mutableStateListOf<NativeAnnualSlot>().apply {
            addAll(loadNativeAnnualSlots(rule).ifEmpty{listOf(NativeAnnualSlot(today.monthValue,today.dayOfMonth,"09:00"))})
        }
    }
    // Opening an existing rule must not rewrite its slots, timezone, deadline or summary.
    var edited by remember{mutableStateOf(rule==null)}
    var annualError by remember{mutableStateOf<String?>(null)}
    fun updateAnnual(index:Int,slot:NativeAnnualSlot){
        if(index !in annualSlots.indices || annualSlots[index]==slot)return
        if(annualSlots.withIndex().any{it.index!=index&&it.value==slot}){
            annualError="Повторение с этой датой и временем уже есть"
            return
        }
        annualError=null
        edited=true
        annualSlots[index]=slot
    }
    val activeOnManual by rememberUpdatedState(onManual)
    val slate=accent ?: if(dark)Color(0xFF466875)else Color(0xFFDDEAF0)
    val selectedText=if(accent!=null)Color(0xFF291400) else if(dark)Color.White else Color(0xFF234B59)
    val muted=if(dark)Color(0xFFAEC3CC)else Color(0xFF617584)
    val outline=if(dark)Color(0xFF516674)else Color(0xFFD2DEE5)
    val currentTimes=times.toList()
    val currentDays=days.toList()
    val currentAnnualSlots=annualSlots.toList()
    LaunchedEffect(mode,period,currentTimes,currentDays,currentAnnualSlots,edited){
        if(mode!="manual" || !edited)return@LaunchedEffect
        val slots=if(period=="YEARLY")currentAnnualSlots.map{it.json()}
        else if(period=="DAILY")currentTimes.map{t->
            buildJsonObject{put("time",t)}
        }else currentDays.sorted().map{day->
            buildJsonObject{
                put("time",currentTimes.firstOrNull()?:"09:00")
                put(if(period=="WEEKLY")"weekday" else "monthDay",day)
            }
        }
        if(slots.isEmpty() || slots.any{
            val t=(it["time"] as? JsonPrimitive)?.contentOrNull.orEmpty()
            !Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$").matches(t)
        })return@LaunchedEffect
        val result=buildJsonObject{
            put("rrule","FREQ="+period)
            val existingZone=(rule?.get("timezone") as? JsonPrimitive)?.contentOrNull
            val existingAnnual=period=="YEARLY" && savedPeriod=="YEARLY"
            if(existingAnnual && !existingZone.isNullOrBlank())put("timezone",existingZone)
            else put("timezone",timeZone?.takeIf{it.isNotBlank()} ?: ZoneId.systemDefault().id)
            put("until",if(existingAnnual)rule?.get("until") ?: JsonNull else JsonNull)
            put("slots",JsonArray(slots))
        }
        val unit=when(period){"DAILY"->"день";"WEEKLY"->"неделю";"YEARLY"->"год";else->"месяц"}
        activeOnManual(result,slots.size.toString()+" раз в "+unit)
    }
    val selectedColors=ButtonDefaults.buttonColors(
        containerColor=slate,contentColor=selectedText)
    val quietColors=ButtonDefaults.outlinedButtonColors(contentColor=muted)
    Column(verticalArrangement=Arrangement.spacedBy(9.dp)){
        if(!manualOnly)Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
            listOf("manual" to "Вручную","ai" to "Через ИИ").forEach{(key,label)->
                OutlinedButton(onClick={
                    if(mode!=key){
                        if(key=="manual"){
                            val restored=loadNativeAnnualSlots(rule)
                            if(restored.isNotEmpty()){
                                period="YEARLY"
                                annualSlots.clear();annualSlots.addAll(restored)
                                edited=false
                            }else edited=true
                        }
                        mode=key
                    }
                },
                    modifier=Modifier.weight(1f),shape=RoundedCornerShape(10.dp),
                    border=BorderStroke(1.dp,outline),
                    colors=if(mode==key)selectedColors else quietColors,
                    contentPadding=PaddingValues(horizontal=8.dp,vertical=7.dp)){
                    Text(label,fontSize=12.sp)
                }
            }
        }
        if(mode=="manual"){
            Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){
                listOf("DAILY" to "В день","WEEKLY" to "В неделю",
                    "MONTHLY" to "В месяц","YEARLY" to "В год").forEach{(key,label)->
                    OutlinedButton(onClick={
                        if(period==key)return@OutlinedButton
                        period=key
                        edited=true
                        annualError=null
                        if(key=="WEEKLY" || key=="MONTHLY"){
                            val valid=days.filter{it in (if(key=="WEEKLY")1..7 else 1..31)}.distinct()
                            days.clear();days.addAll(valid.ifEmpty{listOf(1)})
                        }
                        if(key=="DAILY" && times.size>1) {
                            val first=times.first()
                            times.clear();times.add(first)
                        }
                    },modifier=Modifier.weight(1f),
                        shape=RoundedCornerShape(9.dp),
                        border=BorderStroke(1.dp,outline),
                        colors=if(period==key)selectedColors else quietColors,
                        contentPadding=PaddingValues(horizontal=2.dp,vertical=8.dp)){
                        Text(label,fontSize=11.sp)
                    }
                }
            }
            fun selectTime(index:Int){
                val current=times.getOrNull(index)?:"09:00"
                val parts=current.split(":").mapNotNull{it.toIntOrNull()}
                TimePickerDialog(ctx,{_,h,m->
                    if(index in times.indices){
                        edited=true
                        times[index]=String.format(Locale.ROOT,"%02d:%02d",h,m)
                    }
                },parts.getOrElse(0){9},parts.getOrElse(1){0},true).show()
            }
            if(period=="YEARLY"){
                val months=listOf("Январь","Февраль","Март","Апрель","Май","Июнь",
                    "Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь")
                annualSlots.forEachIndexed{index,slot->
                    Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
                        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                            Text("Дата "+(index+1),fontSize=12.sp,color=muted,modifier=Modifier.weight(1f))
                            if(annualSlots.size>1) TextButton(onClick={
                                edited=true;annualError=null;annualSlots.removeAt(index)
                            }){Text("×",fontSize=17.sp)}
                        }
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            AnnualChoice(months[slot.month-1],months,Modifier.weight(1f)){month->
                                updateAnnual(index,slot.inMonth(month+1))
                            }
                            AnnualChoice(slot.day.toString(),(1..Month.of(slot.month).maxLength()).map{it.toString()},
                                Modifier.width(72.dp)){day->updateAnnual(index,slot.copy(day=day+1))}
                            OutlinedButton(onClick={
                                val parts=slot.time.split(":").map{it.toInt()}
                                TimePickerDialog(ctx,{_,h,m->
                                    annualSlots.getOrNull(index)?.let{current->
                                        updateAnnual(index,current.copy(time=String.format(Locale.ROOT,"%02d:%02d",h,m)))
                                    }
                                },parts[0],parts[1],true).show()
                            },shape=RoundedCornerShape(9.dp),contentPadding=PaddingValues(horizontal=10.dp)){
                                Text(slot.time,fontSize=12.sp)
                            }
                        }
                    }
                }
                OutlinedButton(onClick={
                    nextNativeAnnualSlot(annualSlots)?.let{edited=true;annualError=null;annualSlots.add(it)}
                },enabled=annualSlots.size<31,shape=RoundedCornerShape(10.dp)){
                    Text("＋ Добавить дату",fontSize=12.sp)
                }
                if(annualSlots.any{it.month==2&&it.day==29})
                    Text("29 февраля — только в високосные годы",fontSize=11.sp,color=muted)
                annualError?.let{Text(it,color=MaterialTheme.colorScheme.error,fontSize=11.sp)}
            }else if(period=="DAILY"){
                times.forEachIndexed{index,time->
                    Row(Modifier.fillMaxWidth(),
                        horizontalArrangement=Arrangement.SpaceBetween){
                        Text("Время "+(index+1),fontSize=12.sp,color=muted,
                            modifier=Modifier.padding(top=10.dp))
                        Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            OutlinedButton(onClick={selectTime(index)},
                                shape=RoundedCornerShape(9.dp)){
                                Text(time,fontSize=12.sp)
                            }
                            if(times.size>1)TextButton(onClick={edited=true;times.removeAt(index)}){
                                Text("×",fontSize=17.sp)
                            }
                        }
                    }
                }
                OutlinedButton(onClick={
                    if(times.size<31){
                        val next=(0 until 24*60).map{i->
                            "%02d:%02d".format((i+540)/60%24,(i+540)%60)
                        }.firstOrNull{it !in times}
                        if(next!=null){edited=true;times.add(next)}
                    }
                },enabled=times.size<31,shape=RoundedCornerShape(10.dp)){
                    Text("＋ Добавить время",fontSize=12.sp)
                }
            }else{
                Row(Modifier.fillMaxWidth(),
                    horizontalArrangement=Arrangement.SpaceBetween){
                    Text("Время",fontSize=12.sp,color=muted,
                        modifier=Modifier.padding(top=11.dp))
                    OutlinedButton(onClick={selectTime(0)},
                        shape=RoundedCornerShape(9.dp)){
                        Text(times.firstOrNull()?:"09:00",fontSize=12.sp)
                    }
                }
                val choices=if(period=="WEEKLY")(1..7).toList()
                    else (1..31).toList()
                choices.chunked(7).forEach{week->
                    Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                        week.forEach{day->
                            val selected=day in days
                            OutlinedButton(onClick={
                                if(selected){if(days.size>1){edited=true;days.remove(day)}}
                                else {edited=true;days.add(day)}
                            },modifier=Modifier.weight(1f),
                                shape=RoundedCornerShape(8.dp),
                                border=BorderStroke(1.dp,outline),
                                colors=if(selected)selectedColors else quietColors,
                                contentPadding=PaddingValues(0.dp)){
                                Text(if(period=="WEEKLY")listOf(
                                    "Пн","Вт","Ср","Чт","Пт","Сб","Вс")[day-1]
                                    else day.toString(),fontSize=10.sp,maxLines=1)
                            }
                        }
                        repeat(7-week.size){Spacer(Modifier.weight(1f))}
                    }
                }
            }
            Text("Время указано для вашего часового пояса",
                color=muted,fontSize=11.sp)
        }else{
            OutlinedTextField(value=prompt,onValueChange=onPrompt,
                keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.Sentences),
                label={Text(if(isEvent)"Как повторяется событие"
                    else "Как повторяется задача")},
                placeholder={Text("Каждый вторник в 17:00")},
                modifier=Modifier.fillMaxWidth(),minLines=2,maxLines=3)
            OutlinedButton(onClick=onParse,enabled=prompt.isNotBlank()&&!parsing,
                shape=RoundedCornerShape(10.dp)){
                Text(if(parsing)"Обработка…" else "Применить расписание",fontSize=12.sp)
            }
        }
        summary?.takeIf{it.isNotBlank()}?.let{
            Text(it,fontSize=12.sp,color=muted,fontWeight=FontWeight.Medium)
        }
        error?.let{Text(it,color=MaterialTheme.colorScheme.error,fontSize=11.sp)}
    }
}

@Composable
private fun AnnualChoice(value:String,choices:List<String>,modifier:Modifier=Modifier,onSelect:(Int)->Unit){
    var open by remember{mutableStateOf(false)}
    Box(modifier){
        OutlinedButton(onClick={open=true},modifier=Modifier.fillMaxWidth(),
            shape=RoundedCornerShape(9.dp),contentPadding=PaddingValues(horizontal=6.dp)){
            Text(value,fontSize=12.sp,maxLines=1)
        }
        DropdownMenu(expanded=open,onDismissRequest={open=false},modifier=Modifier.heightIn(max=300.dp)){
            choices.forEachIndexed{index,label->
                DropdownMenuItem(text={Text(label)},onClick={open=false;onSelect(index)})
            }
        }
    }
}
