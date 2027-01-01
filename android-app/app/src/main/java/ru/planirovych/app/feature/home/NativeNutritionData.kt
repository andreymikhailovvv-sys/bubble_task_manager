package ru.planirovych.app.feature.home

import androidx.compose.ui.graphics.Color
import kotlinx.serialization.json.*
import retrofit2.HttpException
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.round

internal val nutritionMeals=listOf("breakfast" to "Завтрак","lunch" to "Обед","dinner" to "Ужин","snack" to "Перекус")
internal val nutritionNutrients=listOf("calories" to "Калории, ккал","protein" to "Белки, г","fat" to "Жиры, г","carbs" to "Углеводы, г")
internal val nutritionGoals=nutritionNutrients+("waterMl" to "Вода, мл")
internal fun nutritionColors(dark:Boolean)=ecoColors(dark).copy(
    background=if(dark)Color.Black else Color(0xFFF7F8FA),
    panel=if(dark)Color(0xFF242427) else Color.White,
    panel2=if(dark)Color(0xFF2E2E32) else Color(0xFFF5F4F6),
    outline=if(dark)Color(0xFF48484E) else Color(0xFFE1DFE4),
    field=if(dark)Color(0xFF141619) else Color(0xFFF7F8FA),
    text=if(dark)Color(0xFFF2F2F4) else Color(0xFF232229),
    muted=if(dark)Color(0xFFBDBDC4) else Color(0xFF605D66),
    gold=if(dark)Color(0xFFF3A5C4) else Color(0xFFA52D60),
    goldSoft=if(dark)Color(0xFFF3A5C4) else Color(0xFFA52D60),
    bannerStart=if(dark)Color(0xFF242427) else Color.White,
    bannerEnd=if(dark)Color(0xFF30252E) else Color(0xFFFFF0F6))
internal fun nutritionPrimary(dark:Boolean)=if(dark)Color(0xFFBDA4F5) else Color(0xFF7551C6)
internal fun nutritionBlue(dark:Boolean)=if(dark)Color(0xFFA6CAFA) else Color(0xFF3667AD)
internal fun JsonObject?.nuNumber(key:String):Double?=(this?.get(key) as? JsonPrimitive)?.doubleOrNull?.takeIf{it.isFinite()}
internal fun nuFmt(value:Double?):String=value?.let{java.text.NumberFormat.getNumberInstance(Locale.forLanguageTag("ru-RU")).apply{maximumFractionDigits=1}.format(it)}?:"—"
internal fun nuProgress(value:Double?,goal:Double?):Float=if(goal!=null&&goal>0) ((value?:0.0)/goal).coerceIn(0.0,1.0).toFloat() else 0f
internal fun nuComplete(value:Double?,goal:Double?):Boolean=goal!=null&&goal>0&&(value?:0.0)>=goal
internal fun nuPlanned(row:JsonObject)=row.ecoText("plannedAt").isNotBlank()
internal fun nuDue(row:JsonObject)=runCatching{!Instant.parse(row.ecoText("plannedAt")).isAfter(Instant.now())}.getOrDefault(false)
internal fun nuCalendarPast(row:JsonObject,now:LocalDateTime):Boolean=runCatching{
    val day=LocalDate.parse(row.ecoText("day"))
    val time=row.ecoText("mealTime").takeIf{it.isNotBlank()}?.let(LocalTime::parse)
    day.isBefore(now.toLocalDate())||(day==now.toLocalDate()&&time!=null&&!time.isAfter(now.toLocalTime()))
}.getOrDefault(false)
internal fun nuDayLabel(day:LocalDate)=day.format(DateTimeFormatter.ofPattern("d MMMM",Locale.forLanguageTag("ru-RU")))
internal fun nuRange(day:LocalDate,mode:String):List<LocalDate>{
    val first=if(mode=="month")day.withDayOfMonth(1) else day
    val start=if(mode=="day")day else first.minusDays((first.dayOfWeek.value-1).toLong())
    return List(when(mode){"month"->42;"week"->7;else->1}){start.plusDays(it.toLong())}
}
internal fun nuError(cause:Throwable):String{
    if(cause is HttpException){
        val body=runCatching{Json.parseToJsonElement(cause.response()?.errorBody()?.string().orEmpty()) as? JsonObject}.getOrNull()
        return body.ecoText("error").ifBlank{"Ошибка сервера ("+cause.code()+")"}
    }
    return cause.localizedMessage?:"Не удалось выполнить действие"
}
internal data class NutritionEditorRequest(val type:String="food",val day:LocalDate,val time:String?=null,
    val record:JsonObject?=null,val dish:JsonObject?=null,val planned:Boolean=false,val proposal:JsonObject?=null)
