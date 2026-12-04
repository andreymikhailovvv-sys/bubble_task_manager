package ru.planirovych.app.feature.home

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.text.ClickableText
import androidx.compose.animation.core.animateFloat
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.ui.unit.TextUnit
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.sp

/**
 * Inline Markdown used by the shared task AI messages. Render links inside
 * the message itself, not only separately in the sources list.
 * A small standalone parser avoids adding a WebView or Markdown dependency.
 */
private val aiInlineTokens = Regex(
    """(?s)\*\*(.+?)\*\*|__(.+?)__|\[([^\]\r\n]+)\]\((https?://[^\s)]+)\)|<a\s+href\s*=\s*["'](https?://[^"']+)["'][^>]*>(.*?)</a>|\x60([^\x60]+)\x60|https?://[^\s<>()]+""",
    RegexOption.IGNORE_CASE
)

private fun annotatedAiText(text: String, linkColor: Color): AnnotatedString =
    buildAnnotatedString {
        val normalized = text.replace(
            Regex("""(?m)^#{1,5}\s+([^\r\n]+)$"""),
            "**$1**"
        )
        var index = 0
        for (token in aiInlineTokens.findAll(normalized)) {
            append(normalized.substring(index, token.range.first))
            val bold = token.groups[1]?.value ?: token.groups[2]?.value
            val markdownLabel = token.groups[3]?.value
            val markdownUrl = token.groups[4]?.value
            val htmlUrl = token.groups[5]?.value
            val htmlLabel = token.groups[6]?.value
            val code = token.groups[7]?.value
            when {
                bold != null -> {
                    val from = length
                    append(bold)
                    addStyle(SpanStyle(fontWeight = FontWeight.Bold), from, length)
                }
                markdownLabel != null && markdownUrl != null -> {
                    val from = length
                    append(markdownLabel)
                    addStyle(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline),
                        from, length)
                    addStringAnnotation("URL", markdownUrl, from, length)
                }
                htmlLabel != null && htmlUrl != null -> {
                    val from = length
                    append(htmlLabel.replace(Regex("<[^>]*>"), ""))
                    addStyle(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline),
                        from, length)
                    addStringAnnotation("URL", htmlUrl, from, length)
                }
                code != null -> {
                    val from = length
                    append(code)
                    addStyle(SpanStyle(fontWeight = FontWeight.Medium,
                        background = linkColor.copy(alpha = .12f)), from, length)
                }
                else -> {
                    val url = token.value.trimEnd('.', ',', ';', ':', '!', '?')
                    val from = length
                    append(url)
                    addStyle(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline),
                        from, length)
                    addStringAnnotation("URL", url, from, length)
                    append(token.value.substring(url.length))
                }
            }
            index = token.range.last + 1
        }
        append(normalized.substring(index))
    }

// Both formats are emitted by the server and handled by the Mini App.
private val aiTaskReferencePattern=Regex(
    """\[\[task_ref=([^\]]+)\]\]|\[\[task_ref:([^|\]]+)\|([^\]]+)\]\]"""
)
private data class AiTaskReference(val id:String,val fallbackLabel:String)
private fun aiTaskRefs(text:String):List<AiTaskReference> =
    aiTaskReferencePattern.findAll(text).mapNotNull{match->
        val id=(match.groups[1]?.value?:match.groups[2]?.value).orEmpty().trim()
        if(id.isEmpty())null else AiTaskReference(id,match.groups[3]?.value?.trim()
            ?.takeIf{it.isNotEmpty()}?:"Открыть задачу")
    }.toList()

private sealed interface AiTextBlock {
    data class Prose(val content:String):AiTextBlock
    data class Visualization(val markup:String):AiTextBlock
    data object VisualizationPending:AiTextBlock
    data class Table(val headers:List<String>,val rows:List<List<String>>):AiTextBlock
}

/** Markdown pipe tables: require a real separator row, not simply a pipe in
 * a sentence. This is shared by both task AI and general AI chat messages.
 */
