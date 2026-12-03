package ru.planirovych.app.feature.home

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/** Content-shaped loading skeleton for the list workspace, not a blocking spinner. */
@Composable
internal fun NativeLoadingSkeleton(modifier:Modifier=Modifier,dark:Boolean=false) {
    val backdrop=if(dark)Color(0xFF151721) else Color(0xFFF0F7FF)
    val card=if(dark)Color(0xFF222433) else Color.White
    val border=if(dark)Color.Transparent else Color(0xFFE1E8F2)
    val base=if(dark)Color(0xFF303242) else Color(0xFFE8EFF6)
    val glow=if(dark)Color(0xFF45485A) else Color(0xFFF9FCFF)
    val transition=rememberInfiniteTransition(label="workspace-loading")
    val phase by transition.animateFloat(0f,1f,
        animationSpec=infiniteRepeatable(tween(1500),RepeatMode.Restart),
        label="skeleton-shimmer")
    val start=phase*1300f-500f
    val shimmer=Brush.linearGradient(
        colors=listOf(base,glow,base),
        start=Offset(start,0f),end=Offset(start+520f,0f)
    )
    @Composable fun Strip(width:Modifier=Modifier,height:Int=18,radius:Int=12){
        Box(width.height(height.dp)
            .background(shimmer,RoundedCornerShape(radius.dp)))
    }
    @Composable fun Card(content:@Composable ColumnScope.()->Unit){
        Surface(shape=RoundedCornerShape(23.dp),color=card,
            border=androidx.compose.foundation.BorderStroke(1.dp,border)){
            Column(Modifier.fillMaxWidth().padding(18.dp),
                verticalArrangement=Arrangement.spacedBy(13.dp),content=content)
        }
    }
    Column(modifier.fillMaxSize().background(backdrop)
        .padding(horizontal=18.dp,vertical=18.dp),
        verticalArrangement=Arrangement.spacedBy(16.dp)){
        Row(Modifier.fillMaxWidth().height(54.dp),horizontalArrangement=Arrangement.spacedBy(5.dp),
            verticalAlignment=androidx.compose.ui.Alignment.CenterVertically){
            Strip(Modifier.width(40.dp),height=40,radius=13)
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(5.dp)){
                Strip(Modifier.fillMaxWidth(.9f),height=17)
                Strip(Modifier.fillMaxWidth(.45f),height=10)
            }
            repeat(4){Strip(Modifier.width(if(it==1)52.dp else 39.dp),height=39,radius=13)}
        }
        Card {
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                Strip(Modifier.width(105.dp),height=20)
                Strip(Modifier.width(55.dp),height=20)
            }
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                repeat(3){
                    Column(Modifier.weight(1f),horizontalAlignment=androidx.compose.ui.Alignment.CenterHorizontally,
                        verticalArrangement=Arrangement.spacedBy(5.dp)){
                        Box(Modifier.size(58.dp).background(shimmer,CircleShape))
                        Strip(Modifier.width(48.dp),height=11)
                    }
                }
            }
        }
        Strip(Modifier.fillMaxWidth(.85f),height=24)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
            repeat(2){
                Surface(Modifier.weight(1f),shape=RoundedCornerShape(21.dp),color=card){
                    Column(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
                        Strip(Modifier.fillMaxWidth(.75f),height=14)
                        Strip(Modifier.fillMaxWidth(.95f),height=25)
                        Strip(Modifier.fillMaxWidth(),height=4)
                    }
                }
            }
        }
        Card {
            Strip(Modifier.width(90.dp),height=20)
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                repeat(3){
                    Column(Modifier.weight(1f),horizontalAlignment=androidx.compose.ui.Alignment.CenterHorizontally,
                        verticalArrangement=Arrangement.spacedBy(7.dp)){
                        Box(Modifier.size(65.dp).background(shimmer,CircleShape))
                        Strip(Modifier.width(52.dp),height=12)
                    }
                }
            }
        }
        Strip(Modifier.fillMaxWidth(.54f),height=24)
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Strip(Modifier.weight(1f),height=36);Strip(Modifier.weight(1.5f),height=36)
        }
        repeat(2){Card {
            Strip(Modifier.width(72.dp),height=18)
            Strip(Modifier.fillMaxWidth(.83f),height=20)
            Strip(Modifier.fillMaxWidth(.52f),height=12)
        }}
    }
}
