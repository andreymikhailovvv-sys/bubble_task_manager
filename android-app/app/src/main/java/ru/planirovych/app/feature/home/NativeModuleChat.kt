package ru.planirovych.app.feature.home

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.NetworkModule
import ru.planirovych.app.data.model.TaskAiChatMessage
import ru.planirovych.app.data.model.TaskAiFile
import ru.planirovych.app.core.network.PlanirovychApi
import java.io.BufferedReader
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import ru.planirovych.app.data.model.generalAiMessage

@Composable
internal fun NativeModuleReply(reply:ReplyTarget?,c:TaskChatColors,onClear:()->Unit){
    if(reply==null)return
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(c.accent.copy(alpha=.12f))
        .padding(horizontal=10.dp,vertical=6.dp),verticalAlignment=Alignment.CenterVertically){
        Icon(Icons.Default.Reply,null,tint=c.accent,modifier=Modifier.size(16.dp))
        Column(Modifier.weight(1f).padding(horizontal=7.dp)){
            Text(if(reply.role=="user")"Ответ вам" else "Ответ ИИ",fontSize=11.sp,color=c.accent,fontWeight=FontWeight.Bold)
            Text(messageDisplayContent(reply.content),fontSize=11.sp,color=c.secondary,maxLines=2,overflow=TextOverflow.Ellipsis)
        }
        IconButton(onClick=onClear,modifier=Modifier.size(28.dp)){Icon(Icons.Default.Close,"Отменить ответ",tint=c.secondary)}
    }
}
@Composable
internal fun NativeModuleComposer(value:String,onChange:(String)->Unit,c:TaskChatColors,dark:Boolean,
    enabled:Boolean,hasContent:Boolean,busy:Boolean,onAttach:()->Unit,onVoice:()->Unit,onSend:()->Unit){
    Box(Modifier.fillMaxWidth()){
        NativeAiComposerBar(value=value,onValueChange=onChange,enabled=enabled,colors=c,
            placeholder="Напишите сообщение…",background=if(dark)c.panel else Color.White,
            controlBorder=c.border,controlSpacing=5.dp,compact=true,leading={
                Box(Modifier.size(44.dp).clip(CircleShape).clickable(enabled=enabled,onClick=onAttach),contentAlignment=Alignment.Center){
                    TaskChatPaperclip(c.accent)
                }
            }){
            AiChatMicrophoneButton(enabled=enabled,dark=dark,onClick=onVoice)
            val canSend=enabled&&hasContent
            Box(Modifier.size(44.dp).clip(CircleShape).background(if(canSend)Brush.horizontalGradient(listOf(Color(0xFFB58BEF),Color(0xFFA477E8)))
                else Brush.linearGradient(listOf(c.border,c.border))).clickable(enabled=canSend,onClick=onSend),contentAlignment=Alignment.Center){
                Icon(Icons.Default.ArrowUpward,"Отправить сообщение",tint=Color.White,modifier=Modifier.size(23.dp))
            }
        }
    }
}

/** Same transparent, overlaid composer as the Planner chat. The final row
 * remains reachable, even when attachments or a quoted reply increase its height. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeModuleChatViewport(state:LazyListState,refreshing:Boolean,onRefresh:()->Unit,
    modifier:Modifier=Modifier,composer:@Composable ()->Unit,content:LazyListScope.()->Unit){
    var composerHeightPx by remember{mutableIntStateOf(0)}
    val bottomPadding=with(LocalDensity.current){if(composerHeightPx>0)composerHeightPx.toDp()+18.dp else 110.dp}
    Box(modifier.fillMaxWidth()){
        PullToRefreshBox(isRefreshing=refreshing,onRefresh=onRefresh,modifier=Modifier.fillMaxSize()){
            LazyColumn(state=state,modifier=Modifier.fillMaxSize(),
                verticalArrangement=Arrangement.spacedBy(11.dp),
                contentPadding=PaddingValues(top=10.dp,bottom=bottomPadding),content=content)
        }
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(bottom=10.dp)
            .onSizeChanged{composerHeightPx=it.height},verticalArrangement=Arrangement.spacedBy(7.dp)){
            composer()
        }
    }
}

internal fun moduleFilePayload(file:TaskAiFile)=buildJsonObject{
    put("name",file.name);put("mimeType",file.mimeType);put("size",file.bytes.size)
    put("contentBase64",android.util.Base64.encodeToString(file.bytes,android.util.Base64.NO_WRAP))
}
internal fun moduleMessageWithAttachments(text:String,files:List<TaskAiFile>):String=
    text+if(files.isEmpty())"" else "\n\n📎 Файлы: "+files.joinToString(", "){it.name.replace('\n',' ').replace('\r',' ')}
internal fun moduleHistoryWithAttachments(raw:JsonObject):JsonObject{
    val names=(raw["attachmentNames"] as? JsonArray).orEmpty().mapNotNull{(it as? JsonPrimitive)?.contentOrNull}
    val text=raw.ecoText("content")
    if(names.isEmpty()||splitNativeAiMessageAttachments(text).second.isNotEmpty())return raw
    return JsonObject(raw+("content" to JsonPrimitive(text+"\n\n📎 Файлы: "+names.joinToString(", "))))
}

/** Both routes stream actual server stages. No speculative timed progress.
 * A failed transport is never automatically retried as another paid request. */