private fun parseAiTextBlocks(content:String,streaming:Boolean):List<AiTextBlock>{
    val lines=content.replace("\r\n","\n").lines()
    val blocks=mutableListOf<AiTextBlock>()
    val prose=mutableListOf<String>()
    fun flush(){
        if(prose.isNotEmpty()){
            blocks.add(AiTextBlock.Prose(prose.joinToString("\n")))
            prose.clear()
        }
    }
    fun cells(line:String):List<String>{
        var result=line.trim()
        if(result.startsWith("|"))result=result.drop(1)
        if(result.endsWith("|")&&!result.endsWith("\\|"))result=result.dropLast(1)
        return result.split(Regex("""(?<!\\)\|"""))
            .map{it.trim().replace("\\|","|")}
    }
    fun isSeparator(values:List<String>):Boolean=
        values.size>=2 && values.all{
            it.matches(Regex(""":[-]{3,}:?|[-]{3,}:?""")) ||
                it.matches(Regex("""^:?-{3,}:?$"""))
        }
    var line=0
    var inFence=false
    while(line<lines.size){
        val current=lines[line]
        val header=current.trim()
        if(!inFence && streaming && line==lines.lastIndex && header.startsWith("```") && "html-viz".startsWith(header.drop(3).lowercase())){
            flush();blocks.add(AiTextBlock.VisualizationPending);break
        }
        if(!inFence && current.trim().equals("```html-viz",ignoreCase=true)){
            var end=line+1
            while(end<lines.size && lines[end].trim()!="```")end++
            if(end<lines.size){
                flush()
                blocks.add(AiTextBlock.Visualization(lines.subList(line+1,end).joinToString("\n")))
                line=end+1
                continue
            }
            flush()
            if(streaming)blocks.add(AiTextBlock.VisualizationPending)
            else blocks.add(AiTextBlock.Prose("Визуализация не завершена."))
            break
        }
        if(current.trimStart().startsWith("```")){
            inFence=!inFence
            prose.add(current);line++;continue
        }
        if(!inFence && line+1<lines.size){
            val headers=cells(current)
            val separator=cells(lines[line+1])
            if(headers.size>=2 && headers.size==separator.size &&
                (current.contains("|")) && isSeparator(separator)){
                flush()
                val rows=mutableListOf<List<String>>()
                line+=2
                while(line<lines.size && lines[line].contains("|") &&
                    lines[line].isNotBlank()){
                    val row=cells(lines[line])
                    if(row.size!=headers.size)break
                    rows.add(row)
                    line++
                }
                blocks.add(AiTextBlock.Table(headers,rows))
                continue
            }
        }
        prose.add(current);line++
    }
    flush()
    return blocks
}

@Composable
internal fun NativeAiFormattedMessage(text:String,textColor:Color,linkColor:Color,
    fontSize:TextUnit=13.sp,
    taskTitles:Map<String,String> = emptyMap(),
    completedTaskIds:Set<String> = emptySet(),
    onOpenTaskReference:((String)->Unit)?=null,streaming:Boolean=false){
    val blocks=remember(text,streaming){parseAiTextBlocks(text,streaming)}
    Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
        blocks.forEach{block->
            when(block){
                is AiTextBlock.Visualization->NativeAiVisualization(block.markup,textColor.red>.5f)
                AiTextBlock.VisualizationPending->NativeAiVisualizationLoading(linkColor)
                is AiTextBlock.Prose->NativeAiProseWithTaskRefs(block.content,textColor,linkColor,
                    fontSize,taskTitles,completedTaskIds,onOpenTaskReference)
                is AiTextBlock.Table->NativeAiTable(block,textColor,linkColor,
                    taskTitles,completedTaskIds,onOpenTaskReference)
            }
        }
    }
}

