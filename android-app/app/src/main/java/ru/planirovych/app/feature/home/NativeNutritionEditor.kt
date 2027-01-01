package ru.planirovych.app.feature.home

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import ru.planirovych.app.core.network.PlanirovychApi
import java.time.*
import java.time.format.DateTimeFormatter

@Composable
internal fun NuField(label:String,value:String,colors:EcoColors,modifier:Modifier=Modifier,
    number:Boolean=false,enabled:Boolean=true,onChange:(String)->Unit){
    Column(modifier.fillMaxWidth()){
        Text(label,color=colors.muted,fontSize=11.sp,fontWeight=FontWeight.Normal)
        Spacer(Modifier.height(5.dp))
        OutlinedTextField(value=value,onValueChange={onChange(it.take(if(number)16 else 150))},
            modifier=Modifier.fillMaxWidth(),singleLine=true,enabled=enabled,
            keyboardOptions=KeyboardOptions(keyboardType=if(number)KeyboardType.Decimal else KeyboardType.Text),
            shape=RoundedCornerShape(10.dp),textStyle=androidx.compose.ui.text.TextStyle(fontSize=13.sp,color=colors.text),
            colors=OutlinedTextFieldDefaults.colors(focusedContainerColor=colors.field,unfocusedContainerColor=colors.field,
                focusedBorderColor=colors.gold,unfocusedBorderColor=colors.outline,focusedTextColor=colors.text,
                unfocusedTextColor=colors.text,cursorColor=colors.gold))
    }
}
@Composable
internal fun NuButton(label:String,dark:Boolean,enabled:Boolean=true,modifier:Modifier=Modifier,onClick:()->Unit){
    Button(onClick=onClick,enabled=enabled,modifier=modifier,shape=RoundedCornerShape(50),
        colors=ButtonDefaults.buttonColors(containerColor=nutritionPrimary(dark),contentColor=if(dark)Color(0xFF251A3D) else Color.White)){
        Text(label,fontWeight=FontWeight.SemiBold,fontSize=13.sp)
    }
}
@Composable
internal fun NuDate(value:String,colors:EcoColors,enabled:Boolean=true,onChange:(String)->Unit){
    val context=LocalContext.current
    OutlinedButton(enabled=enabled,onClick={
        val d=runCatching{LocalDate.parse(value)}.getOrDefault(LocalDate.now())
        DatePickerDialog(context,{_,y,m,day->onChange(LocalDate.of(y,m+1,day).toString())},d.year,d.monthValue-1,d.dayOfMonth).show()
    },modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(50),border=BorderStroke(1.dp,colors.outline)){
        Icon(Icons.Default.CalendarToday,null,Modifier.size(16.dp),tint=colors.gold)
        Spacer(Modifier.width(8.dp));Text("Дата: "+value,color=colors.text)
    }
}
@Composable
private fun NuTime(value:String,colors:EcoColors,enabled:Boolean=true,onChange:(String)->Unit){
    val context=LocalContext.current
    OutlinedButton(enabled=enabled,onClick={
        val t=runCatching{LocalTime.parse(value)}.getOrDefault(LocalTime.now())
        TimePickerDialog(context,{_,h,m->onChange(LocalTime.of(h,m).format(DateTimeFormatter.ofPattern("HH:mm")))},t.hour,t.minute,true).show()
    },modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(50),border=BorderStroke(1.dp,colors.outline)){
        Icon(Icons.Default.Schedule,null,Modifier.size(16.dp),tint=colors.gold)
        Spacer(Modifier.width(8.dp));Text("Время: "+value,color=colors.text)
    }
}