internal suspend fun readNutritionModuleStream(api:PlanirovychApi,payload:JsonObject,
    onProgress:(String)->Unit,onText:(String)->Unit):JsonObject=withContext(Dispatchers.IO){
    api.nutritionAskStream(payload).use{body->
        parseNutritionModuleStream(body.charStream().buffered(),
            onProgress={status->withContext(Dispatchers.Main){onProgress(status)}},
            onText={text->withContext(Dispatchers.Main){onText(text)}})
    }
}
internal suspend fun parseNutritionModuleStream(reader:BufferedReader,onProgress:suspend (String)->Unit,onText:suspend (String)->Unit):JsonObject{
    var preview=""
    while(true){
        currentCoroutineContext().ensureActive()
        val line=reader.readLine()?:break
        if(line.isBlank())continue
        val event=Json.parseToJsonElement(line) as? JsonObject?:throw IllegalStateException("Некорректное событие ИИ")
        when(event.ecoText("type")){
            "status"->onProgress(event.ecoText("status"))
            "delta"->{preview+=event.ecoText("text");onText(preview)}
            "reset"->{preview="";onText("")}
            "result"->return event["result"] as? JsonObject?:throw IllegalStateException("Некорректный результат ИИ")
            "error"->throw IllegalStateException(event.ecoText("message").ifBlank{"Ошибка запроса ИИ"})
        }
    }
    throw IllegalStateException("Сервер не вернул ответ ИИ")
}
internal suspend fun readEconomicModuleStream(api:PlanirovychApi,payload:JsonObject,
    onProgress:(String)->Unit):JsonObject=withContext(Dispatchers.IO){
    api.economicAskStream(payload).use{body->
        parseEconomicModuleStream(body.charStream().buffered()){status->withContext(Dispatchers.Main){onProgress(status)}}
    }
}
internal suspend fun parseEconomicModuleStream(reader:BufferedReader,onProgress:suspend (String)->Unit):JsonObject{
    var type=""
    val data=StringBuilder()
    suspend fun dispatch():JsonObject?{
        val result=if(data.isEmpty())null else {
            val event=Json.parseToJsonElement(data.toString()) as? JsonObject?:throw IllegalStateException("Некорректное событие ИИ")
            when(type){
                "status"->{onProgress(event.ecoText("stage"));null}
                "result"->event
                "error"->throw IllegalStateException(event.ecoText("error").ifBlank{"Ошибка запроса ИИ"})
                else->null
            }
        }
        type="";data.setLength(0)
        return result
    }
    while(true){
        currentCoroutineContext().ensureActive()
        val line=reader.readLine()?:break
        when{
            line.isEmpty()->dispatch()?.let{return it}
            line.startsWith("event:")->type=line.substringAfter(':').trim()
            line.startsWith("data:")->{if(data.isNotEmpty())data.append('\n');data.append(line.substringAfter(':').trimStart())}
        }
    }
    return dispatch()?:throw IllegalStateException("Сервер не вернул ответ ИИ")
}

/** Separate financial conversation, using the existing economic-only backend and history.
 * No general task tools are exposed here. Native Planner bubbles and composer are shared.
 */
