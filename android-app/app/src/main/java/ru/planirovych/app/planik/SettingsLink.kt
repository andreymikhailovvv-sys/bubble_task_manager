package ru.planirovych.app.planik

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp

@Composable
internal fun SettingsLink(icon: ImageVector, title: String, summary: String, enabled: Boolean = true,
                          onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Surface(onClick = onClick, enabled = enabled, shape = RoundedCornerShape(16.dp),
        color = colors.surfaceContainerHigh, contentColor = colors.onSurface) {
        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Surface(shape = RoundedCornerShape(12.dp), color = colors.primaryContainer) {
                Icon(icon, null, Modifier.padding(9.dp).size(22.dp), tint = colors.onPrimaryContainer)
            }
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                if (summary.isNotBlank()) Text(summary, style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant)
            }
            if (enabled) Icon(Icons.Default.ChevronRight, null, tint = colors.onSurfaceVariant)
        }
    }
}
