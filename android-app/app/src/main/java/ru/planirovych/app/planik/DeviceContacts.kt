package ru.planirovych.app.planik

import android.content.Context
import android.provider.ContactsContract.CommonDataKinds.Phone
import kotlinx.serialization.json.*
import java.util.UUID

internal data class ContactNumber(val name:String,val number:String)

// One instance per AI request. The model sees only a random reference and a masked number.
internal class DeviceContacts {
    private val matches=mutableMapOf<String,ContactNumber>()

    fun lookup(c:Context,query:String):JsonObject {
        check(granted(c)){"Разрешите доступ к контактам в разделе «Системный ассистент → Управление телефоном»."}
        val words=query.trim().lowercase().replace('ё','е').split(' ').filter{it.isNotBlank()}
        require(words.isNotEmpty() && query.length<=100 && words.all{word->word.any{it.isLetterOrDigit()}})
        val found=linkedSetOf<ContactNumber>()
        val columns=arrayOf(Phone.DISPLAY_NAME,Phone.NUMBER)
        checkNotNull(c.contentResolver.query(Phone.CONTENT_URI,columns,null,null,Phone.DISPLAY_NAME+" ASC")).use { rows->
            while(rows.moveToNext() && found.size<9){
                val name=rows.getString(0)?.trim()?.take(100)?:continue
                val normalized=name.lowercase().replace('ё','е')
                if(!words.all{it in normalized})continue
                val number=rows.getString(1)?.filterNot{it in " ()-\u00a0"}?:continue
                if(number.matches(Regex("""\+?[0-9]{3,15}""")))found.add(ContactNumber(name,number))
            }
        }
        return choices(found.toList())
    }

    internal fun choices(found:List<ContactNumber>)=buildJsonObject {
        put("matches",buildJsonArray {
            found.distinct().take(8).forEach { contact->
                val ref="contact-"+UUID.randomUUID()
                matches[ref]=contact
                add(buildJsonObject {
                    put("name",contact.name);put("ref",ref)
                    put("ending",contact.number.takeLast(3))
                })
            }
        })
        put("clarify",found.distinct().size>1)
        put("more",found.size>8)
    }

    fun resolve(args:JsonObject):JsonObject {
        val ref=args.field("target")
        if(!ref.startsWith("contact-"))return args
        check(args.field("kind") in setOf("dial","sms")){"Контакт доступен только для звонков и SMS."}
        val contact=checkNotNull(matches[ref]){"Найдите контакт ещё раз."}
        return JsonObject(args+mapOf("target" to JsonPrimitive(contact.number),"recipient" to JsonPrimitive(contact.name)))
    }

    companion object {
        fun granted(c:Context)=c.checkSelfPermission(android.Manifest.permission.READ_CONTACTS)==
            android.content.pm.PackageManager.PERMISSION_GRANTED
    }
}