@Composable
internal fun NativeEconomicChatPage(userId:String,dark:Boolean,offline:Boolean,vm:HomeViewModel,onClose:()->Unit){
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    val scope=rememberCoroutineScope()
    val c=remember(dark){chatColors(dark)}
    val accent=ecoColors(dark).goldSoft
    var messages by remember(userId){mutableStateOf<List<JsonObject>>(emptyList())}
    var loading by remember(userId){mutableStateOf(true)}
    var busy by remember(userId){mutableStateOf(false)}
    var attaching by remember(userId){mutableStateOf(false)}
    var problem by remember(userId){mutableStateOf("")}
    var draft by remember(userId){mutableStateOf("")}
    var reply by remember(userId){mutableStateOf<ReplyTarget?>(null)}
    var files by remember(userId){mutableStateOf<List<TaskAiFile>>(emptyList())}
    var pendingMessage by remember(userId){mutableStateOf<TaskAiChatMessage?>(null)}
    var progressStatus by remember(userId){mutableStateOf("analyzing_request")}
    var pulling by remember(userId){mutableStateOf(false)}
    var voiceSend by remember(userId){mutableIntStateOf(0)}
    val listState=rememberLazyListState()
    suspend fun reload(){
        check(api.me().user.id==userId){"Аккаунт изменился"}
        messages=api.economicSnapshot().ecoItems("assistantMessages")
    }
    LaunchedEffect(userId,offline){
        loading=true;problem=""
        try{if(!offline)reload() else problem="Нет подключения к интернету."}
        catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
        finally{loading=false}
    }
    LaunchedEffect(messages.size,pendingMessage,busy,loading){
        val count=messages.size+(if(messages.isEmpty()&&!loading)1 else 0)+(if(pendingMessage!=null)1 else 0)+(if(busy||loading)1 else 0)
        if(count>0)listState.scrollToItem(count-1)
    }
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->
        if(uris.isNotEmpty()&&!busy&&!offline){
            attaching=true;problem=""
            scope.launch{
                try{
                    require(files.size+uris.size<=3){"Можно прикрепить максимум три файла."}
                    val added=withContext(Dispatchers.IO){
                        uris.map{uri->
                            val name=context.contentResolver.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst())it.getString(0) else null}?:uri.lastPathSegment?.substringAfterLast('/')?:"Файл"
                            val mime=when(name.substringAfterLast('.').lowercase()){
                                "png"->"image/png";"jpg","jpeg"->"image/jpeg";"webp"->"image/webp";"pdf"->"application/pdf";
                                "docx"->"application/vnd.openxmlformats-officedocument.wordprocessingml.document";
                                "xlsx"->"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
                                "txt"->"text/plain";"md"->"text/markdown";"csv"->"text/csv";"json"->"application/json";
                                else->throw IllegalArgumentException("Формат файла не поддерживается.")
                            }
                            val bytes=context.contentResolver.openInputStream(uri)?.use{input->
                                val output=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192)
                                while(true){val n=input.read(buffer);if(n<0)break;require(output.size()+n<=3*1024*1024){"Размер файла не больше 3 МБ"};output.write(buffer,0,n)}
                                output.toByteArray()
                            }?:throw IllegalArgumentException("Не удалось открыть файл.")
                            require(bytes.isNotEmpty()){"Файл пустой"}
                            TaskAiFile(name,mime,bytes)
                        }
                    }
                    require((files+added).sumOf{it.bytes.size}<=5*1024*1024){"Размер всех файлов не больше 5 МБ"}
                    files=files+added
                }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
                finally{attaching=false}
            }
        }
    }
    fun send(){
        if(busy||offline||attaching||loading||pulling||(draft.isBlank()&&files.isEmpty()))return
        val text=draft.trim().ifBlank{"Изучи приложенные документы и объясни основные факты."}
        val question=reply?.let{"В ответ на сообщение: "+it.content.take(800)+"\n"+text}?:text
        if(question.length>2000){problem="Вопрос должен быть не длиннее 2000 символов.";return}
        val attachments=files
        val queuedDraft=draft;val queuedReply=reply
        val display=moduleMessageWithAttachments(text,attachments)
        pendingMessage=TaskAiChatMessage(role="user",content=display)
        draft="";reply=null;files=emptyList()
        progressStatus="analyzing_request";busy=true;problem=""
        var committed=false
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                val result=readEconomicModuleStream(api,buildJsonObject{put("question",question);put("attachments",JsonArray(attachments.map(::moduleFilePayload)))}){progressStatus=it}
                committed=true
                try{reload()}catch(e:CancellationException){throw e}catch(_:Exception){
                    messages=messages+listOf(buildJsonObject{put("role","user");put("content",display)},
                        buildJsonObject{put("role","assistant");put("content",result.ecoText("answer"));put("proposals",result["proposals"]?:JsonArray(emptyList()));result["creditsSpentMilli"]?.let{put("creditsSpentMilli",it)}})
                    problem="Ответ получен. История пока не обновилась."
                }
                pendingMessage=null
                try{vm.refreshWorkspaceMetrics(userId)}catch(e:CancellationException){throw e}catch(_:Exception){}
            }catch(e:CancellationException){throw e}catch(e:Exception){
                if(!committed){draft=queuedDraft;reply=queuedReply;files=attachments}
                problem=nuError(e)
            }
            finally{busy=false;pendingMessage=null}
        }
    }
    val speech=rememberAiChatSpeechInput(dark,vm::transcribeVoice,
        onRecognized={spoken,immediate->draft=appendAiDictation(draft,spoken).take(2000);if(immediate)voiceSend++},
        onError={problem=it},quickLauncher=true)
    LaunchedEffect(voiceSend){if(voiceSend>0){voiceSend=0;send()}}
    BackHandler{if(!busy)onClose()}
    Column(Modifier.fillMaxSize().background(c.bg).padding(horizontal=14.dp)){
        Row(Modifier.fillMaxWidth().padding(vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
            Column(Modifier.weight(1f)){
                Text("ЭКОНОМЫЧ AI",fontSize=10.sp,fontWeight=FontWeight.Bold,color=accent)
                Text("Финансовый помощник",fontSize=19.sp,fontWeight=FontWeight.Bold,color=c.text)
            }
            IconButton(enabled=!busy,onClick=onClose){Icon(Icons.Default.Close,"Закрыть чат",tint=accent)}
        }
        NativeModuleChatViewport(listState,pulling,onRefresh={
            if(!pulling&&!busy&&!loading&&!offline){pulling=true;scope.launch{
                try{reload();problem=""}catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}finally{pulling=false}
            }}
        },modifier=Modifier.weight(1f),composer={
            NativeModuleReply(reply,c){reply=null}
            NativeAiAttachmentTiles(files,c){file->if(!busy)files=files.filterNot{it===file}}
            if(problem.isNotBlank())Text(problem,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
            NativeModuleComposer(draft,{draft=it.take(2000)},c,dark,!offline&&!busy&&!attaching&&!loading&&!pulling,
                draft.isNotBlank()||files.isNotEmpty(),busy,onAttach={picker.launch(arrayOf("*/*"))},onVoice=speech,onSend=::send)
        }){
            if(messages.isEmpty()&&!loading)item{Text("Спросите о расходах, счетах или попросите записать финансовую операцию.",color=c.secondary,fontSize=13.sp)}
            itemsIndexed(messages,key={index,raw->raw.ecoText("id").ifBlank{"economic-history-"+index}}){_,raw->
                val message=generalAiMessage(moduleHistoryWithAttachments(JsonObject(raw+("economicProposals" to JsonArray(raw.ecoItems("proposals"))))))
                TaskChatBubble(message,c,context,generalChat=true,proposalVm=vm,actionBusy=busy,
                    economicActionsEnabled=!offline,onEconomicChanged={scope.launch{
                        try{reload()}catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
                        try{vm.refreshWorkspaceMetrics(userId)}catch(e:CancellationException){throw e}catch(_:Exception){}
                    }},
                    onReply={reply=ReplyTarget(message.id.orEmpty(),message.role,message.content)})
            }
            pendingMessage?.let{message->item(key="pending-economic-user"){TaskChatBubble(message,c,context,onReply={},pending=true)}}
            if(busy||loading)item(key="economic-progress"){NativeTaskAiProgressChip(if(busy)progressStatus else "reading_history",c)}
        }
    }
}
