package ru.planirovych.app.feature.home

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
    LaunchedEffect(owner,id,initial){
        ready=false
        try{
            check(api.me().user.id==owner){"Аккаунт изменился"}
            proposal=api.nutritionProposal(id);ready=true;problem=""
        }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
    }
    fun changed(){
        onChanged()
        scope.launch{try{vm?.refreshWorkspaceMetrics(owner)}catch(e:CancellationException){throw e}catch(_:Exception){}}
    }
    fun action(action:String){
        if(!ready||busy||!enabled)return
        busy=true;problem=""
        scope.launch{
            try{
                check(api.me().user.id==owner){"Аккаунт изменился"}
                proposal=api.nutritionProposalAction(id,action,buildJsonObject{put("expectedUpdatedAt",proposal.ecoText("updatedAt"))})
                changed()
            }catch(e:CancellationException){throw e}catch(e:Exception){
                problem=nuError(e)
                try{if(api.me().user.id==owner)proposal=api.nutritionProposal(id)}catch(c:CancellationException){throw c}catch(_:Exception){}
            }finally{busy=false}
        }
    }
    NuProposalCard(proposal,colors,dark,enabled&&ready&&!busy,onEdit={
        val payload=proposal.ecoObject("payload")
        val d=runCatching{LocalDate.parse(payload.ecoText("day"))}.getOrDefault(LocalDate.now(zone))
        editor=NutritionEditorRequest(type=when(payload.ecoText("kind")){"goals"->"goals";"water"->"water";else->"food"},day=d,proposal=proposal)
    },onAction=::action)
    if(problem.isNotBlank())Text(problem,fontSize=11.sp,color=MaterialTheme.colorScheme.error)
    editor?.let{request->
        NutritionEditorSheet(request,null,emptyList(),api,zone,dark,busy,problem,
            onDismiss={if(!busy){editor=null;problem=""}},onSubmit={body->
                if(!busy&&enabled){
                    busy=true;problem=""
                    scope.launch{
                        try{
                            check(api.me().user.id==owner){"Аккаунт изменился"}
                            proposal=api.nutritionEditProposal(id,body)
                            editor=null;changed()
                        }catch(e:CancellationException){throw e}catch(e:Exception){problem=nuError(e)}
                        finally{busy=false}
                    }
                }
            })
    }
}
