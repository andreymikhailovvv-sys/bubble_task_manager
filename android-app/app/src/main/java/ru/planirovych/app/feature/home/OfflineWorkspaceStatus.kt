package ru.planirovych.app.feature.home

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.RoundedCornerShape

@Composable
internal fun OfflineWorkspaceStatus(state:HomeState,vm:HomeViewModel){
    var details by remember{mutableStateOf(false)}
    var confirm by remember{mutableStateOf(false)}
    var reauth by remember{mutableStateOf(false)}
    val label=when{
        state.syncIssue!=null->"Синхронизация требует внимания"
        state.offline&&state.pendingSync>0->"Офлайн · изменений: ${state.pendingSync}"
        state.offline->"Офлайн · данные на устройстве"
        else->"Ожидает синхронизации: ${state.pendingSync}"
    }
    Surface(onClick={details=true},shape=RoundedCornerShape(12.dp),
        color=MaterialTheme.colorScheme.surfaceVariant,modifier=Modifier.fillMaxWidth()){
        Row(Modifier.padding(horizontal=12.dp,vertical=8.dp),
            verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Icon(Icons.Default.CloudOff,null,Modifier.size(17.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
            Text(label,color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=12.sp)
        }
    }
    if(details)AlertDialog(onDismissRequest={details=false},
        title={Text("Данные на устройстве")},
        text={Text(state.syncIssue?:if(state.offline)
            "Задачи, события, напоминания и заметки доступны без сети. Сохранённые изменения отправятся после подключения. Интернет нужен для ИИ, вложений, финансов и совместной работы."
            else "Сохранённые изменения будут отправлены на сервер автоматически.")},
        confirmButton={TextButton(onClick={vm.retryOfflineSync();details=false},enabled=!state.offline){Text("Синхронизировать")}},
        dismissButton={Row {
            if(state.syncIssue?.contains("аккаунт",ignoreCase=true)==true)
                TextButton(onClick={details=false;reauth=true},enabled=!state.offline){Text("Войти")}
            else if(state.syncIssue!=null)TextButton(onClick={details=false;confirm=true},enabled=!state.offline){Text("Отменить правки")}
            TextButton(onClick={details=false}){Text("Закрыть")}
        }})
    if(reauth)AuthDialog(AuthMode.LOGIN,state.authBusy,state.authError,
        {reauth=false;vm.clearAuthError()}, {login,password,done->
            vm.login(login,password){done();vm.retryOfflineSync()}
        },vm::register)
    if(confirm)AlertDialog(onDismissRequest={confirm=false},
        title={Text("Отменить локальные правки?")},
        text={Text("Несинхронизированные изменения будут удалены с этого устройства, а данные заново загружены с сервера. Уже отправленные изменения останутся на сервере.")},
        confirmButton={TextButton(onClick={confirm=false;vm.discardOfflineChanges()}){Text("Отменить правки",color=MaterialTheme.colorScheme.error)}},
        dismissButton={TextButton(onClick={confirm=false}){Text("Назад")}})
}
