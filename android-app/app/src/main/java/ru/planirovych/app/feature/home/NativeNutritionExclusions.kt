package ru.planirovych.app.feature.home
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.PlanirovychApi

@Composable
internal fun NuExclusionsPanel(rows:List<JsonObject>,colors:EcoColors,dark:Boolean,api:PlanirovychApi,enabled:Boolean,owner:String?,onChanged:()->Unit){
    val scope=rememberCoroutineScope()
    val reasons=listOf("preference" to "Не ем / не люблю","restriction" to "Ограничение","allergy" to "Аллергия")
    var show by remember(owner){mutableStateOf(false)}
    var name by remember(owner){mutableStateOf("")}
    var reason by remember(owner){mutableStateOf("preference")}
    var note by remember(owner){mutableStateOf("")}
    var busy by remember(owner){mutableStateOf(false)}
    var error by remember(owner){mutableStateOf("")}
    var remove by remember(owner){mutableStateOf<JsonObject?>(null)}
    EcoPanel(colors){
        Row(verticalAlignment=Alignment.CenterVertically){
            Text("Исключённые продукты",fontWeight=FontWeight.Bold,color=colors.text,modifier=Modifier.weight(1f))
            IconButton(enabled=enabled&&!busy,onClick={name="";note="";reason="preference";show=true}){Icon(Icons.Default.Add,"Добавить исключение",tint=colors.gold)}
        }
        Text("ИИ учитывает список при подборе еды. Проверяйте состав: скрытые ингредиенты и следы аллергенов могут быть неизвестны.",fontSize=11.sp,color=colors.muted)
        rows.forEach{row->key(row.ecoText("id")){
            Row(Modifier.fillMaxWidth().padding(vertical=6.dp),verticalAlignment=Alignment.CenterVertically){
                Column(Modifier.weight(1f)){
                    Text(row.ecoText("name"),fontWeight=FontWeight.SemiBold,color=colors.text,fontSize=13.sp)
                    Text((reasons.firstOrNull{it.first==row.ecoText("reason")}?.second.orEmpty())+row.ecoText("note").let{if(it.isBlank())"" else " · "+it},fontSize=11.sp,color=colors.muted)
                }
                IconButton(enabled=enabled&&!busy,onClick={remove=row}){Icon(Icons.Default.Delete,"Удалить ограничение",tint=colors.muted)}
            }
        }}
        if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,fontSize=11.sp)
    }
    if(show)AlertDialog(onDismissRequest={if(!busy)show=false},title={Text("Исключённый продукт")},text={
        Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            NuField("Название",name,colors,enabled=!busy){name=it}
            EcoSelect("Причина",reason,reasons,colors){reason=it}
            NuDescription("Примечание",note,colors,!busy){note=it}
            if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
        }
    },confirmButton={NuButton("Сохранить",dark,enabled&&!busy&&name.isNotBlank()){
        busy=true;error=""
        scope.launch{try{check(api.me().user.id==owner);api.nutritionRememberExclusion(buildJsonObject{put("name",name);put("reason",reason);put("note",note)});show=false;onChanged()}
        catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c)}finally{busy=false}}
    }},dismissButton={TextButton(enabled=!busy,onClick={show=false}){Text("Отмена")}},containerColor=colors.panel)
    remove?.let{row->AlertDialog(onDismissRequest={if(!busy)remove=null},title={Text("Удалить ограничение?")},text={Text(row.ecoText("name"))},
        confirmButton={TextButton(enabled=enabled&&!busy,onClick={busy=true;error="";scope.launch{
            try{check(api.me().user.id==owner);api.nutritionDeleteExclusion(row.ecoText("id"));remove=null;onChanged()}
            catch(c:CancellationException){throw c}catch(c:Exception){error=nuError(c);remove=null}finally{busy=false}
        }}){Text("Удалить")}},dismissButton={TextButton(enabled=!busy,onClick={remove=null}){Text("Отмена")}})}
}
