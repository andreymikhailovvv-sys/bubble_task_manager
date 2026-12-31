package ru.planirovych.app.feature.home

import kotlinx.coroutines.isActive
import android.app.DatePickerDialog
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarToday
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.PieChart
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonObject
import ru.planirovych.app.core.network.PlanirovychApi
import ru.planirovych.app.data.repository.EconomicOfflineCache
import java.math.BigInteger
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val reportColors = listOf(
    0xFFF1A94C,0xFF8887ED,0xFF66BDB1,0xFFEC8293,0xFF7EAEF1,0xFFC3A1D9,
    0xFFE0C064,0xFF94C17F,0xFFDC9670,0xFF7DB4C2,0xFFC5A1AE,0xFFA5A6ED
).map { Color(it) }

private fun reportDate(text:String): String = runCatching {
    LocalDate.parse(text.take(10)).format(DateTimeFormatter.ofPattern("dd.MM.yyyy",Locale.forLanguageTag("ru")))
}.getOrDefault(text.take(10))

@Composable
private fun ReportDatePicker(label:String,date:String,colors:EcoColors,onChange:(String)->Unit) {
    val context=LocalContext.current
    val selected=runCatching { LocalDate.parse(date) }.getOrDefault(LocalDate.now())
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
        .background(colors.field).border(1.dp,colors.outline,RoundedCornerShape(10.dp))
        .clickable {
            DatePickerDialog(context,{_,y,m,d->
                onChange("%04d-%02d-%02d".format(y,m+1,d))
            },selected.year,selected.monthValue-1,selected.dayOfMonth).show()
        }.padding(12.dp),verticalAlignment=Alignment.CenterVertically) {
        Icon(Icons.Default.CalendarToday,null,tint=colors.gold,modifier=Modifier.size(16.dp))
        Spacer(Modifier.width(8.dp))
        Text("$label: ${reportDate(date)}",fontSize=12.sp,color=colors.text)
    }
}

// Keep the report outside the recycled LazyColumn item. Retrofit proxies are
// not value keys: only a changed query or an explicit refresh should load data.
internal class EcoReportState(val preview:Boolean) {
    var period by mutableStateOf("month")
    var kind by mutableStateOf("expense")
    var offset by mutableIntStateOf(0)
    var start by mutableStateOf(LocalDate.now().withDayOfMonth(1).toString())
    var end by mutableStateOf(LocalDate.now().toString())
    var report by mutableStateOf<JsonObject?>(null)
    var busy by mutableStateOf(true)
    var error by mutableStateOf("")
    var loadedFromCache=false
    var loadedRevision=-1
    var completedRevision by mutableIntStateOf(-1)
    var loadedQuery:List<String>?=null
}

@Composable
internal fun EcoReportState.LoadReport(api:PlanirovychApi,revision:Int,cache:EconomicOfflineCache?=null,offline:Boolean=false) {
    val query=listOf(period,offset.toString(),if(period=="custom")start else "",if(period=="custom")end else "")
    LaunchedEffect(this,revision,query,offline) {
        if(loadedRevision==revision && loadedQuery==query && error.isEmpty() && !offline && !loadedFromCache){completedRevision=revision;return@LaunchedEffect}
        if(loadedQuery!=query){report=null;loadedQuery=null}
        busy=true
        error=""
        try {
            val fetch:suspend ()->JsonObject={api.economicReport(period,offset,
                start.takeIf{period=="custom"},end.takeIf{period=="custom"})}
            val result=if(cache!=null)cache.load(EconomicOfflineCache.key("report",*query.toTypedArray()),offline,fetch=fetch) else EconomicOfflineCache.Result(fetch(),false,System.currentTimeMillis())
            report=result.value
            loadedFromCache=result.cached
            loadedQuery=query
            loadedRevision=revision
        } catch(cancel:kotlinx.coroutines.CancellationException) { throw cancel }
        catch(cause:Exception) {
            error=cause.localizedMessage ?: "Не удалось загрузить отчёт"
        } finally { busy=false;if(kotlinx.coroutines.currentCoroutineContext().isActive)completedRevision=revision }
    }
}

