package ru.planirovych.app.feature.home

import androidx.compose.ui.text.AnnotatedString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class EcoMoneyDisplayTest {
    private fun checkOffsets(raw:String,expected:String){
        val display=EcoMoneyDisplay.filter(AnnotatedString(raw))
        assertEquals(expected,display.text.text)
        val offsets=display.offsetMapping
        for(i in 0..raw.length){
            val visual=offsets.originalToTransformed(i)
            assertEquals(i,offsets.transformedToOriginal(visual))
            assertEquals(raw.take(i),expected.take(visual).replace(" ",""))
        }
        for(i in 0..expected.length){
            assertEquals(expected.take(i).count{it!=' '},offsets.transformedToOriginal(i))
        }
    }

    @Test fun typingAtEndAndBackspacing(){
        val digits="123456789012"
        for(n in (0..digits.length)+(digits.length downTo 0)){
            val raw=digits.take(n)
            val shown=raw.reversed().chunked(3).joinToString(" ").reversed()
            checkOffsets(raw,shown)
            val offsets=EcoMoneyDisplay.filter(AnnotatedString(raw)).offsetMapping
            assertEquals(shown.length,offsets.originalToTransformed(n))
        }
    }

    @Test fun editExistingAmountOnEitherSideOfSeparator(){
        val raw=ecoInput("123456789")
        assertEquals("1234567,89",raw)
        checkOffsets(raw,"1 234 567,89")
        val offsets=EcoMoneyDisplay.filter(AnnotatedString(raw)).offsetMapping
        for(cursor in listOf(1,2)){
            val index=offsets.transformedToOriginal(cursor)
            val edited=raw.replaceRange(index,index,"0")
            checkOffsets(edited,"10 234 567,89")
            assertEquals("1023456789",ecoParseMoney(edited))
            checkOffsets(raw.removeRange(index-1,index),"234 567,89")
        }
    }

    @Test fun signsFractionsAndCalculatorOperands(){
        checkOffsets("-1234,","-1 234,")
        checkOffsets("1234.05","1 234.05")
        checkOffsets("10000+2000,50-1234","10 000+2 000,50-1 234")
        assertEquals("1076650",ecoCalculateMoney("10000+2000,50-1234"))
        assertTrue(ecoParseMoney("-1234,56",true)=="-123456")
    }
}
