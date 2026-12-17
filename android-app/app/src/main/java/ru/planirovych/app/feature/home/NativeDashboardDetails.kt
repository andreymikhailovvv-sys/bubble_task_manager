package ru.planirovych.app.feature.home

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import ru.planirovych.app.core.network.PlanirovychApi
import ru.planirovych.app.data.model.Task
import ru.planirovych.app.data.model.TaskStatus
import ru.planirovych.app.data.model.TaskType
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.DayOfWeek
import java.time.temporal.TemporalAdjusters

internal enum class DashboardDetail { ABOUT, ALL, TODAY }
internal enum class CapabilitiesKind { PLANNER, GENERAL, TASK, ECONOMIC }
internal enum class EconomicMetricKind { BALANCE, INCOME, EXPENSE, CATEGORY }

private data class DetailPalette(val background:Color,val card:Color,val ink:Color,val muted:Color,val accent:Color)
private fun detailPalette(dark:Boolean,finance:Boolean=false)=DetailPalette(
    if(dark)Color(0xFF151721) else Color(0xFFF2F4F9),
    if(dark)Color(0xFF242835) else Color.White,
    if(dark)Color(0xFFF7F7FA) else Color(0xFF202438),
    if(dark)Color(0xFFA8AAB6) else Color(0xFF647181),
    if(finance) {if(dark)Color(0xFFE1A24D) else Color(0xFFAE681B)}
    else if(dark)Color(0xFFA997FF) else Color(0xFF7254C6)
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DashboardDetailDialog(title:String,p:DetailPalette,onClose:()->Unit,content:LazyListScope.()->Unit){
    ModalBottomSheet(onDismissRequest=onClose,
        sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),
        containerColor=p.background,contentColor=p.ink,
        shape=RoundedCornerShape(topStart=26.dp,topEnd=26.dp)){
        Surface(Modifier.fillMaxWidth().fillMaxHeight(.86f),
            color=p.background,contentColor=p.ink){
            Column(Modifier.fillMaxSize()){
                Row(Modifier.fillMaxWidth().padding(start=18.dp,end=12.dp,top=10.dp,bottom=8.dp),
                    verticalAlignment=Alignment.CenterVertically){
                    Text(title,Modifier.weight(1f),fontSize=19.sp,fontWeight=FontWeight.Bold,
                        color=p.ink,maxLines=2,overflow=TextOverflow.Ellipsis)
                    TextButton(onClick=onClose){Text("Готово",color=p.accent,fontWeight=FontWeight.SemiBold)}
                }
                LazyColumn(Modifier.weight(1f).fillMaxWidth(),contentPadding=PaddingValues(16.dp),
                    verticalArrangement=Arrangement.spacedBy(12.dp),content=content)
            }
        }
    }
}

@Composable
private fun DetailCard(p:DetailPalette,content:@Composable ColumnScope.()->Unit){
    Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(20.dp),color=p.card){
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp),content=content)
    }
}
private data class Capability(val icon:ImageVector,val title:String,val description:String)
private data class CapabilityGroup(val title:String,val items:List<Capability>)

