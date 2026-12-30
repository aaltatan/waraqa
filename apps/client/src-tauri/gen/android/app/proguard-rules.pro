# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
# BackgroundSync is implemented in Rust (src-tauri/src/background.rs): JNI finds it by name.
-keep class com.waraqa.app.BackgroundSync { *; }

# The background sync's page calls these by name (SyncCheckWorker.kt).
-keepclassmembers class com.waraqa.app.** { @android.webkit.JavascriptInterface <methods>; }

# The notification plugin's list of scheduled notifications is turned into JSON by its getters. R8
# drops them, and reading the list (to cancel finished reminders) then fails.
-keep class app.tauri.notification.PendingNotification { *; }

# WorkManager (SyncCheckWorker) creates its Room database and the worker by reflection. R8 here drops
# those constructors, and the app then crashes at start ("WorkDatabase_Impl.<init>").
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