@Composable
private fun NativeAiProseWithTaskRefs(text:String,textColor:Color,linkColor:Color,
    fontSize:TextUnit,taskTitles:Map<String,String>,completedTaskIds:Set<String>,
    onOpenTaskReference:((String)->Unit)?){
    if(onOpenTaskReference==null || !aiTaskReferencePattern.containsMatchIn(text)){
        NativeAiInlineText(text,textColor,linkColor,fontSize)
        return
    }
    val lines=remember(text){text.split("\n")}
    Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
        lines.forEach{line->
            val refs=aiTaskRefs(line)
            val prose=aiTaskReferencePattern.replace(line,"").trimEnd()
            if(prose.isNotEmpty())NativeAiInlineText(prose,textColor,linkColor,fontSize)
            else if(refs.isEmpty())Spacer(Modifier.height(fontSize.value.dp))
            if(refs.isNotEmpty()){
                // Do not use a horizontal scrolling Row: long task titles used
                // to render outside the AI message bubble.
                Column(Modifier.fillMaxWidth().padding(vertical=3.dp),
                    verticalArrangement=Arrangement.spacedBy(6.dp)){
                    refs.forEach{ref->
                        val title=taskTitles[ref.id]
                        val completed=ref.id in completedTaskIds
                        val light=textColor.red<.5f
                        val chipBg=if(light)Color.White else Color(0xFF1B4255)
                        val chipInk=if(light)Color(0xFF172238) else Color(0xFFE0F7FF)
                        val frame=RoundedCornerShape(18.dp)
                        // Wrap to the title length, but never exceed the message.
                        Row(Modifier.widthIn(max=310.dp)
                            .alpha(if(completed).62f else 1f)
                            .clip(frame).background(chipBg)
                            .border(1.dp,if(light)Color(0xFFDCE5EE)
                                else Color(0xFF35778C),frame)
                            .clickable(enabled=title!=null){onOpenTaskReference(ref.id)}
                            .padding(horizontal=9.dp,vertical=5.dp),
                            verticalAlignment=Alignment.CenterVertically,
                            horizontalArrangement=Arrangement.spacedBy(5.dp)){
                            Text("↗",fontSize=12.sp,color=chipInk,
                                fontWeight=FontWeight.Bold)
                            Text(title?:"Задача не найдена",
                                fontSize=10.sp,fontWeight=FontWeight.SemiBold,
                                color=chipInk,maxLines=1,
                                textDecoration=if(completed)TextDecoration.LineThrough else TextDecoration.None,
                                overflow=TextOverflow.Ellipsis,softWrap=false)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NativeAiInlineText(text:String,textColor:Color,linkColor:Color,
    fontSize:TextUnit=13.sp){
    val context=LocalContext.current
    val formatted=remember(text,linkColor){annotatedAiText(text,linkColor)}
    ClickableText(
        text=formatted,
        style=TextStyle(color=textColor,fontSize=fontSize,
            lineHeight=if(fontSize.value>=14f)22.sp else 20.sp),
        onClick={offset->
            val url=formatted.getStringAnnotations("URL",offset,offset)
                .firstOrNull()?.item?:return@ClickableText
            val uri=Uri.parse(url)
            if(uri.scheme=="http"||uri.scheme=="https")
                runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,uri))}
        }
    )
}

/** Intentionally sober and compact, unlike the decorative MiniApp tables.
 * The outer horizontal scroll supports wide model-produced tables without
 * truncating their columns or taking over the whole message scroll.
 */
@Composable
private fun NativeAiTable(table:AiTextBlock.Table,textColor:Color,linkColor:Color,
    taskTitles:Map<String,String>,completedTaskIds:Set<String>,
    onOpenTaskReference:((String)->Unit)?){
    val frame=RoundedCornerShape(8.dp)
    val border=textColor.copy(alpha=.18f)
    val headerBg=textColor.copy(alpha=.075f)
    val count=table.headers.size
    Box(Modifier.fillMaxWidth().clip(frame)
        .border(1.dp,border,frame)
        .horizontalScroll(rememberScrollState())){
        Column{
            Row(Modifier.background(headerBg)){
                table.headers.forEachIndexed{index,value->
                    Box(Modifier.width(142.dp).heightIn(min=39.dp)
                        .then(if(index>0)Modifier.border(
                            width=.5.dp,color=border.copy(alpha=.5f))
                            else Modifier)
                        .padding(horizontal=9.dp,vertical=8.dp),
                        contentAlignment=Alignment.CenterStart){
                        if(onOpenTaskReference!=null &&
                            aiTaskReferencePattern.containsMatchIn(value)){
                            NativeAiProseWithTaskRefs(value,textColor,linkColor,11.sp,
                                taskTitles,completedTaskIds,onOpenTaskReference)
                        }else{
                            androidx.compose.material3.Text(
                                value,color=textColor,fontSize=11.sp,
                                fontWeight=FontWeight.SemiBold,lineHeight=15.sp)
                        }
                    }
                }
            }
            HorizontalDivider(color=border,thickness=1.dp)
            table.rows.forEachIndexed{rowIndex,row->
                Row(Modifier.background(if(rowIndex%2==0)
                    Color.Transparent else textColor.copy(alpha=.024f))){
                    repeat(count){col->
                        Box(Modifier.width(142.dp).heightIn(min=38.dp)
                            .padding(horizontal=9.dp,vertical=7.dp),
                            contentAlignment=Alignment.CenterStart){
                            NativeAiProseWithTaskRefs(row.getOrElse(col){""},
                                textColor,linkColor,12.sp,taskTitles,completedTaskIds,onOpenTaskReference)
                        }
                    }
                }
                if(rowIndex<table.rows.lastIndex)
                    HorizontalDivider(color=border.copy(alpha=.65f),
                        thickness=.6.dp)
            }
        }
    }
}

private val visualTags="div span p h1 h2 h3 h4 strong b em i small ul ol li table thead tbody tr th td caption br hr section article figure figcaption pre code svg g path rect circle ellipse line polyline polygon text tspan title desc defs lineargradient radialgradient stop".split(" ").toSet()
private val visualAttrs="style class role aria-label width height viewbox preserveaspectratio x y x1 y1 x2 y2 cx cy r rx ry d points fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity fill-opacity stroke-opacity transform text-anchor dominant-baseline font-size font-weight offset stop-color stop-opacity colspan rowspan id".split(" ").toSet()
private val visualTagPattern=Regex("""</?([A-Za-z][A-Za-z0-9-]*)(?:\s+[A-Za-z][A-Za-z0-9-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*/?>""")
private val visualAttrPattern=Regex("""([A-Za-z][A-Za-z0-9-]*)\s*=\s*(?:"[^"<]*"|'[^'<]*')""")
internal fun safeAiVisualizationMarkup(markup:String):Boolean {
    if(markup.isBlank()||markup.length>24000)return false
    var cursor=0
    var count=0
    for(match in visualTagPattern.findAll(markup)){
        if(markup.substring(cursor,match.range.first).contains('<')||++count>1500)return false
        if(match.groupValues[1].lowercase() !in visualTags)return false
        if(visualAttrPattern.findAll(match.value).any{it.groupValues[1].lowercase() !in visualAttrs||it.value.length>3000})return false
        cursor=match.range.last+1
    }
    return count>0&&!markup.substring(cursor).contains('<')
}

/** Display-only HTML: no scripts, file access, network or navigation. */
@Composable
internal fun NativeAiVisualization(markup:String,dark:Boolean){
    if(!safeAiVisualizationMarkup(markup)){Text("Визуализация недоступна");return}
    val context=LocalContext.current
    val view=remember(context){
        android.webkit.WebView(context).apply{
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
            settings.javaScriptEnabled=false
            settings.domStorageEnabled=false
            settings.allowFileAccess=false
            settings.allowContentAccess=false
            settings.blockNetworkLoads=true
            settings.setSupportMultipleWindows(false)
            webViewClient=object:android.webkit.WebViewClient(){
                override fun shouldOverrideUrlLoading(view:android.webkit.WebView?,request:android.webkit.WebResourceRequest?)=true
                override fun shouldInterceptRequest(view:android.webkit.WebView?,request:android.webkit.WebResourceRequest?):android.webkit.WebResourceResponse =
                    android.webkit.WebResourceResponse("text/plain","UTF-8",java.io.ByteArrayInputStream(byteArrayOf()))
            }
        }
    }
    androidx.compose.runtime.DisposableEffect(view){onDispose{view.stopLoading();view.destroy()}}
    androidx.compose.ui.viewinterop.AndroidView(factory={view},modifier=Modifier.fillMaxWidth().height(400.dp),update={web->
        val visualKey=dark.toString()+":"+markup
        if(web.tag!=visualKey){
            web.tag=visualKey
            val scheme=if(dark)"dark" else "light"
            val palette=if(dark)"--viz-bg:#211f29;--viz-surface:#2e2c39;--viz-text:#f2effa;--viz-muted:#b8b4c8;--viz-border:#494557;--viz-accent:#c4b5fd;--viz-positive:#6ee7b7;--viz-negative:#fda4af;" else "--viz-bg:#ffffff;--viz-surface:#f5f4f8;--viz-text:#242331;--viz-muted:#646477;--viz-border:#dedde6;--viz-accent:#6650a4;--viz-positive:#087b54;--viz-negative:#b83a48;"
            val doc="""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>html{color-scheme:$scheme;$palette}body{margin:0;padding:16px;font:16px/1.5 system-ui,sans-serif;color:var(--viz-text);background:var(--viz-bg);overflow-wrap:anywhere}*{box-sizing:border-box}svg{display:block;max-width:100%;height:auto}svg text:not([fill]):not([style*='fill']){fill:currentColor}table{border-collapse:collapse;max-width:100%}td,th{padding:8px;border:1px solid var(--viz-border)}h1,h2,h3{line-height:1.25;margin:0 0 12px}p{margin:0 0 10px}</style></head><body>"""+markup+"</body></html>"
            web.loadDataWithBaseURL(null,doc,"text/html","UTF-8",null)
        }
    })
}

@Composable
private fun NativeAiVisualizationLoading(accent:Color){
    val transition=androidx.compose.animation.core.rememberInfiniteTransition(label="Visualization loading")
    val pulse=transition.animateFloat(initialValue=.3f,targetValue=.8f,
        animationSpec=androidx.compose.animation.core.infiniteRepeatable(
            animation=androidx.compose.animation.core.tween(850),
            repeatMode=androidx.compose.animation.core.RepeatMode.Reverse),label="Visualization pulse")
    Box(Modifier.fillMaxWidth().height(176.dp).clip(RoundedCornerShape(14.dp))
        .background(accent.copy(alpha=.07f)).border(1.dp,accent.copy(alpha=.18f),RoundedCornerShape(14.dp))
        .padding(20.dp),contentAlignment=Alignment.Center){
        Row(Modifier.fillMaxWidth().height(110.dp),horizontalArrangement=Arrangement.spacedBy(10.dp),verticalAlignment=Alignment.Bottom){
            listOf(.38f,.65f,.52f,.9f,.72f).forEach{h->
                Box(Modifier.weight(1f).fillMaxHeight(h).clip(RoundedCornerShape(5.dp)).background(accent.copy(alpha=pulse.value*.45f)))
            }
        }
    }
}