internal fun nuValue(raw:String,required:Boolean=false):JsonElement{
    if(raw.isBlank()&&!required)return JsonNull
    val n=raw.trim().replace(',','.').toDoubleOrNull()
    require(n!=null&&n.isFinite()&&n>=0){"Проверьте числовые значения"}
    return JsonPrimitive(n)
}
internal fun nuScaled(row:JsonObject,grams:Double,base:Double):JsonObject=buildJsonObject{
    require(base>0&&grams>0)
    put("name",row.ecoText("name"));put("grams",grams)
    row["description"]?.let{put("description",it)}
    nutritionNutrients.forEach{(key,_)->put(key,row.nuNumber(key)?.let{JsonPrimitive(round(it*grams/base*10)/10)}?:JsonNull)}
    row["fdcId"]?.let{put("catalogFdcId",it)}
    row["catalogFdcId"]?.let{put("catalogFdcId",it)}
}

/** Mirror the website's guarded adult goal templates, not a medical prescription. */
internal fun nuGoalTemplate(template:String,sex:String,age:Int,height:Double,weight:Double,activity:Double,eligible:Boolean,strength:Boolean):Map<String,Int>{
    require(template in listOf("maintain","loss","gain")&&sex in listOf("male","female")&&age in 19..78&&height in 120.0..230.0&&weight in 35.0..250.0&&activity in listOf(1.4,1.6,1.8,2.0)){"Проверьте данные: расчёт доступен взрослым 19–78 лет в указанном диапазоне."}
    require(eligible){"Подтвердите, что вам подходит общий расчёт для здоровых взрослых."}
    val bmi=weight/((height/100)*(height/100))
    require(bmi>=18.5&&bmi<40){"Для этих параметров лучше определить цели вместе со специалистом."}
    require(template!="loss"||bmi>=25){"Шаблон снижения веса предназначен для взрослых с ИМТ от 25."}
    require(template!="gain"||strength){"Набор мышечной массы предполагает регулярные силовые тренировки."}
    fun rounded(value:Double)=kotlin.math.floor(value+.5).toInt()
    val resting=10*weight+6.25*height-5*age+if(sex=="male")5 else -161
    val maintenance=rounded(resting*activity)
    val energy=when(template){"loss"->maintenance-kotlin.math.min(500.0,maintenance*.15);"gain"->maintenance*1.05;else->maintenance.toDouble()}
    val calories=rounded(energy/10)*10
    require(calories>=kotlin.math.max(resting,if(sex=="male")1500.0 else 1200.0)&&calories<=6000){"Расчёт вне безопасного диапазона. Нужна индивидуальная оценка специалиста."}
    val minProtein=(if(template=="gain")1.6 else .8)*weight
    val protein=kotlin.math.ceil(kotlin.math.max(minProtein,calories*(if(template=="gain").1 else if(template=="loss").25 else .2)/4)).toInt()
    val fat=rounded(calories*(.55-protein*4.0/calories).coerceIn(.2,.3)/9)
    val carbs=rounded((calories-protein*4-fat*9)/4.0)
    val p=protein*400.0/calories;val f=fat*900.0/calories;val c=carbs*400.0/calories
    require(p in 9.5..35.5&&f in 19.5..35.5&&c in 44.5..65.5&&carbs>=130&&(template!="gain"||protein/weight<=2.05)){"Не удалось подобрать сбалансированное БЖУ. Обсудите индивидуальные цели со специалистом."}
    return mapOf("calories" to calories,"protein" to protein,"fat" to fat,"carbs" to carbs,"waterMl" to if(sex=="male")3000 else 2200)
}
