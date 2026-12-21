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
import kotlinx.coroutines.launch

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
    var editing by remember(owner){mutableStateOf(false)}
    var source by remember(owner){mutableStateOf<Pair<String,String>?>(null)}
    val scope=rememberCoroutineScope()
    var saving by remember(owner){mutableStateOf(false)}
    var failure by remember(owner){mutableStateOf(false)}
    var query by remember {mutableStateOf("")}
    var apps by remember {mutableStateOf(emptyList<Pair<String,String>>())}
    fun save(next:NoticeOptions){
        if(saving)return
        saving=true
        failure=false
        scope.launch {
            try {
                withContext(Dispatchers.IO){NoticeArchive.configure(c,next)}
                options=next
                editing=false
                source=null
            } catch(e:kotlinx.coroutines.CancellationException){throw e}
            catch(e:Exception){failure=true}
            finally{saving=false}
        }
    }
    if(editing){
        var draft by remember(owner){mutableStateOf(options.guidance)}
        AlertDialog(onDismissRequest={if(!saving)editing=false},
            title={Text("Инструкции для ИИ")},
            text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text("Как отбирать задачи, события и операции при фоновой проверке? Правила отправляются модели вместе с новыми уведомлениями. Для сброса очистите поле и сохраните.",style=MaterialTheme.typography.bodySmall)
                OutlinedTextField(draft,{if(it.length<=1500)draft=it},Modifier.fillMaxWidth(),minLines=3,maxLines=6,
                    placeholder={Text("Предлагай задачи только при явной договорённости. Не учитывай переводы между моими счетами.")},
                    supportingText={Text("${draft.length} / 1500")})
                if(failure)Text("Не удалось сохранить",color=MaterialTheme.colorScheme.error)
            }},
            dismissButton={TextButton(enabled=!saving,onClick={editing=false}){Text("Отмена")}},
            confirmButton={Button(enabled=!saving,onClick={save(options.copy(guidance=draft.trim()))}){Text("Сохранить")}})
    }
    source?.let{(pkg,label)->
        ChatRuleDialog(owner,pkg,label,options.rules[pkg]?:ChatRule(),saving,failure,{source=null}){rule->
            val rules=if(rule==ChatRule())options.rules-pkg else options.rules+(pkg to rule)
            save(options.copy(rules=rules))
        }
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
    ModalBottomSheet(onDismissRequest={if(!saving)close()},sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)){
        LazyColumn(Modifier.fillMaxWidth().heightIn(max=680.dp),contentPadding=PaddingValues(18.dp),
            verticalArrangement=Arrangement.spacedBy(10.dp)){
            item {
                Row(verticalAlignment=Alignment.CenterVertically){
                    Text("Анализ уведомлений",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                    TextButton(enabled=!saving,onClick=close){Text("Назад")}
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
            item {
                OutlinedButton(onClick={editing=true},enabled=!saving,modifier=Modifier.fillMaxWidth()){
                    Text("Инструкции для ИИ",Modifier.weight(1f))
                    Text(if(options.guidance.isBlank())"›" else "Заданы  ›")
                }
                if(saving)LinearProgressIndicator(Modifier.fillMaxWidth())
                if(failure)Text("Ошибка сохранения настроек",color=MaterialTheme.colorScheme.error)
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
                    Text("Обе функции используют этот список. Отключите обе, чтобы очистить архив. По запросу модель получает совпадения из архива за выбранный период. Большие выборки могут расходовать больше кредитов. Ответ остаётся в чате.",style=MaterialTheme.typography.bodySmall)
                }
                item {OutlinedTextField(query,{query=it},Modifier.fillMaxWidth(),singleLine=true,label={Text("Поиск приложений")})}
                items(apps.filter{it.second.contains(query,true)||it.first.contains(query,true)},key={it.first}){(pkg,label)->
                    NoticeOption(label,pkg in options.apps,pkg){checked->
                        save(options.copy(apps=if(checked)options.apps+pkg else options.apps-pkg))
                    }
                    if(pkg in options.apps)TextButton(onClick={source=pkg to label},enabled=!saving){
                        Text(if(pkg in options.rules)"Фильтр переписок настроен  ›" else "Выбрать переписки  ›")
                    }
                }
            }
        }
    }
}

@Composable
private fun ChatRuleDialog(owner:String,pkg:String,label:String,initial:ChatRule,saving:Boolean,failure:Boolean,
                           close:()->Unit,save:(ChatRule)->Unit){
    val c=LocalContext.current
    var rule by remember(pkg){mutableStateOf(initial)}
    var query by remember(pkg){mutableStateOf("")}
    var history by remember(pkg){mutableStateOf<List<Conversation>?>(null)}
    var failed by remember(pkg){mutableStateOf(false)}
    LaunchedEffect(owner,pkg){
        try {history=withContext(Dispatchers.IO){NoticeArchive.conversations(c,owner,pkg)}}
        catch(e:kotlinx.coroutines.CancellationException){throw e}
        catch(e:Exception){failed=true}
    }
    val choices=(rule.selected+history.orEmpty()).distinctBy{it.id.ifBlank{it.title.lowercase()}}
        .filter{it.title.contains(query.trim(),true)}
    AlertDialog(onDismissRequest={if(!saving)close()},title={Text(label,maxLines=2)},
        text={LazyColumn(Modifier.fillMaxWidth().heightIn(max=480.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
            item {
                Text("Типы уведомлений",style=MaterialTheme.typography.titleMedium)
                Text("Тип зависит от мессенджера. Если важна приватность, разрешите только нужные чаты. Поиск по имени учитывает точное название, включая одноимённые чаты.",style=MaterialTheme.typography.bodySmall)
            }
            items(ConversationKind.entries.toList()){kind->
                NoticeOption(kind.label,kind in rule.kinds){active->
                    rule=rule.copy(kinds=if(active)rule.kinds+kind else rule.kinds-kind)
                }
            }
            item {
                NoticeOption("Только выбранные",rule.only){rule=rule.copy(only=it)}
                Text(if(rule.only)"Разрешённые переписки" else "Исключённые переписки",
                    Modifier.padding(top=10.dp),style=MaterialTheme.typography.titleMedium)
                Text("В списке только чаты из сохранённых уведомлений. Фильтр скроет исключённые записи и записи без данных о чате. Новые исключённые сообщения не сохраняются.",style=MaterialTheme.typography.bodySmall)
                OutlinedTextField(query,{query=it.take(160)},Modifier.fillMaxWidth(),singleLine=true,
                    label={Text("Поиск или точное название")})
                if(query.isNotBlank() && rule.selected.none{it.title.equals(query.trim(),true) && it.id.isEmpty()}){
                    TextButton(onClick={
                        rule=rule.copy(selected=rule.selected+Conversation(query.trim()))
                        query=""
                    }){Text("Добавить по названию")}
                }
                if(history==null && !failed)LinearProgressIndicator(Modifier.fillMaxWidth())
                if(failed)Text("Не удалось открыть список чатов")
                if(rule.only && rule.selected.isEmpty())Text("Пока ничего не выбрано, все переписки будут пропущены.")
                if(failure)Text("Не удалось сохранить",color=MaterialTheme.colorScheme.error)
            }
            items(choices){chat->
                NoticeOption(chat.title,chat in rule.selected,if(chat.id.isEmpty())"По названию" else chat.kind.label){checked->
                    rule=rule.copy(selected=if(checked)rule.selected+chat else rule.selected-chat)
                }
            }
        }},
        dismissButton={TextButton(enabled=!saving,onClick=close){Text("Отмена")}},
        confirmButton={Button(enabled=!saving,onClick={save(rule)}){Text("Сохранить")}})
}
