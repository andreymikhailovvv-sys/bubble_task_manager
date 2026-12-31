package ru.planirovych.app.feature.home

import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class NativeModuleChatStreamTest {
    @Test fun nutritionStreamReportsRealStagesAndHandlesReset()=runBlocking{
        val stages=mutableListOf<String>()
        val previews=mutableListOf<String>()
        val stream="""
            {"type":"status","status":"analyzing_request"}
            {"type":"delta","text":"old"}
            {"type":"reset"}
            {"type":"status","status":"forming_answer"}
            {"type":"delta","text":"Готово"}
            {"type":"result","result":{"answer":"Готово","nutritionProposals":[{"id":"meal"}]}}
        """.trimIndent()
        val result=parseNutritionModuleStream(stream.reader().buffered(),{stages.add(it)},{previews.add(it)})
        assertEquals(listOf("analyzing_request","forming_answer"),stages)
        assertEquals(listOf("old","","Готово"),previews)
        assertEquals("Готово",result.ecoText("answer"))
        assertEquals("meal",result.ecoItems("nutritionProposals").single().ecoText("id"))
    }
    @Test fun economicStreamPreservesMultilineEventsAndFinalProposal()=runBlocking{
        val stages=mutableListOf<String>()
        val stream="""
            : keepalive
            event: status
            data: {"stage":"reading_finances"}

            event: status
            data: {"stage":"preparing_finances"}

            event: result
            data: {"answer":"Готово",
            data: "proposals":[{"id":"finance"}]}
        """.trimIndent()
        val result=parseEconomicModuleStream(stream.reader().buffered()){stages.add(it)}
        assertEquals(listOf("reading_finances","preparing_finances"),stages)
        assertEquals("finance",result.ecoItems("proposals").single().ecoText("id"))
    }
    @Test fun errorsAndMissingFinalResultAreNotSuccessfulWrites()=runBlocking{
        val economic=runCatching{parseEconomicModuleStream("event: error\ndata: {\"error\":\"Отклонено\"}\n\n".reader().buffered()){}}
        val nutrition=runCatching{parseNutritionModuleStream("{\"type\":\"status\",\"status\":\"forming_answer\"}".reader().buffered(),{},{})}
        assertEquals("Отклонено",economic.exceptionOrNull()?.message)
        assertTrue(nutrition.isFailure)
    }
}