@Composable
internal fun EcoReportState.EcoReportPanel(api:PlanirovychApi, colors:EcoColors, revision:Int, onOpenReport:(()->Unit)?=null,
    snapshot:JsonObject?=null,onEditOperation:((JsonObject)->Unit)?=null,onDeleteOperation:((JsonObject)->Unit)?=null,
    cache:EconomicOfflineCache?=null,offline:Boolean=false) {
    val selected=report.ecoObject(kind)
    val total=selected.ecoText("totalMinor").toBigIntegerOrNull() ?: BigInteger.ZERO
    val rows=selected.ecoItems("categories")
    val selection=rows.mapIndexed {index,item->
        Triple(item.ecoText("name"),
            item.ecoText("amountMinor").toBigIntegerOrNull() ?: BigInteger.ZERO,
            reportColors[index % reportColors.size])
    }
    val first=report.ecoText("start").take(10)
    val last=runCatching {LocalDate.parse(report.ecoText("end").take(10)).minusDays(1).toString()}.getOrDefault("")
    val range=if(first.isNotBlank() && last.isNotBlank())
        "${reportDate(first)} – ${reportDate(last)}" else "Текущий месяц"
    EcoPanel(colors,modifier=if(preview&&onOpenReport!=null)Modifier.clickable(onClick=onOpenReport) else Modifier) {
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
            horizontalArrangement=Arrangement.SpaceBetween) {
            Row(modifier=Modifier.weight(1f),verticalAlignment=Alignment.CenterVertically,
                horizontalArrangement=Arrangement.spacedBy(7.dp)) {
                Icon(Icons.Default.PieChart,null,tint=colors.gold,modifier=Modifier.size(19.dp))
                Text(if(preview)"Расходы по категориям" else "Финансовый отчёт",color=colors.text,fontWeight=FontWeight.SemiBold,fontSize=17.sp,lineHeight=20.sp)
            }
            if(preview && onOpenReport!=null) TextButton(onClick=onOpenReport,contentPadding=PaddingValues(horizontal=4.dp)) {
                Text("Отчёт",color=colors.goldSoft,fontSize=12.sp)
            }
        }
        if(!preview){
            Spacer(Modifier.height(4.dp))
            Text("Распределение по категориям и периодам",color=colors.muted,fontSize=12.sp)
            Spacer(Modifier.height(12.dp))
            EcoSelect("Период",period,listOf("week" to "Неделя","month" to "Месяц",
                "year" to "Год","all" to "Всё время","custom" to "Произвольный"),colors){
                period=it;offset=0
            }
            Spacer(Modifier.height(9.dp))
            if(period=="custom"){
                ReportDatePicker("С",start,colors){start=it}
                Spacer(Modifier.height(7.dp))
                ReportDatePicker("По",end,colors){end=it}
            } else if(period!="all"){
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                    horizontalArrangement=Arrangement.SpaceBetween) {
                    IconButton(onClick={offset--},enabled=offset > -120) {
                        Icon(Icons.Default.ChevronLeft,"Предыдущий период",tint=colors.goldSoft)
                    }
                    Text(range,fontSize=11.sp,color=colors.muted)
                    IconButton(onClick={offset++},enabled=offset < 0) {
                        Icon(Icons.Default.ChevronRight,"Следующий период",tint=colors.goldSoft)
                    }
                }
            }
            Row(horizontalArrangement=Arrangement.spacedBy(7.dp)) {
                listOf("expense" to "Расходы","income" to "Доходы").forEach { (value,label) ->
                    val active=kind==value
                    Text(label,Modifier.clip(RoundedCornerShape(10.dp))
                        .background(if(active)colors.gold.copy(alpha=.20f) else colors.field)
                        .border(1.dp,if(active)colors.gold else colors.outline,RoundedCornerShape(10.dp))
                        .clickable{kind=value}.padding(horizontal=11.dp,vertical=7.dp),
                        color=if(active)colors.goldSoft else colors.text,fontSize=13.sp)
                }
            }
        }
        if(error.isNotBlank() && !preview){
            Spacer(Modifier.height(9.dp))
            Text(error,color=Color(0xFFE99D75),fontSize=12.sp)
        }
        if(!preview && busy && report==null) {
            Spacer(Modifier.height(12.dp))
            LinearProgressIndicator(Modifier.fillMaxWidth(),color=colors.gold)
        }
        if(preview) {
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                horizontalArrangement=Arrangement.spacedBy(13.dp)) {
                EcoReportDonut(total,selection,colors,130.dp)
                Column(Modifier.weight(1f).heightIn(min=130.dp),verticalArrangement=Arrangement.spacedBy(3.dp,Alignment.CenterVertically)) {
                    if(selection.isEmpty()) {
                        Text(if(busy) "Загрузка…" else if(error.isNotBlank()) "Отчёт недоступен" else "Категорий пока нет",
                            color=colors.muted,fontSize=12.sp)
                    }
                    selection.take(4).forEach { (name,_,color) ->
                        Row(verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(7.dp)) {
                            Box(Modifier.size(9.dp).clip(RoundedCornerShape(9.dp))
                                .background(color))
                            Text(name,color=colors.muted,fontSize=12.sp,lineHeight=16.sp,
                                maxLines=1,overflow=TextOverflow.Ellipsis)
                        }
                    }
                    if(selection.size>4) Text("Ещё ${selection.size-4} · В отчёт",color=colors.goldSoft,fontSize=11.sp,lineHeight=14.sp,maxLines=2,overflow=TextOverflow.Ellipsis)
                }
            }
        } else {
            Spacer(Modifier.height(14.dp))
            Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center) {
                EcoReportDonut(total,selection,colors,210.dp)
            }
        Spacer(Modifier.height(10.dp))
        if(selection.isEmpty()) {
            Text(if(busy)"Загрузка…" else "За выбранный период операций нет",color=colors.muted,
                modifier=Modifier.fillMaxWidth(),fontSize=12.sp)
        }
        selection.forEach { (name,amount,color) ->
            val ratio=if(total==BigInteger.ZERO)0f else
                (amount.toDouble()/total.toDouble()).toFloat().coerceIn(0f,1f)
            key(kind,name,first,last,revision) {
                var open by remember { mutableStateOf(false) }
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                    .then(if(preview) Modifier else Modifier.clickable { open=!open }.padding(5.dp))) {
                    Row(Modifier.fillMaxWidth().padding(top=8.dp),verticalAlignment=Alignment.CenterVertically) {
                        if(!preview) Icon(if(open) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                            if(open) "Свернуть" else "Показать операции", tint=colors.muted)
                        Box(Modifier.size(9.dp).background(color, RoundedCornerShape(9.dp)))
                        Spacer(Modifier.width(8.dp))
                        Text(name,Modifier.weight(1f),color=colors.muted,fontSize=11.sp,
                            maxLines=2,overflow=TextOverflow.Ellipsis)
                        Text(ecoRubles(amount.toString()),color=colors.text,fontSize=12.sp,
                            fontWeight=FontWeight.Medium)
                    }
                    Spacer(Modifier.height(5.dp))
                    // Material3's determinate progress has an end dot; a flat track is deliberate here.
                    Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(8.dp))
                        .background(colors.outline)) {
                        Box(Modifier.fillMaxWidth(ratio).fillMaxHeight().background(color))
                    }
                    Text("${"%.1f".format(Locale.US,ratio*100)}%",color=colors.muted,
                        modifier=Modifier.fillMaxWidth(),fontSize=10.sp)
                }
                if(open && snapshot!=null && onEditOperation!=null && onDeleteOperation!=null) ReportOperations(api,colors,report.ecoText("start"),report.ecoText("end"),kind,name,snapshot,onEditOperation,onDeleteOperation,cache,offline)
            }
        }
        }
    }
}

