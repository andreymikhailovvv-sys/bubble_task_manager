package ru.planirovych.app.planik

// No keyword-based decision about the transaction itself. GPT still distinguishes
// a settled payment from an offer, a limit, an OTP or the available balance.
private val rubles=Regex("""₽|(?:^|[^\p{L}])(?:руб(?:ль|ля|лей)?|rub|р\.)(?!\p{L})""",RegexOption.IGNORE_CASE)
internal fun hasRubles(text:String)=rubles.containsMatchIn(text)

internal data class NoticeOptions(val owner:String="",val finance:Boolean=false,val tasks:Boolean=false,
    val taskApps:Set<String> = emptySet(),val financeApps:Set<String> = emptySet(),val guidance:String="",
    val rules:Map<String,ChatRule> = emptyMap(),val accounts:Map<String,String> = emptyMap(),
    val financeGuidance:String="",val autoApplyTasks:Boolean=false,val autoApplyFinance:Boolean=false){
    fun instructions(money:Boolean)=if(money)financeGuidance else guidance
    val apps get()=(if(tasks)taskApps else emptySet())+(if(finance)financeApps else emptySet())
    val active get()=owner.isNotBlank() && apps.isNotEmpty()
    fun forFinance(pkg:String,text:String)=finance && pkg in financeApps && hasRubles(text)
    fun forTasks(pkg:String)=tasks && pkg in taskApps
}
