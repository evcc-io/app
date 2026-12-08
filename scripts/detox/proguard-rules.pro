# Detox's test apk calls into the app apk's Kotlin runtime, which R8 would strip
-keep class kotlin.** { *; }
-keep class kotlinx.coroutines.** { *; }
