package ru.planirovych.app.feature.home

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class NativeAnnualRecurrenceTest {
    @Test fun yearlySlotsPreserveDatesAndDifferentTimesFromWeb(){
        val rule=Json.parseToJsonElement("""{"rrule":"FREQ=YEARLY","timezone":"Europe/Moscow","until":null,"slots":[{"month":2,"monthDay":29,"time":"10:30"},{"month":12,"monthDay":19,"time":"18:00"},{"month":12,"monthDay":19,"time":"09:00"}]}""").jsonObject
        val slots=loadNativeAnnualSlots(rule)
        assertEquals(listOf(NativeAnnualSlot(2,29,"10:30"),NativeAnnualSlot(12,19,"18:00"),NativeAnnualSlot(12,19,"09:00")),slots)
        assertEquals(rule["slots"],JsonArray(slots.map{it.json()}))
    }

    @Test fun leapDayAllowedAndMonthChangeKeepsAValidDate(){
        assertEquals(NativeAnnualSlot(2,29,"09:00"),NativeAnnualSlot(1,31,"09:00").inMonth(2))
        assertEquals(NativeAnnualSlot(4,30,"09:00"),NativeAnnualSlot(3,31,"09:00").inMonth(4))
        assertThrows(IllegalArgumentException::class.java){NativeAnnualSlot(2,30,"09:00")}
        assertThrows(IllegalArgumentException::class.java){NativeAnnualSlot(4,31,"09:00")}
    }

    @Test fun addingDatesAvoidsDuplicatesAndWrapsYear(){
        val end=NativeAnnualSlot(12,31,"09:00")
        assertEquals(NativeAnnualSlot(1,1,"09:00"),nextNativeAnnualSlot(listOf(end)))
        assertEquals(NativeAnnualSlot(1,2,"09:00"),nextNativeAnnualSlot(listOf(NativeAnnualSlot(1,1,"09:00"),end)))
        assertNull(nextNativeAnnualSlot((1..31).map{NativeAnnualSlot(1,it,"09:00")}))
    }

    @Test fun incompatibleOrInvalidExistingRulesAreNotSilentlyParsed(){
        assertTrue(loadNativeAnnualSlots(Json.parseToJsonElement("""{"rrule":"FREQ=MONTHLY","slots":[{"monthDay":29,"time":"09:00"}]}""").jsonObject).isEmpty())
        assertTrue(loadNativeAnnualSlots(Json.parseToJsonElement("""{"rrule":"FREQ=YEARLY","slots":[{"month":2,"monthDay":30,"time":"09:00"}]}""").jsonObject).isEmpty())
    }
}