@Composable
internal fun NativeCapabilitiesDialog(kind:CapabilitiesKind,dark:Boolean,onClose:()->Unit){
    val p=detailPalette(dark,kind==CapabilitiesKind.ECONOMIC)
    val planning=CapabilityGroup("Задачи и расписание",listOf(
        Capability(Icons.Default.CheckCircle,"Задачи и подзадачи","Создание, изменение, выполнение и организация дел."),
        Capability(Icons.Default.CalendarToday,"Сроки и события","Расписание, дедлайны, напоминания и повторения."),
        Capability(Icons.Default.BarChart,"Привычки и прогресс","Планирование регулярных действий и отслеживание выполнения.")))
    val money=CapabilityGroup("Финансы",listOf(
        Capability(Icons.Default.AccountBalanceWallet,"Счета и баланс","Управление счетами, остатками и переводами."),
        Capability(Icons.Default.SouthWest,"Доходы и расходы","Запись операций, категорий и детализация покупок."),
        Capability(Icons.Default.PieChart,"Аналитика","Доходы, расходы и категории за выбранный период."),
        Capability(Icons.Default.CreditCard,"Долги и кредиты","Учёт задолженности, погашений и платежей.")))
    val content=CapabilityGroup("Документы и информация",listOf(
        Capability(Icons.Default.Description,"Документы Word и Excel","Создание, чтение и редактирование поддерживаемых файлов."),
        Capability(Icons.Default.Image,"Изображения","Создание и редактирование по описанию."),
        Capability(Icons.Default.Language,"Поиск в интернете","Поиск актуальных сведений и подготовка материалов.")))
    val communications=CapabilityGroup("Telegram и почта",listOf(
        Capability(Icons.Default.ChatBubbleOutline,"Переписки","Сводки, подготовка ответов и разрешённые действия."),
        Capability(Icons.Default.Email,"Письма","Работа с подключённой почтой и подготовка ответов.")))
    val title=when(kind){CapabilitiesKind.PLANNER->"Планировыч";CapabilitiesKind.ECONOMIC->"Экономыч AI";else->"Возможности ИИ"}
    val groups=when(kind){
        CapabilitiesKind.PLANNER->listOf(planning,CapabilityGroup("Рабочее пространство",listOf(
            Capability(Icons.Default.StickyNote2,"Заметки","Хранение и поиск идей и материалов."),
            Capability(Icons.Default.AutoAwesome,"Планик","ИИ-чат, голосовые запросы и помощь в планировании."))),money)
        CapabilitiesKind.GENERAL->listOf(planning,money,communications,content,CapabilityGroup("Автоматизация",listOf(
            Capability(Icons.Default.Notifications,"Уведомления и чекапы","Регулярный анализ дел и напоминания при настроенных разрешениях."))))
        CapabilitiesKind.TASK->listOf(CapabilityGroup("Контекст задачи",listOf(
            Capability(Icons.Default.CheckCircle,"Подзадачи","Создание и изменение подзадач, выполнение и удаление."),
            Capability(Icons.Default.CalendarToday,"Сроки и параметры","Изменение сроков, описания, важности и сектора."),
            Capability(Icons.Default.List,"План работы","Разбор задачи, приоритетов и следующих шагов."),
            Capability(Icons.Default.Notifications,"Напоминания","Поддерживаемые отложенные действия и напоминания."))),content,communications)
        CapabilitiesKind.ECONOMIC->listOf(money,CapabilityGroup("ИИ-помощник",listOf(
            Capability(Icons.Default.AutoAwesome,"Финансовые запросы","Записывайте операции голосом или текстом и анализируйте свои финансы."))))
    }
    DashboardDetailDialog(title,p,onClose){
        item {
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                Icon(if(kind==CapabilitiesKind.ECONOMIC)Icons.Default.AccountBalanceWallet else Icons.Default.AutoAwesome,
                    null,tint=p.accent,modifier=Modifier.size(38.dp))
                Text(title,color=p.ink,fontSize=29.sp,fontWeight=FontWeight.Bold)
                Text("Ваши данные и инструменты в одном пространстве.",color=p.muted,fontSize=14.sp)
            }
        }
        items(groups,key={it.title}){group->
            DetailCard(p){
                Text(group.title,color=p.ink,fontWeight=FontWeight.Bold,fontSize=17.sp)
                group.items.forEach{item->
                    Row(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.Top){
                        Box(Modifier.size(36.dp).background(p.accent.copy(alpha=.12f),RoundedCornerShape(10.dp)),
                            contentAlignment=Alignment.Center){Icon(item.icon,null,tint=p.accent,modifier=Modifier.size(20.dp))}
                        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            Text(item.title,color=p.ink,fontWeight=FontWeight.SemiBold,fontSize=14.sp)
                            Text(item.description,color=p.muted,fontSize=12.sp,lineHeight=17.sp)
                        }
                    }
                }
            }
        }
        item {Text("Доступность функций зависит от подключений, тарифа и разрешений. Некоторые действия требуют подтверждения.",
            color=p.muted,fontSize=12.sp,lineHeight=17.sp)}
    }
}

private fun dashboardDate(raw:String?):Instant?=raw?.let{value->
    runCatching{Instant.parse(value)}
        .recoverCatching{OffsetDateTime.parse(value).toInstant()}.getOrNull()
}

