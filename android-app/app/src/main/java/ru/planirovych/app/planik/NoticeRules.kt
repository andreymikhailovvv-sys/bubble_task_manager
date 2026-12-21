package ru.planirovych.app.planik

import android.app.Notification
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*

@Serializable
internal enum class ConversationKind(val label:String){
    DIRECT("Личные сообщения"),GROUP("Групповые чаты"),CHANNEL("Каналы"),UNKNOWN("Тип не определён")
}

@Serializable
internal data class Conversation(val title:String,val id:String="",val kind:ConversationKind=ConversationKind.UNKNOWN){
    fun matches(other:Conversation):Boolean {
        if(id.isNotBlank() && other.id.isNotBlank())return id==other.id
        return title.isNotBlank() && title.equals(other.title,true)
    }
}

@Serializable
internal data class ChatRule(
    val only:Boolean=false,
    val kinds:Set<ConversationKind> = ConversationKind.entries.toSet(),
    val selected:List<Conversation> = emptyList()
){
    fun accepts(chat:Conversation):Boolean {
        if(chat.kind !in kinds)return false
        if(only)return selected.any{it.matches(chat)}
        if(selected.isNotEmpty() && chat.title.isBlank() && chat.id.isBlank())return false
        return selected.none{it.matches(chat)}
    }
}

internal fun Notification.conversation():Conversation {
    val group=extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString()?.trim().orEmpty()
    val title=group.ifBlank{extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()}
    val messaging=extras.containsKey(Notification.EXTRA_MESSAGES)
    val kind=when {
        extras.getBoolean("android.isGroupConversation") || group.isNotBlank()->ConversationKind.GROUP
        messaging && extras.containsKey("android.isGroupConversation")->ConversationKind.DIRECT
        else->ConversationKind.UNKNOWN
    }
    return Conversation(title.take(160),shortcutId.orEmpty().take(200),kind)
}

// Some messengers publish a separate notification channel for broadcasts.
// A generic Android channel alone tells us nothing about the conversation type.
internal fun Conversation.withChannel(label:String?):Conversation {
    if(label?.lowercase()?.trim() in setOf("каналы","channels","broadcast channels","channel posts","публикации каналов"))
        return copy(kind=ConversationKind.CHANNEL)
    return this
}

internal class ArchiveWindow {
    private var settings:NoticeOptions?=null
    private var key=""
    private var rows:List<JsonObject> = emptyList()
    fun page(options:NoticeOptions,query:String,offset:Int,load:()->List<JsonObject>):JsonObject {
        if(offset==0){
            rows=load()
            key=query
            settings=options
        }
        check(settings==options && query==key && offset in 0..rows.size){"Повторите поиск после изменения настроек."}
        var bytes=0
        val items=buildJsonArray {
            for(i in offset until rows.size){
                val row=rows[i]
                val item=buildJsonObject {
                    put("app",row.field("app"))
                    put("time",java.time.Instant.ofEpochMilli(row.getValue("time").jsonPrimitive.long)
                        .atZone(java.time.ZoneId.systemDefault()).toOffsetDateTime().toString())
                    put("text",row.field("text"))
                }
                bytes+=item.toString().length+1
                if(bytes>20000)break
                add(item)
            }
        }
        return buildJsonObject {
            put("items",items);put("found",rows.size);put("offset",offset)
            put("loaded",offset+items.size)
        }
    }
}
