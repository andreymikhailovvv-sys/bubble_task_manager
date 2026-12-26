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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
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
import kotlinx.serialization.json.*
import ru.planirovych.app.PlanirovychApplication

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
internal fun NoticeSettings(owner:String,money:Boolean,close:()->Unit){
    val c=LocalContext.current
    var access by remember { mutableStateOf(NoticeArchive.granted(c)) }
    var options by remember(owner){mutableStateOf(NoticeArchive.options(c).takeIf{it.owner==owner}?:NoticeOptions(owner))}
    val enabled=if(money)options.finance else options.tasks
    val selected=if(money)options.financeApps else options.taskApps
    val guidance=options.instructions(money)
    val autoApply=if(money)options.autoApplyFinance else options.autoApplyTasks
    var status by remember(owner,options,access){mutableStateOf("")}
    LaunchedEffect(owner,options,access){
        while(access && enabled && selected.isNotEmpty()){
            status=withContext(Dispatchers.IO){
                runCatching{NoticeArchive.summary(c,options,money)}.getOrDefault("Архив недоступен")
            }
            kotlinx.coroutines.delay(2500)
        }
    }
    var privacy by remember(owner){mutableStateOf(false)}
    var editing by remember(owner){mutableStateOf(false)}
    var source by remember(owner){mutableStateOf<Pair<String,String>?>(null)}
    val scope=rememberCoroutineScope()
    var saving by remember(owner){mutableStateOf(false)}
    var failure by remember(owner){mutableStateOf(false)}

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
    var query by remember(money){mutableStateOf("")}
    var accounts by remember(owner){mutableStateOf<List<Pair<String,String>>?>(null)}
    var accountError by remember(owner){mutableStateOf(false)}
    var pick by remember(owner){mutableStateOf<String?>(null)}
    LaunchedEffect(money,owner){
        if(money){
            try{
                val repo=(c.applicationContext as PlanirovychApplication).repository
                check(repo.establishSession().id==owner)
                accounts=repo.economicProposalOptions()["accounts"]?.jsonArray.orEmpty()
                    .map{it.jsonObject}.filter{it.field("currency")=="RUB"}.map{it.field("id") to it.field("name")}
            }catch(e:kotlinx.coroutines.CancellationException){throw e}
            catch(e:Exception){accountError=true}
        }
    }
    if(editing){
        var draft by remember(owner){mutableStateOf(guidance)}
        AlertDialog(onDismissRequest={if(!saving)editing=false},
            title={Text(if(money)"Правила для финансов" else "Правила для задач")},
            text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text("Дополните базовые правила только для этого раздела. Оставьте поле пустым, чтобы использовать стандартные настройки.",style=MaterialTheme.typography.bodySmall)
                OutlinedTextField(draft,{if(it.length<=1500)draft=it},Modifier.fillMaxWidth(),minLines=3,maxLines=6,
                    placeholder={Text(if(money)"Покупки в кофейнях относить к кафе" else "Предлагай задачи только при явной договорённости")},
                    supportingText={Text("${draft.length} / 1500")})
                if(failure)Text("Не удалось сохранить",color=MaterialTheme.colorScheme.error)
            }},
            dismissButton={TextButton(enabled=!saving,onClick={editing=false}){Text("Отмена")}},
            confirmButton={Button(enabled=!saving,onClick={save(if(money)options.copy(financeGuidance=draft.trim()) else options.copy(guidance=draft.trim()))}){Text("Сохранить")}})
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
                    Text(if(money)"Автозапись финансов" else "Автозапись задач",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                    TextButton(enabled=!saving,onClick=close){Text("Назад")}
                }
                if(access)NoticeOption(if(money)"Распознавать операции" else "Искать задачи и события",enabled){
                    save(if(money)options.copy(finance=it) else options.copy(tasks=it))
                }
                if(access && enabled)NoticeOption("Принимать автоматически",autoApply,
                    if(money)"Только финансовые операции из уведомлений" else "Только задачи, события и напоминания из уведомлений"){
                    save(if(money)options.copy(autoApplyFinance=it) else options.copy(autoApplyTasks=it))
                }
                Text(if(money)"По уведомлениям с ₽, руб. или RUB Планик распознаёт расходы, доходы и переводы между вашими счетами. "
                    +(if(autoApply)"Операции записываются автоматически, карточки остаются в чате." else "Проверьте и подтвердите карточку в чате.")
                    else "Планик распознаёт задачи, встречи и напоминания. "
                    +(if(autoApply)"Изменения применяются автоматически, карточки остаются в чате." else "Подтвердите изменения в чате."),
                    Modifier.padding(vertical=8.dp),style=MaterialTheme.typography.bodyMedium)
                if(access && enabled && selected.isNotEmpty()){
                    Surface(shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.secondaryContainer){
                        Column(Modifier.fillMaxWidth().padding(14.dp)){
                            Text(status.substringBefore('\n').ifBlank{"Проверяем состояние…"},style=MaterialTheme.typography.titleMedium)
                            Text(status.substringAfter('\n',""),style=MaterialTheme.typography.bodyMedium)
                            TextButton(onClick={NoticeArchive.checkNow(c,money);status="Проверка запрошена"}){
                                Text("Проверить сейчас")
                            }
                        }
                    }
                }
            }
            item {
                SettingsLink(Icons.Default.Edit,"Инструкции для ИИ",
                    if(guidance.isBlank())"Стандартные правила" else "Дополнены вашими правилами",!saving){editing=true}
                if(saving)LinearProgressIndicator(Modifier.fillMaxWidth())
                if(failure)Text("Не удалось сохранить",color=MaterialTheme.colorScheme.error)
                Text("Расходуются общие ИИ-кредиты. Планик передаёт в OpenAI текст выбранных уведомлений и "+
                    (if(money)"названия рублёвых счетов." else "названия текущих задач и секторов."),
                    Modifier.padding(top=10.dp),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                TextButton(onClick={privacy=!privacy}){Text(if(privacy)"Скрыть подробности" else "Какие данные хранятся")}
                if(privacy)Text("Android даёт доступ ко всем уведомлениям. Планик хранит выбранные на телефоне до 7 дней (до 4 000 записей). Название приложения и данные для анализа передаются через сервер. Предложения остаются в чате до удаления. Фильтры переписок общие. Отключение обоих разделов очистит архив.",
                    style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                TextButton(onClick={c.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))}){
                    Text(if(access)"Управлять доступом Android" else "Разрешить доступ ко всем уведомлениям Android")
                }
            }
            if(access){
                item {
                    Text("Приложения · выбрано ${selected.size}",style=MaterialTheme.typography.titleMedium)
                    val availablePackages=apps.map{it.first}.toSet()
                    if(availablePackages.isNotEmpty()) NoticeOption("Выбрать все приложения",availablePackages.all{it in selected},"Все приложения из списка, независимо от поиска"){checked->
                        val next=if(checked)selected+availablePackages else selected-availablePackages
                        save(if(money)options.copy(financeApps=next) else options.copy(taskApps=next))
                    }
                    if(money)Text("В режиме «Авто» Планик сопоставляет названия счетов. Можно выбрать счёт для каждого банка.",style=MaterialTheme.typography.bodySmall)
                    if(money && accountError)Text("Не удалось загрузить счета. Откройте раздел ещё раз.")
                    if(money && accounts?.isEmpty()==true)Text("Создайте рублёвый счёт в Экономыче.",color=MaterialTheme.colorScheme.error)
                    if(enabled && selected.isEmpty())Text("Выберите хотя бы одно приложение.")
                    OutlinedTextField(query,{query=it},Modifier.fillMaxWidth(),singleLine=true,label={Text("Поиск приложений")})
                }
                val visible=apps.filter{it.second.contains(query,true)||it.first.contains(query,true)}
                    .sortedByDescending{it.first in selected}
                if(visible.isEmpty() && query.isNotBlank())item{Text("Приложения не найдены")}
                items(visible,key={it.first}){(pkg,label)->
                    NoticeOption(label,pkg in selected,pkg){checked->
                        val next=if(checked)selected+pkg else selected-pkg
                        save(if(money)options.copy(financeApps=next,accounts=if(checked)options.accounts else options.accounts-pkg)
                            else options.copy(taskApps=next))
                    }
                    if(pkg in selected){
                        if(money){
                            val id=options.accounts[pkg]
                            val title=if(id==null)"Авто" else accounts?.find{it.first==id}?.second?:"Проверьте счёт"
                            TextButton(onClick={pick=pkg},enabled=!saving){Text("Счёт · $title  ›")}
                        }
                        TextButton(onClick={source=pkg to label},enabled=!saving){
                            Text(if(pkg in options.rules)"Фильтр переписок настроен  ›" else "Выбрать переписки  ›")
                        }
                    }
                }
            }
        }
    }
    pick?.let{pkg->
        AlertDialog(onDismissRequest={pick=null},title={Text("Счёт для операций")},
            text={LazyColumn(Modifier.heightIn(max=390.dp)){
                items(listOf("" to "Авто")+accounts.orEmpty()){(id,label)->
                    TextButton(enabled=!saving,onClick={
                        save(options.copy(accounts=if(id.isEmpty())options.accounts-pkg else options.accounts+(pkg to id)))
                        pick=null
                    },modifier=Modifier.fillMaxWidth()){Text(label)}
                }
            }},confirmButton={TextButton(onClick={pick=null}){Text("Назад")}})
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