@Composable
private fun TaskProgressDetail(title:String,tasks:List<Task>,p:DetailPalette){
    val done=tasks.count{it.status==TaskStatus.DONE}
    val total=tasks.size
    val progress=if(total==0)0f else done.toFloat()/total
    DetailCard(p){
        Text(title,color=p.ink,fontSize=15.sp,fontWeight=FontWeight.SemiBold)
        Row(verticalAlignment=Alignment.CenterVertically){
            Text("$done из $total",Modifier.weight(1f),color=p.ink,fontSize=25.sp,fontWeight=FontWeight.Bold)
            Text((if(total==0)0L else done*100L/total).toString()+"%",color=p.accent,fontWeight=FontWeight.SemiBold)
        }
        DetailProgress(progress,p.accent,p)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
            Text("Выполнено: $done",color=Color(0xFF35B96B),fontSize=12.sp)
            Text("Осталось: "+(total-done),color=p.muted,fontSize=12.sp)
        }
    }
}

@Composable
private fun DetailProgress(progress:Float,accent:Color,p:DetailPalette){
    Box(Modifier.fillMaxWidth().height(5.dp).clip(CircleShape).background(p.muted.copy(alpha=.23f))){
        Box(Modifier.fillMaxWidth(progress.coerceIn(0f,1f)).fillMaxHeight().background(accent,CircleShape))
    }
}

@Composable
internal fun NativeTaskStatisticsDialog(tasks:List<Task>,spheres:List<ru.planirovych.app.data.model.Sphere>,todayOnly:Boolean,dark:Boolean,onClose:()->Unit,onOpenTask:(String)->Unit){
    val p=detailPalette(dark)
    val now=LocalDate.now()
    val zone=ZoneId.systemDefault()
    val weekStart=now.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    val actual=remember(tasks){tasks.filter{it.taskType==TaskType.TASK}}
    val dates=remember(actual,zone){actual.associate{it.id to dashboardDate(it.dueDate)?.atZone(zone)?.toLocalDate()}}
    val today=remember(actual,dates,now){actual.filter{dates[it.id]==now}}
    val week=remember(actual,dates,weekStart){actual.filter{val date=dates[it.id];date!=null&&!date.isBefore(weekStart)&&date.isBefore(weekStart.plusDays(7))}}
    DashboardDetailDialog(if(todayOnly)"За сегодня" else "Все задачи",p,onClose){
        if(todayOnly){
            item { TaskProgressDetail("Прогресс на сегодня",today,p) }
            for(done in listOf(true,false)){
                val group=today.filter{(it.status==TaskStatus.DONE)==done}
                item {Text(if(done)"Выполнено" else "Осталось",color=p.ink,fontWeight=FontWeight.Bold,fontSize=17.sp)}
                if(group.isEmpty())item {Text("Нет задач",color=p.muted,fontSize=13.sp)}
                items(group,key={it.id}){task->
                    Surface(onClick={onOpenTask(task.id)},shape=RoundedCornerShape(16.dp),color=p.card){
                        Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(10.dp)){
                            Icon(if(done)Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,null,
                                tint=if(done)Color(0xFF35B96B) else p.accent,modifier=Modifier.size(22.dp))
                            Column(Modifier.weight(1f)){
                                Text(task.title,color=p.ink,fontSize=15.sp,fontWeight=FontWeight.Medium)
                                Text(if(task.parentTaskId==null)"Задача" else "Подзадача",color=p.muted,fontSize=12.sp)
                            }
                            Icon(Icons.Default.ChevronRight,null,tint=p.muted,modifier=Modifier.size(18.dp))
                        }
                    }
                }
            }
        }else{
            val byDepth=listOf(true,false).associateWith{root->actual.filter{(it.parentTaskId==null)==root}}
            val parents=byDepth.getValue(true).associateBy{it.id}
            val byId=spheres.associateBy{it.id}
            val weeks=week.mapTo(mutableSetOf()){it.id}
            val groups=byDepth.values.flatten().groupBy{task->
                (task.sphereId ?: parents[task.parentTaskId]?.sphereId)?.takeIf{it in byId}
            }
            if(groups.isEmpty())item {Text("Задач пока нет",color=p.muted)}
            val order=spheres.map{it.id}.filter{it in groups}
            val sectors=order.map{byId[it]}.let{if(groups.containsKey(null))it+listOf(null) else it}
            items(sectors.size){index->
                val sphere=sectors[index]
                val group=groups[sphere?.id].orEmpty()
                val accent=sphere?.let{runCatching{Color(android.graphics.Color.parseColor(it.color))}.getOrNull()}?:p.accent
                DetailCard(p){
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Box(Modifier.size(12.dp).background(accent,CircleShape))
                        Text(sphere?.name?:"Без сектора",Modifier.weight(1f),fontSize=17.sp,fontWeight=FontWeight.Bold,color=p.ink)
                    }
                    for(root in listOf(true,false)){
                        val subset=group.filter{(it.parentTaskId==null)==root}
                        if(subset.isEmpty())continue
                        val completed=subset.count{it.status==TaskStatus.DONE}
                        Row(verticalAlignment=Alignment.CenterVertically){
                            Text(if(root)"Основные задачи" else "Подзадачи",Modifier.weight(1f),color=p.ink,fontSize=14.sp)
                            Text("$completed из ${subset.size}",color=p.ink,fontWeight=FontWeight.Bold)
                        }
                        DetailProgress(completed.toFloat()/subset.size,accent,p)
                    }
                    val planned=group.filter{it.id in weeks}
                    if(planned.isNotEmpty())Text("На этой неделе · ${planned.count{it.status==TaskStatus.DONE}} из ${planned.size}",color=p.muted,fontSize=12.sp)
                }
            }
        }
    }
}

