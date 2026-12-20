package ru.planirovych.app.feature.home

import kotlinx.serialization.json.*
import java.time.LocalDate
import java.time.Month

/** Yearly occurrences use a calendar month/day, including February 29. */
internal data class NativeAnnualSlot(val month:Int,val day:Int,val time:String) {
    init {
        require(month in 1..12 && day in 1..Month.of(month).maxLength())
        require(Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$").matches(time))
    }

    fun inMonth(newMonth:Int)=copy(month=newMonth,day=day.coerceAtMost(Month.of(newMonth).maxLength()))

    fun json()=buildJsonObject {
        put("month",month)
        put("monthDay",day)
        put("time",time)
    }
}

internal fun loadNativeAnnualSlots(rule:JsonObject?):List<NativeAnnualSlot> {
    if((rule?.get("rrule") as? JsonPrimitive)?.contentOrNull?.substringBefore(';')!="FREQ=YEARLY")return emptyList()
    val slots=rule?.get("slots") as? JsonArray ?: return emptyList()
    return runCatching {
        slots.map {
            val item=it.jsonObject
            NativeAnnualSlot(item.getValue("month").jsonPrimitive.int,
                item.getValue("monthDay").jsonPrimitive.int,item.getValue("time").jsonPrimitive.content)
        }.also { require(it.size in 1..31 && it.distinct().size==it.size) }
    }.getOrDefault(emptyList())
}

internal fun nextNativeAnnualSlot(slots:List<NativeAnnualSlot>):NativeAnnualSlot? {
    if(slots.size>=31)return null
    val last=slots.lastOrNull() ?: return NativeAnnualSlot(1,1,"09:00")
    // A leap year is an anchor for valid month/day pairs only; it is not saved.
    val date=LocalDate.of(2024,last.month,last.day)
    return (1L..366L).asSequence().map {
        val next=date.plusDays(it)
        NativeAnnualSlot(next.monthValue,next.dayOfMonth,last.time)
    }.firstOrNull{it !in slots}
}
