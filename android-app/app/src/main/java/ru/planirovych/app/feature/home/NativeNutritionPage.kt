package ru.planirovych.app.feature.home

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.NetworkModule
import java.time.*
import java.util.UUID

private val nuTabs=listOf("overview" to "Обзор","diary" to "Дневник питания","calendar" to "Календарь","dishes" to "Мои блюда")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeNutritionPage(userId:String?,timeZone:String?,dark:Boolean,active:Boolean,offline:Boolean,workspaceRevision:Long=0){
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    val scope=rememberCoroutineScope()
    val colors=remember(dark){nutritionColors(dark)}
    val zone=remember(timeZone){runCatching{ZoneId.of(timeZone?:ZoneId.systemDefault().id)}.getOrDefault(ZoneId.systemDefault())}
    var today by remember(zone){mutableStateOf(LocalDate.now(zone))}
    var day by remember(userId,zone){mutableStateOf(today)}
    var anchor by remember(userId,zone){mutableStateOf(today)}
    var mode by remember(userId){mutableStateOf("month")}
    var section by remember(userId){mutableStateOf("overview")}
    var revision by remember(userId){mutableIntStateOf(0)}
    var snapshot by remember(userId){mutableStateOf<JsonObject?>(null)}
    var snapshotDay by remember(userId){mutableStateOf<LocalDate?>(null)}
    var calendar by remember(userId){mutableStateOf<JsonObject?>(null)}
    var calendarKey by remember(userId){mutableStateOf("")}
    val noticePrefs=remember(context){context.getSharedPreferences("nutrition_goal_notices",android.content.Context.MODE_PRIVATE)}
    var notice by remember(userId){mutableStateOf<Pair<String,String>?>(null)}
    var waterBaseline by remember(userId){mutableStateOf<Triple<LocalDate,Double?,Double>?>(null)}
    var reminders by remember(userId){mutableStateOf<List<JsonObject>>(emptyList())}
    var loading by remember(userId){mutableStateOf(true)}
    var calendarLoading by remember(userId){mutableStateOf(false)}
    var pulling by remember(userId){mutableStateOf(false)}
    var error by remember(userId){mutableStateOf("")}
    var editorError by remember(userId){mutableStateOf("")}
    var editor by remember(userId){mutableStateOf<NutritionEditorRequest?>(null)}
    var metric by remember(userId){mutableStateOf<String?>(null)}
    var removeDish by remember(userId){mutableStateOf<JsonObject?>(null)}
    var saving by remember(userId){mutableStateOf(false)}
    var chat by remember(userId){mutableStateOf(false)}
    var chatMessages by remember(userId){mutableStateOf<List<JsonObject>>(emptyList())}
    var chatBusy by remember(userId){mutableStateOf(false)}
    var chatError by remember(userId){mutableStateOf("")}
    var autoApply by remember(userId){mutableStateOf(false)}
    var preferenceBusy by remember(userId){mutableStateOf(false)}
    var draft by remember(userId){mutableStateOf("")}
    var photo by remember(userId){mutableStateOf<JsonObject?>(null)}
    var photoBusy by remember(userId){mutableStateOf(false)}
    var lastRequest by remember(userId){mutableStateOf<Pair<String,String>?>(null)}
    val range=nuRange(anchor,mode)
    val period=range.first().toString()+":"+range.last()
    val displayed=snapshot.takeIf{snapshotDay==day}
    val displayedCalendar=calendar.takeIf{calendarKey==period}
    val canWrite=active&&!offline&&!userId.isNullOrBlank()
    fun refresh(){revision++}
    fun open(request:NutritionEditorRequest){if(canWrite&&!saving){editorError="";editor=request}}
    fun closeEditor(){if(!saving){editor=null;editorError=""}}
    suspend fun reloadHistory(){
        chatMessages=api.nutritionHistory().ecoItems("messages")
    }
    suspend fun reloadReminders(){reminders=api.nutritionReminders().ecoItems("notifications")}
    LaunchedEffect(active,userId,zone){
        if(!active||userId.isNullOrBlank())return@LaunchedEffect
        while(true){today=LocalDate.now(zone);delay(30_000)}
    }
    LaunchedEffect(today,section){if(section=="overview")day=today}
    LaunchedEffect(active,userId,day,revision,workspaceRevision,offline){
        if(!active)return@LaunchedEffect
        if(userId.isNullOrBlank()){snapshot=null;loading=false;error="Войдите в аккаунт Планировыча.";return@LaunchedEffect}
        if(offline){loading=false;pulling=false;error="Нет подключения. Изменения недоступны.";return@LaunchedEffect}
        loading=true;error=""
        try{
            check(api.me().user.id==userId){"Аккаунт изменился. Откройте приложение заново."}
            val data=api.nutritionDay(day.toString())
            snapshot=data;snapshotDay=day
            if(day==today){
                val goal=data.ecoObject("goals").nuNumber("waterMl")
                val total=data.ecoObject("total").nuNumber("waterMl")?:0.0
                val before=waterBaseline
                val key=userId+":"+day+":water"
                if(before!=null&&before.first==day&&goal!=null&&goal>0&&before.second==goal&&before.third<goal&&total>=goal&&!noticePrefs.getBoolean(key,false)){
                    noticePrefs.edit().putBoolean(key,true).apply()
                    notice="Цель по воде выполнена!" to "Вода: "+nuFmt(total)+" мл"
                }
                waterBaseline=Triple(day,goal,total)
            }
        }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c)}
        finally{loading=false;pulling=false}
    }
    LaunchedEffect(active,userId,section,period,revision,workspaceRevision,offline){
        if(!active||section!="calendar"||offline||userId.isNullOrBlank())return@LaunchedEffect
        calendarLoading=true
        try{
            check(api.me().user.id==userId){"Аккаунт изменился"}
            calendar=api.nutritionCalendar(range.first().toString(),range.last().toString());calendarKey=period
        }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c)}
        finally{calendarLoading=false}
    }
    LaunchedEffect(active,userId,revision,workspaceRevision,offline){
        if(!active||offline||userId.isNullOrBlank())return@LaunchedEffect
        try{
            check(api.me().user.id==userId)
            val strike=api.nutritionStrike()
            val key=userId+":"+strike.ecoText("today")+":strike"
            if(strike.ecoText("userId")==userId&&strike.ecoBool("qualified")&&!noticePrefs.getBoolean(key,false)){
                noticePrefs.edit().putBoolean(key,true).apply()
                notice="Ударный режим" to "Дневная цель по калориям выполнена."
            }
        }catch(c:CancellationException){throw c}catch(_:Exception){}
    }
    val lifecycle=androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(active,userId,revision,workspaceRevision,offline,lifecycle){
        if(!active||offline||userId.isNullOrBlank())return@LaunchedEffect
        lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED){
            while(true){
                try{check(api.me().user.id==userId);reloadReminders()}
                catch(c:CancellationException){throw c}catch(_:Exception){}
                delay(15_000)
            }
        }
    }
    LaunchedEffect(active,chat,userId,offline){
        if(!active||!chat||offline||userId.isNullOrBlank())return@LaunchedEffect
        try{check(api.me().user.id==userId);reloadHistory();autoApply=api.nutritionPreferences().ecoBool("autoApply")}
        catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
    }
    fun afterWrite(){
        editor=null;editorError="";error="";refresh()
    }
    fun submit(body:JsonObject){
        val request=editor?:return
        if(!canWrite||saving)return
        saving=true;editorError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                when{
                    request.proposal!=null->api.nutritionEditProposal(request.proposal.ecoText("id"),body)
                    request.type=="goals"->api.nutritionGoals(body)
                    request.type=="dish"->api.nutritionSaveDish(body)
                    request.record!=null->api.nutritionUpdate(request.record.ecoText("id"),body)
                    else->api.nutritionCreate(body)
                }
                afterWrite()
                if(chat)try{reloadHistory()}catch(c:CancellationException){throw c}catch(_:Exception){chatError="Запись сохранена. Обновите чат."}
            }catch(c:CancellationException){throw c}catch(c:Exception){editorError=nuError(c)}
            finally{saving=false}
        }
    }
    fun entryAction(record:JsonObject,confirm:Boolean){
        if(!canWrite||saving)return
        saving=true;editorError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                if(confirm)api.nutritionConfirm(record.ecoText("id"),buildJsonObject{}) else api.nutritionDelete(record.ecoText("id"))
                afterWrite()
            }catch(c:CancellationException){throw c}catch(c:Exception){editorError=nuError(c)}
            finally{saving=false}
        }
    }
    fun proposalAction(proposal:JsonObject,action:String){
        if(!canWrite||saving)return
        saving=true;error="";chatError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                val next=api.nutritionProposalAction(proposal.ecoText("id"),action,buildJsonObject{put("expectedUpdatedAt",proposal.ecoText("updatedAt"))})
                chatMessages=chatMessages.map{message->JsonObject(message+("nutritionProposals" to JsonArray(message.ecoItems("nutritionProposals").map{if(it.ecoText("id")==next.ecoText("id"))next else it})))}
                reminders=reminders.filterNot{it.ecoObject("proposal").ecoText("id")==proposal.ecoText("id")}
                refresh()
            }catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c);chatError=error;refresh()}
            finally{saving=false}
        }
    }
    fun editProposal(proposal:JsonObject){
        val payload=proposal.ecoObject("payload")?:return
        val d=runCatching{LocalDate.parse(payload.ecoText("day"))}.getOrDefault(day)
        open(NutritionEditorRequest(type=when(payload.ecoText("kind")){"goals"->"goals";"water"->"water";else->"food"},day=d,proposal=proposal))
    }
    fun openRecord(record:JsonObject){
        open(NutritionEditorRequest(type=if(record.ecoText("kind")=="water")"water" else "food",
            day=runCatching{LocalDate.parse(record.ecoText("day"))}.getOrDefault(day),record=record))
    }
    val photoPicker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){uri->
        if(uri!=null&&canWrite&&!chatBusy){
            photoBusy=true;chatError=""
            scope.launch{
                try{
                    photo=withContext(Dispatchers.IO){
                        val mime=context.contentResolver.getType(uri).orEmpty()
                        require(mime in listOf("image/jpeg","image/png","image/webp")){"Выберите JPEG, PNG или WebP"}
                        val bytes=context.contentResolver.openInputStream(uri)?.use{input->
                            val output=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192)
                            while(true){val n=input.read(buffer);if(n<0)break;require(output.size()+n<=8*1024*1024){"Фото должно быть не больше 8 МБ"};output.write(buffer,0,n)}
                            output.toByteArray()
                        }?:throw IllegalStateException("Не удалось открыть фото")
                        require(bytes.isNotEmpty()){"Фото пустое"}
                        buildJsonObject{put("name","food."+when(mime){"image/png"->"png";"image/webp"->"webp";else->"jpg"});put("mimeType",mime);put("size",bytes.size);put("contentBase64",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP))}
                    }
                    lastRequest=null
                }catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
                finally{photoBusy=false}
            }
        }
    }
    fun send(){
        if(!canWrite||chatBusy||photoBusy||(draft.isBlank()&&photo==null))return
        val text=draft.trim().ifBlank{"Распознай еду на фото и предложи запись в дневник."}
        val attached=photo
        val fingerprint=text+"|"+day+"|"+(attached?.hashCode()?:0)
        val requestId=lastRequest?.takeIf{it.first==fingerprint}?.second?:UUID.randomUUID().toString()
        lastRequest=fingerprint to requestId;chatBusy=true;chatError=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                val result=api.nutritionAsk(buildJsonObject{
                    put("question",text);put("clientRequestId",requestId);put("clientSurface","android")
                    put("projectId","nutrition-web-project");put("chatId","nutrition-web-chat")
                    put("projectTitle","Рационыч AI");put("chatTitle","Питание");put("nutritionDay",day.toString())
                    put("userTimeZone",zone.id);put("model","gpt-6-luna");put("history",JsonArray(emptyList()))
                    attached?.let{put("attachments",JsonArray(listOf(it)))}
                })
                // Successful write has already been committed on the server. Never retry
                // a successful paid request simply because the history GET failed.
                draft="";photo=null;lastRequest=null;refresh()
                try{reloadHistory()}
                catch(c:CancellationException){throw c}catch(_:Exception){
                    chatMessages=chatMessages+listOf(buildJsonObject{put("id",requestId);put("role","user");put("content",text)},
                        buildJsonObject{put("id",requestId+"-answer");put("role","assistant");put("content",result.ecoText("answer"));put("nutritionProposals",result["nutritionProposals"]?:JsonArray(emptyList()))})
                    chatError="Ответ получен. История пока не обновилась."
                }
            }catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
            finally{chatBusy=false}
        }
    }
    BackHandler(enabled=active&&chat&&editor==null){chat=false}
    if(!active)return
    Column(Modifier.fillMaxSize().background(colors.background).padding(horizontal=14.dp)){
        Row(Modifier.fillMaxWidth().padding(top=10.dp,bottom=8.dp),verticalAlignment=Alignment.CenterVertically){
            Column(Modifier.weight(1f)){
                Text("РАЦИОНЫЧ AI",fontSize=10.sp,fontWeight=FontWeight.Bold,letterSpacing=1.1.sp,color=colors.gold)
                Text(if(chat)"Помощник по питанию" else "Питание под контролем",fontSize=19.sp,fontWeight=FontWeight.Bold,color=colors.text)
            }
            IconButton(onClick={chat=!chat},modifier=Modifier.size(42.dp)){Icon(if(chat)Icons.Default.Close else Icons.Default.Forum,if(chat)"Закрыть чат" else "Рационыч AI",tint=colors.gold)}
            IconButton(onClick={refresh();if(chat&&canWrite)scope.launch{try{reloadHistory()}catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}}}){Icon(Icons.Default.Refresh,"Обновить",tint=colors.muted)}
        }
        if(chat){
            val listState=rememberLazyListState()
            LaunchedEffect(chatMessages.size){if(chatMessages.isNotEmpty())listState.scrollToItem(chatMessages.lastIndex)}
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                Text("Автоприменение записей",fontSize=12.sp,color=colors.muted,modifier=Modifier.weight(1f))
                Switch(checked=autoApply,enabled=canWrite&&!preferenceBusy,onCheckedChange={enabled->
                    preferenceBusy=true;scope.launch{
                        try{check(api.me().user.id==userId);autoApply=api.nutritionSetPreferences(buildJsonObject{put("autoApply",enabled)}).ecoBool("autoApply")}
                        catch(c:CancellationException){throw c}catch(c:Exception){chatError=nuError(c)}
                        finally{preferenceBusy=false}
                    }
                },colors=SwitchDefaults.colors(checkedTrackColor=colors.gold,checkedThumbColor=if(dark)Color(0xFF472537) else Color.White,checkedBorderColor=colors.gold,uncheckedTrackColor=if(dark)Color(0xFF3B3B42) else Color(0xFFE1DCE3),uncheckedThumbColor=if(dark)Color(0xFFCECAD2) else Color(0xFF736678),uncheckedBorderColor=if(dark)Color(0xFF918B99) else Color(0xFF938599)))
            }
            Text("Планы питания и напоминания всегда подтверждаются вручную.",fontSize=11.sp,color=colors.muted)
            LazyColumn(Modifier.weight(1f).fillMaxWidth(),state=listState,verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(vertical=10.dp)){
                if(chatMessages.isEmpty())item{EcoPanel(colors){Text("Расскажите, что съели, прикрепите фото или попросите запланировать питание.",color=colors.muted,fontSize=13.sp)}}
                items(chatMessages){message->
                    EcoPanel(colors){
                        Text(if(message.ecoText("role")=="user")"Вы" else "Рационыч",fontSize=11.sp,color=colors.gold,fontWeight=FontWeight.Bold)
                        Spacer(Modifier.height(5.dp));Text(message.ecoText("content"),fontSize=14.sp,color=colors.text)
                        message.ecoItems("nutritionProposals").forEach{proposal->
                            Spacer(Modifier.height(8.dp));NuProposalCard(proposal,colors,dark,canWrite&&!saving,{editProposal(proposal)},{proposalAction(proposal,it)})
                        }
                    }
                }
                if(chatBusy)item{Row(verticalAlignment=Alignment.CenterVertically){CircularProgressIndicator(Modifier.size(20.dp),color=colors.gold,strokeWidth=2.dp);Spacer(Modifier.width(10.dp));Text("Рационыч думает…",fontSize=13.sp,color=colors.muted)}}
            }
            if(chatError.isNotBlank())Text(chatError,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
            if(photo!=null)Row(verticalAlignment=Alignment.CenterVertically){Text("Фото еды прикреплено",modifier=Modifier.weight(1f),fontSize=12.sp,color=colors.gold);IconButton(onClick={photo=null;lastRequest=null},enabled=!chatBusy){Icon(Icons.Default.Close,"Удалить фото",tint=colors.muted)}}
            Row(Modifier.fillMaxWidth().padding(vertical=7.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(5.dp)){
                IconButton(onClick={photoPicker.launch("image/*")},enabled=canWrite&&!chatBusy&&!photoBusy){Icon(Icons.Default.Image,"Прикрепить фото",tint=colors.gold)}
                OutlinedTextField(value=draft,onValueChange={draft=it.take(8000);lastRequest=null},modifier=Modifier.weight(1f),placeholder={Text("Что съели?",fontSize=12.sp)},enabled=!chatBusy,maxLines=4,
                    shape=RoundedCornerShape(14.dp),colors=OutlinedTextFieldDefaults.colors(focusedContainerColor=colors.field,unfocusedContainerColor=colors.field,focusedBorderColor=colors.gold,unfocusedBorderColor=colors.outline,focusedTextColor=colors.text,unfocusedTextColor=colors.text))
                IconButton(onClick=::send,enabled=canWrite&&!chatBusy&&!photoBusy&&(draft.isNotBlank()||photo!=null)){Icon(Icons.Default.Send,"Отправить",tint=colors.gold)}
            }
        }else{
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom=9.dp),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                nuTabs.forEach{(key,title)->
                    val chosen=section==key
                    Row(Modifier.clip(RoundedCornerShape(12.dp)).background(if(chosen)colors.gold.copy(alpha=.15f) else colors.panel)
                        .border(1.dp,if(chosen)colors.gold.copy(alpha=.55f) else colors.outline,RoundedCornerShape(12.dp))
                        .clickable{section=key;error="";if(key=="overview")day=today}.padding(horizontal=11.dp,vertical=9.dp),
                        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(5.dp)){
                        Icon(when(key){"overview"->Icons.Default.GridView;"diary"->Icons.Default.MenuBook;"calendar"->Icons.Default.CalendarToday;else->Icons.Default.Restaurant},null,Modifier.size(15.dp),tint=if(chosen)colors.gold else colors.muted)
                        Text(title,fontSize=12.sp,color=if(chosen)colors.gold else colors.text,fontWeight=FontWeight.SemiBold,maxLines=1)
                    }
                }
            }
            if(section=="diary"){
                Row(Modifier.fillMaxWidth().padding(bottom=6.dp),verticalAlignment=Alignment.CenterVertically){
                    IconButton(onClick={day=day.minusDays(1)}){Icon(Icons.Default.ChevronLeft,"Предыдущий день",tint=colors.muted)}
                    Box(Modifier.weight(1f)){NuDate(day.toString(),colors){d->day=LocalDate.parse(d)}}
                    IconButton(onClick={day=day.plusDays(1)}){Icon(Icons.Default.ChevronRight,"Следующий день",tint=colors.muted)}
                    TextButton(onClick={day=today}){Text("Сегодня",color=colors.gold,fontSize=11.sp)}
                }
            }
            if(section=="calendar")NuCalendarHeader(anchor,mode,today,colors,{anchor=it},{mode=it},{d,t,plan->open(NutritionEditorRequest(day=d,time=t,planned=plan))})
            if(error.isNotBlank())Text(error,fontSize=12.sp,color=MaterialTheme.colorScheme.error,modifier=Modifier.padding(vertical=4.dp))
            PullToRefreshBox(isRefreshing=pulling,onRefresh={if(!offline&&!loading){pulling=true;refresh()}},modifier=Modifier.weight(1f).fillMaxWidth()){
                LazyColumn(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(12.dp),contentPadding=PaddingValues(bottom=20.dp,top=3.dp)){
                    if(reminders.isNotEmpty())item{
                        EcoPanel(colors){
                            Text("Системные уведомления",fontWeight=FontWeight.Bold,color=colors.text)
                            reminders.forEach{notice->
                                Text(notice.ecoText("content"),fontSize=12.sp,color=colors.muted,modifier=Modifier.padding(vertical=5.dp))
                                notice.ecoObject("proposal")?.let{proposal->NuProposalCard(proposal,colors,dark,canWrite&&!saving,{editProposal(proposal)},{proposalAction(proposal,it)})}
                            }
                        }
                    }
                    if(section=="calendar"){
                        if(displayedCalendar!=null)item{NuCalendarGrid(anchor,mode,today,displayedCalendar,colors,dark,
                            onDay={anchor=it;mode="day"},onOpen=::openRecord,onAdd={d,t,p->open(NutritionEditorRequest(day=d,time=t,planned=p))})}
                        else if(calendarLoading)item{NuLoading(colors)}
                    }else if(displayed==null){
                        if(loading)item{NuLoading(colors)}
                    }else{
                        val data=displayed;val goals=data.ecoObject("goals");val total=data.ecoObject("total");val entries=data.ecoItems("entries")
                        if(section=="overview"||section=="diary"){
                            if(section=="overview")item{
                                EcoPanel(colors){
                                    Text("ВАШ ДЕНЬ В БАЛАНСЕ",fontSize=10.sp,color=colors.gold,fontWeight=FontWeight.Bold)
                                    Spacer(Modifier.height(6.dp));Text("Дневник питания, вода и дневные цели",fontWeight=FontWeight.Bold,fontSize=18.sp,color=colors.text)
                                }
                            }
                            item{
                                Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
                                    NuMetricTile("Калории","ккал",total.nuNumber("calories"),goals.nuNumber("calories"),colors.gold,colors,Modifier.weight(1f)){metric="calories"}
                                    NuMetricTile("Вода","мл",total.nuNumber("waterMl"),goals.nuNumber("waterMl"),nutritionBlue(dark),colors,Modifier.weight(1f)){metric="waterMl"}
                                }
                            }
                            item{
                                EcoPanel(colors){
                                    Row(verticalAlignment=Alignment.CenterVertically){
                                        Text("Дневные цели",modifier=Modifier.weight(1f),fontWeight=FontWeight.Bold,color=colors.text)
                                        TextButton(enabled=canWrite,onClick={open(NutritionEditorRequest("goals",day))}){Text("Изменить цель",color=colors.gold,fontSize=12.sp)}
                                    }
                                    nutritionNutrients.drop(1).forEach{(k,label)->
                                        Row(Modifier.fillMaxWidth().clickable{metric=k}.padding(vertical=5.dp),verticalAlignment=Alignment.CenterVertically){
                                            Text(label,color=colors.muted,fontSize=12.sp,modifier=Modifier.weight(1f))
                                            Text(nuFmt(total.nuNumber(k))+" / "+nuFmt(goals.nuNumber(k)),fontSize=12.sp,color=colors.text)
                                        }
                                        LinearProgressIndicator(progress={nuProgress(total.nuNumber(k),goals.nuNumber(k))},modifier=Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(4.dp)),color=colors.gold,trackColor=colors.panel2)
                                    }
                                    if(data.ecoObject("missing").nuNumber("calories")?.let{it>0}==true)Text("В некоторых записях не указаны калории.",fontSize=11.sp,color=colors.muted,modifier=Modifier.padding(top=6.dp))
                                }
                            }
                            item{
                                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                    NuButton("+ Добавить еду",dark,canWrite,Modifier.weight(1f)){open(NutritionEditorRequest(day=day))}
                                    OutlinedButton(onClick={open(NutritionEditorRequest("water",day))},enabled=canWrite,modifier=Modifier.weight(1f),shape=RoundedCornerShape(50),border=BorderStroke(1.dp,colors.outline)){Text("+ Добавить воду",fontSize=12.sp,color=colors.gold)}
                                }
                            }
                            nutritionMeals.forEach{(key,title)->
                                val rows=entries.filter{it.ecoText("kind")=="food"&&it.ecoText("meal")==key&&(section=="diary"||!nuPlanned(it))}
                                item{
                                    EcoPanel(colors){
                                        Row(verticalAlignment=Alignment.CenterVertically){
                                            Column(Modifier.weight(1f)){
                                                Text(title,fontWeight=FontWeight.Bold,color=colors.text)
                                                val actual=rows.filterNot(::nuPlanned)
                                                Text(if(actual.isEmpty())"Нет записей" else if(actual.all{it.nuNumber("calories")==null})"Калории не указаны" else nuFmt(actual.sumOf{it.nuNumber("calories")?:0.0})+" ккал"+if(actual.any{it.nuNumber("calories")==null})" · неполные данные" else "",fontSize=11.sp,color=colors.muted)
                                            }
                                            IconButton(enabled=canWrite,onClick={open(NutritionEditorRequest(day=day,dish=buildJsonObject{put("meal",key)}))}){Icon(Icons.Default.Add,"Добавить еду: "+title,tint=colors.gold)}
                                        }
                                        rows.forEach{row->Spacer(Modifier.height(6.dp));NuRecordCard(row,colors,dark){openRecord(row)}}
                                    }
                                }
                            }
                            if(section=="diary")item{
                                EcoPanel(colors){
                                    Text("Вода",fontWeight=FontWeight.Bold,color=colors.text)
                                    val water=entries.filter{it.ecoText("kind")=="water"}
                                    if(water.isEmpty())Text("Нет записей воды",color=colors.muted,fontSize=12.sp)
                                    water.forEach{row->Spacer(Modifier.height(6.dp));NuRecordCard(row,colors,dark){openRecord(row)}}
                                }
                            }
                        }else if(section=="dishes"){
                            item{
                                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                    Text("Сохранённые блюда",modifier=Modifier.weight(1f),fontWeight=FontWeight.Bold,color=colors.text)
                                    NuButton("+ Добавить",dark,canWrite){open(NutritionEditorRequest("dish",day))}
                                }
                            }
                            val dishes=data.ecoItems("dishes")
                            if(dishes.isEmpty())item{EcoPanel(colors){Text("Сохраняйте блюда и отдельные позиции из дневника.",color=colors.muted,fontSize=13.sp)}}
                            items(dishes){dish->
                                Row(verticalAlignment=Alignment.CenterVertically){
                                    Box(Modifier.weight(1f)){NuRecordCard(dish,colors,dark){open(NutritionEditorRequest(day=day,dish=dish))}}
                                    IconButton(enabled=canWrite&&!saving,onClick={removeDish=dish}){Icon(Icons.Default.Delete,"Удалить блюдо",tint=colors.muted)}
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if(editor!=null){
        val request=editor!!
        NutritionEditorSheet(request,displayed.ecoObject("goals"),displayed.ecoItems("dishes"),api,zone,dark,saving,editorError,
            onDismiss=::closeEditor,onSubmit=::submit,
            onDelete=request.record?.let{record->{entryAction(record,false)}},
            onConfirm=request.record?.takeIf{nuPlanned(it)&&nuDue(it)}?.let{record->{entryAction(record,true)}})
    }
    if(notice!=null&&editor==null&&metric==null&&!chatBusy){
        val celebration=notice!!
        key(celebration){
            val animation=remember{androidx.compose.animation.core.Animatable(0f)}
            LaunchedEffect(celebration){
                animation.animateTo(1f,androidx.compose.animation.core.tween(750))
                delay(2700);notice=null
            }
            androidx.compose.ui.window.Dialog(onDismissRequest={notice=null}){
                Surface(shape=RoundedCornerShape(24.dp),color=colors.panel,shadowElevation=10.dp){
                    Column(Modifier.fillMaxWidth().padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(9.dp)){
                        Box(Modifier.fillMaxWidth().height(80.dp),contentAlignment=Alignment.Center){
                            Canvas(Modifier.fillMaxSize()){
                                val progress=animation.value
                                repeat(28){i->
                                    val angle=i*Math.PI/14
                                    val radius=size.minDimension*progress*(.38f+i%3*.09f)
                                    drawCircle(if(i%2==0)colors.gold else nutritionPrimary(dark),3.dp.toPx()*(1-progress),
                                        center+androidx.compose.ui.geometry.Offset(kotlin.math.cos(angle).toFloat()*radius,kotlin.math.sin(angle).toFloat()*radius))
                                }
                            }
                            Icon(if(celebration.first=="Ударный режим")Icons.Default.LocalFireDepartment else Icons.Default.WaterDrop,null,
                                Modifier.size((30+35*animation.value).dp),tint=colors.gold)
                        }
                        Text(celebration.first,fontSize=20.sp,fontWeight=FontWeight.Bold,color=colors.text)
                        Text(celebration.second,fontSize=13.sp,color=colors.muted)
                        NuButton("Готово",dark){notice=null}
                    }
                }
            }
        }
    }
    if(metric!=null&&displayed!=null)NuMetricSheet(metric!!,displayed,colors,dark,{metric=null},{row->metric=null;openRecord(row)})
    removeDish?.let{dish->AlertDialog(onDismissRequest={if(!saving)removeDish=null},title={Text("Удалить сохранённое блюдо?")},text={Text("Записи дневника сохранятся.")},
        confirmButton={TextButton(enabled=canWrite&&!saving,onClick={saving=true;scope.launch{
            try{check(api.me().user.id==userId);api.nutritionDeleteDish(dish.ecoText("id"));removeDish=null;refresh()}
            catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c);removeDish=null}finally{saving=false}
        }}){Text("Удалить")}},dismissButton={TextButton(onClick={removeDish=null}){Text("Отмена")}})}
}

