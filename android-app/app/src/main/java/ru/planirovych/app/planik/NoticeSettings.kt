package ru.planirovych.app.planik

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
private fun NoticeOption(title:String,checked:Boolean,subtitle:String?=null,change:(Boolean)->Unit){
    Surface(shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.surfaceContainerHigh,
        border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant),shadowElevation=2.dp){
        Row(Modifier.fillMaxWidth().toggleable(checked,role=if(subtitle==null)Role.Switch else Role.Checkbox,
            onValueChange=change).padding(12.dp),verticalAlignment=Alignment.CenterVertically){
            Column(Modifier.weight(1f)){
                Text(title)
                if(subtitle!=null)Text(subtitle,style=MaterialTheme.typography.bodySmall,
                    color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if(subtitle==null)Switch(checked,null) else Checkbox(checked,null)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NoticeSettings(owner:String,close:()->Unit){
    val c=LocalContext.current
    var access by remember { mutableStateOf(NoticeArchive.granted(c)) }
    var options by remember(owner){mutableStateOf(NoticeArchive.options(c).takeIf{it.owner==owner}?:NoticeOptions(owner))}
    var status by remember(owner,options,access){mutableStateOf("")}
    LaunchedEffect(owner,options,access){
        while(access && options.active){
            status=withContext(Dispatchers.IO){
                runCatching{NoticeArchive.status(c,owner)}.getOrDefault("Архив недоступен")
            }
            kotlinx.coroutines.delay(2500)
        }
    }
    var query by remember {mutableStateOf("")}
    var apps by remember {mutableStateOf(emptyList<Pair<String,String>>())}
    fun save(next:NoticeOptions){
        NoticeArchive.configure(c,next)
        options=next
    }
    LifecycleResumeEffect(owner){
        access=NoticeArchive.granted(c)
        if(!access && options.active)save(NoticeOptions(owner))
        onPauseOrDispose {}
    }
    LaunchedEffect(access){
        if(access)apps=withContext(Dispatchers.IO){
            val pm=c.packageManager
            pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER),0)
                .map{it.activityInfo.packageName to it.loadLabel(pm).toString()}
                .filter{it.first!=c.packageName}.distinctBy{it.first}.sortedBy{it.second.lowercase()}
        }
    }
    ModalBottomSheet(onDismissRequest=close,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)){
        LazyColumn(Modifier.fillMaxWidth().heightIn(max=680.dp),contentPadding=PaddingValues(18.dp),
            verticalArrangement=Arrangement.spacedBy(10.dp)){
            item {
                Row(verticalAlignment=Alignment.CenterVertically){
                    Text("Анализ уведомлений",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                    TextButton(onClick=close){Text("Назад")}
                }
                Text("Android открывает доступ ко всем уведомлениям. Планик сохраняет только выбранные источники на этом телефоне до 7 дней (до 4 000 записей). Название приложения и текст новых уведомлений, а также названия актуальных задач и счетов для включённых функций передаются через сервер в OpenAI. Предложения сохраняются в чате до его удаления. Применяете их только вы.",
                    style=MaterialTheme.typography.bodySmall)
            }
            item {
                OutlinedButton(onClick={c.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))},
                    modifier=Modifier.fillMaxWidth()){
                    Text(if(access)"Управлять доступом Android" else "Разрешить доступ в Android")
                }
            }
            if(access){
                if(options.active)item {
                    Surface(shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.surfaceContainerHigh){
                        Column(Modifier.fillMaxWidth().padding(12.dp)){
                            Text("Состояние анализа",style=MaterialTheme.typography.titleMedium)
                            Text(status,style=MaterialTheme.typography.bodyMedium)
                            Text("Фоновая проверка примерно каждые 15 минут, до 20 новых записей за раз. Предложения появятся в чате.",style=MaterialTheme.typography.bodySmall)
                            TextButton(onClick={NoticeArchive.checkNow(c);status="Проверка запрошена"}){
                                Text("Проверить сейчас")
                            }
                        }
                    }
                }
                item {NoticeOption("Учёт финансов",options.finance){save(options.copy(finance=it))}}
                item {NoticeOption("Задачи и события",options.tasks){save(options.copy(tasks=it))}}
                item {
                    Text("Приложения · "+options.apps.size,style=MaterialTheme.typography.titleMedium)
                    Text("Обе функции используют этот список. Отключите обе, чтобы очистить архив. По вашему вопросу модель может получить до 8 совпадений за один поиск в архиве. Ответ остаётся в чате.",style=MaterialTheme.typography.bodySmall)
                }
                item {OutlinedTextField(query,{query=it},Modifier.fillMaxWidth(),singleLine=true,label={Text("Поиск приложений")})}
                items(apps.filter{it.second.contains(query,true)||it.first.contains(query,true)},key={it.first}){(pkg,label)->
                    NoticeOption(label,pkg in options.apps,pkg){checked->
                        save(options.copy(apps=if(checked)options.apps+pkg else options.apps-pkg))
                    }
                }
            }
        }
    }
}