@Composable
internal fun NuDescription(label:String,value:String,colors:EcoColors,enabled:Boolean=true,onChange:(String)->Unit){
    Column(Modifier.fillMaxWidth()){
        Text(label,color=colors.muted,fontSize=11.sp)
        Spacer(Modifier.height(5.dp))
        OutlinedTextField(value=value,onValueChange={onChange(it.take(4000))},modifier=Modifier.fillMaxWidth(),
            minLines=2,maxLines=5,enabled=enabled,shape=RoundedCornerShape(10.dp),
            textStyle=androidx.compose.ui.text.TextStyle(fontSize=13.sp,color=colors.text),
            colors=OutlinedTextFieldDefaults.colors(focusedContainerColor=colors.field,unfocusedContainerColor=colors.field,
                focusedBorderColor=colors.gold,unfocusedBorderColor=colors.outline,focusedTextColor=colors.text,unfocusedTextColor=colors.text))
    }
}
private data class NuPosition(val values:Map<String,String>,val catalogId:JsonElement?=null,val base:JsonObject?=null){
    fun change(key:String,value:String):NuPosition{
        if(key=="grams"&&base!=null){
            val grams=value.replace(',','.').toDoubleOrNull()
            if(grams!=null&&grams>0&&grams.isFinite()){
                val scaled=nuScaled(base,grams,base.nuNumber("grams")?:100.0)
                return copy(values=values+nutritionNutrients.associate{(k,_)->k to scaled.ecoText(k)}+("grams" to value))
            }
        }
        return copy(values=values+(key to value),catalogId=if(key in listOf("grams","description"))catalogId else null,base=if(key in listOf("grams","description"))base else null)
    }
    fun payload():JsonObject=buildJsonObject{
        require(values["name"].orEmpty().isNotBlank()){"Укажите название позиции"}
        val grams=nuValue(values["grams"].orEmpty(),true)
        require((grams as JsonPrimitive).double>0){"Вес позиции должен быть больше нуля"}
        put("name",values.getValue("name").trim());put("description",values["description"].orEmpty());put("grams",grams)
        nutritionNutrients.forEach{(key,_)->put(key,nuValue(values[key].orEmpty()))}
        catalogId?.let{put("catalogFdcId",it)}
    }
}
private fun nuPosition(row:JsonObject?=null,catalog:Boolean=false):NuPosition{
    val base=if(catalog&&row!=null)JsonObject(row+("grams" to JsonPrimitive(100))) else row
    return NuPosition((listOf("name","description","grams")+nutritionNutrients.map{it.first}).associateWith{base.ecoText(it)},
        if(catalog)row?.get("fdcId") else row?.get("catalogFdcId"),base?.takeIf{it.nuNumber("grams")?.let{g->g>0}==true})
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NutritionEditorSheet(request:NutritionEditorRequest,goals:JsonObject?,dishes:List<JsonObject>,
    api:PlanirovychApi,zone:ZoneId,dark:Boolean,saving:Boolean,externalError:String,
    onDismiss:()->Unit,onSubmit:(JsonObject)->Unit,onDelete:(()->Unit)?=null,onConfirm:(()->Unit)?=null){
    val colors=nutritionColors(dark)
    val source=request.proposal.ecoObject("payload")?:request.record?:request.dish
    val isGoal=request.type=="goals"
    val water=request.type=="water"
    val dishOnly=request.type=="dish"
    val editing=request.record!=null
    val planned=request.planned||source.ecoBool("planned")||(source!=null&&nuPlanned(source))
    val lockedTime=source.ecoText("planEntryId").isNotBlank()
    val now=LocalDateTime.now(zone)
    val defaultTime=if(planned)now.plusHours(1) else now
    val initialDay=if(planned&&request.time==null&&request.day==now.toLocalDate()&&defaultTime.toLocalDate().isAfter(request.day))defaultTime.toLocalDate() else request.day
    var date by remember(request){mutableStateOf(source.ecoText("day").ifBlank{initialDay.toString()})}
    var time by remember(request){mutableStateOf(source.ecoText("mealTime").ifBlank{request.time?:defaultTime.format(DateTimeFormatter.ofPattern("HH:mm"))})}
    var meal by remember(request){mutableStateOf(source.ecoText("meal").ifBlank{"lunch"})}
    var name by remember(request){mutableStateOf(source.ecoText("name"))}
    var whole by remember(request){mutableStateOf(nuPosition(source))}
    var positions by remember(request){mutableStateOf(source.ecoItems("positions").map{nuPosition(it)})}
    var rememberFood by remember(request){mutableStateOf(false)}
    val goalSource=if(request.proposal!=null)source else goals
    val fields=remember(request){mutableStateMapOf<String,String>().apply{nutritionGoals.forEach{(key,_)->put(key,(if(isGoal)goalSource else source).ecoText(key))}}}
    var query by remember(request){mutableStateOf("")}
    var searchTarget by remember(request){mutableIntStateOf(-2)}
    var search by remember(request){mutableStateOf<JsonObject?>(null)}
    var searchError by remember(request){mutableStateOf("")}
    var localError by remember(request){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    var checking by remember(request){mutableStateOf(false)}
    var warning by remember(request){mutableStateOf("")}
    var queuedBody by remember(request){mutableStateOf<JsonObject?>(null)}
    var queuedConfirm by remember(request){mutableStateOf(false)}
    var due by remember(request){mutableStateOf(request.record?.let(::nuDue)==true)}
    LaunchedEffect(request.record){while(request.record?.let(::nuPlanned)==true&&!due){delay(1000);due=request.record?.let(::nuDue)==true}}
    fun checkAndProceed(body:JsonObject,confirm:Boolean=false){
        if(checking||saving)return
        checking=true;localError=""
        scope.launch{
            try{
                val message=api.nutritionCheckExclusions(body).ecoText("message")
                if(message.isNotBlank()){warning=message;queuedBody=body;queuedConfirm=confirm}
                else if(confirm)onConfirm?.invoke() else onSubmit(body)
            }catch(c:CancellationException){throw c}catch(c:Exception){localError=nuError(c)}
            finally{checking=false}
        }
    }
    var templateOpen by remember(request){mutableStateOf(false)}
    var deleteConfirm by remember(request){mutableStateOf(false)}
    LaunchedEffect(query,searchTarget){
        search=null;searchError=""
        if(searchTarget == -2 || query.trim().length<2)return@LaunchedEffect
        delay(300)
        try{search=api.nutritionCatalog(query.trim())}
        catch(c:CancellationException){throw c}catch(c:Exception){searchError=nuError(c)}
    }
    val screen=LocalConfiguration.current.screenHeightDp
    val sheetHeight=remember(request){(screen*.85f).dp}
    val savingNow by rememberUpdatedState(saving)
    val sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true,
        confirmValueChange={it!=SheetValue.Hidden||!savingNow})
    val title=when{isGoal->"Изменить цели";water->if(editing)"Изменить воду" else "Добавить воду";dishOnly->if(request.dish!=null)"Изменить блюдо" else "Добавить блюдо";planned->"Запланировать еду";editing->"Изменить запись";else->"Добавить еду"}
    fun selectFood(row:JsonObject,catalog:Boolean){
        val portion=nuPosition(row,catalog)
        if(searchTarget>=0)positions=positions.mapIndexed{i,p->if(i==searchTarget)portion else p}
        else {
            name=row.ecoText("name");whole=portion
            positions=if(catalog)emptyList() else row.ecoItems("positions").map{nuPosition(it)}
        }
        query="";searchTarget=-2;search=null
    }
    fun submit(){
        localError=""
        try{
            val body=buildJsonObject{
                if(isGoal)nutritionGoals.forEach{(key,_)->put(key,nuValue(fields[key].orEmpty()))}
                else if(water){put("kind","water");put("day",date);put("waterMl",nuValue(fields["waterMl"].orEmpty(),true))}
                else{
                    require(name.isNotBlank()){"Введите название блюда"}
                    val selectedDate=LocalDate.parse(date);val selectedTime=LocalTime.parse(time)
                    if(planned&&!lockedTime)require(selectedDate.atTime(selectedTime).atZone(zone).toInstant().isAfter(Instant.now())){"Нельзя запланировать еду в прошлом"}
                    put("kind","food");put("day",date);put("mealTime",time);put("meal",meal);put("name",name.trim());put("description",whole.values["description"].orEmpty());put("planned",planned);put("remember",rememberFood)
                    if(positions.isNotEmpty()){
                        put("positions",JsonArray(positions.map{it.payload()}))
                    }else{
                        put("positions",JsonArray(emptyList()))
                        put("grams",nuValue(whole.values["grams"].orEmpty(),dishOnly))
                        nutritionNutrients.forEach{(key,_)->put(key,nuValue(whole.values[key].orEmpty()))}
                        whole.catalogId?.let{put("catalogFdcId",it)}
                    }
                }
                request.proposal?.let{put("expectedUpdatedAt",it.ecoText("updatedAt"))}
            }
            if(!isGoal&&!water)checkAndProceed(body) else onSubmit(body)
        }catch(c:Exception){localError=nuError(c)}
    }
    ModalBottomSheet(onDismissRequest={if(!saving)onDismiss()},sheetState=sheetState,containerColor=colors.panel,contentColor=colors.text,
        dragHandle={BottomSheetDefaults.DragHandle(color=colors.muted)}){
        Column(Modifier.fillMaxWidth().height(sheetHeight).imePadding().navigationBarsPadding().padding(horizontal=16.dp)){
            Text(title,fontSize=20.sp,fontWeight=FontWeight.Bold,color=colors.text)
            if(planned)Text("План не влияет на дневной итог до подтверждения.",fontSize=12.sp,color=colors.muted)
            Spacer(Modifier.height(8.dp));HorizontalDivider(color=colors.outline)
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(vertical=10.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
                if(isGoal){
                    TextButton(enabled=!saving,onClick={templateOpen=true}){Text("Рассчитать цели по шаблону",color=colors.gold)}
                    nutritionGoals.forEach{(key,label)->NuField(label,fields[key].orEmpty(),colors,number=true,enabled=!saving){fields[key]=it}}
                }
                else if(water){
                    NuDate(date,colors,!saving){date=it}
                    NuField("Вода, мл",fields["waterMl"].orEmpty(),colors,number=true,enabled=!saving){fields["waterMl"]=it}
                    Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf("150","250","500","1000").forEach{v->TextButton(onClick={fields["waterMl"]=v}){Text(v,color=colors.gold)}}}
                }else{
                    if(!dishOnly){
                        NuDate(date,colors,!lockedTime&&!saving){date=it};NuTime(time,colors,!lockedTime&&!saving){time=it}
                        EcoSelect("Приём пищи",meal,nutritionMeals,colors){meal=it}
                    }
                    NuField("Название блюда",name,colors,enabled=!saving){name=it;whole=whole.change("name",it);searchTarget=-1;query=it;search=null}
                    if(searchTarget==-1&&query.trim().length>=2)NuCatalogSuggestions(query,search,searchError,colors,
                        onChoose=::selectFood,onClose={searchTarget=-2;query=""},
                        onMore={offset->
                            val expectedQuery=query;val expectedTarget=searchTarget
                            val next=loadMoreNutritionProducts(api,expectedQuery,offset,search)
                            if(query==expectedQuery&&searchTarget==expectedTarget)search=next
                        })
                    NuDescription("Описание / рецепт",whole.values["description"].orEmpty(),colors,!saving&&!checking){whole=whole.change("description",it)}
                    if(positions.isEmpty()){
                        NuField("Вес порции, г",whole.values["grams"].orEmpty(),colors,number=true,enabled=!saving){whole=whole.change("grams",it)}
                        nutritionNutrients.forEach{(key,label)->NuField(label,whole.values[key].orEmpty(),colors,number=true,enabled=!saving){whole=whole.change(key,it)}}
                    }
                    positions.forEachIndexed{index,pos->
                        key(index){
                            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                Text("Позиция "+(index+1),fontWeight=FontWeight.Bold,modifier=Modifier.weight(1f))
                                IconButton(onClick={positions=positions.filterIndexed{i,_->i!=index};searchTarget=-2}){Icon(Icons.Default.Close,"Удалить позицию",tint=colors.muted)}
                            }
                            NuField("Название",pos.values["name"].orEmpty(),colors,enabled=!saving){v->positions=positions.mapIndexed{i,p->if(i==index)p.change("name",v) else p};searchTarget=index;query=v;search=null}
                            if(searchTarget==index&&query.trim().length>=2)NuCatalogSuggestions(query,search,searchError,colors,
                                onChoose=::selectFood,onClose={searchTarget=-2;query=""},
                                onMore={offset->
                                    val expectedQuery=query;val expectedTarget=searchTarget
                                    val next=loadMoreNutritionProducts(api,expectedQuery,offset,search)
                                    if(query==expectedQuery&&searchTarget==expectedTarget)search=next
                                })
                            NuDescription("Описание позиции",pos.values["description"].orEmpty(),colors,!saving&&!checking){v->positions=positions.mapIndexed{i,p->if(i==index)p.change("description",v) else p}}
                            (listOf("grams" to "Вес, г")+nutritionNutrients).forEach{(key,label)->
                                NuField(label,pos.values[key].orEmpty(),colors,number=true,enabled=!saving){v->positions=positions.mapIndexed{i,p->if(i==index)p.change(key,v) else p}}
                            }
                            HorizontalDivider(color=colors.outline)
                        }
                    }
                    TextButton(enabled=positions.size<30&&!saving,onClick={positions=positions+nuPosition();searchTarget=-2;query=""}){Icon(Icons.Default.Add,null);Text("Добавить позицию",color=colors.gold)}
                    if(!dishOnly&&request.proposal==null)Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                        Checkbox(checked=rememberFood,onCheckedChange={rememberFood=it},colors=CheckboxDefaults.colors(checkedColor=colors.gold))
                        Text(if(positions.isEmpty())"Запомнить блюдо" else "Запомнить каждую позицию отдельно",fontSize=13.sp)
                    }
                }
                if(localError.isNotBlank()||externalError.isNotBlank())Text(localError.ifBlank{externalError},color=MaterialTheme.colorScheme.error,fontSize=12.sp)
            }
            HorizontalDivider(color=colors.outline)
            if(onConfirm!=null){
                NuButton("Подтвердить приём",dark,due&&!saving&&!checking,Modifier.fillMaxWidth()){
                    request.record?.let{checkAndProceed(it,true)}
                }
                if(!due)Text("Время приёма ещё не наступило",fontSize=11.sp,color=colors.muted)
            }
            Row(Modifier.fillMaxWidth().padding(vertical=8.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                if(onDelete!=null)IconButton(enabled=!saving,onClick={deleteConfirm=true}){Icon(Icons.Default.Delete,"Удалить",tint=MaterialTheme.colorScheme.error)}
                TextButton(enabled=!saving,onClick=onDismiss){Text("Отмена",color=colors.muted)}
                NuButton(if(saving||checking)"Сохраняем…" else "Сохранить",dark,!saving&&!checking,Modifier.weight(1f),::submit)
            }
        }
    }
    if(templateOpen)NuGoalTemplateDialog(colors,dark,onDismiss={templateOpen=false},onApply={result->
        result.forEach{(key,value)->fields[key]=value.toString()};templateOpen=false
    })
    if(warning.isNotBlank())AlertDialog(onDismissRequest={warning="";queuedBody=null;queuedConfirm=false},title={Text("Проверьте состав")},text={Text(warning)},
        confirmButton={TextButton(onClick={
            val body=queuedBody;val confirm=queuedConfirm;warning="";queuedBody=null;queuedConfirm=false
            if(confirm)onConfirm?.invoke() else body?.let(onSubmit)
        }){Text("Продолжить")}},dismissButton={TextButton(onClick={warning="";queuedBody=null;queuedConfirm=false}){Text("Отмена")}})
    if(deleteConfirm&&onDelete!=null)AlertDialog(onDismissRequest={deleteConfirm=false},title={Text("Удалить запись?")},text={Text("Это действие нельзя отменить.")},
        confirmButton={TextButton(onClick={deleteConfirm=false;onDelete()}){Text("Удалить")}},dismissButton={TextButton(onClick={deleteConfirm=false}){Text("Отмена")}})

}

