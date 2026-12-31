package ru.planirovych.app.feature.home

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * The rightmost workspace tab is fully native Compose. All finance screens and
 * editors use authenticated Retrofit endpoints, no WebView, browser session,
 * JavaScript bridge or duplicated financial calculations.
 */
@Composable
fun NativeEconomicPage(userId: String?, dark: Boolean, active: Boolean = true, offline:Boolean=false,
    onQuickVoice:()->Unit={},voiceAwaiting:Boolean=false,notificationLoanId:String?=null,notificationRequestId:Int=0,vm:HomeViewModel?=null) {
    var chatOpen by remember(userId){mutableStateOf(false)}
    if(chatOpen&&vm!=null&&userId!=null){
        if(active)NativeEconomicChatPage(userId,dark,offline,vm,onClose={chatOpen=false})
    }else EconomicComposePage(userId=userId, dark=dark, active=active,offline=offline,
        onQuickVoice=onQuickVoice,voiceAwaiting=voiceAwaiting,notificationLoanId=notificationLoanId,notificationRequestId=notificationRequestId,
        onOpenChat={chatOpen=true})
}

@Composable
internal fun EconomicSkeleton(dark:Boolean){
    val animation=rememberInfiniteTransition(label="Economic cards preview")
    val shimmer by animation.animateFloat(
        initialValue=.45f,targetValue=.85f,
        animationSpec=infiniteRepeatable(tween(1150),RepeatMode.Reverse),
        label="Economic shimmer"
    )
    val background=ecoColors(dark).background
    val panel=if(dark)Color(0xFF2C2F3B) else Color(0xFFE6E8EC)
    @Composable fun preview(width:Modifier=Modifier,height:androidx.compose.ui.unit.Dp){
        Box(width.height(height).clip(RoundedCornerShape(21.dp))
            .background(panel.copy(alpha=shimmer)))
    }
    Column(Modifier.fillMaxSize().background(background).padding(15.dp),
        verticalArrangement=Arrangement.spacedBy(13.dp)){
        preview(Modifier.fillMaxWidth(.43f),12.dp)
        preview(Modifier.fillMaxWidth(.63f),28.dp)
        Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
            repeat(4){preview(Modifier.weight(1f),35.dp)}
        }
        preview(Modifier.fillMaxWidth(),116.dp)
        repeat(2){
            Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){
                preview(Modifier.weight(1f),136.dp)
                preview(Modifier.weight(1f),136.dp)
            }
        }
        preview(Modifier.fillMaxWidth(),160.dp)
    }
}
