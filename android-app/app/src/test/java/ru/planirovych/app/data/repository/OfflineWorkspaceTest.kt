package ru.planirovych.app.data.repository

import kotlinx.serialization.encodeToString
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import ru.planirovych.app.data.model.*

class OfflineWorkspaceTest {
    @Test fun outboxAndUserSnapshotSurviveSerializationTogether() {
        val task=Task("local-a","Задача",description="<p>Контекст</p>")
        val note=StandaloneNote("note","Заметка","<div>Текст</div>")
        val op=OfflineChange("task-create",task.id,taskJson(task),sent=true)
        val snapshot=OfflineSnapshot(CurrentUser("owner"),tasks=listOf(task),notes=listOf(note),
            pending=listOf(op),aliases=mapOf("local-parent" to "server-parent"),needsRefresh=true)
        val decoded=offlineJson.decodeFromString<OfflineSnapshot>(offlineJson.encodeToString(snapshot))
        assertEquals(snapshot,decoded)
        assertTrue(decoded.pending.single().sent)
        assertEquals("<div>Текст</div>",decoded.notes!!.single().content)
    }
    @Test fun nullClearsAFieldWithoutRemovingUnchangedDescription() {
        val task=Task("id","До",description="<div>Текст</div>",dueDate="2026-12-24T10:00:00Z")
        val merged=mergeOfflineFields(taskJson(task),buildJsonObject{put("title","После");put("dueDate",JsonNull)})
        val updated=offlineJson.decodeFromJsonElement(Task.serializer(),merged)
        assertEquals("После",updated.title)
        assertEquals(task.description,updated.description)
        assertNull(updated.dueDate)
    }
    @Test fun remoteConflictsOnlyOnFieldsBeingChanged() {
        val before=taskJson(Task("id","До",description="Исходный текст"))
        val patch=buildJsonObject{put("title","После")}
        assertFalse(changedRemotely(before,mergeOfflineFields(before,buildJsonObject{put("description","Другой текст")}),patch))
        assertTrue(changedRemotely(before,mergeOfflineFields(before,buildJsonObject{put("title","Другая правка")}),patch))
        assertFalse(changedRemotely(before,mergeOfflineFields(before,patch),patch))
    }
    @Test fun provisionalParentIdsAreRewrittenWithoutChangingUserText() {
        val patch=buildJsonObject{put("parentTaskId","local-a");put("description","local-a");put("sphereId",JsonNull)}
        val result=rewriteOfflineIds(patch,mapOf("local-a" to "server-a"))
        assertEquals("server-a",result["parentTaskId"]!!.jsonPrimitive.content)
        assertEquals("local-a",result["description"]!!.jsonPrimitive.content)
        assertEquals(JsonNull,result["sphereId"])
    }
}
