package ru.planirovych.app.planik

import ru.planirovych.app.diagnostics.Diagnostics
import ru.planirovych.app.diagnostics.Stage

import android.Manifest
import android.animation.ValueAnimator
import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.content.res.ColorStateList
import android.graphics.drawable.RippleDrawable
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.widget.EditText
import android.view.animation.PathInterpolator
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import io.noties.markwon.Markwon
import io.noties.markwon.ext.tables.TablePlugin
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import ru.planirovych.app.feature.home.nativeAiProgressLabel
import ru.planirovych.app.feature.home.planikActionSvg
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import androidx.core.view.doOnPreDraw
import android.graphics.drawable.GradientDrawable
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.animation.DecelerateInterpolator
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.caverock.androidsvg.SVG
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONTokener
import ru.planirovych.app.BuildConfig
import ru.planirovych.app.PlanirovychApplication
import ru.planirovych.app.core.network.PersistentCookieJar
import ru.planirovych.app.data.model.QUICK_AI_THREAD_ID
import ru.planirovych.app.feature.home.playVoiceInputStarted
import java.io.File
import java.util.UUID
import kotlin.math.sin

/** System-owned bottom panel. It never opens the planner unless the user taps
 * the explicit chat link. Only the active session has microphone access. */
internal class PlanikAssistantPanel(
    private val context:Context,
    private val onClose:()->Unit,
    private val onOpenChat:(String)->Unit
) {
    private fun dp(v:Int)=(v*context.resources.displayMetrics.density).toInt()
    private val repository get()=(context.applicationContext as PlanirovychApplication).repository
    private val handler=Handler(Looper.getMainLooper())
    private var scope:CoroutineScope?=null
    private var request:PlanikSystemAssistant.Invocation?=null
    private var recorder:MediaRecorder?=null
    private var file:File?=null
    private var startedAt=0L
    private var browser:WebView?=null
    private var active=false
    private var generation=0
    private var micOwned=false
    private var work:Job?=null
    private var transcript:TextView?=null
    private var status:TextView?=null
    private var waveform:VoiceWave?=null
    private var expanded=false
    private var fittedHeight:Int?=null
    private var manualSize=false
    private var draggingSheet=false
    private var responseContent:LinearLayout?=null
    private var responseFooter:View?=null
    private var entering=false
    private var closing=false
    private var bottomInset=dp(24)
    private var topInset=dp(16)
    private var systemBottom=dp(24)
    private var keyboardBottom=0
    private val visibleFrame=android.graphics.Rect()
    private val rootPosition=IntArray(2)
    private var heightAnimation:ValueAnimator?=null
    private var mascotJob:Job?=null
    private var mascotMode="idle"
    private var mascotFloat:ObjectAnimator?=null
    private var thinking=false
    private val markdown by lazy { Markwon.builder(context).usePlugin(TablePlugin.create(context)).build() }
    private val body=LinearLayout(context).apply {
        orientation=LinearLayout.VERTICAL
        gravity=Gravity.CENTER_HORIZONTAL
    }
    // Intercept a vertical sheet drag only after touch slop. The original
    // child receives CANCEL, so buttons/links cannot fire on a swipe.
    private val panel:LinearLayout=object:LinearLayout(context) {
        private val edge=Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style=Paint.Style.STROKE
            strokeWidth=resources.displayMetrics.density*3.4f
        }
        private val haze=Paint(Paint.ANTI_ALIAS_FLAG)
        private val glow=Paint(Paint.ANTI_ALIAS_FLAG).apply {style=Paint.Style.STROKE}
        private val rotation=android.graphics.Matrix()
        override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int){
            super.onSizeChanged(w,h,oldw,oldh)
            edge.shader=android.graphics.SweepGradient(w/2f,h/2f,
                intArrayOf(0x00a99bff,0xffad94ff.toInt(),0xffadfffa.toInt(),0x008ee8e6,0x00a99bff),
                floatArrayOf(0f,.14f,.25f,.47f,1f))
            glow.shader=edge.shader
            haze.shader=android.graphics.LinearGradient(0f,0f,w.coerceAtLeast(1).toFloat(),0f,
                intArrayOf(0x00424f94,0x423eade7,0x555ce5dd,0x438672ff,0x00424f94),
                floatArrayOf(0f,.3f,.5f,.7f,1f),android.graphics.Shader.TileMode.CLAMP)
        }
        override fun dispatchDraw(canvas:Canvas){
            if(!thinking || !isShown){
                super.dispatchDraw(canvas)
                return
            }
            val phase=(SystemClock.uptimeMillis()%4000L)/4000f
            rotation.setTranslate(width*(phase*2f-1f),0f)
            haze.shader?.setLocalMatrix(rotation)
            canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),haze)
            rotation.setRotate(25f+phase*360f,width/2f,height/2f)
            edge.shader?.setLocalMatrix(rotation)
            val curve=dp(28).toFloat()
            for(i in 1..4){
                glow.strokeWidth=dp(10*i).toFloat()
                glow.alpha=60/i
                canvas.drawRoundRect(0f,0f,width.toFloat(),height.toFloat(),curve,curve,glow)
            }
            super.dispatchDraw(canvas)
            val pad=edge.strokeWidth/2
            val radius=dp(28).toFloat()-pad
            canvas.drawRoundRect(pad,pad,width-pad,height-pad,radius,radius,edge)
            postInvalidateOnAnimation()
        }
        private val slop=ViewConfiguration.get(context).scaledTouchSlop
        private var startX=0f
        private var startY=0f
        private var startHeight=0
        private var eligible=false
        private var scrollTarget:View?=null

        private fun touchedScrollable(view:View,x:Float,y:Float):View? {
            if(!view.isShown)return null
            val at=IntArray(2)
            view.getLocationOnScreen(at)
            if(x<at[0] || y<at[1] || x>=at[0]+view.width || y>=at[1]+view.height)return null
            if(view is EditText)return view
            if(view is ViewGroup)for(index in view.childCount-1 downTo 0) {
                touchedScrollable(view.getChildAt(index),x,y)?.let{return it}
            }
            return if(view is ScrollView || view is WebView ||
                view.canScrollVertically(-1) || view.canScrollVertically(1))view else null
        }

        override fun dispatchTouchEvent(event:MotionEvent):Boolean {
            when(event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    draggingSheet=false
                    eligible=active && !closing && !entering
                    startX=event.rawX;startY=event.rawY
                    startHeight=height
                    scrollTarget=touchedScrollable(this,event.rawX,event.rawY)
                    // Leave cursor positioning, selection and editing to the field.
                    if(scrollTarget is EditText)eligible=false
                }
                MotionEvent.ACTION_POINTER_DOWN -> {
                    eligible=false
                    if(draggingSheet) {
                        draggingSheet=false
                        animateHeightTo(restingHeight())
                        return true
                    }
                }
                MotionEvent.ACTION_MOVE -> {
                    if(draggingSheet) {
                        val delta=startY-event.rawY
                        setPanelHeight((startHeight+delta).toInt().coerceIn(
                            dp(90).coerceAtMost(targetHeight(false)),targetHeight(true)))
                        return true
                    }
                    if(eligible) {
                        val dy=event.rawY-startY
                        val dx=event.rawX-startX
                        if(kotlin.math.abs(dx)>slop && kotlin.math.abs(dx)>kotlin.math.abs(dy))eligible=false
                        else if(kotlin.math.abs(dy)>slop && kotlin.math.abs(dy)>kotlin.math.abs(dx)*1.15f) {
                            val direction=if(dy>0)-1 else 1
                            val canScroll=scrollTarget?.canScrollVertically(direction)==true
                            // At the top, pulling down drags the whole sheet.
                            // On upward swipes give expansion priority until max height.
                            val childFirst=canScroll && (dy>0 || height>=targetHeight(true)-dp(4))
                            if(childFirst) {
                                startY=event.rawY;startX=event.rawX
                            } else if(dy>0 || height<targetHeight(true)-dp(4)) {
                                heightAnimation?.cancel()
                                startHeight=height
                                val cancel=MotionEvent.obtain(event)
                                cancel.action=MotionEvent.ACTION_CANCEL
                                super.dispatchTouchEvent(cancel)
                                cancel.recycle()
                                draggingSheet=true
                                setPanelHeight((startHeight-dy).toInt().coerceIn(
                                    dp(90).coerceAtMost(targetHeight(false)),targetHeight(true)))
                                return true
                            }
                        }
                    }
                }
                MotionEvent.ACTION_UP -> if(draggingSheet) {
                    draggingSheet=false
                    val delta=startY-event.rawY
                    when {
                        delta < -dp(100) -> dismissAnimated()
                        delta < -dp(48) && startHeight<=targetHeight(false)+dp(20) -> dismissAnimated()
                        delta < -dp(48) -> settle(false)
                        delta > dp(30) -> settle(true)
                        else -> animateHeightTo(restingHeight())
                    }
                    return true
                }
                MotionEvent.ACTION_CANCEL -> if(draggingSheet) {
                    draggingSheet=false
                    animateHeightTo(restingHeight())
                    return true
                }
            }
            return super.dispatchTouchEvent(event)
        }
    }.apply {
        orientation=LinearLayout.VERTICAL
        background=GradientDrawable(GradientDrawable.Orientation.TL_BR,
            intArrayOf(0xff25294a.toInt(),0xff14192e.toInt(),0xff111829.toInt())).apply {
            cornerRadius=dp(28).toFloat()
            setStroke(dp(1),0xff514d80.toInt())
        }
        clipToOutline=true
        elevation=dp(18).toFloat()
        setPadding(dp(16),dp(6),dp(16),dp(16))
        isClickable=true
    }
    private val launchGlow=LaunchGlow(context).apply {alpha=0f;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO}
    val root=FrameLayout(context).apply {
        setBackgroundColor(Color.TRANSPARENT)
        isClickable=true
        setOnClickListener { dismissAnimated() }
        addView(launchGlow,FrameLayout.LayoutParams(-1,-1))
        addView(panel,FrameLayout.LayoutParams(-1,dp(370),Gravity.BOTTOM).apply {
            setMargins(dp(12),0,dp(12),dp(36))
        })
        panel.visibility=View.INVISIBLE
        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
            val safe=insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.mandatorySystemGestures())
            topInset=maxOf(dp(16),safe.top+dp(8))
            systemBottom=maxOf(dp(16),safe.bottom)+dp(12)
            keyboardBottom=insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            updateKeyboardBounds()
            insets
        }
        addOnLayoutChangeListener { _,l,t,r,b,ol,ot,orr,ob ->
            if(active && (r-l!=orr-ol || b-t!=ob-ot))updateKeyboardBounds()
        }
        // Some voice-session windows resize their content instead of
        // dispatching IME insets. Recheck only during actual layout passes.
        viewTreeObserver.addOnGlobalLayoutListener { if(active)updateKeyboardBounds() }
    }

    private fun updateKeyboardBounds(){
        if(!active || closing || !root.isAttachedToWindow)return
        root.getWindowVisibleDisplayFrame(visibleFrame)
        root.getLocationOnScreen(rootPosition)
        val covered=if(visibleFrame.isEmpty)0 else
            (rootPosition[1]+root.height-visibleFrame.bottom).coerceIn(0,root.height)
        val ime=if(android.os.Build.VERSION.SDK_INT>=30)maxOf(keyboardBottom,covered) else covered
        val next=maxOf(systemBottom,ime+dp(10))
        if(next!=bottomInset){
            heightAnimation?.cancel()
            bottomInset=next
        }
        applyGeometry()
    }

    private fun screenHeight():Int = (root.height.takeIf{it>0}
        ?:context.resources.displayMetrics.heightPixels).coerceAtLeast(dp(160))
    private fun targetHeight(open:Boolean):Int {
        val available=(screenHeight()-bottomInset-topInset).coerceAtLeast(dp(80))
        val maximum=if(bottomInset>systemBottom && responseContent!=null)available
            else minOf(available,(screenHeight()*2/3).coerceAtLeast(dp(80)))
        val compact=dp(if(request?.action=="live")420 else 370).coerceAtMost(maximum)
        return if(open)maximum else compact
    }
    private fun setPanelHeight(value:Int) {
        val params=panel.layoutParams as FrameLayout.LayoutParams
        if(params.height!=value || params.bottomMargin!=bottomInset) {
            params.height=value
            params.bottomMargin=bottomInset
            panel.layoutParams=params
        }
    }
    private fun restingHeight():Int =
        if(expanded)targetHeight(true)
        else (fittedHeight?:targetHeight(false)).coerceIn(targetHeight(false),targetHeight(true))

    private fun applyGeometry() {
        if(!closing && !draggingSheet && heightAnimation?.isRunning!=true)setPanelHeight(restingHeight())
    }

    private fun animateHeightTo(target:Int) {
        if(!active || closing)return
        heightAnimation?.cancel()
        val from=(panel.layoutParams as FrameLayout.LayoutParams).height
        if(from==target){setPanelHeight(target);return}
        heightAnimation=ValueAnimator.ofInt(from,target).apply {
            duration=320
            interpolator=PathInterpolator(.2f,.8f,.2f,1f)
            addUpdateListener { setPanelHeight((it.animatedValue as Int).coerceAtMost(targetHeight(true))) }
            start()
        }
    }

    private fun resetPanelSize(){
        heightAnimation?.cancel()
        heightAnimation=null
        expanded=false
        fittedHeight=null
        manualSize=false
        draggingSheet=false
        responseContent=null
        responseFooter=null
        setPanelHeight(targetHeight(false))
    }

    private fun settle(open:Boolean) {
        manualSize=true
        fittedHeight=null
        expanded=open
        animateHeightTo(restingHeight())
    }

    // Measure the actual natural height of the markdown and cards, not the
    // ScrollView viewport. Keep the footer outside the scrolling region.
    private fun fitResponse(content:LinearLayout) {
        if(!active || closing || manualSize || draggingSheet || responseContent!==content ||
            content.width<=0 || content.measuredHeight<=0)return
        var chrome=panel.paddingTop+panel.paddingBottom+body.paddingTop+body.paddingBottom
        for(index in 0 until panel.childCount) {
            val child=panel.getChildAt(index)
            if(child!==body) {
                val margins=child.layoutParams as? ViewGroup.MarginLayoutParams
                chrome+=child.measuredHeight+(margins?.topMargin?:0)+(margins?.bottomMargin?:0)
            }
        }
        for(index in 0 until body.childCount){
            val footer=body.getChildAt(index)
            if(footer is ScrollView || footer.visibility==View.GONE)continue
            val margins=footer.layoutParams as? ViewGroup.MarginLayoutParams
            chrome+=footer.measuredHeight+(margins?.topMargin?:0)+(margins?.bottomMargin?:0)
        }
        // Do not shrink when a card briefly displays its refresh/loading state.
        val desired=(chrome+content.measuredHeight+dp(4)).coerceIn(targetHeight(false),targetHeight(true))
        val next=maxOf(fittedHeight?:targetHeight(false),desired).coerceAtMost(targetHeight(true))
        if(fittedHeight!=next) {
            fittedHeight=next
            animateHeightTo(next)
        }
    }

    private fun dismissAnimated() {
        if(closing || !active)return
        closing=true
        heightAnimation?.cancel()
        stopRecorder()
        file?.delete();file=null
        destroyBrowser()
        releaseGate()
        scope?.cancel()
        panel.animate().cancel()
        panel.animate().translationY((panel.height+bottomInset+dp(20)).toFloat()).alpha(0f)
            .setDuration(240).setInterpolator(PathInterpolator(.4f,0f,1f,1f))
            .withEndAction { if(active)onClose() }.start()
        root.animate().alpha(0f).setDuration(230).start()
    }

    private fun label(text:String,size:Float,color:Int=0xfff1f3ff.toInt())=TextView(context).apply {
        this.text=text
        textSize=size
        setTextColor(color)
        gravity=Gravity.CENTER
    }

    private fun button(text:String,action:()->Unit)=Button(context).apply {
        this.text=text
        isAllCaps=false
        textSize=14f
        setTextColor(0xfff4f3ff.toInt())
        minHeight=0;minimumHeight=0;minWidth=0;minimumWidth=0
        setPadding(dp(8),0,dp(8),0)
        stateListAnimator=null
        background=RippleDrawable(ColorStateList.valueOf(0x66b6a5ff),
            GradientDrawable().apply {
                setColor(0xff3b3863.toInt())
                cornerRadius=dp(18).toFloat()
            },null)
        setOnClickListener {
            performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
            action()
        }
        setOnTouchListener { v,event ->
            when(event.actionMasked) {
                MotionEvent.ACTION_DOWN -> v.animate().scaleX(.96f).scaleY(.96f).setDuration(85).start()
                MotionEvent.ACTION_UP,MotionEvent.ACTION_CANCEL ->
                    v.animate().scaleX(1f).scaleY(1f).setDuration(150).start()
            }
            false
        }
    }

    private fun header(title:String,account:String?) {
        stopMascot()
        thinking=false
        responseContent=null
        responseFooter=null
        panel.removeAllViews()
        body.removeAllViews()
        val grip=FrameLayout(context).apply {
            contentDescription="Потяните вверх для раскрытия, вниз для закрытия"
            isClickable=true
            isFocusable=true
            addView(View(context).apply {
                background=GradientDrawable().apply {setColor(0xffa09abf.toInt());cornerRadius=dp(4).toFloat()}
            },FrameLayout.LayoutParams(dp(38),dp(4),Gravity.CENTER))
            setOnClickListener {
                performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                settle(!expanded)
            }
        }
        panel.addView(grip,LinearLayout.LayoutParams(-1,dp(28)))
        val row=LinearLayout(context).apply {gravity=Gravity.CENTER_VERTICAL}
        row.addView(label(title,18f).apply {gravity=Gravity.START or Gravity.CENTER_VERTICAL},
            LinearLayout.LayoutParams(0,dp(40),1f))
        if(account!=null)row.addView(button("В чат"){onOpenChat(account)},LinearLayout.LayoutParams(dp(85),dp(40)).apply {marginEnd=dp(8)})
        row.addView(button("×"){dismissAnimated()}.apply {contentDescription="Закрыть Планика"},
            LinearLayout.LayoutParams(dp(44),dp(40)))
        panel.addView(row,LinearLayout.LayoutParams(-1,-2))
        panel.addView(body,LinearLayout.LayoutParams(-1,0,1f))
    }

    private fun animateIn() {
        entering=true
        panel.animate().cancel()
        panel.visibility=View.INVISIBLE
        root.alpha=1f
        root.setBackgroundColor(Color.TRANSPARENT)
        applyGeometry()
        val token=generation
        // Wait for measured layout before the first visible frame.
        panel.doOnPreDraw {
            if(!active || generation!=token || closing)return@doOnPreDraw
            panel.translationY=(panel.height+bottomInset+dp(24)).toFloat()
            panel.alpha=0f
            panel.visibility=View.VISIBLE
            panel.animate().translationY(0f).alpha(1f).setDuration(560)
                .setInterpolator(PathInterpolator(.22f,.72f,.22f,1f))
                .withEndAction {entering=false}.start()
            launchGlow.animate().cancel()
            launchGlow.alpha=0f
            launchGlow.animate().alpha(.76f).setDuration(210).withEndAction {
                if(active && generation==token && !closing)
                    launchGlow.animate().alpha(0f).setDuration(520).start()
            }.start()
        }
    }

    private fun stopMascot() {
        mascotJob?.cancel();mascotJob=null
        mascotFloat?.cancel();mascotFloat=null
    }

    private fun addMascot(mode:String,compact:Boolean=false) {
        stopMascot()
        mascotMode=mode
        val mascot=ImageView(context).apply {
            contentDescription="Планик"
            scaleType=ImageView.ScaleType.FIT_CENTER
        }
        body.addView(mascot,LinearLayout.LayoutParams(-1,if(compact)dp(112) else 0,if(compact)0f else 1f).apply {
            gravity=Gravity.CENTER_HORIZONTAL
        })
        mascotFloat=ObjectAnimator.ofPropertyValuesHolder(mascot,
            PropertyValuesHolder.ofFloat(View.TRANSLATION_Y,dp(2).toFloat(),-dp(2).toFloat())).apply {
            duration=1600;repeatCount=ValueAnimator.INFINITE;repeatMode=ValueAnimator.REVERSE
            interpolator=android.view.animation.AccelerateDecelerateInterpolator();start()
        }
        val token=generation
        mascotJob=scope?.launch {
            val frames=withContext(Dispatchers.Default) {
                val idle=context.assets.open("planik_idle.svg").bufferedReader().use{it.readText()}
                val blink=context.assets.open("planik_blink.svg").bufferedReader().use{it.readText()}
                listOf("idle","thinking","searching","typing").associateWith { state ->
                    List(2){index->
                        val source=if(index==1)blink else idle
                        val action=planikActionSvg(state,index==1)
                        // Existing drawing is centered on x=215; symmetric padding
                        // prevents both asymmetric alignment and clipped accessories.
                        // Crop around the visible body, not the asymmetric SVG canvas.
                        val bounds=if(state=="idle")"95 20 240 240" else "45 -10 340 340"
                        val svg=source.replace(Regex("""viewBox="[^"]+""""),"viewBox=\"$bounds\"")
                            .replaceFirst(Regex("""width="[^"]+""""),"width=\"420\"")
                            .replaceFirst(Regex("""height="[^"]+""""),"height=\"420\"")
                            .replace("</svg>",action+"</svg>")
                        runCatching {
                            val picture=SVG.getFromString(svg).renderToPicture(420,420)
                            Bitmap.createBitmap(420,420,Bitmap.Config.ARGB_8888).apply {Canvas(this).drawPicture(picture)}
                        }.getOrNull()
                    }
                }
            }
            var frame=0
            var previous=""
            while(valid(token)) {
                val state=mascotMode
                if(previous!=state){frame=0;previous=state}
                mascot.setImageBitmap(frames[state]?.getOrNull(frame) ?: frames["idle"]?.firstOrNull())
                delay(if(state=="idle")if(frame==0)4900L else 115L else 260L)
                frame=1-frame
            }
        }
    }

    private fun updateProgress(code:String) {
        status?.text=nativeAiProgressLabel(code)
        mascotMode=when {
            code.startsWith("searching") || code.startsWith("reading") || code.startsWith("listing") -> "searching"
            code=="forming_answer" || code=="editing_document" -> "typing"
            else -> "thinking"
        }
    }

    private fun addProgress() {
        addMascot("thinking",compact=true)
        status=label("Распознаю запрос…",17f)
        body.addView(status,LinearLayout.LayoutParams(-1,dp(34)))
        thinking=true
        panel.invalidate()
    }

    private fun requiresChat(response:JsonObject):Boolean {
        val keys=listOf("taskProposal","economicProposals","generatedDocument","telegramSendDraft",
            "telegramReadDraft","mailSendDraft","telegramSuggestedReply","mailSuggestedReply",
            "assistantSettingsProposalId","generatedImage","generatedImages","image","images")
        fun present(key:String)=when(val value=response[key]) {
            null,JsonNull -> false
            is JsonArray -> value.isNotEmpty()
            is JsonObject -> value.isNotEmpty()
            is JsonPrimitive -> value.contentOrNull?.let{it.isNotBlank() && it!="false"}==true
        }
        return keys.any(::present)
    }

    fun show(invocation:PlanikSystemAssistant.Invocation?) {
        close()
        active=true
        val token=++generation
        request=invocation
        expanded=false
        fittedHeight=null
        manualSize=false
        draggingSheet=false
        closing=false
        Diagnostics.record(if(invocation?.action=="live") Stage.LIVE_OPEN else Stage.VOICE_OPEN)
        scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
        header(if(invocation?.action=="live")"Планик · живое общение" else "Планик",invocation?.account)
        animateIn()
        ViewCompat.requestApplyInsets(root)
        if(invocation==null) {
            body.addView(label("Включите системный режим в настройках Планировыча. Для вызова устройство должно быть разблокировано.",15f))
            return
        }
        beginVoice(invocation,token)
    }

    private fun beginVoice(invocation:PlanikSystemAssistant.Invocation,token:Int){
        if(!valid(token) || !stillSelected(invocation)){onClose();return}
        if(ContextCompat.checkSelfPermission(context,Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED) {
            Diagnostics.record(Stage.MIC_DENIED)
            body.addView(label("Разрешите доступ к микрофону в настройках Android.",15f))
            return
        }
        // The Vosk listener and native chat must not compete with this session.
        if(PlanikWakeMicGate.busy) {
            Diagnostics.record(Stage.MIC_BUSY)
            body.addView(label("Микрофон уже используется Плаником. Завершите другой голосовой сеанс.",15f))
            return
        }
        PlanikWakeMicGate.acquire(this)
        micOwned=true
        addMascot("idle")
        val loading=label("Подключаюсь…",15f)
        body.addView(loading,LinearLayout.LayoutParams(-1,dp(40)))
        work=scope?.launch {
            try {
                Diagnostics.record(Stage.SESSION)
                val current=repository.establishSession()
                if(!valid(token))return@launch
                val request=invocation
                if(current.id!=request.account || !stillSelected(invocation)) {
                    fail("Аккаунт Android изменился. Откройте Планировыч и проверьте вход.")
                    return@launch
                }
                stopMascot()
                body.removeAllViews()
                if(invocation.action=="voice")startDictation(invocation,token)
                else startLive(invocation,token)
            } catch(cancel:CancellationException) { throw cancel }
            catch(e:Exception) {Diagnostics.record(Stage.SESSION,e);if(valid(token))fail("Не удалось подключиться к аккаунту. Проверьте интернет.")}
        }
    }

    private fun valid(token:Int):Boolean=active && !closing && generation==token && wakeDeviceUnlocked(context)
    private fun stillSelected(invocation:PlanikSystemAssistant.Invocation):Boolean =
        PlanikSystemAssistant.invocation(context)?.account==invocation.account
    private fun releaseGate() {
        if(micOwned) {micOwned=false;PlanikWakeMicGate.release(this)}
    }

    @Suppress("DEPRECATION")
    private fun startDictation(invocation:PlanikSystemAssistant.Invocation,token:Int) {
        Diagnostics.record(Stage.MIC_START)
        addMascot("idle")
        status=label("Слушаю…",19f)
        body.addView(status)
        val wave=VoiceWave(context)
        waveform=wave
        body.addView(wave,LinearLayout.LayoutParams(-1,dp(42)))
        val controls=LinearLayout(context).apply {gravity=Gravity.CENTER}
        controls.addView(button("Отмена"){dismissAnimated()},LinearLayout.LayoutParams(0,dp(46),1f).apply{marginEnd=dp(8)})
        val send=button("Отправить"){finishDictation(invocation,token)}
        controls.addView(send,LinearLayout.LayoutParams(0,dp(46),1f))
        body.addView(controls,LinearLayout.LayoutParams(-1,-2).apply {topMargin=dp(12)})
        try {
            val output=File.createTempFile("planik-system-voice-",".m4a",context.cacheDir)
            file=output
            val native=MediaRecorder()
            recorder=native
            native.setAudioSource(MediaRecorder.AudioSource.MIC)
            native.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            native.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            native.setAudioSamplingRate(44100)
            native.setAudioEncodingBitRate(64000)
            native.setOutputFile(output.absolutePath)
            native.prepare()
            native.start()
            startedAt=SystemClock.elapsedRealtime()
            playVoiceInputStarted(context)
        } catch(e:Exception) {
            Diagnostics.record(Stage.MIC_START,e)
            fail("Не удалось запустить микрофон.")
            return
        }
        scope?.launch {
            val silence=PlanikSpeechPause()
            var lastSecond=-1L
            while(valid(token) && recorder!=null) {
                val now=SystemClock.elapsedRealtime()
                val elapsed=(now-startedAt)/1000L
                if(elapsed!=lastSecond) {
                    lastSecond=elapsed
                    status?.text="Слушаю · "+String.format(java.util.Locale.ROOT,"%02d:%02d",elapsed/60,elapsed%60)
                }
                val amplitude=runCatching{recorder?.maxAmplitude?:0}.getOrDefault(0)
                wave.level=(amplitude/12000f).coerceIn(0f,1f)
                // Ignore the start cue; never auto-submit initial silence.
                if(now-startedAt>=350L && silence.sample(now,amplitude)) {
                    finishDictation(invocation,token);break
                }
                if(elapsed>=120){
                    if(silence.hasSpeech)finishDictation(invocation,token)
                    else fail("Речь не обнаружена. Вызовите Планика ещё раз.")
                    break
                }
                delay(40)
            }
            if(active && generation==token && !wakeDeviceUnlocked(context))onClose()
        }
    }

    private fun stopRecorder():Boolean {
        val native=recorder ?: return false
        recorder=null
        val stopped=runCatching{native.stop()}.onFailure{Diagnostics.record(Stage.MIC_STOP,it)}.isSuccess
        runCatching {native.release()}
        return stopped
    }

    private fun finishDictation(invocation:PlanikSystemAssistant.Invocation,token:Int) {
        if(!valid(token) || recorder==null)return
        val duration=(SystemClock.elapsedRealtime()-startedAt)/1000.0
        val output=file
        file=null
        Diagnostics.record(Stage.MIC_STOP)
        val stopped=stopRecorder()
        releaseGate()
        if(!stopped || output==null || duration<.25) {
            output?.delete()
            fail("Запись слишком короткая. Вызовите Планика ещё раз.")
            return
        }
        submitQuestion(invocation,token,output,duration)
    }

    private fun showPhoneCommands(invocation:PlanikSystemAssistant.Invocation,token:Int,commands:List<PhoneCommand>){
        header("Управление телефоном",null)
        val content=LinearLayout(context).apply { orientation=LinearLayout.VERTICAL }
        val preview=commands.mapIndexed { i,cmd->
            (if(commands.size>1)"${i+1}. " else "")+cmd.preview
        }.joinToString("\n\n")
        val info=label(preview,16f).apply {
            gravity=Gravity.START
            setPadding(dp(6),dp(10),dp(6),dp(10))
        }
        content.addView(info,LinearLayout.LayoutParams(-1,-2))
        responseContent=content
        body.addView(ScrollView(context).apply { addView(content,FrameLayout.LayoutParams(-1,-2)) },
            LinearLayout.LayoutParams(-1,0,1f))
        val disabled=commands.firstOrNull{!PhoneActions.enabled(context,invocation.account,it.group)}
        if(disabled!=null){
            info.text="Включите «${disabled.group.label}» в настройках системного ассистента."
        }else{
            val caption=when(commands.last()){
                is PhoneCommand.Mail,is PhoneCommand.Sms->"Открыть черновик"
                is PhoneCommand.Dial->"Открыть набор номера"
                is PhoneCommand.Event->"Открыть в календаре"
                is PhoneCommand.Timer,is PhoneCommand.Alarm->"Передать часам"
                else->"Выполнить"
            }
            lateinit var confirm:Button
            confirm=button(caption){
                if(valid(token) && stillSelected(invocation) && confirm.isEnabled){
                    confirm.isEnabled=false
                    scope?.launch {
                        val verified=runCatching{repository.establishSession().id==invocation.account}.onFailure{Diagnostics.record(Stage.SESSION,it)}.getOrDefault(false)
                        if(!valid(token))return@launch
                        if(!verified || !stillSelected(invocation) ||
                            commands.any{!PhoneActions.enabled(context,invocation.account,it.group)}){
                            info.text="Не удалось подтвердить доступ. Повторите команду."
                        }else{
                            Diagnostics.record(Stage.PHONE_ACTION)
                            val error=PhoneActions.run(context,commands)
                            if(error==null)onClose() else info.text=error
                        }
                    }
                }
            }
            body.addView(confirm,LinearLayout.LayoutParams(-1,dp(46)).apply{topMargin=dp(8)})
        }
        body.addView(button("Повторить голосом"){
            if(valid(token)&&stillSelected(invocation)&&!PlanikWakeMicGate.busy){
                resetPanelSize()
                header("Планик",invocation.account)
                beginVoice(invocation,++generation)
            }
        },LinearLayout.LayoutParams(-1,dp(46)).apply{topMargin=dp(8)})
        panel.doOnPreDraw { fitResponse(content) }
    }

    private fun submitQuestion(invocation:PlanikSystemAssistant.Invocation,token:Int,
        output:java.io.File?=null,duration:Double=0.0,typed:String?=null){
        if(!valid(token)){output?.delete();return}
        resetPanelSize()
        header("Планик",invocation.account)
        addProgress()
        if(typed!=null)updateProgress("analyzing_request")
        work=scope?.launch {
            try {
                check(stillSelected(invocation) && repository.establishSession().id==invocation.account)
                if(!valid(token))return@launch
                val question=typed ?: run {
                    Diagnostics.record(Stage.AUDIO_FILE)
                    val audio=requireNotNull(output)
                    val bytes=withContext(Dispatchers.IO){
                        require(audio.length() in 100L..6L*1024*1024){"Запись слишком большая"}
                        audio.readBytes()
                    }
                    Diagnostics.record(Stage.TRANSCRIPTION)
                    repository.transcribeVoice(bytes,duration.coerceAtMost(120.0))
                }
                if(!valid(token))return@launch
                body.addView(label(question,14f,0xffc7c4dd.toInt()).apply {
                    gravity=Gravity.START;maxLines=2;ellipsize=android.text.TextUtils.TruncateAt.END
                },LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
                updateProgress("analyzing_request")
                Diagnostics.record(Stage.PARSE)
                val phoneCommands=PhoneParser.parse(question)
                if(phoneCommands!=null){
                    Diagnostics.record(Stage.PHONE_PREVIEW)
                    if(stillSelected(invocation))showPhoneCommands(invocation,token,phoneCommands)
                    return@launch
                }
                Diagnostics.record(Stage.PROJECTS)
                val project=repository.loadGeneralAiProjects().firstOrNull { it.chats.any { chat -> chat.id==QUICK_AI_THREAD_ID } }
                    ?: error("Откройте Планировыч один раз, чтобы создать быстрый чат")
                val thread=project.chats.first { it.id==QUICK_AI_THREAD_ID }
                Diagnostics.record(Stage.HISTORY)
                val history=repository.loadQuickAiHistory()
                check(stillSelected(invocation) && repository.establishSession().id==invocation.account)
                if(!valid(token))return@launch
                val searchTerms=NoticeArchive.query(question)
                Diagnostics.record(if(searchTerms!=null) Stage.ARCHIVE else Stage.AI_REQUEST)
                val response=if(searchTerms!=null)kotlinx.serialization.json.JsonObject(mapOf(
                    "answer" to kotlinx.serialization.json.JsonPrimitive(repository.searchNotices(invocation.account,searchTerms))
                )) else repository.askGeneralAi(project,thread,history,UUID.randomUUID().toString(),
                    question,emptyList(),onProgress={code->
                        // The streaming repository calls this from Dispatchers.IO.
                        handler.post { if(valid(token))updateProgress(code) }
                    })
                if(!valid(token))return@launch
                header("Планик",invocation.account)
                Diagnostics.record(Stage.RENDER)
                val answer=response["answer"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val result=label("",15f).apply {
                    gravity=Gravity.START
                    setLineSpacing(dp(3).toFloat(),1.12f)
                    setLinkTextColor(0xff8ee8e6.toInt())
                    setPadding(dp(4),dp(8),dp(4),dp(8))
                }
                val readable=answer.replace(Regex("""\[\[task_ref=([^\]]+)\]\]|\[\[task_ref:([^|\]]+)\|([^\]]+)\]\]""")) {
                    it.groups[3]?.value ?: "Задача в чате"
                }
                if(searchTerms!=null)result.text=answer else markdown.setMarkdown(result,readable.ifBlank{"Ответ сохранён в чате Планировыча."})
                transcript=result
                val content=LinearLayout(context).apply {
                    orientation=LinearLayout.VERTICAL
                    addView(result,LinearLayout.LayoutParams(-1,-2))
                }
                val cards=PlanikPanelProposalCards(context,repository,
                    requireNotNull(scope),isValid={valid(token)&&stillSelected(invocation)},
                    verifyAccount={check(repository.establishSession().id==invocation.account)},
                    makeButton={text,action->button(text,action)},onEdit={settle(true)},
                    continueRead={approval->
                        check(stillSelected(invocation)&&repository.establishSession().id==invocation.account)
                        val latest=repository.loadQuickAiHistory()
                        repository.askGeneralAi(project,thread,latest,UUID.randomUUID().toString(),
                            "Продолжи предыдущий запрос по разрешённой Telegram-переписке.",emptyList(),
                            telegramRead=approval,onProgress={})
                    })
                cards.attach(content,response)
                val entry=EditText(context).apply {
                    hint="Ваш ответ"
                    background=null
                    setPadding(dp(10),dp(10),dp(6),dp(10))
                    textSize=15f
                    setTextColor(0xfff1f3ff.toInt())
                    setHintTextColor(0xffb5bad5.toInt())
                    maxLines=4
                    inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
                    setOnFocusChangeListener { _,focused->if(focused)settle(true) }
                }
                fun hideKeyboard(){
                    ViewCompat.getWindowInsetsController(entry)?.hide(WindowInsetsCompat.Type.ime())
                    entry.clearFocus()
                }
                val microphone=android.widget.ImageButton(context).apply {
                    contentDescription="Ответить голосом"
                    setImageResource(android.R.drawable.ic_btn_speak_now)
                    imageTintList=ColorStateList.valueOf(0xff9bf5ef.toInt())
                    scaleType=ImageView.ScaleType.FIT_CENTER
                    setPadding(dp(11),dp(11),dp(11),dp(11))
                    background=RippleDrawable(ColorStateList.valueOf(0x447ee8e6),
                        GradientDrawable().apply {
                            shape=GradientDrawable.OVAL
                            setColor(0xff30445b.toInt())
                        },null)
                    setOnClickListener {
                        if(!valid(token) || !stillSelected(invocation))return@setOnClickListener
                        if(PlanikWakeMicGate.busy){
                            android.widget.Toast.makeText(context,"Микрофон уже занят",android.widget.Toast.LENGTH_SHORT).show()
                            return@setOnClickListener
                        }
                        hideKeyboard()
                        resetPanelSize()
                        header("Планик",invocation.account)
                        beginVoice(invocation,++generation)
                    }
                }
                val reply=LinearLayout(context).apply {
                    visibility=View.GONE
                    background=GradientDrawable().apply {
                        cornerRadius=dp(20).toFloat()
                        setColor(0xff202942.toInt())
                        setStroke(dp(1),0xff7ecfda.toInt())
                    }
                    setPadding(dp(4),dp(4),dp(4),dp(4))
                    gravity=Gravity.CENTER_VERTICAL
                    addView(entry,LinearLayout.LayoutParams(0,-2,1f))
                    addView(microphone,LinearLayout.LayoutParams(dp(48),dp(48)).apply{marginEnd=dp(5)})
                    addView(button("Отправить"){
                        val text=entry.text.toString().trim()
                        if(text.isNotEmpty() && valid(token) && stillSelected(invocation)){
                            hideKeyboard()
                            submitQuestion(invocation,++generation,typed=text)
                        }
                    },LinearLayout.LayoutParams(-2,dp(46)))
                }
                responseContent=content
                // Reset the recording/progress sizing on arrival of a result.
                expanded=false
                fittedHeight=null
                manualSize=false
                body.addView(ScrollView(context).apply {
                    isFillViewport=false
                    addView(content,FrameLayout.LayoutParams(-1,-2))
                },LinearLayout.LayoutParams(-1,0,1f))
                val footer=button("Посмотреть в чате"){onOpenChat(invocation.account)}
                responseFooter=footer
                if(requiresChat(response) || answer.contains("[[task_ref")){
                    footer.setTextColor(0xff9bf5ef.toInt())
                }
                lateinit var toggle:Button
                toggle=button("Ответить"){
                    val open=reply.visibility!=View.VISIBLE
                    toggle.text=if(open)"Свернуть ответ" else "Ответить"
                    reply.visibility=if(open)View.VISIBLE else View.GONE
                    responseFooter?.visibility=if(open)View.GONE else View.VISIBLE
                    if(open){
                        entry.requestFocus()
                        entry.post { if(valid(token) && entry.hasFocus())
                            ViewCompat.getWindowInsetsController(entry)?.show(WindowInsetsCompat.Type.ime()) }
                    }else{
                        hideKeyboard()
                    }
                    panel.doOnPreDraw { fitResponse(content) }
                }
                body.addView(toggle,LinearLayout.LayoutParams(-1,dp(46)).apply{topMargin=dp(8)})
                body.addView(reply,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
                body.addView(footer,LinearLayout.LayoutParams(-1,dp(46)).apply{topMargin=dp(8)})
                content.addOnLayoutChangeListener { _,l,t,r,b,ol,ot,orr,ob ->
                    if(r-l!=orr-ol || b-t!=ob-ot)content.post { fitResponse(content) }
                }
                panel.doOnPreDraw { fitResponse(content) }
                Diagnostics.record(Stage.RESPONSE_READY)
                PlanikLiveUpdates.publish()
            } catch(cancel:CancellationException){throw cancel}
            catch(e:Exception){Diagnostics.record(Stage.PANEL_ERROR,e);if(valid(token))fail("Не удалось обработать запрос. Проверьте интернет или откройте чат.")}
            finally {output?.delete()}
        }
    }

    private fun startLive(invocation:PlanikSystemAssistant.Invocation,token:Int) {
        val base=BuildConfig.API_BASE_URL.toHttpUrlOrNull()
        if(base==null || base.scheme!="https") {fail("Не удалось открыть защищённое соединение.");return}
        val host=base.newBuilder().encodedPath("/").query(null).build()
        val target=base.newBuilder().encodedPath("/android-planik").query(null)
            .addQueryParameter("openPlanik","1").build().toString()
        val cookies=PersistentCookieJar(context).loadForRequest(host)
            .filter{it.name=="btm_auth" || it.name=="btm_device"}
        if(cookies.isEmpty()){fail("Откройте Планировыч и войдите в аккаунт.");return}
        val manager=CookieManager.getInstance()
        val origin=host.toString()
        fun authPairs()=manager.getCookie(origin).orEmpty().split(';').mapNotNull {
            val part=it.trim();val index=part.indexOf('=')
            if(index<=0)null else part.substring(0,index) to part.substring(index+1)
        }.filter{it.first=="btm_auth" || it.first=="btm_device"}.toSet()
        val expected=cookies.map{it.name to it.value}.toSet()
        val previous=authPairs()
        // Never replace an unrelated WebView account from the system overlay.
        if(previous.isNotEmpty() && previous!=expected) {
            fail("Аккаунты различаются. Откройте живое общение в Планировыче для подтверждения аккаунта.")
            return
        }
        val frame=FrameLayout(context)
        val view=WebView(context)
        browser=view
        view.setBackgroundColor(Color.TRANSPARENT)
        view.alpha=0f
        with(view.settings) {
            javaScriptEnabled=true;domStorageEnabled=true;mediaPlaybackRequiresUserGesture=false
            allowFileAccess=false;allowContentAccess=false;javaScriptCanOpenWindowsAutomatically=false
            setSupportMultipleWindows(false)
            mixedContentMode=android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled=true
        }
        manager.setAcceptCookie(true)
        manager.setAcceptThirdPartyCookies(view,false)
        val waiting=label("Подключаю живое общение…",15f)
        frame.addView(view,FrameLayout.LayoutParams(-1,-1))
        frame.addView(waiting,FrameLayout.LayoutParams(-1,-1))
        body.addView(frame,LinearLayout.LayoutParams(-1,0,1f))
        var ready=false
        var missing=0
        val deadline=SystemClock.elapsedRealtime()+40_000L
        val script="""(function(){
          var css=document.getElementById('planik-system-panel');
          if(!css){css=document.createElement('style');css.id='planik-system-panel';
          css.textContent='html,body{background:transparent!important} body *{visibility:hidden!important;pointer-events:none!important} .planik-live-fullscreen,.planik-live-fullscreen *,.planik-live-compact,.planik-live-compact *{visibility:visible!important;pointer-events:auto!important} .planik-live-fullscreen{background:transparent!important} .planik-live-fullscreen::before{display:none!important} .planik-live-stage{height:100%!important;padding:6px 10px!important} .planik-live-header{display:none!important} .planik-live-center{gap:3px!important;justify-content:center!important} .planik-live-avatar{width:124px!important;height:106px!important;margin:0 auto!important;align-self:center!important} .planik-live-phase{margin-top:0!important} .planik-live-visualizer{height:25px!important;margin:0!important} .planik-live-transcript{max-height:clamp(72px,28vh,240px)!important} .planik-live-caption{display:none!important} .planik-live-footer{padding:2px!important} .planik-live-compact{bottom:12px!important;right:50%!important;transform:translateX(50%)!important}';
          document.head.appendChild(css);}
          return document.querySelector('.planik-live-fullscreen,.planik-live-compact')?'live':(document.documentElement.dataset.planikAndroid||'pending');
        })();"""
        fun watch() {
            if(!valid(token) || browser!==view) {if(active && generation==token)onClose();return}
            if(!stillSelected(invocation)){onClose();return}
            view.evaluateJavascript(script) {raw->
                if(!valid(token) || browser!==view)return@evaluateJavascript
                val value=runCatching{JSONTokener(raw).nextValue()?.toString()}.getOrNull()
                when {
                    value=="live" -> {
                        missing=0
                        if(!ready){Diagnostics.record(Stage.LIVE_READY);ready=true;waiting.visibility=View.GONE;view.animate().alpha(1f).setDuration(180).start()}
                    }
                    value=="ended" -> {Diagnostics.record(Stage.LIVE_ENDED);onClose();return@evaluateJavascript}
                    value=="error" || (!ready && SystemClock.elapsedRealtime()>deadline) -> {
                        Diagnostics.record(if(value=="error") Stage.LIVE_ERROR else Stage.LIVE_TIMEOUT)
                        fail("Не удалось подключить живое общение.");return@evaluateJavascript
                    }
                    ready && ++missing>=4 -> {Diagnostics.record(Stage.LIVE_MISSING);onClose();return@evaluateJavascript}
                }
                handler.postDelayed({watch()},350L)
            }
        }
        view.webViewClient=object:WebViewClient(){
            override fun shouldOverrideUrlLoading(v:WebView?,r:WebResourceRequest):Boolean =
                r.url.scheme!="https" || r.url.host!=base.host ||
                    (r.isForMainFrame && r.url.encodedPath!="/android-planik")
            override fun onReceivedError(v:WebView?,r:WebResourceRequest?,e:WebResourceError?){
                Diagnostics.record(Stage.WEB_NETWORK,code=e?.errorCode)
                if(r?.isForMainFrame==true && valid(token))fail("Ошибка соединения с Плаником.")
            }
            override fun onReceivedHttpError(v:WebView?,r:WebResourceRequest?,e:WebResourceResponse?){
                Diagnostics.record(Stage.WEB_HTTP,code=e?.statusCode)
                if(r?.isForMainFrame==true && valid(token))fail("Сервер не открыл голосовой диалог.")
            }
            override fun onRenderProcessGone(v:WebView?,detail:RenderProcessGoneDetail?):Boolean{
                Diagnostics.record(Stage.WEB_RENDERER)
                if(browser===v){browser=null;frame.removeView(v);v?.destroy();if(valid(token))fail("Голосовой компонент остановился.")}
                return true
            }
        }
        view.webChromeClient=object:WebChromeClient(){
            override fun onPermissionRequest(r:PermissionRequest){
                if(valid(token) && browser===view && r.origin.scheme=="https" && r.origin.host==base.host &&
                    r.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) &&
                    ContextCompat.checkSelfPermission(context,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
                    r.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                else r.deny()
            }
        }
        var loaded=false
        fun loadIfVerified(){
            if(!valid(token) || browser!==view || loaded)return
            if(authPairs()!=expected){fail("Не удалось подтвердить авторизацию Планика.");return}
            loaded=true
            manager.flush()
            view.loadUrl(target)
            handler.postDelayed({watch()},700L)
        }
        if(previous==expected)loadIfVerified()
        else {
            var pending=cookies.size
            cookies.forEach {cookie->manager.setCookie(origin,cookie.toString()){
                if(valid(token) && browser===view && --pending==0)loadIfVerified()
            }}
            handler.postDelayed({loadIfVerified()},4000L)
        }
    }

    private fun destroyBrowser(){
        val view=browser ?: return
        browser=null
        (view.parent as? android.view.ViewGroup)?.removeView(view)
        runCatching {view.stopLoading();view.loadUrl("about:blank");view.destroy()}
    }
    private fun fail(message:String) {
        Diagnostics.record(Stage.PANEL_ERROR,code=Throwable().stackTrace.getOrNull(1)?.lineNumber)
        handler.removeCallbacksAndMessages(null)
        stopRecorder()
        file?.delete();file=null
        destroyBrowser()
        releaseGate()
        header("Планик",request?.account)
        body.addView(label(message,15f),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(12);bottomMargin=dp(12)})
    }

    fun close(){
        if(!active)return
        Diagnostics.record(Stage.PANEL_CLOSE)
        active=false
        keyboardBottom=0
        bottomInset=systemBottom
        generation++
        handler.removeCallbacksAndMessages(null)
        scope?.cancel();scope=null;work=null
        stopRecorder()
        file?.delete();file=null
        destroyBrowser()
        releaseGate()
        request=null;status=null;transcript=null;waveform=null
        stopMascot()
        heightAnimation?.cancel();heightAnimation=null
        panel.animate().cancel()
        root.animate().cancel()
        launchGlow.animate().cancel()
        launchGlow.alpha=0f
        root.alpha=1f
        panel.visibility=View.INVISIBLE
        panel.removeAllViews()
        body.removeAllViews()
        thinking=false
        responseContent=null;responseFooter=null;fittedHeight=null;manualSize=false;draggingSheet=false
        entering=false;closing=false
        PlanikLiveUpdates.publish()
    }

    private class LaunchGlow(context:Context):View(context) {
        private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
        override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int) {
            super.onSizeChanged(w,h,oldw,oldh)
            if(w>0 && h>0)paint.shader=RadialGradient(w*.5f,h*.97f,maxOf(w,h)*.68f,
                intArrayOf(0x996e56d5.toInt(),0x446bcbdc,Color.TRANSPARENT),
                floatArrayOf(0f,.45f,1f),Shader.TileMode.CLAMP)
        }
        override fun onDraw(canvas:Canvas){canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),paint)}
    }

    private class VoiceWave(context:Context):View(context) {
        var level=0f
        private var smooth=0f
        private var previousFrame=0L
        private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
        override fun onDraw(canvas:Canvas) {
            super.onDraw(canvas)
            val now=SystemClock.uptimeMillis()
            val delta=if(previousFrame==0L)16L else (now-previousFrame).coerceIn(1L,64L)
            previousFrame=now
            val tau=if(level>smooth)55.0 else 145.0
            smooth+=(level-smooth)*(1.0-kotlin.math.exp(-delta/tau)).toFloat()
            val step=width/31f
            val time=now/185.0
            for(i in 0..30){
                val envelope=1f-kotlin.math.abs(i-15)/17f
                val pulse=(0.65+0.35*sin(time+i*.66)).toFloat()
                val h=height*(.10f+.045f*pulse+smooth*.80f*pulse*envelope)
                paint.color=if(i%2==0)0xff8ee8e6.toInt() else 0xffa99bff.toInt()
                paint.alpha=(115+smooth*140).toInt()
                val x=step*(i+.5f)
                canvas.drawRoundRect(x-step*.19f,(height-h)/2,x+step*.19f,(height+h)/2,step*.2f,step*.2f,paint)
            }
            if(isShown)postInvalidateOnAnimation()
        }
    }
}
