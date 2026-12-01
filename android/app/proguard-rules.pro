# ProGuard / R8 rules for Bumantara Capacitor Android shell.
# Keep Capacitor bridge, official plugins, and Bumantara native sensor plugin intact.

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
-keep class com.cakrapala.observatory.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve line numbers for crash stack traces
-keepattributes SourceFile,LineNumberTable
