package com.waraqa.app

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** The Rust side of the background sync (src-tauri/src/background.rs). */
object BackgroundSync {
  init {
    System.loadLibrary("client_lib")
  }

  /** Null when the page may start (then `end` must follow), else why not. */
  @JvmStatic external fun begin(context: Context, database: String): String?

  @JvmStatic external fun invoke(cmd: String, args: String): String

  @JvmStatic external fun asset(path: String): ByteArray?

  @JvmStatic external fun end()

  @JvmStatic external fun appClosed()
}

/**
 * While the app is closed, about every 15 minutes (Android's minimum): a full sync round, then the
 * home-screen widget shows the result. The app's own sync code does the work, in a page without a
 * screen (src/app/mobile/background.ts, docs/decisions/0027-android-background-sync.md).
 */
class SyncCheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  private val done = CountDownLatch(1)

  override fun doWork(): Result {
    // The app is open: it syncs by itself.
    if (ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
      return Result.success()
    }

    val database = File(applicationContext.dataDir, "notes.db")

    if (!database.exists()) {
      return Result.success()
    }

    val problem = BackgroundSync.begin(applicationContext, database.path)

    if (problem != null) {
      Log.w(TAG, "no background sync: $problem")

      return Result.success()
    }

    // A WebView lives on the main thread; this one waits for it.
    val main = Handler(Looper.getMainLooper())

    var page: WebView? = null

    main.post {
      try {
        page = openPage()
      } catch (e: Exception) {
        // Android may be updating its WebView: try again next period.
        Log.w(TAG, "background sync failed", e)

        done.countDown()
      }
    }

    try {
      done.await(9, TimeUnit.MINUTES)
    } finally {
      main.post { page?.destroy() }

      BackgroundSync.end()
    }

    NotesWidget.refresh(applicationContext)

    return Result.success()
  }

  /** Android wants the job to end (no network anymore, or it took too long). */
  override fun onStopped() {
    done.countDown()
  }

  // The page runs only the app's own files: every other address gets an empty 404.
  @SuppressLint("SetJavaScriptEnabled")
  private fun openPage(): WebView {
    val page = WebView(applicationContext)

    page.settings.javaScriptEnabled = true

    page.addJavascriptInterface(Native(), "Native")

    page.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
        val path = request.url.path.orEmpty()

        val file = if (request.url.host == HOST) BackgroundSync.asset(path) else null

        if (file == null) {
          return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArray(0).inputStream())
        }

        return WebResourceResponse(TYPES[path.substringAfterLast('.')] ?: "application/octet-stream", "utf-8", file.inputStream())
      }
    }

    page.loadUrl("https://$HOST/index.html")

    return page
  }

  /** What the page's `invoke` calls (background.js). Runs on a thread of the WebView's own. */
  private inner class Native {
    @JavascriptInterface
    fun invoke(cmd: String, args: String): String {
      val ok = when (cmd) {
        "background_done" -> done.countDown().let { null }
        "plugin:log|log" -> Log.w(TAG, JSONObject(args).optString("message")).let { null }
        "plugin:notification|is_permission_granted" -> NotificationManagerCompat.from(applicationContext).areNotificationsEnabled()
        "plugin:notification|batch" -> announce(JSONObject(args)).let { null }
        else -> return BackgroundSync.invoke(cmd, args)
      }

      return JSONObject().put("ok", ok ?: JSONObject.NULL).toString()
    }
  }

  /** The notices of features/sync/notify.ts, which the app itself hands to Tauri's plugin. */
  private fun announce(args: JSONObject) {
    val manager = applicationContext.getSystemService(NotificationManager::class.java)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val name = applicationContext.getString(R.string.sync_channel)

      manager.createNotificationChannel(NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_DEFAULT))
    }

    val notices = args.getJSONArray("notifications")

    for (i in 0 until notices.length()) {
      val notice = notices.getJSONObject(i)

      // The group is "note:<id>", or missing for a summary of many notes.
      val noteId = notice.optString("group").substringAfter("note:", "")

      val link = if (noteId.isEmpty()) null else Uri.parse("com.waraqa.app://note").buildUpon().appendQueryParameter("id", noteId).build()

      post(manager, notice.getInt("id"), notice.getString("title"), notice.getString("body"), link)
    }
  }

  private fun post(manager: NotificationManager, id: Int, title: String, body: String, link: Uri?) {
    val open = Intent(Intent.ACTION_VIEW, link, applicationContext, MainActivity::class.java)

    val tap = PendingIntent.getActivity(applicationContext, id, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    val notification = NotificationCompat.Builder(applicationContext, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_notify_sync)
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(tap)
      .setAutoCancel(true)
      .build()

    manager.notify(id, notification)
  }

  companion object {
    private const val TAG = "SyncCheckWorker"

    private const val CHANNEL = "remote_changes"

    private const val WORK = "remote-check"

    /** Never reached over the network: `openPage` answers for it. */
    private const val HOST = "background.localhost"

    private val TYPES = mapOf("html" to "text/html", "js" to "text/javascript", "css" to "text/css")

    /** Called when the app starts; keeps the existing schedule if there is one. */
    fun schedule(context: Context) {
      val request = PeriodicWorkRequestBuilder<SyncCheckWorker>(15, TimeUnit.MINUTES)
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .build()

      WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }
  }
}
