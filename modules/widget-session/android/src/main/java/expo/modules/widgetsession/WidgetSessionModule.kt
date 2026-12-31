package expo.modules.widgetsession

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WidgetSessionModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("WidgetSession")

        Function("refresh") { serverId: String ->
            val context = appContext.applicationContext
            val pkg = context.packageName
            // The widget lives in the app target, which depends on this module.
            context.sendBroadcast(Intent("$pkg.widget.REFRESH").apply {
                setClassName(pkg, "$pkg.widget.EvccLoadpointWidgetReceiver")
                putExtra("serverId", serverId)
            })
        }
    }
}
