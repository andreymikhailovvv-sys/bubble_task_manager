package ru.planirovych.app.planik

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputType
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import ru.planirovych.app.data.repository.WorkspaceRepository
import ru.planirovych.app.data.repository.userMessage
import ru.planirovych.app.feature.home.pickTaskChipDate
import ru.planirovych.app.feature.home.taskChipDateText
import ru.planirovych.app.feature.home.ECON_FIELDS
import ru.planirovych.app.feature.home.economicDraft
import ru.planirovych.app.feature.home.economicEditedPayload
import ru.planirovych.app.feature.home.operationTitles
import ru.planirovych.app.feature.home.proposalPreviewText
import ru.planirovych.app.feature.home.proposalDescription
import ru.planirovych.app.feature.home.proposalStatusTitles
import ru.planirovych.app.feature.home.taskChipEditable
import ru.planirovych.app.feature.home.taskChipDraftPayload

/** Compact inline cards with the same authenticated, revision-checked server
 * endpoints as the regular AI chat. Never perform a mutation on card mount. */
internal class PlanikPanelProposalCards(
    private val context:Context,
    private val repository:WorkspaceRepository,
    private val scope:CoroutineScope,
    private val isValid:()->Boolean,
    private val verifyAccount:suspend ()->Unit,
    private val makeButton:(String,()->Unit)->Button,
    private val onEdit:()->Unit,
    private val continueRead:suspend (JsonObject)->JsonObject
) {
    private fun dp(v:Int)=(v*context.resources.displayMetrics.density).toInt()
    private fun JsonObject.string(key:String)=(this[key] as? JsonPrimitive)?.contentOrNull.orEmpty()
    private val ink=0xfff0efff.toInt()
    private val muted=0xffbbb8d5.toInt()
    private fun text(value:String,size:Float=13f,color:Int=ink,bold:Boolean=false)=TextView(context).apply{
        this.text=value;textSize=size;setTextColor(color)
        if(bold)setTypeface(typeface,Typeface.BOLD)
        setPadding(0,dp(4),0,dp(4))
        gravity=Gravity.START
    }
    private fun box()=LinearLayout(context).apply{
        orientation=LinearLayout.VERTICAL
        setPadding(dp(12),dp(10),dp(12),dp(12))
        background=GradientDrawable().apply{
            setColor(0xff20253c.toInt());cornerRadius=dp(18).toFloat()
            setStroke(dp(1),0xff62598d.toInt())
        }
    }
    private fun LinearLayout.addText(value:String,size:Float=13f,color:Int=ink,bold:Boolean=false){
        if(value.isNotBlank())addView(text(value,size,color,bold),LinearLayout.LayoutParams(-1,-2))
    }
    private fun LinearLayout.row(vararg actions:Pair<String,()->Unit>){
        val bar=LinearLayout(context).apply{gravity=Gravity.CENTER_VERTICAL}
        actions.forEachIndexed{index,(label,action)->
            bar.addView(makeButton(label,action),LinearLayout.LayoutParams(0,dp(44),1f).apply{
                if(index>0)marginStart=dp(7)
            })
        }
        addView(bar,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(7)})
    }
    private fun field(container:LinearLayout,label:String,value:String,multi:Boolean=false):EditText{
        container.addText(label,12f,muted)
        return EditText(context).apply{
            setText(value);textSize=14f;setTextColor(ink);setHintTextColor(muted)
            setSingleLine(!multi)
            inputType=InputType.TYPE_CLASS_TEXT or
                (if(multi)InputType.TYPE_TEXT_FLAG_MULTI_LINE else InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)
            setPadding(dp(10),dp(8),dp(10),dp(8))
            background=GradientDrawable().apply{
                setColor(0xff151a2d.toInt());cornerRadius=dp(10).toFloat()
                setStroke(dp(1),0xff595679.toInt())
            }
            container.addView(this,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(5)})
        }
    }

    fun attach(parent:LinearLayout,response:JsonObject):Int{
        val proposals=mutableListOf<Pair<Boolean,JsonObject>>()
        (response["taskProposal"] as? JsonObject)?.let{proposals.add(false to it)}
        (response["economicProposals"] as? JsonArray).orEmpty().forEach{
            (it as? JsonObject)?.let{obj->proposals.add(true to obj)}
        }
        val distinct=proposals.filter{it.second.string("id").isNotBlank()}.distinctBy{it.first to it.second.string("id")}
        distinct.forEach{(economic,initial)->
            val tile=box()
            parent.addView(tile,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(10);bottomMargin=dp(5)})
            Card(tile,economic,initial).render()
        }
        val messaging=listOf("telegramSendDraft","mailSendDraft","telegramReadDraft","telegramSuggestedReply","mailSuggestedReply")
            .mapNotNull{key->(response[key] as? JsonObject)?.let{key to it}}
        messaging.forEach{(kind,draft)->
            val tile=box()
            parent.addView(tile,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(10);bottomMargin=dp(5)})
            messageCard(parent,tile,kind,draft)
        }
        return distinct.size+messaging.size
    }

    private fun messageCard(parent:LinearLayout,tile:LinearLayout,kind:String,draft:JsonObject){
        val mail=kind.startsWith("mail")
        val read=kind=="telegramReadDraft"
        val reply=kind.endsWith("SuggestedReply")
        val id=draft.string(if(reply)"eventId" else if(mail)"id" else "requestId")
        tile.addText(when{read->"Доступ к переписке Telegram";reply&&mail->"Ответ на письмо";reply->"Ответ в Telegram";mail->"Новое письмо";else->"Сообщение в Telegram"},15f,ink,true)
        var targetId=draft.string(if(mail)"mailboxId" else if(read)"chatId" else "recipientId")
        val targetLabel=text(draft.string(if(mail)"sender" else if(read)"chatName" else "recipientName").ifBlank{"Выберите получателя"},13f,muted)
        val picker=LinearLayout(context).apply{orientation=LinearLayout.VERTICAL}
        val status=text("Проверяю статус…",12f,muted)
        val approvals=context.getSharedPreferences("telegram_read_approvals",Context.MODE_PRIVATE)
        var busy=false
        var locked=true
        val fields=mutableListOf<EditText>()
        val controls=mutableListOf<Button>()
        fun update(){
            fields.forEach{it.isEnabled=!locked&&!busy}
            controls.forEach{it.isEnabled=!locked&&!busy}
        }
        fun action(label:String,operation:suspend ()->Unit){
            val b=makeButton(label){
                if(!busy&&!locked&&isValid()){
                    busy=true;update()
                    scope.launch{
                        try{verifyAccount();if(isValid())operation()}
                        catch(cancel:CancellationException){throw cancel}
                        catch(e:Exception){status.text=e.message?.take(160)?:"Не удалось выполнить действие"}
                        finally{busy=false;if(isValid())update()}
                    }
                }
            }
            controls.add(b);tile.addView(b,LinearLayout.LayoutParams(-1,dp(44)).apply{topMargin=dp(5)})
        }
        if(!reply){
            tile.addView(targetLabel)
            action(if(mail)"Выбрать почтовый ящик" else "Выбрать чат"){
                val result=if(mail)repository.mailAccounts() else repository.telegramSendTargets()
                val options=(if(!mail&&!read)listOf(buildJsonObject{put("id","saved");put("name","Избранное")}) else emptyList())+
                    (result[if(mail)"accounts" else "dialogs"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
                picker.removeAllViews()
                val search=field(picker,"Поиск","")
                fields.add(search)
                val list=LinearLayout(context).apply{orientation=LinearLayout.VERTICAL}
                val scroll=android.widget.ScrollView(context).apply{addView(list)}
                picker.addView(scroll,LinearLayout.LayoutParams(-1,dp(180)))
                fun showTargets(query:String){
                    list.removeAllViews()
                    options.filter{it.string(if(mail)"email" else "name").contains(query,ignoreCase=true)}
                        .forEach{item->
                            val name=item.string(if(mail)"email" else "name")
                            list.addView(makeButton(name){
                                if(!locked&&!busy&&isValid()){
                                    targetId=item.string("id");targetLabel.text=name
                                    picker.removeAllViews()
                                }
                            },LinearLayout.LayoutParams(-1,dp(42)))
                        }
                }
                search.addTextChangedListener(object:android.text.TextWatcher{
                    override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                    override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){showTargets(s.toString())}
                    override fun afterTextChanged(s:android.text.Editable?){}
                })
                showTargets("")
                onEdit()
            }
            tile.addView(picker)
        }
        if(reply&&mail){
            tile.addText(draft.string("recipient"),12f,muted)
            tile.addText(draft.string("subject"),12f,muted)
        }
        val recipient=if(mail&&!reply)field(tile,"Кому",draft.string("recipient")).also{fields.add(it)} else null
        val subject=if(mail&&!reply)field(tile,"Тема",draft.string("subject")).also{fields.add(it)} else null
        val body=if(!read)field(tile,"Текст",draft.string("text"),true).also{fields.add(it)} else null
        val count=if(read)field(tile,"Сколько сообщений (10–100)","20").also{fields.add(it)} else null
        if(read)tile.addText("Только после подтверждения выбранная переписка будет передана ИИ для продолжения запроса.",12f,muted)
        if(mail&&!reply&&body!=null){
            val instruction=field(tile,"Как изменить письмо с ИИ","",true).also{fields.add(it)}
            action("Применить правку ИИ"){
                val prompt=instruction.text.toString().trim()
                if(prompt.isBlank()||body.text.isBlank()){status.text="Введите текст и указание";return@action}
                val result=repository.mailRewriteText(body.text.toString(),prompt)
                val revised=result.string("text")
                if(revised.isNotBlank())body.setText(revised)
                status.text="Проверьте изменённый текст"
            }
        }
        action(if(read)"Разрешить и продолжить" else "Отправить"){
            if(id.isBlank()||(!reply&&targetId.isBlank())||(!read&&body?.text.isNullOrBlank())||
                (mail&&!reply&&recipient?.text.isNullOrBlank())){
                status.text="Заполните обязательные поля";return@action
            }
            // Lock before the request; a lost response must not cause duplicate sending.
            locked=true
            status.text="Выполняю…"
            try{
                if(read){
                    val approvedCount=count?.text.toString().toIntOrNull()
                    if(approvedCount==null||approvedCount !in 10..100){locked=false;status.text="Укажите число от 10 до 100";return@action}
                    val response=continueRead(buildJsonObject{put("requestId",id);put("chatId",targetId);put("count",approvedCount)})
                    approvals.edit().putBoolean(id,true).apply()
                    status.text="Доступ предоставлен"
                    parent.addView(text(response.string("answer").ifBlank{"Ответ сохранён в чате."},15f))
                    attach(parent,response);onEdit()
                }else if(reply){
                    val response=repository.sendSuggestedReply(id,body!!.text.toString(),mail)
                    status.text=when(response.string("status")){"SENT"->"Отправлено";"FAILED"->"Не удалось отправить";else->"Проверьте статус в чате"}
                    locked=response.string("status")!="FAILED"||mail
                }else if(mail){
                    val response=repository.mailSendDraft(id,buildJsonObject{
                        put("mailboxId",targetId);put("recipient",recipient!!.text.toString().trim())
                        put("subject",subject!!.text.toString());put("text",body!!.text.toString())
                    })
                    status.text=when(response.string("status")){"SENT"->"Письмо отправлено";"FAILED"->"Не удалось отправить";else->"Проверьте статус в чате"}
                    locked=response.string("status")!="FAILED"
                }else{
                    val response=repository.telegramQuickSend(buildJsonObject{
                        put("requestId",id);put("recipientIds",JsonArray(listOf(JsonPrimitive(targetId))))
                        put("text",body!!.text.toString());put("mode","DIRECT")
                    })
                    status.text=if(response.string("state")=="SENT")"Отправлено" else "Запрос отправки принят"
                }
                PlanikLiveUpdates.publish()
            }catch(cancel:CancellationException){throw cancel}
            catch(e:Exception){status.text="Результат не подтверждён. Проверьте историю перед повтором."}
        }
        tile.addView(status);update()
        scope.launch{
            try{
                verifyAccount();if(!isValid())return@launch
                if(id.isBlank()){status.text="Карточка недоступна";return@launch}
                when{
                    read->{locked=approvals.getBoolean(id,false);status.text=if(locked)"Доступ уже предоставлен" else "Требуется ваше разрешение"}
                    reply->{locked=draft.string("status")!="PENDING"&&!( !mail&&draft.string("status")=="FAILED");status.text=if(locked)"Статус: "+draft.string("status") else "Проверьте текст перед отправкой"}
                    mail->{
                        val remote=repository.mailDraftStatus(id)["draft"] as? JsonObject
                        val state=remote?.string("status").orEmpty()
                        locked=state !in listOf("PENDING","FAILED")
                        status.text=if(locked)"Статус: "+state.ifBlank{"неизвестен"} else "Проверьте письмо перед отправкой"
                    }
                    else->{
                        val job=try{repository.telegramQuickSendStatus(id)}catch(e:retrofit2.HttpException){if(e.code()==404)null else throw e}
                        locked=job!=null;status.text=if(locked)"Отправка уже оформлена" else "Проверьте сообщение перед отправкой"
                    }
                }
            }catch(cancel:CancellationException){throw cancel}
            catch(e:Exception){status.text="Не удалось проверить статус. Откройте чат."}
            finally{if(isValid())update()}
        }
    }

    private inner class Card(private val tile:LinearLayout,private val economic:Boolean,initial:JsonObject){
        private val id=initial.string("id")
        private var data=initial
        private var busy=false
        private var error=""
        private var verified=false
        private var selected=emptySet<Int>()
        private var selectionInitialized=false
        private fun status()=data.string("status")
        private fun ops()=(data["operations"] as? JsonArray).orEmpty()
        private suspend fun latest()=if(economic)repository.economicProposal(id) else repository.getTaskAiProposal(id)
        private fun run(action:suspend ()->Unit){
            if(busy || !isValid())return
            busy=true;error=""
            tile.removeAllViews()
            tile.addText("Обновляю карточку…",14f,muted)
            scope.launch{
                try{
                    verifyAccount()
                    if(!isValid())return@launch
                    action()
                    verified=true
                    PlanikLiveUpdates.publish()
                }catch(cancel:CancellationException){throw cancel}
                catch(e:Exception){
                    error=e.userMessage().take(180)
                    verified=false
                    if(isValid())try {
                        verifyAccount()
                        data=latest();verified=true
                    }catch(cancel:CancellationException){throw cancel}
                    catch(_:Exception){}
                }finally{
                    busy=false
                    if(isValid())render()
                }
            }
        }
        fun render(){
            tile.removeAllViews()
            tile.addText(if(economic)data.string("title").ifBlank{"Финансовое действие"} else "Предложенные изменения",16f,ink,true)
            val state=status()
            val statusText=if(state=="APPLIED" && (data["autoApplied"] as? JsonPrimitive)?.booleanOrNull==true)
                "Применено автоматически" else proposalStatusTitles[state]?:state.ifBlank{"Уточняю статус"}
            tile.addText(statusText,12f,if(state=="APPLIED")0xff82e6b3.toInt() else muted)
            if(economic){
                tile.addText(proposalPreviewText(data.string("description")),14f)
                val details=(data["details"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
                if(details.isNotEmpty()){
                    details.forEach { tile.addText(proposalPreviewText(it)) }
                }else{
                    economicDraft(data).filterKeys{it !in setOf("sourceAccountId","targetAccountId","accountId")}.forEach{(key,value)->
                        if(value.isNotBlank())tile.addText((ECON_FIELDS[key]?:key)+": "+proposalPreviewText(value))
                    }
                }
            }else{
                val checkup=data.string("source")=="daily_checkup"
                if(checkup && !selectionInitialized){selected=ops().indices.toSet();selectionInitialized=true}
                ops().forEachIndexed{index,entry->
                    val item=entry as? JsonObject?:return@forEachIndexed
                    val title=(operationTitles[item.string("type")]?:"Изменение")+" · "+proposalPreviewText(item.string("title"))
                    if(checkup && state=="PENDING"){
                        tile.addView(android.widget.CheckBox(context).apply{
                            text=title;setTextColor(ink);isChecked=index in selected
                            setOnCheckedChangeListener{_,checked->selected=if(checked)selected+index else selected-index}
                        })
                    }else tile.addText(title,14f,ink,true)
                    proposalDescription(item)?.let{tile.addText(proposalPreviewText(it),13f,muted)}
                    val fields=taskChipEditable(item)
                    val description=(item["descriptionPreview"] as? JsonPrimitive)?.contentOrNull ?: (fields?.get("description") as? JsonPrimitive)?.contentOrNull
                    if(!description.isNullOrBlank())tile.addText(proposalPreviewText(description).take(400),13f)
                }
            }
            if(error.isNotBlank())tile.addText(error,12f,0xffffb2b8.toInt())
            if(!verified){
                tile.row("Обновить карточку" to {run{data=latest()}})
                if(error.isBlank())run{data=latest()}
                return
            }
            val canEdit=if(economic)economicDraft(data).keys.any{it in economicKeys}
                else ops().any{(it as? JsonObject)?.let(::taskChipEditable)?.keys?.any{key->key in taskKeys}==true}
            when(state){
                "PENDING"->{
                    if(canEdit)tile.row("Изменить" to {edit()})
                    tile.row("Применить" to {confirm("approve")},"Отклонить" to {confirm("reject")})
                }
                "APPLIED"->{
                    if(canEdit)tile.row("Изменить" to {edit()})
                    tile.row("Отменить изменения" to {confirm("undo")})
                }
            }
        }

        private fun confirm(action:String){
            if(action=="approve" && data.string("source")=="daily_checkup" && selected.isEmpty()){
                error="Выберите хотя бы одно действие.";render();return
            }
            tile.removeAllViews()
            tile.addText(when(action){
                "approve"->"Применить изменения?"
                "reject"->"Отклонить предложение?"
                else->"Отменить ранее внесённые изменения?"
            },16f,ink,true)
            tile.row("Назад" to {render()},"Подтвердить" to {
                run{
                    data=if(economic)repository.economicProposalAction(id,action)
                    else repository.updateTaskAiProposal(id,action,
                        if(action=="approve" && data.string("source")=="daily_checkup")selected.sorted() else null)
                }
            })
        }

        private fun edit(){
            onEdit()
            tile.removeAllViews()
            tile.addText("Изменить поля",16f,ink,true)
            if(economic){
                val original=economicDraft(data)
                val inputs=original.filterKeys{it in economicKeys}.mapValues{(key,value)->
                    field(tile,ECON_FIELDS[key]?:key,value,key=="note")
                }
                tile.row("Отмена" to {render()},"Сохранить" to {
                    val values=original+inputs.mapValues{it.value.text.toString()}
                    run{
                        val edited=economicEditedPayload(values,data)
                        data=repository.editEconomicProposal(id,buildJsonObject{
                            put("payload",edited);put("expectedPayload",data["payload"]?:buildJsonObject{})
                        })
                    }
                })
            }else{
                val editors=linkedMapOf<Int,Pair<JsonObject,Map<String,EditText>>>()
                ops().forEachIndexed{index,entry->
                    val item=entry as? JsonObject?:return@forEachIndexed
                    val original=taskChipEditable(item)?:return@forEachIndexed
                    val visible=original.filterKeys{it in taskKeys}
                    if(visible.isEmpty())return@forEachIndexed
                    tile.addText(item.string("title").ifBlank{"Изменение "+(index+1)},14f,ink,true)
                    editors[index]=original to visible.mapValues{(key,value)->
                        val raw=(value as? JsonPrimitive)?.contentOrNull.orEmpty()
                        if(key=="dueDate"){
                            val input=field(tile,"Дата и время",taskChipDateText(raw)).apply{
                                tag=raw;isFocusable=false;isCursorVisible=false
                                setOnClickListener{pickTaskChipDate(context,tag as String,this){date->tag=date;setText(taskChipDateText(date))}}
                            }
                            tile.addView(makeButton("Убрать срок"){input.tag="";input.setText(taskChipDateText(""))})
                            input
                        }else field(tile,taskKeys[key]?:key,raw,key=="description")
                    }
                }
                tile.row("Отмена" to {render()},"Сохранить" to {
                    // Snapshot the text before replacing the editing controls.
                    val changes=editors.mapValues{(_,pair)->
                        val (original,inputs)=pair
                        original.toMutableMap().apply{
                            inputs.forEach{(key,input)->
                                val before=(original[key] as? JsonPrimitive)?.contentOrNull.orEmpty()
                                val after=if(key=="dueDate")input.tag as String else input.text.toString()
                                if(before!=after)put(key,if(key=="dueDate"&&after.isBlank())JsonNull else JsonPrimitive(after))
                            }
                        }
                    }
                    run{
                        for((index,fields) in changes){
                            val existing=(ops().getOrNull(index) as? JsonObject)?.let(::taskChipEditable)?:continue
                            val values=taskChipDraftPayload(fields)
                            if(values==existing)continue
                            val revision=data.string("revision").ifBlank{error("Карточка устарела. Обновите чат.")}
                            data=repository.editTaskAiProposal(id,buildJsonObject{
                                put("index",index);put("revision",revision);put("values",values)
                            })
                        }
                    }
                })
            }
        }
    }

    companion object {
        private val taskKeys=mapOf("title" to "Название","description" to "Описание",
            "dueDate" to "Дата и время","location" to "Место","importance" to "Важность (1–5)",
            "urgency" to "Срочность (1–5)","notifyBeforeMinutes" to "Напоминание, мин.")
        private val economicKeys=setOf("name","title","counterparty","amountMinor","balanceMinor",
            "openingBalanceMinor","creditLimitMinor","principalMinor","paidMinor","category","note",
            "dueAt","occurredAt","startDate","paymentDate","lender","annualRateBps","termMonths")
    }
}
