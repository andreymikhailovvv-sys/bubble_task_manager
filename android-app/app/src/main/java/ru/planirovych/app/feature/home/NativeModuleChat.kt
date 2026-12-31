package ru.planirovych.app.feature.home

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
    Box(Modifier.fillMaxWidth().padding(vertical=10.dp)){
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
                if(busy)CircularProgressIndicator(Modifier.size(19.dp),strokeWidth=2.dp,color=Color.White)
                else Icon(Icons.Default.ArrowUpward,"Отправить сообщение",tint=Color.White,modifier=Modifier.size(23.dp))
            }
        }
    }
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
    var files by remember(userId){mutableStateOf<List<JsonObject>>(emptyList())}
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
    LaunchedEffect(messages.size,busy){
        if(busy)listState.scrollToItem(messages.size+(if(messages.isEmpty()&&!loading)1 else 0)+1)
        else if(messages.isNotEmpty())listState.scrollToItem(messages.lastIndex)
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
                            buildJsonObject{put("name",name);put("mimeType",mime);put("size",bytes.size);put("contentBase64",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP))}
                        }
                    }
                    require((files+added).sumOf{it.nuNumber("size")?:0.0}<=5*1024*1024){"Размер всех файлов не больше 5 МБ"}
                    files=files+added
                }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
                finally{attaching=false}
            }
        }
    }
    fun send(){
        if(busy||offline||attaching||loading||(draft.isBlank()&&files.isEmpty()))return
        val text=draft.trim().ifBlank{"Изучи приложенные документы и объясни основные факты."}
        val question=reply?.let{"В ответ на сообщение: "+it.content.take(800)+"\n"+text}?:text
        if(question.length>2000){problem="Вопрос должен быть не длиннее 2000 символов.";return}
        val attachments=files
        busy=true;problem=""
        scope.launch{
            try{
                check(api.me().user.id==userId){"Аккаунт изменился"}
                val result=api.economicAsk(buildJsonObject{put("question",question);put("attachments",JsonArray(attachments))})
                draft="";reply=null;files=emptyList()
                try{reload()}catch(e:CancellationException){throw e}catch(_:Exception){
                    messages=messages+listOf(buildJsonObject{put("role","user");put("content",question)},
                        buildJsonObject{put("role","assistant");put("content",result.ecoText("answer"));put("proposals",result["proposals"]?:JsonArray(emptyList()));result["creditsSpentMilli"]?.let{put("creditsSpentMilli",it)}})
                    problem="Ответ получен. История пока не обновилась."
                }
                try{vm.refreshWorkspaceMetrics(userId)}catch(e:CancellationException){throw e}catch(_:Exception){}
            }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
            finally{busy=false}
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
            IconButton(enabled=!busy&&!loading&&!offline,onClick={scope.launch{try{reload()}catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}}}){Icon(Icons.Default.Refresh,"Обновить",tint=c.secondary)}
            IconButton(enabled=!busy,onClick=onClose){Icon(Icons.Default.Close,"Закрыть чат",tint=accent)}
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(),state=listState,verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(vertical=10.dp)){
            if(messages.isEmpty()&&!loading)item{Text("Спросите о расходах, счетах или попросите записать финансовую операцию.",color=c.secondary,fontSize=13.sp)}
            items(messages){raw->
                val message=generalAiMessage(JsonObject(raw+("economicProposals" to JsonArray(raw.ecoItems("proposals")))))
                TaskChatBubble(message,c,context,generalChat=true,proposalVm=vm,actionBusy=busy,
                    economicActionsEnabled=!offline,onEconomicChanged={scope.launch{
                        try{reload()}catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
                        try{vm.refreshWorkspaceMetrics(userId)}catch(e:CancellationException){throw e}catch(_:Exception){}
                    }},
                    onReply={reply=ReplyTarget(message.id.orEmpty(),message.role,message.content)})
            }
            if(busy){item{TaskChatBubble(TaskAiChatMessage(role="user",content=draft.ifBlank{"Документы"}),c,context,onReply={},pending=true)};item{NativeTaskAiProgressChip("analyzing_request",c)}}
            if(loading)item{NativeTaskAiProgressChip("analyzing_request",c)}
        }
        if(problem.isNotBlank())Text(problem,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
        files.forEachIndexed{index,file->
            Row(verticalAlignment=Alignment.CenterVertically){Text(file.ecoText("name"),modifier=Modifier.weight(1f),maxLines=1,fontSize=12.sp,color=c.accent);IconButton(enabled=!busy,onClick={files=files.filterIndexed{i,_->i!=index}}){Icon(Icons.Default.Close,"Удалить файл",tint=c.secondary)}}
        }
        NativeModuleReply(reply,c){reply=null}
        NativeModuleComposer(draft,{draft=it.take(2000)},c,dark,!offline&&!busy&&!attaching&&!loading,
            draft.isNotBlank()||files.isNotEmpty(),busy,onAttach={picker.launch(arrayOf("*/*"))},onVoice=speech,onSend=::send)
    }
}
