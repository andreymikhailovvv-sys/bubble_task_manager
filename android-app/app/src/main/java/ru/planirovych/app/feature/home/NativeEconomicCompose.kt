package ru.planirovych.app.feature.home

import androidx.compose.animation.*
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.input.pointer.pointerInput
import kotlin.math.abs
import kotlinx.coroutines.launch
import kotlinx.coroutines.isActive
import kotlinx.serialization.json.*
import retrofit2.HttpException
import ru.planirovych.app.core.network.NetworkModule
import ru.planirovych.app.data.repository.EconomicOfflineCache
import java.io.IOException

internal data class EcoEditorRequest(val resource: String, val record: JsonObject? = null)
private data class EcoRemoval(val resource: String, val record: JsonObject)

private fun readableEconomicError(cause: Throwable): String {
    if (cause is HttpException) {
        val server = runCatching {
            Json.parseToJsonElement(cause.response()?.errorBody()?.string().orEmpty()) as? JsonObject
        }.getOrNull()
        return server.ecoText("error").ifBlank { "Ошибка сервера (" + cause.code() + ")" }
    }
    return cause.localizedMessage ?: "Не удалось загрузить финансовые данные"
}

private data class EcoTab(val id: String, val title: String)
private val economicTabs = listOf(
    EcoTab("overview","Обзор"), EcoTab("report","Отчёт"), EcoTab("accounts","Счета"),
    EcoTab("operations","Операции"), EcoTab("debts","Долги и кредиты"), EcoTab("categories","Категории")
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EconomicComposePage(userId: String?, dark: Boolean, active: Boolean,offline:Boolean=false,
    onQuickVoice:()->Unit={},voiceAwaiting:Boolean=false,notificationLoanId:String?=null,notificationRequestId:Int=0,onOpenChat:()->Unit={}) {
    val colors = remember(dark) { ecoColors(dark) }
    val context = LocalContext.current
    val api = remember(context) { NetworkModule.api(context) }
    val scope = rememberCoroutineScope()
    val cache=remember(context,userId){userId?.takeIf{it.isNotBlank()}?.let{EconomicOfflineCache(context,it)}}
    var cachedMode by remember(userId){mutableStateOf(false)}
    var cachedAt by remember(userId){mutableLongStateOf(0L)}
    val offlineMode=offline || cachedMode
    var snapshot by remember(userId) { mutableStateOf<JsonObject?>(null) }
    var economicUser by remember(userId) { mutableStateOf<JsonObject?>(null) }
    var pulling by remember(userId){mutableStateOf(false)}
    var loading by remember(userId) { mutableStateOf(true) }
    var error by remember(userId) { mutableStateOf("") }
    var adjustmentNotice by remember(userId){mutableStateOf("")}
    LaunchedEffect(adjustmentNotice){if(adjustmentNotice.isNotBlank()){kotlinx.coroutines.delay(5000);adjustmentNotice=""}}
    var revision by remember(userId) { mutableIntStateOf(0) }
    var snapshotCompletedRevision by remember(userId){mutableIntStateOf(-1)}
    var section by remember(userId) { mutableStateOf("overview") }
    val summaryReport=remember(userId){EcoReportState(preview=true)}
    val fullReport=remember(userId){EcoReportState(preview=false)}
    LaunchedEffect(active,userId){
        if(!active){
            summaryReport.loadedRevision=-1
            fullReport.loadedRevision=-1
        }
    }
    if(active && snapshot!=null && snapshotCompletedRevision==revision){
        when(section){
            "overview"->summaryReport.LoadReport(api,revision,cache,offlineMode)
            "report"->fullReport.LoadReport(api,revision,cache,offlineMode)
        }
    }
    var showAbout by remember(userId){mutableStateOf(false)}
    var metricDetail by remember(userId){mutableStateOf<EconomicMetricKind?>(null)}
    var editor by remember(userId) { mutableStateOf<EcoEditorRequest?>(null) }
    var consumedLoanNotification by remember(userId){mutableIntStateOf(0)}
    LaunchedEffect(active,snapshot,notificationLoanId,notificationRequestId){
        val target=notificationLoanId ?: return@LaunchedEffect
        if(!active || notificationRequestId==consumedLoanNotification)return@LaunchedEffect
        val record=snapshot?.ecoItems("loans")?.firstOrNull{it.ecoText("id")==target}?:return@LaunchedEffect
        consumedLoanNotification=notificationRequestId
        section="debts"
        editor=EcoEditorRequest("loans",record)
    }
    var economicMenuOpen by remember { mutableStateOf(false) }
    val economicScrimAlpha by animateFloatAsState(
        targetValue=if(economicMenuOpen)if(dark).29f else .21f else 0f,
        animationSpec=tween(155),label="economych-action-scrim"
    )
    var filtersOpen by remember(userId) { mutableStateOf(false) }
    var closedOpen by remember(userId) { mutableStateOf(false) }
    var removing by remember(userId) { mutableStateOf<EcoRemoval?>(null) }
    var busy by remember { mutableStateOf(false) }
    var kindFilter by remember { mutableStateOf("") }
    var accountFilter by remember { mutableStateOf("") }
    var categoryFilter by remember { mutableStateOf("") }
    val filterCount=listOf(kindFilter,accountFilter,categoryFilter).count{it.isNotBlank()}
    var operationTotals by remember(userId){mutableStateOf<JsonObject?>(null)}
    var operations by remember(userId) { mutableStateOf<List<JsonObject>>(emptyList()) }
    var nextCursor by remember(userId) { mutableStateOf("") }
    var operationsBusy by remember { mutableStateOf(false) }
    var operationsCompletedRevision by remember(userId){mutableIntStateOf(-1)}

    LaunchedEffect(userId, active, revision,offline) {
        if (!active) return@LaunchedEffect
        if (userId.isNullOrBlank()) {
            error = "Войдите в аккаунт Планировыча."
            loading = false
            snapshot = null
            return@LaunchedEffect
        }
        val requestedRevision=revision
        loading=true
        try {
            val result=checkNotNull(cache).load("snapshot",offline,
                cacheValue={JsonObject(it.filterKeys{key->key!="assistantMessages"})}){
                val session=api.economicSession().ecoObject("user")
                check(session.ecoText("id")==userId){"Аккаунт изменился. Откройте приложение заново."}
                economicUser=session
                api.economicSnapshot()
            }
            snapshot=result.value
            cachedMode=result.cached
            cachedAt=result.savedAt
            if(result.cached) economicUser=null
            error=""
        } catch(cancel:kotlinx.coroutines.CancellationException){throw cancel}
        catch (cause: Exception) {
            if(cause !is IOException){snapshot=null;economicUser=null}
            else cachedMode=true
            error = readableEconomicError(cause)
        } finally { loading = false;if(kotlinx.coroutines.currentCoroutineContext().isActive)snapshotCompletedRevision=requestedRevision }
    }
    LaunchedEffect(userId, active, revision, section, kindFilter, accountFilter, categoryFilter,offlineMode,snapshot!=null,snapshotCompletedRevision) {
        if (!active || userId.isNullOrBlank() || snapshot==null || snapshotCompletedRevision!=revision || section !in listOf("operations","overview")) return@LaunchedEffect
        val requestedRevision=revision
        operationsBusy = true
        // Keep the existing rows visible until the new filtered response arrives.
        try {
            val key=EconomicOfflineCache.key("operations",kindFilter,accountFilter,categoryFilter,"")
            val result=checkNotNull(cache).load(key,offlineMode){
                api.economicOperations(kindFilter.ifBlank{null},accountFilter.ifBlank{null},categoryFilter.ifBlank{null})
            }
            operationTotals=result.value.ecoObject("totals")
            operations=result.value.ecoItems("operations")
            nextCursor=result.value.ecoText("nextCursor")
            if(result.cached)cachedMode=true
        } catch (cause: kotlinx.coroutines.CancellationException) { throw cause }
        catch (cause: Exception) {
            operationTotals=null;nextCursor=""
            operations=if(offlineMode && filterCount==0)snapshot.ecoItems("recent") else emptyList()
            if(!offlineMode || filterCount!=0)error=readableEconomicError(cause)
        }
        finally { operationsBusy = false;if(kotlinx.coroutines.currentCoroutineContext().isActive)operationsCompletedRevision=requestedRevision }
    }
    LaunchedEffect(pulling,revision,snapshotCompletedRevision,operationsCompletedRevision,summaryReport.completedRevision,fullReport.completedRevision,section,active,snapshot!=null){
        val operationsDone=section !in listOf("operations","overview")||operationsCompletedRevision==revision
        val reportDone=when(section){"overview"->summaryReport.completedRevision==revision;"report"->fullReport.completedRevision==revision;else->true}
        if(pulling&&(!active||(snapshotCompletedRevision==revision&&(snapshot==null||(operationsDone&&reportDone)))))pulling=false
    }
    fun refresh() { revision++ }
    fun mutate(resource: String, record: JsonObject?, payload: JsonObject) {
        if(offlineMode){error="Для сохранения финансовых изменений подключитесь к интернету.";return}
        if (busy) return
        busy = true
        scope.launch {
            try {
                // PATCH returns {ok:true}, not an updated entity. Check it,
                // then fetch the authoritative records before closing.
                val result=if(record==null)api.economicCreate(resource,payload)
                    else api.economicUpdate(resource,record.ecoText("id"),payload)
                if(record!=null && !result.ecoBool("ok"))
                    throw IllegalStateException("Сервер не подтвердил сохранение изменений")
                // The server has committed. Do not leave an editable form
                // open just because the follow-up GET failed: retrying POST
                // would otherwise duplicate a financial record.
                editor=null
                error=""
                result.ecoObject("adjustment")?.let{adjustment->
                    val amount=adjustment.ecoText("amountMinor")
                    if(amount.isNotBlank())adjustmentNotice="Добавлена корректирующая операция на сумму "+(if(!amount.startsWith("-"))"+" else "")+ecoRubles(amount)+" на счёт "+adjustment.ecoText("accountName")
                }
                runCatching{api.economicSnapshot()}.onSuccess{snapshot=it;cache?.save("snapshot",JsonObject(it.filterKeys{key->key!="assistantMessages"}))}
                    .onFailure{error="Изменения сохранены, но финансовый обзор пока не обновился."}
                refresh()
            } catch (cause: Exception) {
                error=readableEconomicError(cause)
            } finally { busy=false }
        }
    }
    fun remove(resource: String, record: JsonObject) {
        if(offlineMode){error="Для удаления финансовых записей подключитесь к интернету.";return}
        removing = EcoRemoval(resource, record)
    }
    val current = snapshot
    val activeDebts = current?.ecoItems("debts").orEmpty().filterNot { it.ecoBool("isClosed") }
    val activeLoans = current?.ecoItems("loans").orEmpty().filterNot { it.ecoBool("isClosed") }
    val closedDebts = current?.ecoItems("debts").orEmpty().filter { it.ecoBool("isClosed") }
    val closedLoans = current?.ecoItems("loans").orEmpty().filter { it.ecoBool("isClosed") }

    // The Mini App's pale blue gradient gives the light workspace subtle depth.
    // Dark mode keeps its existing neutral canvas.
    Box(Modifier.fillMaxSize().background(
        Brush.verticalGradient(if(dark) listOf(colors.background,colors.background)
            else listOf(Color(0xFFF8FBFF),Color(0xFFF1F5F9)))
    )) {
        if (current == null && loading) {
            EconomicSkeleton(dark)
        } else if (current == null) {
            Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement=Arrangement.Center,
                horizontalAlignment=Alignment.CenterHorizontally) {
                Icon(Icons.Default.AccountBalanceWallet, null, tint=colors.gold)
                Spacer(Modifier.height(12.dp))
                Text(error, color=colors.text, textAlign=TextAlign.Center)
                TextButton(onClick={ refresh() }) { Text("Повторить") }
            }
        } else {
            AnimatedContent(
                targetState=section,
                modifier=Modifier.fillMaxSize(),
                transitionSpec={
                    val from=economicTabs.indexOfFirst { it.id==initialState }
                    val to=economicTabs.indexOfFirst { it.id==targetState }
                    val direction=if(to>=from) 1 else -1
                    (slideInHorizontally(animationSpec=tween(260)) { width -> direction*width/2 } +
                        fadeIn(animationSpec=tween(220))) togetherWith
                        (slideOutHorizontally(animationSpec=tween(220)) { width -> -direction*width/2 } +
                            fadeOut(animationSpec=tween(180)))
                },
                label="Economic tab transition"
            ) { visibleSection ->
            PullToRefreshBox(isRefreshing=pulling,onRefresh={if(!pulling&&!loading&&!userId.isNullOrBlank()){pulling=true;refresh()}},modifier=Modifier.fillMaxSize()) {
            LazyColumn(
                modifier = Modifier.fillMaxSize().pointerInput(visibleSection) {
                    // Horizontal drags switch tabs; vertical drags remain with LazyColumn.
                    var dragged=0f
                    detectHorizontalDragGestures(
                        onDragStart={dragged=0f},
                        onHorizontalDrag={change,amount->dragged+=amount;change.consume()},
                        onDragEnd={
                            if(abs(dragged)>85.dp.toPx() && visibleSection==section) {
                                val index=economicTabs.indexOfFirst{it.id==visibleSection}
                                val next=(index+if(dragged<0f)1 else -1)
                                    .coerceIn(0,economicTabs.lastIndex)
                                section=economicTabs[next].id
                                error=""
                            }
                        }
                    )
                },
                contentPadding = PaddingValues(start=15.dp,end=15.dp,top=16.dp,bottom=96.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                item {
                    Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically,
                        horizontalArrangement=Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                            .clickable(onClickLabel="О модуле Экономыч AI"){showAbout=true}) {
                            Text("ФИНАНСОВЫЙ ПОМОЩНИК",fontSize=10.sp,
                                fontWeight=FontWeight.Bold,letterSpacing=1.3.sp,color=colors.goldSoft)
                            Spacer(Modifier.height(3.dp))
                            Text("Экономыч AI",fontSize=25.sp,fontWeight=FontWeight.Bold,color=colors.text)
                        }
                        IconButton(onClick=onOpenChat,modifier=Modifier.size(36.dp).clip(CircleShape).background(colors.panel)){
                            Icon(Icons.Default.Forum,"Экономыч AI",tint=colors.goldSoft,modifier=Modifier.size(20.dp))
                        }
                    }
                }
                item {
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                            .padding(vertical=2.dp),
                        horizontalArrangement=Arrangement.spacedBy(6.dp)
                    ) {
                        economicTabs.forEach { tab ->
                            val chosen = visibleSection == tab.id
                            val icon = when(tab.id) {
                                "overview" -> Icons.Default.GridView
                                "accounts" -> Icons.Default.AccountBalanceWallet
                                "operations" -> Icons.Default.SwapHoriz
                                "debts" -> Icons.Default.MenuBook
                                "report" -> Icons.Default.PieChart
                                else -> Icons.Default.Tune
                            }
                            Row(
                                Modifier.clip(RoundedCornerShape(12.dp))
                                    .background(if(chosen) colors.gold.copy(alpha=if(dark) .17f else .13f)
                                         else colors.panel)
                                    .border(1.dp,if(chosen)colors.gold.copy(alpha=.55f)
                                        else if(dark)Color.Transparent else colors.outline, RoundedCornerShape(12.dp))
                                    .clickable { section=tab.id; error="" }
                                    .padding(horizontal=11.dp,vertical=9.dp),
                                verticalAlignment=Alignment.CenterVertically,
                                horizontalArrangement=Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(icon,null,tint=if(chosen)colors.goldSoft else colors.muted,
                                    modifier=Modifier.size(16.dp))
                                Text(tab.title, fontSize=12.sp,fontWeight=FontWeight.SemiBold,
                                    color=if(chosen)colors.goldSoft else colors.text, maxLines=1)
                            }
                        }
                    }
                }
                if(offlineMode) item {
                    EcoPanel(colors){
                        Text("Офлайн · только просмотр",color=colors.goldSoft,fontWeight=FontWeight.SemiBold,fontSize=13.sp)
                        Text(if(cachedAt>0)"Данные на "+java.text.SimpleDateFormat("dd.MM.yyyy HH:mm",java.util.Locale.getDefault()).format(java.util.Date(cachedAt))+". Для изменений нужен интернет." else "Показаны сохранённые данные. Для изменений нужен интернет.",color=colors.muted,fontSize=12.sp)
                    }
                }
                if (error.isNotBlank()) item {
                    EcoPanel(colors) {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Text(error,Modifier.weight(1f),color=Color(0xFFE99D75),fontSize=12.sp)
                            IconButton(onClick={error=""}){ Icon(Icons.Default.Close,"Скрыть",tint=colors.muted) }
                        }
                    }
                }
                when(visibleSection) {
                    "overview" -> {
                        item { EcoHero(colors) }
                        item {
                            Row(Modifier.fillMaxWidth().padding(top=5.dp).height(IntrinsicSize.Max),
                                horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                                EcoStat("Общий баланс",current.ecoObject("totals").ecoText("balanceMinor"),
                                    "Денежные счета без кредитного лимита",colors,Modifier.weight(1f).fillMaxHeight(),false){metricDetail=EconomicMetricKind.BALANCE}
                                EcoStat("Доходы за месяц",current.ecoObject("totals").ecoText("monthIncomeMinor"),
                                    "Без переводов между счетами",colors,Modifier.weight(1f).fillMaxHeight(),true){metricDetail=EconomicMetricKind.INCOME}
                            }
                        }
                        item {
                            Row(Modifier.fillMaxWidth().padding(bottom=5.dp).height(IntrinsicSize.Max),horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                                EcoStat("Расходы за месяц",current.ecoObject("totals").ecoText("monthExpenseMinor"),
                                    "Без переводов между счетами",colors,Modifier.weight(1f).fillMaxHeight(),false){metricDetail=EconomicMetricKind.EXPENSE}
                                EcoTopCategoryStat(current.ecoObject("totals").ecoText("topExpenseCategory"),
                                    current.ecoObject("totals").ecoText("topExpenseCategoryMinor"),
                                    colors,Modifier.weight(1f).fillMaxHeight()){metricDetail=EconomicMetricKind.CATEGORY}
                            }
                        }
                        item {
                            EcoPanel(colors) {
                                EcoPanelHeader("Мои счета","",
                                    "Все счета",colors,{section="accounts"})
                                current.ecoItems("accounts").take(4).forEach { account ->
                                    Spacer(Modifier.height(9.dp))
                                    EcoMiniAccountTile(account,colors) {
                                        error=""
                                        editor=EcoEditorRequest("accounts",account)
                                    }
                                }
                                Spacer(Modifier.height(10.dp))
                                EcoInlineAction("Добавить счёт",colors){editor=EcoEditorRequest("accounts")}
                            }
                        }
                        item(key="overview-report") {
                            Box(Modifier.fillMaxWidth()) {
                                summaryReport.EcoReportPanel(api,colors,revision,onOpenReport={section="report"},cache=cache,offline=offlineMode)
                            }
                        }
                        item {
                            EcoPanel(colors) {
                                EcoPanelHeader("Долги и кредиты","Платежи и прогресс погашения",
                                    "Все записи",colors,{section="debts"})
                                val debts=current.ecoItems("debts").filterNot { it.ecoBool("isClosed") }
                                val loans=current.ecoItems("loans").filterNot { it.ecoBool("isClosed") }
                                if (debts.isEmpty()&&loans.isEmpty()) {
                                    EcoEmpty("Активных долгов и кредитов пока нет",colors)
                                }
                                debts.forEach { record ->
                                    EcoObligationPreview("debts",record,colors) { editor=EcoEditorRequest("debts",record) }
                                    Spacer(Modifier.height(8.dp))
                                }
                                loans.forEach { record ->
                                    EcoObligationPreview("loans",record,colors) { editor=EcoEditorRequest("loans",record) }
                                    Spacer(Modifier.height(8.dp))
                                }
                                Row(horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                                    EcoQuickAction("Долг",colors){editor=EcoEditorRequest("debts")}
                                    EcoQuickAction("Кредит",colors){editor=EcoEditorRequest("loans")}
                                }
                            }
                        }
                        item {
                            EcoPanel(colors) {
                                EcoPanelHeader("Последние операции",
                                    current.ecoObject("totals").ecoNumber("operationCount").toString()+" записей всего",
                                    "Все операции",colors,{section="operations"})
                                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                                    horizontalArrangement=Arrangement.spacedBy(10.dp)){
                                    EcoOperationTotals(operationTotals,operationsBusy,colors,Modifier.weight(1f))
                                    EcoOperationsFilterButton(filterCount,colors){filtersOpen=true}
                                }
                                val recent=operations.take(8)
                                // The outer overview LazyColumn owns vertical scrolling.
                                Column(Modifier.fillMaxWidth()){
                                    if(recent.isEmpty()&&!operationsBusy) EcoEmpty("Нет операций по выбранным фильтрам",colors)
                                    recent.forEach { op ->
                                        EcoOperationRow(op,current,colors,
                                            onEdit={ record,resource -> if(resource=="missing-debt")section="debts" else editor=EcoEditorRequest(resource,record) },
                                            onDelete={ remove("operations",op) })
                                    }
                                }
                                Spacer(Modifier.height(8.dp))
                                Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center){
                                    EcoInlineAction("Показать все операции",colors){section="operations"}
                                }
                            }
                        }
                    }
                    "report" -> {
                        item(key="full-report") { fullReport.EcoReportPanel(api,colors,revision,
                            snapshot=current,cache=cache,offline=offlineMode,onEditOperation={op->
                                if(offlineMode){error="Для редактирования операции подключитесь к интернету."}else scope.launch {
                                    try {
                                        val record=api.economicOperation(op.ecoText("id")).ecoObject("operation")
                                            ?: throw IllegalStateException("Операция недоступна")
                                        editor=EcoEditorRequest("operations",record)
                                    }catch(cancel:kotlinx.coroutines.CancellationException){throw cancel}
                                    catch(cause:Exception){error=readableEconomicError(cause)}
                                }
                            },onDeleteOperation={op->remove("operations",op)}) }
                    }
                    "accounts" -> {
                        item {
                            EcoPanel(colors) {
                                EcoPanelHeader("Счета и остатки","Остатки учитывают проведённые операции и переводы.",
                                    "Добавить",colors,{editor=EcoEditorRequest("accounts")})
                            }
                        }
                        items(current.ecoItems("accounts"),key={ "account-"+it.ecoText("id") }) { account ->
                            EcoPanel(colors) {
                                var accountMenu by remember { mutableStateOf(false) }
                                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                                    EcoAccountSummary(account,colors,Modifier.weight(1f)) {
                                        editor=EcoEditorRequest("accounts",account)
                                    }
                                    Box {
                                        IconButton(onClick={accountMenu=true},modifier=Modifier.size(36.dp)) {
                                            Icon(Icons.Default.MoreVert,"Действия со счётом",tint=colors.muted)
                                        }
                                        DropdownMenu(expanded=accountMenu,onDismissRequest={accountMenu=false}) {
                                            DropdownMenuItem(text={Text("Изменить")},onClick={
                                                accountMenu=false;editor=EcoEditorRequest("accounts",account)
                                            })
                                            if(!account.ecoBool("isPrimary")) {
                                                if(account.ecoText("accountType")!="CREDIT_CARD")
                                                    DropdownMenuItem(text={Text("Сделать основным")},onClick={
                                                        accountMenu=false
                                                        mutate("accounts",account,buildJsonObject{put("isPrimary",true)})
                                                    })
                                                DropdownMenuItem(text={Text("Удалить")},onClick={
                                                    accountMenu=false;remove("accounts",account)
                                                })
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    "operations" -> {
                        item {
                            EcoPanel(colors) {
                                EcoPanelHeader("История операций","Доходы, расходы, переводы и движения по долгам",
                                    "Добавить",colors,{editor=EcoEditorRequest("operations")})
                                TextButton(onClick={filtersOpen=true},contentPadding=PaddingValues(0.dp)) {
                                    Icon(Icons.Default.FilterList,null,tint=colors.goldSoft)
                                    Spacer(Modifier.width(6.dp))
                                    Text(if(filterCount>0)"Фильтры ($filterCount)" else "Фильтры",color=colors.goldSoft,fontSize=14.sp)
                                }
                                EcoOperationTotals(operationTotals,operationsBusy,colors)
                                Text("Все совпавшие записи, без переводов между счетами.",
                                    color=colors.muted,fontSize=11.sp)
                                if(operationsBusy) LinearProgressIndicator(Modifier.fillMaxWidth(),color=colors.gold)
                            }
                        }
                        if(operations.isEmpty()&&!operationsBusy) item {
                            EcoPanel(colors){EcoEmpty("Нет операций по выбранным фильтрам",colors)}
                        }
                        items(operations,key={"operation-"+it.ecoText("id")}) { op ->
                            EcoPanel(colors) {
                                EcoOperationRow(op,current,colors,
                                    onEdit={ record,resource -> if(resource=="missing-debt")section="debts" else editor=EcoEditorRequest(resource,record) },
                                    onDelete={remove("operations",op)},standalone=true)
                            }
                        }
                        if(nextCursor.isNotBlank()) item {
                            EcoInlineAction("Показать ещё 50 операций",colors) {
                                if(!operationsBusy) {
                                    operationsBusy=true
                                    scope.launch {
                                        try {
                                            val cursor=nextCursor
                                            val result=checkNotNull(cache).load(EconomicOfflineCache.key("operations",kindFilter,accountFilter,categoryFilter,cursor),offlineMode){
                                                api.economicOperations(kindFilter.ifBlank{null},accountFilter.ifBlank{null},categoryFilter.ifBlank{null},cursor)
                                            }.value
                                            operationTotals=result.ecoObject("totals")
                                            operations=(operations+result.ecoItems("operations")).distinctBy{it.ecoText("id")}
                                            nextCursor=result.ecoText("nextCursor")
                                        } catch(cause:Exception){error=readableEconomicError(cause)}
                                        finally { operationsBusy=false }
                                    }
                                }
                            }
                        }
                    }
                    "debts" -> {
                        item {
                            EcoPanel(colors) {
                                Text("Долги и кредиты",fontSize=17.sp,fontWeight=FontWeight.SemiBold,color=colors.text)
                                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                                    EcoInlineAction("+ Добавить долг",colors){editor=EcoEditorRequest("debts")}
                                    EcoInlineAction("+ Добавить кредит",colors){editor=EcoEditorRequest("loans")}
                                }
                            }
                            Text("Долги · "+activeDebts.size,modifier=Modifier.padding(top=16.dp),
                                color=colors.goldSoft,fontWeight=FontWeight.Bold,fontSize=16.sp)
                        }
                        if(activeDebts.isEmpty()) item {EcoEmpty("Активных долгов пока нет",colors)}
                        items(activeDebts,key={"debt-"+it.ecoText("id")}){debt->
                            EcoObligationCard("debts",debt,colors,
                                onEdit={editor=EcoEditorRequest("debts",debt)},
                                onDelete={remove("debts",debt)})
                        }
                        item {
                            Text("Кредиты · "+activeLoans.size,
                                color=colors.goldSoft,fontWeight=FontWeight.Bold,fontSize=16.sp)
                        }
                        if(activeLoans.isEmpty()) item {EcoEmpty("Активных кредитов пока нет",colors)}
                        items(activeLoans,key={"loan-"+it.ecoText("id")}){loan->
                            EcoObligationCard("loans",loan,colors,
                                onEdit={editor=EcoEditorRequest("loans",loan)},
                                onDelete={remove("loans",loan)})
                        }
                        if(closedDebts.isNotEmpty()||closedLoans.isNotEmpty()) {
                            item(key="closed-obligations") {
                                EcoPanel(colors) {
                                    Row(Modifier.fillMaxWidth().clickable { closedOpen=!closedOpen }
                                        .padding(vertical=3.dp),
                                        verticalAlignment=Alignment.CenterVertically) {
                                        Icon(Icons.Default.Inventory2,null,tint=colors.gold,
                                            modifier=Modifier.size(19.dp))
                                        Spacer(Modifier.width(10.dp))
                                        Text("Закрытые",Modifier.weight(1f),
                                            fontSize=15.sp,fontWeight=FontWeight.SemiBold,color=colors.text)
                                        Text((closedDebts.size+closedLoans.size).toString(),
                                            fontSize=12.sp,color=colors.muted)
                                        Spacer(Modifier.width(7.dp))
                                        Icon(if(closedOpen)Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                                            "Свернуть или раскрыть закрытые записи",tint=colors.muted)
                                    }
                                }
                            }
                            if(closedOpen) {
                                if(closedDebts.isNotEmpty()) {
                                    item {Text("Закрытые долги",fontSize=14.sp,color=colors.muted,
                                        fontWeight=FontWeight.SemiBold)}
                                    items(closedDebts,key={"closed-debt-"+it.ecoText("id")}){debt->
                                        EcoObligationCard("debts",debt,colors,
                                            onEdit={editor=EcoEditorRequest("debts",debt)},
                                            onDelete={remove("debts",debt)})
                                    }
                                }
                                if(closedLoans.isNotEmpty()) {
                                    item {Text("Закрытые кредиты",fontSize=14.sp,color=colors.muted,
                                        fontWeight=FontWeight.SemiBold)}
                                    items(closedLoans,key={"closed-loan-"+it.ecoText("id")}){loan->
                                        EcoObligationCard("loans",loan,colors,
                                            onEdit={editor=EcoEditorRequest("loans",loan)},
                                            onDelete={remove("loans",loan)})
                                    }
                                }
                            }
                        }
                    }
                    "categories" -> {
                        item {EcoPanel(colors) {
                            EcoPanelHeader("Категории","Категории доходов и расходов используются в операциях и отчётах.",
                                "Добавить",colors,{editor=EcoEditorRequest("categories")})
                        }}
                        listOf("EXPENSE","INCOME").forEach { kind ->
                            item {
                                EcoPanel(colors) {
                                    Text(if(kind=="EXPENSE")"Категории расходов" else "Категории доходов",
                                        fontSize=17.sp,color=colors.text,fontWeight=FontWeight.SemiBold)
                                    Spacer(Modifier.height(5.dp))
                                    ecoCategories(current,kind).forEach { name ->
                                        val custom=current.ecoItems("categories").firstOrNull {
                                            it.ecoText("kind")==kind && it.ecoText("name")==name
                                        }
                                        Row(Modifier.fillMaxWidth().heightIn(min=42.dp).padding(vertical=5.dp),
                                            verticalAlignment=Alignment.CenterVertically) {
                                            Icon(if(kind=="EXPENSE")Icons.Default.NorthEast else Icons.Default.SouthWest,null,
                                                tint=colors.gold,modifier=Modifier.size(18.dp))
                                            Spacer(Modifier.width(9.dp))
                                            Text(name,Modifier.weight(1f),fontSize=15.sp,color=colors.text)
                                            if(custom==null)Text("Базовая",fontSize=11.sp,color=colors.muted)
                                            else IconButton(onClick={remove("categories",custom)}) {
                                                Icon(Icons.Default.Delete,"Удалить категорию",
                                                    Modifier.size(17.dp),tint=colors.muted)
                                            }
                                        }
                                        HorizontalDivider(color=colors.outline,thickness=.5.dp)
                                    }
                                    EcoInlineAction("+ Своя категория",colors) {
                                        editor=EcoEditorRequest("categories",buildJsonObject{put("kind",kind)})
                                    }
                                }
                            }
                        }
                    }
                }
                item {
                    Text("Экономыч AI · Персональные данные видны только владельцу аккаунта. RUB · Учёт вручную.",
                        Modifier.fillMaxWidth().padding(top=8.dp),textAlign=TextAlign.Center,
                        fontSize=10.sp,color=colors.muted)
                }
            }
            }
            }
            if(economicScrimAlpha>0.001f && editor==null){
                Box(Modifier.matchParentSize().background(
                    Color.Black.copy(alpha=economicScrimAlpha)))
            }
            if(editor==null) {
                Box(Modifier.align(Alignment.BottomEnd).padding(end=18.dp,bottom=18.dp)) {
                    NativeHoldActionButton(
                        accent=colors.gold,foreground=Color.White,
                        waiting=voiceAwaiting,onVoice=onQuickVoice,
                        onMenuVisibilityChange={economicMenuOpen=it},
                        actions=listOf(
                            NativeHoldAction("Добавить операцию",Icons.Default.SwapHoriz){editor=EcoEditorRequest("operations")},
                            NativeHoldAction("Добавить счёт",Icons.Default.AccountBalanceWallet){editor=EcoEditorRequest("accounts")},
                            NativeHoldAction("Добавить кредит",Icons.Default.CreditCard){editor=EcoEditorRequest("loans")},
                            NativeHoldAction("Добавить долг",Icons.Default.MenuBook){editor=EcoEditorRequest("debts")}
                        )
                    )
                }
            }
        }
        if(adjustmentNotice.isNotBlank()){
            Surface(Modifier.align(Alignment.TopCenter).padding(horizontal=12.dp,vertical=8.dp),
                color=if(dark)Color(0xFF25352B) else Color(0xFFE7F6EB),shape=RoundedCornerShape(14.dp),shadowElevation=6.dp){
                Row(Modifier.padding(horizontal=12.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
                    Icon(Icons.Default.Check,null,tint=colors.green)
                    Text(adjustmentNotice,Modifier.weight(1f).padding(horizontal=8.dp),color=colors.text,fontSize=13.sp)
                    IconButton(onClick={adjustmentNotice=""}){Icon(Icons.Default.Close,"Закрыть",tint=colors.muted)}
                }
            }
        }
        if(showAbout)NativeCapabilitiesDialog(CapabilitiesKind.ECONOMIC,dark){showAbout=false}
        metricDetail?.let { kind ->
            if(current!=null) NativeEconomicMetricDialog(kind,current,api,colors,dark,onClose={metricDetail=null})
        }
        if(filtersOpen && current!=null) {
            // Separate anchored sheet: filter controls do not alter the operations list height.
            ModalBottomSheet(
                onDismissRequest={filtersOpen=false},
                sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),
                sheetGesturesEnabled=true,
                containerColor=colors.panel,contentColor=colors.text,
                dragHandle={BottomSheetDefaults.DragHandle(color=colors.muted)}
            ) {
                Column(Modifier.fillMaxWidth().height(425.dp).navigationBarsPadding()
                    .padding(horizontal=18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,
                        verticalAlignment=Alignment.CenterVertically) {
                        Text("Фильтры операций",style=MaterialTheme.typography.titleMedium,
                            color=colors.text,fontWeight=FontWeight.Bold)
                        TextButton(onClick={kindFilter="";accountFilter="";categoryFilter=""}){
                            Text("Сбросить",color=if(dark)colors.gold else colors.goldSoft)
                        }
                    }
                    EcoSelect("Тип операции",kindFilter,
                        listOf("" to "Все типы","EXPENSE" to "Расходы","INCOME" to "Доходы",
                            "TRANSFER" to "Переводы","DEBTS" to "Долговые операции"),colors){kindFilter=it}
                    EcoOperationChoices("Счёт",accountFilter,
                        listOf("" to "Все счета")+
                            current.ecoItems("accounts").map { it.ecoText("id") to it.ecoText("name") },
                        colors){accountFilter=it}
                    EcoSelect("Категория",categoryFilter,listOf("" to "Все категории")+
                        (ecoCategories(current,"EXPENSE")+ecoCategories(current,"INCOME")+listOf("Долги","Корректировка"))
                            .distinct().map { it to it },colors){categoryFilter=it}
                    Button(onClick={filtersOpen=false},modifier=Modifier.fillMaxWidth(),
                        colors=ButtonDefaults.buttonColors(
                            containerColor=if(dark) colors.gold else colors.goldSoft)){
                        Text("Готово",color=if(dark) Color(0xFF281703) else Color.White)
                    }
                }
            }
        }
        if(editor!=null && current!=null) {
            val request=editor!!
            EcoEditorSheet(
                request=request,snapshot=current,user=economicUser,colors=colors,
                saving=busy,externalError=if(offlineMode)"Офлайн: изменения доступны после подключения к интернету." else error,
                onDismiss={if(!busy){editor=null;error=""}},
                onSubmit={body->mutate(request.resource,request.record?.takeIf { it.ecoText("id").isNotBlank() },body)},
                onCreateCategory={kind,name,done->
                    if(offlineMode)done(null,"Для создания категории подключитесь к интернету.") else scope.launch {
                        try {
                            val result=api.economicCreate("categories",
                                buildJsonObject{put("kind",kind);put("name",name)})
                            done(result.ecoObject("category").ecoText("name"),null)
                            refresh()
                        }catch(cause:Exception){done(null,readableEconomicError(cause))}
                    }
                }
            )
        }
        removing?.let { selection ->
            AlertDialog(
                onDismissRequest={removing=null},
                title={Text("Удалить запись?",color=colors.text)},
                text={Text(when{
                    selection.resource=="operations"&&selection.record.ecoText("debtPhase")=="FUNDING"->"Будет отменено получение или выдача денег и удалён связанный долг."
                    selection.resource=="operations"&&selection.record.ecoText("debtPhase")=="SETTLEMENT"->"Погашение будет отменено, долг снова станет непогашенным."
                    selection.resource=="operations"&&selection.record.ecoBool("isAdjustment")->"Корректировка остатка счёта будет отменена."
                    else->"Это действие нельзя отменить."
                },color=colors.muted)},
                confirmButton={
                    TextButton(enabled=!busy,onClick={
                        if(busy)return@TextButton
                        if(offlineMode){removing=null;error="Для удаления финансовых записей подключитесь к интернету.";return@TextButton}
                        busy=true
                        scope.launch {
                            try {
                                api.economicDelete(selection.resource,selection.record.ecoText("id"))
                                removing=null;error="";refresh()
                            }catch(cause:Exception){error=readableEconomicError(cause);removing=null}
                            finally{busy=false}
                        }
                    }) { Text("Удалить",color=Color(0xFFE58467)) }
                },
                dismissButton={TextButton(onClick={removing=null}){Text("Отмена",color=colors.goldSoft)}},
                containerColor=colors.panel
            )
        }
    }
}

