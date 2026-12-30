package ru.planirovych.app.feature.home

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class NativeNutritionDataTest {
    @Test fun monthHasSixMondayFirstWeeks(){
        val anchor=LocalDate.of(2027,1,1)
        val month=nuRange(anchor,"month")
        assertEquals(42,month.size)
        assertEquals(LocalDate.of(2026,12,28),month.first())
        assertEquals(LocalDate.of(2027,2,7),month.last())
        assertEquals(7,nuRange(anchor,"week").size)
        assertEquals(listOf(anchor),nuRange(anchor,"day"))
    }
    @Test fun progressDoesNotCompleteWithoutGoal(){
        assertFalse(nuComplete(3000.0,null))
        assertFalse(nuComplete(1999.0,2000.0))
        assertTrue(nuComplete(2000.0,2000.0))
        assertEquals(.5f,nuProgress(1000.0,2000.0),.0001f)
        assertEquals(1f,nuProgress(3000.0,2000.0),.0001f)
        assertEquals(0f,nuProgress(3000.0,null),.0001f)
    }
    @Test fun portionScalingPreservesUnknownValuesAndCatalogId(){
        val product=buildJsonObject{put("name","Рис");put("fdcId",123);put("calories",130);put("protein",JsonNull);put("fat",0)}
        val scaled=nuScaled(product,150.0,100.0)
        assertEquals(195.0,scaled.nuNumber("calories")!!,.0001)
        assertNull(scaled.nuNumber("protein"))
        assertEquals(0.0,scaled.nuNumber("fat")!!,.0001)
        assertEquals("123",scaled.ecoText("catalogFdcId"))
        assertEquals(JsonNull,nuValue(""))
        assertEquals(1.5,(nuValue("1,5") as JsonPrimitive).double,.0001)
    }
    @Test fun goalTemplatesKeepWebSafetyGuards(){
        val result=nuGoalTemplate("maintain","male",35,180.0,80.0,1.6,true,false)
        assertEquals(2810,result["calories"])
        assertEquals(3000,result["waterMl"])
        assertTrue(runCatching{nuGoalTemplate("loss","male",35,180.0,70.0,1.6,true,false)}.isFailure)
        assertTrue(runCatching{nuGoalTemplate("gain","male",35,180.0,80.0,1.6,true,false)}.isFailure)
        assertTrue(runCatching{nuGoalTemplate("maintain","male",17,180.0,80.0,1.6,true,false)}.isFailure)
    }
}