@Composable
private fun NuLoading(colors:EcoColors){
    Box(Modifier.fillMaxWidth().padding(24.dp),contentAlignment=Alignment.Center){CircularProgressIndicator(color=colors.gold)}
}
@Composable
private fun NuMetricTile(title:String,unit:String,value:Double?,goal:Double?,color:Color,colors:EcoColors,modifier:Modifier,onClick:()->Unit){
    EcoPanel(colors,modifier.clickable(onClick=onClick)){
        Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(2.dp)){
            Text(title,color=colors.muted,fontSize=12.sp)
            NuRing(value,goal,color,colors,large=true)
            Text(nuFmt(value)+" / "+nuFmt(goal)+" "+unit,fontWeight=FontWeight.Bold,color=colors.text,fontSize=12.sp,maxLines=1)
        }
    }
}
@Composable
internal fun NuRecordCard(record:JsonObject,colors:EcoColors,dark:Boolean,onClick:()->Unit){
    val planned=nuPlanned(record);val water=record.ecoText("kind")=="water"
    val shape=RoundedCornerShape(12.dp)
    Row(Modifier.fillMaxWidth().dashboardCardShadow(shape,light=!dark&&!planned).clip(shape)
        .background(if(planned)Brush.verticalGradient(listOf(colors.panel2,colors.panel2)) else if(dark)Brush.verticalGradient(listOf(Color(0xFF38383C),Color(0xFF2C2C30))) else Brush.verticalGradient(listOf(Color.White,Color.White)))
        .border(1.dp,if(planned)colors.muted.copy(alpha=.65f) else colors.outline,shape)
        .clickable(onClick=onClick).padding(horizontal=11.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(9.dp)){
        Icon(if(water)Icons.Default.WaterDrop else if(planned)Icons.Default.Schedule else Icons.Default.Restaurant,null,Modifier.size(19.dp),tint=if(water)nutritionBlue(dark) else if(planned)colors.muted else colors.gold)
        Column(Modifier.weight(1f)){
            Text(if(water)"Вода" else record.ecoText("name"),fontWeight=FontWeight.SemiBold,fontSize=13.sp,color=colors.text,maxLines=2,overflow=TextOverflow.Ellipsis)
            if(planned)Text("Запланировано · "+record.ecoText("mealTime"),fontSize=10.sp,color=colors.muted)
            Text(if(water)nuFmt(record.nuNumber("waterMl"))+" мл" else listOf(record.ecoText("mealTime"),record.nuNumber("grams")?.let{nuFmt(it)+" г"}.orEmpty(),nuFmt(record.nuNumber("calories"))+" ккал","Б "+nuFmt(record.nuNumber("protein"))+" · Ж "+nuFmt(record.nuNumber("fat"))+" · У "+nuFmt(record.nuNumber("carbs"))).filter{it.isNotBlank()}.joinToString(" · "),fontSize=11.sp,color=colors.muted,maxLines=2,overflow=TextOverflow.Ellipsis)
        }
        Icon(Icons.Default.ChevronRight,"Открыть",Modifier.size(16.dp),tint=colors.muted)
    }
}
@Composable
private fun NuProposalCard(proposal:JsonObject,colors:EcoColors,dark:Boolean,enabled:Boolean,onEdit:()->Unit,onAction:(String)->Unit){
    val payload=proposal.ecoObject("payload");val status=proposal.ecoText("status")
    val kind=payload.ecoText("kind")
    val title=when{kind=="goals"->"Дневные цели";kind=="water"->"Запись воды";payload.ecoBool("planned")->"Запланировать еду";payload.ecoText("planEntryId").isNotBlank()->"Подтвердить приём пищи";else->"Запись питания"}
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.panel2).border(1.dp,colors.outline,RoundedCornerShape(12.dp)).padding(11.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
        Text(title,fontWeight=FontWeight.Bold,color=colors.gold,fontSize=12.sp)
        if(kind=="goals")nutritionGoals.forEach{(key,label)->Text(label+": "+nuFmt(payload.nuNumber(key)),fontSize=12.sp,color=colors.text)}
        else if(kind=="water")Text(nuFmt(payload.nuNumber("waterMl"))+" мл · "+payload.ecoText("day"),color=colors.text,fontSize=13.sp)
        else{
            Text(payload.ecoText("name"),color=colors.text,fontWeight=FontWeight.SemiBold,fontSize=14.sp)
            Text(payload.ecoText("day")+" · "+payload.ecoText("mealTime")+" · "+nuFmt(payload.nuNumber("grams"))+" г",color=colors.muted,fontSize=11.sp)
            Text(nuFmt(payload.nuNumber("calories"))+" ккал · Б "+nuFmt(payload.nuNumber("protein"))+" · Ж "+nuFmt(payload.nuNumber("fat"))+" · У "+nuFmt(payload.nuNumber("carbs")),color=colors.muted,fontSize=11.sp)
            payload.ecoItems("positions").forEach{position->Text(position.ecoText("name")+" · "+nuFmt(position.nuNumber("grams"))+" г",fontSize=11.sp,color=colors.muted)}
        }
        if(status=="PENDING")Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp),verticalAlignment=Alignment.CenterVertically){
            IconButton(enabled=enabled,onClick=onEdit){Icon(Icons.Default.Edit,"Изменить",tint=colors.muted)}
            NuButton("Применить",dark,enabled,Modifier.weight(1f)){onAction("apply")}
            IconButton(enabled=enabled,onClick={onAction("reject")}){Icon(Icons.Default.Close,"Отклонить",tint=colors.muted)}
        }else Row(verticalAlignment=Alignment.CenterVertically){
            Text(when(status){"APPLIED"->"Применено";"UNDONE"->"Отменено";"REJECTED"->"Отклонено";else->status},color=colors.muted,fontSize=12.sp,modifier=Modifier.weight(1f))
            if(status=="APPLIED")TextButton(enabled=enabled,onClick={onAction("undo")}){Text("Отменить",color=colors.gold)}
        }
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NuMetricSheet(metric:String,data:JsonObject,colors:EcoColors,dark:Boolean,onDismiss:()->Unit,onOpen:(JsonObject)->Unit){
    val title=nutritionGoals.firstOrNull{it.first==metric}?.second.orEmpty()
    val total=data.ecoObject("total").nuNumber(metric);val goal=data.ecoObject("goals").nuNumber(metric)
    val records=data.ecoItems("entries").filter{!nuPlanned(it)&&(if(metric=="waterMl")it.ecoText("kind")=="water" else it.ecoText("kind")=="food")}
    ModalBottomSheet(onDismissRequest=onDismiss,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),containerColor=colors.panel,contentColor=colors.text){
        LazyColumn(Modifier.fillMaxWidth().heightIn(max=530.dp).navigationBarsPadding().padding(horizontal=16.dp),verticalArrangement=Arrangement.spacedBy(8.dp),contentPadding=PaddingValues(bottom=16.dp)){
            item{Text(title,fontSize=20.sp,fontWeight=FontWeight.Bold);Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){NuRing(total,goal,if(metric=="waterMl")nutritionBlue(dark) else colors.gold,colors);Text(nuFmt(total)+" / "+nuFmt(goal),color=colors.text,fontWeight=FontWeight.Bold)}}
            items(records){row->NuRecordCard(row,colors,dark){onOpen(row)}}
            if(records.isEmpty())item{Text("Нет записей",color=colors.muted)}
        }
    }
}
