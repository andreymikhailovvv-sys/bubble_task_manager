package ru.planirovych.app.feature.home

import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test
import ru.planirovych.app.data.model.*

class DailyHabitNoticeTest {
    private val today=LocalDate.of(2026,12,21)
    private fun habit(id:String,count:Int=0)=Habit(id=id,name=id,icon="✓",color="#112233",
        targetCount=2,recurrenceType=HabitRecurrenceType.DAILY,
        stats=listOf(HabitStat(today.toString(),count)))
    @Test fun onlyConfirmedTargetCrossingsCount(){
        val initial=listOf(habit("a"),habit("b"))
        val partial=listOf(habit("a",1),habit("b"))
        val first=listOf(habit("a",2),habit("b"))
        assertTrue(dailyHabitNotices(null,first,today).isEmpty())
        assertTrue(dailyHabitNotices(initial,partial,today).isEmpty())
        assertTrue(dailyHabitNotices(first,first,today).isEmpty())
        assertTrue(dailyHabitNotices(first,partial,today).isEmpty())
        assertTrue(dailyHabitNotices(partial,listOf(habit("a",1).copy(targetCount=1)),today).isEmpty())
        assertTrue(dailyHabitNotices(initial,first,today.plusDays(1)).isEmpty())
        val notice=dailyHabitNotices(partial,first,today).single().second
        assertEquals(1,notice.before)
        assertEquals(2,notice.total)
    }
    @Test fun lastHabitQueuesBothAndExcludesOtherWeekdays(){
        val tomorrow=habit("c").copy(recurrenceType=HabitRecurrenceType.WEEKDAYS,weekdays=listOf(2))
        val before=listOf(habit("a",2),habit("b"),tomorrow)
        val after=listOf(habit("a",2),habit("b",2).copy(isAutoCompleted=true),tomorrow)
        val notices=dailyHabitNotices(before,after,today)
        assertEquals(listOf("habit-day-2026-12-21-b","habits-all-2026-12-21"),notices.map{it.first})
        assertEquals(2,notices.last().second.total)
    }
}