@Composable
internal fun NativeEconomicMetricDialog(kind:EconomicMetricKind,snapshot:JsonObject,api:PlanirovychApi,colors:EcoColors,dark:Boolean,onClose:()->Unit){
    val p=detailPalette(dark,true)
    val totals=snapshot.ecoObject("totals")
    val category=totals.ecoText("topExpenseCategory")
    val title=when(kind){
        EconomicMetricKind.BALANCE->"Общий баланс"
        EconomicMetricKind.INCOME->"Доходы за месяц"
        EconomicMetricKind.EXPENSE->"Расходы за месяц"
        EconomicMetricKind.CATEGORY->category.ifBlank{"Главная категория"}
    }
    val income=kind==EconomicMetricKind.INCOME
    val accent=if(income)colors.green else colors.gold
    var report by remember(kind){mutableStateOf<JsonObject?>(null)}
    var operations by remember(kind,category){mutableStateOf<List<JsonObject>>(emptyList())}
    var cursor by remember(kind,category){mutableStateOf<String?>(null)}
    var hasMore by remember(kind,category){mutableStateOf(category.isNotBlank())}
    var busy by remember(kind){mutableStateOf(false)}
    var error by remember(kind){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    val month=LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1)
    val start=month.atStartOfDay(ZoneOffset.UTC).toInstant()
    val end=month.plusMonths(1).atStartOfDay(ZoneOffset.UTC).toInstant()
    suspend fun load(){
        if(busy||kind==EconomicMetricKind.BALANCE)return
        busy=true;error=""
        try{
            if(kind==EconomicMetricKind.CATEGORY){
                if(!hasMore)return
                val count=operations.size
                var requests=0
                do{
                    val page=api.economicOperations("EXPENSE",null,category.takeUnless{it=="Без категории"},cursor)
                    val rows=page.ecoItems("operations")
                    val filtered=rows.filter{op->
                        val date=dashboardDate(op.ecoText("occurredAt"))
                        !op.ecoBool("isAdjustment")&&date!=null&&!date.isBefore(start)&&date.isBefore(end)&&
                            op.ecoText("category").trim().ifBlank{"Без категории"}==category
                    }
                    operations=(operations+filtered).distinctBy{it.ecoText("id")}
                    val next=page.ecoText("nextCursor").takeIf{it.isNotBlank()}
                    hasMore=next!=null&&next!=cursor&&rows.none{dashboardDate(it.ecoText("occurredAt"))?.isBefore(start)==true}
                    cursor=next;requests++
                }while(hasMore&&operations.size==count&&requests<5)
            }else{
                report=api.economicReport("month",0,null,null)
            }
        }catch(e:CancellationException){throw e}
        catch(e:Exception){error=e.localizedMessage?:"Не удалось загрузить данные"}
        finally{busy=false}
    }
    LaunchedEffect(kind,category){load()}
    val group=report.ecoObject(if(income)"income" else "expense")
    val amount=when(kind){
        EconomicMetricKind.BALANCE->totals.ecoText("balanceMinor")
        EconomicMetricKind.INCOME->group.ecoText("totalMinor").ifBlank{totals.ecoText("monthIncomeMinor")}
        EconomicMetricKind.EXPENSE->group.ecoText("totalMinor").ifBlank{totals.ecoText("monthExpenseMinor")}
        EconomicMetricKind.CATEGORY->totals.ecoText("topExpenseCategoryMinor")
    }.ifBlank{"0"}
    val categories=group.ecoItems("categories")
    DashboardDetailDialog(title,p,onClose){
        item {DetailCard(p){
            Text(title,color=p.muted,fontSize=14.sp)
            Text(ecoRubles(amount),color=if(kind==EconomicMetricKind.INCOME||kind==EconomicMetricKind.EXPENSE)accent else p.ink,
                fontSize=30.sp,fontWeight=FontWeight.Bold)
            if(kind!=EconomicMetricKind.BALANCE)Text("Текущий календарный месяц (UTC)",color=p.muted,fontSize=12.sp)
        }}
        when(kind){
            EconomicMetricKind.BALANCE->{
                for(credit in listOf(false,true)){
                    val accounts=snapshot.ecoItems("accounts").filter{(it.ecoText("accountType")=="CREDIT_CARD")==credit}
                    if(!credit||accounts.isNotEmpty()){
                        item {Text(if(credit)"Кредитные карты не входят в баланс собственных средств" else "Счета, входящие в общий баланс",
                            color=p.ink,fontSize=16.sp,fontWeight=FontWeight.Bold)}
                        if(accounts.isEmpty())item {Text("Нет счетов",color=p.muted,fontSize=13.sp)}
                        items(accounts,key={it.ecoText("id")}){account->
                            DetailCard(p){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(9.dp)){
                                Icon(if(credit)Icons.Default.CreditCard else Icons.Default.AccountBalanceWallet,null,tint=p.accent,modifier=Modifier.size(21.dp))
                                Text(account.ecoText("name"),Modifier.weight(1f),color=p.ink,fontSize=14.sp)
                                Text(ecoRubles(account.ecoText("balanceMinor")),color=p.ink,fontWeight=FontWeight.SemiBold,fontSize=14.sp)
                            }}
                        }
                    }
                }
            }
            EconomicMetricKind.INCOME,EconomicMetricKind.EXPENSE->{
                if(report!=null){
                    item {DetailCard(p){
                        Text("График по категориям",color=p.ink,fontWeight=FontWeight.Bold,fontSize=17.sp)
                        if(categories.isEmpty())Text("За месяц нет операций",color=p.muted,fontSize=13.sp)
                        val max=categories.mapNotNull{it.ecoText("amountMinor").toBigIntegerOrNull()}.maxOrNull()?.toString()?:"0"
                        categories.forEach{row->
                            Text(row.ecoText("name"),color=p.ink,fontSize=12.sp)
                            DetailProgress(ecoProgress(row.ecoText("amountMinor"),max),accent,p)
                        }
                    }}
                    item {Text("Разбивка по категориям",color=p.ink,fontWeight=FontWeight.Bold,fontSize=17.sp)}
                    items(categories,key={it.ecoText("name")}){row->
                        DetailCard(p){
                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                Text(row.ecoText("name"),Modifier.weight(1f),color=p.ink,fontSize=14.sp)
                                Text(ecoRubles(row.ecoText("amountMinor")),color=p.ink,fontWeight=FontWeight.SemiBold,fontSize=14.sp)
                            }
                            DetailProgress(ecoProgress(row.ecoText("amountMinor"),amount),accent,p)
                        }
                    }
                }
            }
            EconomicMetricKind.CATEGORY->{
                item {Text("Операции категории за месяц",color=p.ink,fontWeight=FontWeight.Bold,fontSize=17.sp)}
                items(operations,key={it.ecoText("id")}){op->
                    DetailCard(p){
                        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                            Text(op.ecoText("title"),Modifier.weight(1f),color=p.ink,fontSize=15.sp,fontWeight=FontWeight.SemiBold)
                            Text(ecoRubles(op.ecoText("amountMinor")),color=colors.goldSoft,fontSize=14.sp,fontWeight=FontWeight.SemiBold)
                        }
                        Text(ecoDateLabel(op.ecoText("occurredAt")),color=p.muted,fontSize=12.sp)
                    }
                }
                if(!busy&&!hasMore&&operations.isEmpty()&&error.isBlank())item {Text("Нет операций",color=p.muted,fontSize=13.sp)}
                if(hasMore&&!busy&&error.isBlank())item {TextButton(onClick={scope.launch{load()}}){Text("Показать ещё",color=p.accent)}}
            }
        }
        if(busy)item {LinearProgressIndicator(Modifier.fillMaxWidth(),color=p.accent)}
        if(error.isNotBlank())item {DetailCard(p){
            Text(error,color=p.muted,fontSize=13.sp)
            TextButton(onClick={scope.launch{load()}}){Text("Повторить",color=p.accent)}
        }}
    }
}
