package ru.planirovych.app.diagnostics

import android.widget.Toast
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BugReport
import ru.planirovych.app.planik.SettingsLink
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun DiagnosticSettings(){
    val context=LocalContext.current.applicationContext
    val scope=rememberCoroutineScope()
    var open by rememberSaveable { mutableStateOf(false) }
    var deleting by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    fun perform(success:String,action:suspend ()->Unit){
        busy=true
        scope.launch {
            try {
                action()
                Toast.makeText(context,success,Toast.LENGTH_SHORT).show()
                open=false
            } catch(cancel:kotlinx.coroutines.CancellationException){
                throw cancel
            } catch(_:Exception){
                Toast.makeText(context,"Не удалось обработать журнал. Повторите попытку.",Toast.LENGTH_LONG).show()
            } finally { busy=false }
        }
    }
    val save=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/plain")){ uri->
        if(uri!=null)perform("Логи сохранены"){
            val text=Diagnostics.report(context)
            withContext(Dispatchers.IO){
                checkNotNull(context.contentResolver.openOutputStream(uri,"wt")).bufferedWriter().use{it.write(text)}
            }
        }
    }
    SettingsLink(Icons.Default.BugReport,"Диагностика","Выгрузить логи или очистить журнал"){open=true}
    if(open)AlertDialog(
        onDismissRequest={if(!busy){open=false;deleting=false}},
        title={Text(if(deleting)"Очистить журнал?" else "Диагностика")},
        text={Text(if(deleting)"Записи приложения на этом телефоне будут удалены. Сохранённые файлы останутся."
            else "После сбоя сохраните файл TXT. В нём будут модель телефона, версии Android и приложения, этапы работы Планика и технические ошибки. Записи голоса и тексты сообщений не включаются. Файл отправляете вы сами.")},
        confirmButton={
            Button(enabled=!busy,onClick={
                if(deleting){
                    deleting=false
                    perform("Журнал очищен"){Diagnostics.clear(context)}
                }else runCatching { save.launch("Planik-logs-${System.currentTimeMillis()}.txt") }
                    .onFailure{Toast.makeText(context,"Не удалось открыть выбор файла",Toast.LENGTH_LONG).show()}
            }){Text(if(deleting)"Очистить" else "Выгрузить логи")}
        },
        dismissButton={
            TextButton(enabled=!busy,onClick={deleting=!deleting}){Text(if(deleting)"Отмена" else "Очистить журнал")}
        }
    )
}
