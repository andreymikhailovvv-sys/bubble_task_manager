package ru.planirovych.app.feature.home

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.NetworkModule
import java.time.LocalDate
import java.time.ZoneId

/** The same owner-checked food chip in the general and the nutrition chats. */
@Composable
internal fun NativeNutritionAiProposalCard(initial:JsonObject,c:TaskChatColors,owner:String,timeZone:String?,
    vm:HomeViewModel?,enabled:Boolean,onChanged:()->Unit){
    val id=initial.ecoText("id")
    if(id.isBlank())return
    val context=LocalContext.current
    val api=remember(context){NetworkModule.api(context)}
    val scope=rememberCoroutineScope()
    val dark=c.bg.red<.45f
    val colors=nutritionColors(dark)
    val zone=remember(timeZone){runCatching{ZoneId.of(timeZone?:ZoneId.systemDefault().id)}.getOrDefault(ZoneId.systemDefault())}
    var proposal by remember(owner,id){mutableStateOf(initial)}
    var ready by remember(owner,id){mutableStateOf(false)}
    var busy by remember(owner,id){mutableStateOf(false)}
    var problem by remember(owner,id){mutableStateOf("")}
    var editor by remember(owner,id){mutableStateOf<NutritionEditorRequest?>(null)}
    var warning by remember(owner,id){mutableStateOf("")}
    LaunchedEffect(owner,id,initial.ecoText("updatedAt")){
        if(busy||editor!=null)return@LaunchedEffect
        ready=false
        try{
            check(api.me().user.id==owner){"Аккаунт изменился"}
            val latest=api.nutritionProposal(id)
            if(!busy&&editor==null)proposal=latest
            ready=true;problem=""
        }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
    }
    fun changed(){
        onChanged()
        scope.launch{try{vm?.refreshWorkspaceMetrics(owner)}catch(e:CancellationException){throw e}catch(_:Exception){}}
    }
    fun action(action:String,confirmed:Boolean=false){
        if(!ready||busy||!enabled)return
        busy=true;problem=""
        scope.launch{
            try{
                check(api.me().user.id==owner){"Аккаунт изменился"}
                if(action=="apply"&&!confirmed&&proposal.ecoObject("payload").ecoText("kind")=="food"){
                    val message=api.nutritionCheckExclusions(proposal.ecoObject("payload")!!).ecoText("message")
                    if(message.isNotBlank()){warning=message;return@launch}
                }
                proposal=api.nutritionProposalAction(id,action,buildJsonObject{put("expectedUpdatedAt",proposal.ecoText("updatedAt"))})
                changed()
            }catch(e:CancellationException){throw e}catch(e:Exception){
                problem=nuError(e)
                try{if(api.me().user.id==owner)proposal=api.nutritionProposal(id)}catch(c:CancellationException){throw c}catch(_:Exception){}
            }finally{busy=false}
        }
    }
    fun openRecord(){
        if(busy||!ready||!enabled)return
        val entryId=proposal.ecoText("entryId")
        if(entryId.isBlank())return
        busy=true;problem=""
        scope.launch{
            try{
                check(api.me().user.id==owner){"Аккаунт изменился"}
                val row=api.nutritionEntry(entryId)
                editor=NutritionEditorRequest(type=if(row.ecoText("kind")=="water")"water" else "food",day=LocalDate.parse(row.ecoText("day")),record=row)
            }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
            finally{busy=false}
        }
    }
    fun recordAction(confirm:Boolean){
        val row=editor?.record?:return
        if(busy||!enabled)return
        busy=true;problem=""
        scope.launch{
            try{
                check(api.me().user.id==owner)
                if(confirm)api.nutritionConfirm(row.ecoText("id"),buildJsonObject{}) else api.nutritionDelete(row.ecoText("id"))
                editor=null;changed()
            }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
            finally{busy=false}
        }
    }
    NuProposalCard(proposal,colors,dark,enabled&&ready&&!busy,onEdit={
        val payload=proposal.ecoObject("payload")
        val d=runCatching{LocalDate.parse(payload.ecoText("day"))}.getOrDefault(LocalDate.now(zone))
        editor=NutritionEditorRequest(type=when(payload.ecoText("kind")){"goals"->"goals";"water"->"water";else->"food"},day=d,proposal=proposal)
    },onAction={action(it)},onOpen=if(proposal.ecoText("status")=="APPLIED"&&proposal.ecoText("entryId").isNotBlank())::openRecord else null)
    if(warning.isNotBlank())AlertDialog(onDismissRequest={warning=""},title={Text("Проверьте состав")},text={Text(warning)},
        confirmButton={TextButton(onClick={warning="";action("apply",true)}){Text("Применить")}},dismissButton={TextButton(onClick={warning=""}){Text("Отмена")}})
    if(problem.isNotBlank())Text(problem,fontSize=11.sp,color=MaterialTheme.colorScheme.error)
    editor?.let{request->
        NutritionEditorSheet(request,null,emptyList(),api,zone,dark,busy,problem,
            onDismiss={if(!busy){editor=null;problem=""}},onSubmit={body->
                if(!busy&&enabled){
                    busy=true;problem=""
                    scope.launch{
                        try{
                            check(api.me().user.id==owner){"Аккаунт изменился"}
                            if(request.record!=null)api.nutritionUpdate(request.record.ecoText("id"),body)
                            else proposal=api.nutritionEditProposal(id,body)
                            editor=null;changed()
                        }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
                        finally{busy=false}
                    }
                }
            },onDelete=request.record?.let{_->{recordAction(false)}},onConfirm=request.record?.takeIf(::nuPlanned)?.let{_->{recordAction(true)}})
    }
}