private fun Modifier.ecoTile(colors:EcoColors):Modifier {
    val shape=RoundedCornerShape(21.dp)
    return dashboardCardShadow(shape,light=colors.background!=Color.Black).clip(shape)
}

@Composable
internal fun EcoPanel(colors: EcoColors, modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().ecoTile(colors).background(colors.panel)
        .border(1.dp,if(colors.background==Color.Black)Color.Transparent else colors.outline,RoundedCornerShape(21.dp)).padding(15.dp),
        content=content)
}
@Composable
private fun EcoHero(colors: EcoColors) {
    EcoPanel(colors) {
        Text("ФИНАНСЫ ПОД КОНТРОЛЕМ",color=colors.goldSoft,fontSize=10.sp,
            fontWeight=FontWeight.Bold,letterSpacing=1.1.sp)
        Spacer(Modifier.height(10.dp))
        Text("Счета, расходы, долги и кредиты",color=colors.text,
            fontWeight=FontWeight.Bold,fontSize=19.sp,lineHeight=24.sp)
        Spacer(Modifier.height(8.dp))
        Text("Все данные синхронизированы с вашим аккаунтом Планировыча.",
            color=colors.muted,fontSize=12.sp,lineHeight=17.sp,
            modifier=Modifier)
    }
}
@Composable
private fun EcoStat(title:String,minor:String,subtitle:String,colors:EcoColors,
    modifier:Modifier,positive:Boolean,onClick:()->Unit) {
    val light=colors.background==Color(0xFFF7F8FA)
    val expense=title.startsWith("Расходы")
    Column(modifier.heightIn(min=136.dp).ecoTile(colors)
        .semantics { contentDescription = subtitle }
        .background(colors.panel).clickable(onClick=onClick)
        .border(1.dp,if(light)colors.outline else Color.Transparent,RoundedCornerShape(21.dp))
        .padding(15.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Icon(when {positive->Icons.Default.SouthWest;expense->Icons.Default.NorthEast
            else->Icons.Default.AccountBalanceWallet},null,tint=colors.gold,modifier=Modifier.size(25.dp))
        Spacer(Modifier.height(2.dp))
        Text(title,color=colors.muted,fontSize=12.sp,lineHeight=16.sp,maxLines=2)
        Text(ecoWholeRubles(minor),fontWeight=FontWeight.Bold,fontSize=19.sp,
            maxLines=2,color=if(positive)colors.green else if(expense)colors.goldSoft else colors.text)
        Spacer(Modifier.weight(1f))
    }
}
@Composable
private fun EcoTopCategoryStat(category:String,minor:String,colors:EcoColors,modifier:Modifier,onClick:()->Unit) {
    val light=colors.background==Color(0xFFF7F8FA)
    Column(modifier.heightIn(min=136.dp).ecoTile(colors)
        .background(colors.panel).clickable(onClick=onClick)
        .border(1.dp,if(light)colors.outline else Color.Transparent,RoundedCornerShape(21.dp))
        .padding(15.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
        Icon(Icons.Default.PieChart,null,tint=colors.gold,modifier=Modifier.size(25.dp))
        Spacer(Modifier.height(6.dp))
        Text("Главная категория",color=colors.muted,fontSize=12.sp,lineHeight=16.sp,maxLines=2)
        Text(category.ifBlank { "Нет расходов" },color=colors.text,fontSize=18.sp,
            fontWeight=FontWeight.Bold,maxLines=2,overflow=TextOverflow.Ellipsis)
        Text(ecoWholeRubles(minor),fontSize=12.sp,color=colors.muted,maxLines=1)
    }
}
@Composable
private fun EcoPanelHeader(title:String,subtitle:String,action:String,colors:EcoColors,onAction:()->Unit) {
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.Top) {
        Column(Modifier.weight(1f)) {
            Text(title,color=colors.text,fontSize=17.sp,fontWeight=FontWeight.SemiBold)
            if(subtitle.isNotBlank()) Text(subtitle,fontSize=12.sp,lineHeight=17.sp,color=colors.muted,
                modifier=Modifier.padding(top=6.dp))
        }
        TextButton(onClick=onAction,contentPadding=PaddingValues(0.dp)) {
            Text(action,fontSize=12.sp,fontWeight=FontWeight.SemiBold,color=colors.goldSoft)
        }
    }
}
@Composable
private fun EcoAccountSummary(account:JsonObject,colors:EcoColors,modifier:Modifier=Modifier,onEdit:()->Unit) {
    val credit=account.ecoText("accountType")=="CREDIT_CARD"
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClickLabel="Изменить счёт",onClick=onEdit)
        .heightIn(min=40.dp),verticalAlignment=Alignment.CenterVertically,
        horizontalArrangement=Arrangement.spacedBy(9.dp)) {
        Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(colors.gold.copy(alpha=.12f)),
            contentAlignment=Alignment.Center) {
            Icon(if(credit)Icons.Default.CreditCard else Icons.Default.AccountBalanceWallet,
                null,tint=colors.gold,modifier=Modifier.size(21.dp))
        }
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)) {
            Text(account.ecoText("name")+(if(account.ecoBool("isPrimary"))" ★" else ""),
                color=colors.text,fontWeight=FontWeight.SemiBold,fontSize=15.sp,maxLines=2,
                overflow=TextOverflow.Ellipsis)
            Text(if(credit)"Кредитная карта" else "Денежный счёт",fontSize=11.sp,color=colors.muted)
            if(credit) Text("Лимит: "+ecoRubles(account.ecoText("creditLimitMinor")),fontSize=11.sp,color=colors.muted)
        }
        Text(ecoRubles(account.ecoText("balanceMinor")),color=colors.text,
            fontWeight=FontWeight.SemiBold,fontSize=14.sp,textAlign=TextAlign.End,
            modifier=Modifier.widthIn(max=114.dp))
    }
}
@Composable
private fun EcoMiniAccountTile(account:JsonObject,colors:EcoColors,onEdit:()->Unit) {
    EcoAccountSummary(account,colors,onEdit=onEdit)
}
@Composable
private fun EcoQuickAction(label:String,colors:EcoColors,add:Boolean=true,onClick:()->Unit) {
    OutlinedButton(onClick=onClick,border=BorderStroke(1.dp,colors.gold.copy(alpha=.25f)),
        contentPadding=PaddingValues(horizontal=12.dp,vertical=7.dp)) {
        if(add) {
            Icon(Icons.Default.Add,null,tint=colors.goldSoft,modifier=Modifier.size(17.dp))
            Spacer(Modifier.width(5.dp))
        }
        Text(label,color=colors.goldSoft,fontSize=11.sp,fontWeight=FontWeight.Medium)
    }
}
@Composable
internal fun EcoInlineAction(text:String,colors:EcoColors,onClick:()->Unit) {
    TextButton(onClick=onClick,contentPadding=PaddingValues(horizontal=2.dp,vertical=5.dp)) {
        Text(text,color=colors.goldSoft,fontSize=13.sp,fontWeight=FontWeight.Medium)
    }
}
@Composable
private fun EcoEmpty(text:String,colors:EcoColors){
    Text(text,Modifier.fillMaxWidth().padding(vertical=23.dp),textAlign=TextAlign.Center,
        color=colors.muted,fontSize=12.sp)
}
@Composable
private fun EcoSectionActions(subtitle:String,colors:EcoColors,buttons:List<Pair<String,()->Unit>>) {
    Column {
        Text(subtitle,fontSize=12.sp,color=colors.muted)
        if(buttons.isNotEmpty()) Row(horizontalArrangement=Arrangement.spacedBy(13.dp)) {
            buttons.forEach { (label,click) ->
                EcoInlineAction("+ "+label,colors,click)
            }
        }
    }
}
@Composable
internal fun EcoOperationRow(op:JsonObject,snapshot:JsonObject,colors:EcoColors,
    onEdit:(JsonObject,String)->Unit,onDelete:()->Unit,standalone:Boolean=false) {
    val kind=op.ecoText("kind")
    val credit=kind in listOf("INCOME","DEBT_BORROWED","DEBT_RETURNED")
    val debit=kind in listOf("EXPENSE","DEBT_LENT","DEBT_REPAID")
    val source=snapshot.ecoItems("accounts").firstOrNull { it.ecoText("id")==op.ecoText("sourceAccountId") }
        .ecoText("name").ifBlank{op.ecoText("accountName").ifBlank{"Счёт"}}
    val target=snapshot.ecoItems("accounts").firstOrNull { it.ecoText("id")==op.ecoText("targetAccountId") }
        .ecoText("name").ifBlank{"Счёт"}
    val linked=snapshot.ecoItems("debts").firstOrNull{it.ecoText("id")==op.ecoText("debtId")}
    val light=colors.background==Color(0xFFF7F8FA)
    val amountColor=if(credit)colors.green else if(debit)
        (if(light)Color(0xFFAE542F) else Color(0xFFE9AD8E)) else colors.text
    Row(Modifier.fillMaxWidth().clickable {
        if(op.ecoText("debtId").isNotBlank()) {
            if(linked!=null) onEdit(linked,"debts") else onEdit(op,"missing-debt")
        } else if(!op.ecoBool("isAdjustment")) onEdit(op,"operations")
    }.padding(vertical=if(standalone) 0.dp else 9.dp),verticalAlignment=Alignment.CenterVertically,
        horizontalArrangement=Arrangement.spacedBy(11.dp)) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(10.dp))
            .background(if(light) {
                if(credit)Color(0xFFE3F6E9) else if(debit)Color(0xFFFFF0DF)
                else Color(0xFFE9ECF8)
            } else {
                if(credit)colors.green.copy(alpha=.13f) else if(debit)colors.gold.copy(alpha=.13f) else colors.panel2
            }),
            contentAlignment=Alignment.Center) {
            Icon(if(credit)Icons.Default.SouthWest else if(debit)Icons.Default.NorthEast
                else Icons.Default.SwapHoriz,null,tint=if(light) {
                    if(credit)Color(0xFF23824C) else if(debit)Color(0xFFB16D22)
                    else Color(0xFF5755A0)
                } else if(credit)Color(0xFF9CE0B0)
                    else if(debit)colors.gold else Color(0xFFB3BDFA),
                modifier=Modifier.size(22.dp))
        }
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)) {
            Text(op.ecoText("title"),maxLines=1,overflow=TextOverflow.Ellipsis,
                color=colors.text,fontWeight=FontWeight.SemiBold,fontSize=14.sp,lineHeight=18.sp)
            Text(ecoDateLabel(op.ecoText("occurredAt"))+" · "+
                (if(kind=="TRANSFER")source+" → "+target else (if(op.ecoBool("isAdjustment"))"Корректировка" else ecoKindLabel(kind))+" · "+
                    (if(op.ecoText("debtId").isNotBlank())"Долги · " else
                        op.ecoText("category").takeIf{it.isNotBlank()}?.plus(" · ").orEmpty())+source),
                maxLines=1,overflow=TextOverflow.Ellipsis,fontSize=12.sp,lineHeight=16.sp,color=colors.muted)
        }
        Text((if(credit)"+" else if(debit)"−" else "")+ecoRubles(op.ecoText("amountMinor")),
            fontSize=13.sp,color=if(credit)amountColor else colors.text,fontWeight=FontWeight.SemiBold,
            textAlign=TextAlign.End,modifier=Modifier.widthIn(max=108.dp))
        run {
            IconButton(onClick=onDelete,modifier=Modifier.size(32.dp)) {
                Icon(Icons.Default.Delete,"Удалить",Modifier.size(19.dp),tint=colors.muted)
            }
        }
    }
    if(!standalone) HorizontalDivider(color=colors.outline,thickness=.5.dp)
}
@Composable
private fun EcoObligationPreview(resource:String,record:JsonObject,colors:EcoColors,onClick:()->Unit) {
    val debt=resource=="debts"
    val estimate=if(debt)null else ecoLoanEstimate(record)
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(13.dp))
        .background(colors.panel2).border(1.dp,colors.outline,RoundedCornerShape(13.dp))
        .clickable(onClick=onClick).padding(12.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Icon(if(debt)Icons.Default.MenuBook else Icons.Default.CreditCard,null,
                modifier=Modifier.size(16.dp),tint=colors.gold)
            Spacer(Modifier.width(6.dp))
            Text(if(debt){if(record.ecoText("direction")=="OWE")"Я должен" else "Мне должны"}
                else "Кредит",color=colors.goldSoft,fontSize=11.sp)
        }
        Text(record.ecoText(if(debt)"counterparty" else "name"),fontSize=13.sp,
            color=colors.text,fontWeight=FontWeight.SemiBold)
        Text(if(debt)ecoRubles(record.ecoText("amountMinor"))
            else ecoRubles((record.ecoText("monthlyPaymentOverrideMinor").ifBlank {
                estimate?.monthly.toString()
            }))+" / мес.",fontSize=12.sp,color=colors.text)
        EcoPaymentProgress(record.ecoText("paidMinor"),
            if(debt)record.ecoText("amountMinor") else estimate!!.total.toString(),colors)
    }
}
@Composable
private fun EcoPaymentProgress(paid:String,total:String,colors:EcoColors) {
    val progress=ecoProgress(paid,total)
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
        Text("Внесено "+ecoRubles(paid)+" из "+ecoRubles(total),
            fontSize=10.sp,color=colors.muted,maxLines=1)
        Text((progress*100).toInt().toString()+"%",fontSize=10.sp,color=colors.goldSoft)
    }
    // Simple filled track instead of Material3's built-in trailing stop-indicator dot.
    Box(Modifier.fillMaxWidth().height(5.dp).clip(CircleShape).background(colors.outline)) {
        Box(Modifier.fillMaxWidth(progress).fillMaxHeight().background(colors.gold))
    }
}
@Composable
private fun EcoObligationCard(resource:String,record:JsonObject,colors:EcoColors,
    onEdit:()->Unit,onDelete:()->Unit) {
    val debt=resource=="debts"
    val estimate=if(debt)null else ecoLoanEstimate(record)
    var expanded by remember(record.ecoText("id")) { mutableStateOf(false) }
    EcoPanel(colors) {
        Row(Modifier.fillMaxWidth().clickable(onClick=onEdit),verticalAlignment=Alignment.CenterVertically,
            horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            Icon(if(debt)Icons.Default.MenuBook else Icons.Default.CreditCard,null,
                tint=colors.gold,modifier=Modifier.size(21.dp))
            Text(record.ecoText(if(debt)"counterparty" else "name"),fontWeight=FontWeight.SemiBold,
                fontSize=16.sp,color=colors.text,modifier=Modifier.weight(1f))
            if(record.ecoBool("isClosed"))Text("Закрыт",color=colors.muted,fontSize=11.sp)
            IconButton(onClick={expanded=!expanded},modifier=Modifier.size(36.dp)) {
                Icon(if(expanded)Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                    "Подробности",tint=colors.muted)
            }
        }
        Spacer(Modifier.height(7.dp))
        Text(if(debt){if(record.ecoText("direction")=="OWE")"Я должен" else "Мне должны"}
            else "Тело кредита: "+ecoRubles(record.ecoText("principalMinor")),
            fontSize=13.sp,color=if(debt)colors.muted else colors.text)
        if(!debt) Text((record.ecoNumber("annualRateBps")/100.0).toString()+"% годовых",
            fontSize=12.sp,color=colors.muted)
        Spacer(Modifier.height(8.dp))
        EcoPaymentProgress(record.ecoText("paidMinor"),
            if(debt)record.ecoText("amountMinor") else estimate!!.total.toString(),colors)
        if(expanded) {
            Spacer(Modifier.height(12.dp))
            if(debt) {
                Text(if(record.ecoText("dueAt").isNotBlank())"Вернуть до "+ecoDateLabel(record.ecoText("dueAt"))
                    else "Срок не указан",fontSize=12.sp,color=colors.muted)
                Text(if(record.ecoBool("postedToAccount"))"Учтён на счёте" else "Без движения по счёту",
                    fontSize=12.sp,color=colors.muted)
            } else {
                Column(verticalArrangement=Arrangement.spacedBy(9.dp)) {
                    Row(horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                        EcoLoanMetric("Платёж в месяц",ecoRubles(record.ecoText("monthlyPaymentOverrideMinor").ifBlank{estimate!!.monthly.toString()}),
                            colors,Modifier.weight(1f))
                        EcoLoanMetric("Ставка",(record.ecoNumber("annualRateBps")/100.0).toString()+"% годовых",
                            colors,Modifier.weight(1f))
                    }
                    Row(horizontalArrangement=Arrangement.spacedBy(9.dp)) {
                        EcoLoanMetric("Срок",record.ecoNumber("termMonths").toString()+" мес.",colors,Modifier.weight(1f))
                        EcoLoanMetric("Переплата (оценка)",ecoRubles(estimate!!.overpay.toString()),colors,Modifier.weight(1f))
                    }
                    EcoLoanMetric("Всего выплат (оценка)",ecoRubles(estimate!!.total.toString()),colors)
                }
                Text("Начало: "+ecoDateLabel(record.ecoText("startDate"))+
                    " · "+if(record.ecoText("paymentDate").isNotBlank())
                        "Платёж: "+ecoDay(record.ecoText("paymentDate")).takeLast(2)+"-го числа"
                    else "Дата платежа не задана",fontSize=11.sp,color=colors.muted)
                Text("Без комиссий, страховок и досрочного погашения.",fontSize=11.sp,color=colors.muted)
            }
            if(record.ecoText("note").isNotBlank())Text(record.ecoText("note"),fontSize=12.sp,color=colors.muted)
            Row(verticalAlignment=Alignment.CenterVertically) {
                EcoInlineAction("Изменить",colors,onEdit)
                IconButton(onClick=onDelete) {
                    Icon(Icons.Default.Delete,"Удалить",tint=colors.muted,modifier=Modifier.size(19.dp))
                }
            }
        }
    }
}