/** One accessible donut drawing shared by collapsed preview and the full report. */
@Composable
private fun EcoReportDonut(total:BigInteger,selection:List<Triple<String,BigInteger,Color>>,
    colors:EcoColors,diameter:Dp) {
    val compact=diameter <= 150.dp
    Box(Modifier.size(diameter),contentAlignment=Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val inset=(if(compact) 14.dp else 19.dp).toPx()
            val ringSize=Size(size.width-inset*2,size.height-inset*2)
            val stroke=Stroke(width=(if(compact) 16.dp else 22.dp).toPx())
            if(total==BigInteger.ZERO) {
                drawArc(color=colors.outline,startAngle=-90f,sweepAngle=360f,useCenter=false,
                    topLeft=Offset(inset,inset),size=ringSize,style=stroke)
            } else {
                var angle=-90f
                selection.forEach { (_,amount,color) ->
                    val sweep=360f*(amount.toDouble()/total.toDouble()).toFloat()
                    if(sweep>0f) drawArc(color=color,startAngle=angle,sweepAngle=sweep,
                        useCenter=false,topLeft=Offset(inset,inset),size=ringSize,style=stroke)
                    angle+=sweep
                }
            }
        }
        Text(ecoWholeRubles(total.toString()),modifier=Modifier.widthIn(
            max=if(compact) 90.dp else 164.dp),
            color=colors.text,fontSize=if(compact) 15.sp else 23.sp,
            fontWeight=FontWeight.ExtraBold,maxLines=1,overflow=TextOverflow.Ellipsis)
    }
}