@Composable
private fun NuGoalTemplateDialog(colors:EcoColors,dark:Boolean,onDismiss:()->Unit,onApply:(Map<String,Int>)->Unit){
    var template by remember{mutableStateOf("maintain")}
    var sex by remember{mutableStateOf("male")}
    var age by remember{mutableStateOf("")}
    var height by remember{mutableStateOf("")}
    var weight by remember{mutableStateOf("")}
    var activity by remember{mutableStateOf("1.6")}
    var eligible by remember{mutableStateOf(false)}
    var strength by remember{mutableStateOf(false)}
    var calculated by remember{mutableStateOf<Map<String,Int>?>(null)}
    var problem by remember{mutableStateOf("")}
    fun reset(){calculated=null;problem=""}
    AlertDialog(onDismissRequest=onDismiss,title={Text("Шаблоны целей")},text={
        Column(Modifier.heightIn(max=450.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(7.dp)){
            Text("Ориентировочный расчёт для здоровых взрослых, не медицинская диета.",fontSize=12.sp,color=colors.muted)
            EcoSelect("Цель",template,listOf("maintain" to "Здоровое питание","loss" to "Снижение веса","gain" to "Набор мышечной массы"),colors){template=it;reset()}
            EcoSelect("Пол",sex,listOf("male" to "Мужской","female" to "Женский"),colors){sex=it;reset()}
            NuField("Возраст, лет",age,colors,number=true){age=it;reset()}
            NuField("Рост, см",height,colors,number=true){height=it;reset()}
            NuField("Вес, кг",weight,colors,number=true){weight=it;reset()}
            EcoSelect("Активность",activity,listOf("1.4" to "Низкая","1.6" to "Умеренная","1.8" to "Высокая","2.0" to "Очень высокая"),colors){activity=it;reset()}
            Row(verticalAlignment=Alignment.CenterVertically){Checkbox(eligible,{eligible=it;reset()});Text("Мне 19–78 лет, нет беременности, кормления, расстройства пищевого поведения или состояния, требующего индивидуального рациона.",fontSize=11.sp)}
            if(template=="gain")Row(verticalAlignment=Alignment.CenterVertically){Checkbox(strength,{strength=it;reset()});Text("Регулярно выполняю силовые тренировки",fontSize=12.sp)}
            if(problem.isNotBlank())Text(problem,color=MaterialTheme.colorScheme.error,fontSize=12.sp)
            calculated?.let{result->nutritionGoals.forEach{(key,label)->Text(label+": "+result[key],fontSize=12.sp,color=colors.text)}}
        }
    },confirmButton={
        NuButton(if(calculated==null)"Рассчитать" else "Использовать",dark){
            calculated?.let{onApply(it);return@NuButton}
            try{calculated=nuGoalTemplate(template,sex,age.toInt(),height.replace(',','.').toDouble(),weight.replace(',','.').toDouble(),activity.toDouble(),eligible,strength);problem=""}
            catch(c:Exception){problem=if(c is NumberFormatException)"Заполните возраст, рост и вес." else nuError(c)}
        }
    },dismissButton={TextButton(onClick=onDismiss){Text("Отмена")}},containerColor=colors.panel,textContentColor=colors.text,titleContentColor=colors.text)
}

// Results live directly below the name field, not in a second modal.
// The same cancellable query serves whole dishes and individual positions.
private suspend fun loadMoreNutritionProducts(api:PlanirovychApi,query:String,offset:Int,previous:JsonObject?):JsonObject{
    val next=api.nutritionCatalog(query.trim(),offset,0)
    return JsonObject(next+("products" to JsonArray(previous.ecoItems("products")+next.ecoItems("products")))+("savedDishes" to JsonArray(previous.ecoItems("savedDishes"))))
}
@Composable
private fun NuCatalogSuggestions(query:String,result:JsonObject?,error:String,colors:EcoColors,
    onChoose:(JsonObject,Boolean)->Unit,onClose:()->Unit,onMore:suspend (Int)->Unit){
    val scope=rememberCoroutineScope()
    var loadingMore by remember(query){mutableStateOf(false)}
    var moreError by remember(query){mutableStateOf("")}
    // Cancel pagination if the field is changed or this dropdown closes.
    var pagination by remember{mutableStateOf<kotlinx.coroutines.Job?>(null)}
    DisposableEffect(query){onDispose{pagination?.cancel()}}
    Column(Modifier.fillMaxWidth().background(colors.panel,RoundedCornerShape(14.dp))
        .border(1.dp,colors.outline,RoundedCornerShape(14.dp)).padding(8.dp)){
        val saved=result.ecoItems("savedDishes");val products=result.ecoItems("products")
        if(saved.isNotEmpty()){
            Text("Мои блюда",color=colors.gold,fontSize=11.sp,fontWeight=FontWeight.Bold)
            saved.forEach{row->NuCatalogRow(row,false,colors){onChoose(row,false)}}
        }
        if(products.isNotEmpty()){
            Text("Каталог продуктов",color=colors.gold,fontSize=11.sp,fontWeight=FontWeight.Bold)
            products.forEach{row->NuCatalogRow(row,true,colors){onChoose(row,true)}}
        }
        if(result==null&&error.isBlank())Text("Поиск…",color=colors.muted,fontSize=12.sp)
        if(result!=null&&saved.isEmpty()&&products.isEmpty())Text("Ничего не найдено. Можно ввести вручную.",color=colors.muted,fontSize=12.sp)
        if(error.isNotBlank()||moreError.isNotBlank())Text(error.ifBlank{moreError},color=MaterialTheme.colorScheme.error,fontSize=11.sp)
        result.nuNumber("nextOffset")?.toInt()?.let{offset->
            TextButton(enabled=!loadingMore,onClick={
                loadingMore=true;moreError=""
                pagination=scope.launch{try{onMore(offset)}catch(c:CancellationException){throw c}catch(c:Exception){moreError=nuError(c)}finally{loadingMore=false}}
            }){Text(if(loadingMore)"Загрузка…" else "Ещё продукты",color=colors.gold)}
        }
        TextButton(onClick=onClose,modifier=Modifier.align(Alignment.End)){Text("Закрыть",color=colors.muted)}
    }
}
@Composable
private fun NuCatalogRow(row:JsonObject,catalog:Boolean,colors:EcoColors,onClick:()->Unit){
    Row(Modifier.fillMaxWidth().clickable(onClick=onClick).padding(horizontal=5.dp,vertical=8.dp),
        verticalAlignment=Alignment.CenterVertically){
        Column(Modifier.weight(1f)){
            Text(row.ecoText("name"),fontSize=13.sp,color=colors.text,maxLines=2,overflow=TextOverflow.Ellipsis)
            Text(nuFmt(row.nuNumber("calories"))+" ккал"+if(catalog)" / 100 г" else " · "+nuFmt(row.nuNumber("grams"))+" г",fontSize=11.sp,color=colors.muted)
        }
        Icon(Icons.Default.ChevronRight,null,tint=colors.muted,modifier=Modifier.size(16.dp))
    }
}