@Composable
private fun EcoLoanMetric(label:String,value:String,colors:EcoColors,modifier:Modifier=Modifier) {
    Column(modifier,verticalArrangement=Arrangement.spacedBy(2.dp)) {
        Text(label,fontSize=10.sp,color=colors.muted,lineHeight=13.sp)
        Text(value,fontSize=12.sp,color=colors.text,fontWeight=FontWeight.Medium,
            maxLines=2,overflow=TextOverflow.Ellipsis,lineHeight=15.sp)
    }
}

@Composable
private fun EcoOperationsFilterButton(count:Int,colors:EcoColors,onClick:()->Unit){
    IconButton(onClick=onClick){
        Box(Modifier.size(36.dp),contentAlignment=Alignment.Center){
            Icon(Icons.Default.FilterList,"Фильтры операций: "+count,tint=if(count>0)colors.gold else colors.goldSoft)
            if(count>0)Box(Modifier.align(Alignment.TopEnd).size(16.dp).background(colors.gold,CircleShape),contentAlignment=Alignment.Center){
                Text(count.toString(),fontSize=9.sp,color=Color(0xFF281703),fontWeight=FontWeight.Bold)
            }
        }
    }
}
@Composable
private fun EcoOperationTotals(totals:JsonObject?,loading:Boolean,colors:EcoColors,
    modifier:Modifier=Modifier.fillMaxWidth()){
    if(totals==null){
        Text(if(loading)"Загружаем итог…" else "Итог недоступен",
            modifier=modifier.padding(vertical=8.dp),color=colors.muted,fontSize=11.sp)
        return
    }
    Column(modifier.padding(vertical=8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
        listOf("Получено" to "receivedMinor","Потрачено" to "spentMinor","Итого" to "netMinor").forEach{(label,key)->
            val raw=totals.ecoText(key).ifBlank{"0"}
            val sign=when(key){"receivedMinor"->"+";"spentMinor"->"−";else->if(raw.startsWith("-")||raw=="0")"" else "+"}
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,
                horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                Text(label,Modifier.weight(1f),color=colors.muted,fontSize=14.sp)
                Text(sign+ecoRubles(raw),color=when(key){"receivedMinor"->colors.green;"spentMinor"->colors.goldSoft
                    else->if(raw.startsWith("-"))Color(0xFFEF7777) else colors.green},fontSize=14.sp,
                    fontWeight=FontWeight.SemiBold,textAlign=TextAlign.End)
            }
        }
    }
}