@Composable
private fun ReportOperations(api:PlanirovychApi, colors:EcoColors, start:String, end:String, kind:String, name:String,
    snapshot:JsonObject,onEdit:(JsonObject)->Unit,onDelete:(JsonObject)->Unit,cache:EconomicOfflineCache?,offline:Boolean) {
    var rows by remember { mutableStateOf(emptyList<JsonObject>()) }
    var cursor by remember { mutableStateOf("") }
    var request by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(true) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(request) {
        try {
            val fetch:suspend ()->JsonObject={api.reportOperations(start,end,kind.uppercase(Locale.ROOT),name,cursor.ifBlank{null})}
            val page=if(cache!=null)cache.load(EconomicOfflineCache.key("report-operations",start,end,kind,name,cursor),offline,fetch=fetch).value else fetch()
            check(page["operations"] != null)
            rows=rows+page.ecoItems("operations")
            cursor=page.ecoText("nextCursor")
            failed=false
        } catch(cancel:kotlinx.coroutines.CancellationException) {
            throw cancel
        } catch(e:Exception) {
            failed=true
        } finally { busy=false }
    }
    Column(Modifier.fillMaxWidth().background(colors.field,RoundedCornerShape(12.dp)).padding(10.dp),
        verticalArrangement=Arrangement.spacedBy(10.dp)) {
        rows.forEach { op ->
            // The report endpoint returns a summary; the full operation is fetched
            // by ID on edit so positions, account and date are never overwritten.
            val display=kotlinx.serialization.json.JsonObject(op+mapOf(
                "kind" to kotlinx.serialization.json.JsonPrimitive(kind.uppercase(Locale.ROOT)),
                "category" to kotlinx.serialization.json.JsonPrimitive(name)))
            EcoPanel(colors) {
                EcoOperationRow(display,snapshot,colors,onEdit={_,_->onEdit(op)},onDelete={onDelete(op)},standalone=true)
            }
        }
        when {
            busy -> LinearProgressIndicator(Modifier.fillMaxWidth(),color=colors.gold)
            failed || cursor.isNotEmpty() -> TextButton(onClick={busy=true;request++}) {
                Text(if(failed) "Не удалось загрузить. Повторить" else "Показать ещё",color=colors.goldSoft)
            }
            rows.isEmpty() -> Text("Операций нет",color=colors.muted)
        }
    }
}
