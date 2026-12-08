package com.waraqa.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import android.os.Build
import android.util.Log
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
import java.util.concurrent.TimeUnit

/** The Rust side of the check (src-tauri/src/background.rs). */
object RemoteCheck {
  init {
    System.loadLibrary("client_lib")
  }

  @JvmStatic external fun check(context: Context, deviceId: String, seenJson: String): String
}

/**
 * While the app is closed, about every 15 minutes (Android's minimum): asks Google Drive which notes
 * other devices changed and shows a notification. It only reads: the app applies the changes when it
 * next syncs (docs/decisions/0019-android-background-check.md).
 */
class SyncCheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    try {
      check()
    } catch (e: Exception) {
      // Offline, signed out, a database the app is migrating: try again next period.
      Log.w(TAG, "background check failed", e)
    }

    return Result.success()
  }

  private class Local(val deviceId: String, val read: JSONObject, val notify: Boolean, val lang: String, val notes: Set<String>)

  /** What the app keeps in notes.db (features/sync/store.ts and settings.ts). Read-only, like the widget. */
  private fun readLocal(): Local? {
    val file = File(applicationContext.dataDir, "notes.db")

    if (!file.exists()) {
      return null
    }

    val flags = SQLiteDatabase.OPEN_READONLY or SQLiteDatabase.NO_LOCALIZED_COLLATORS

    SQLiteDatabase.openDatabase(file.path, null, flags).use { db ->
      fun value(table: String, key: String): String? =
        db.rawQuery("SELECT value FROM $table WHERE key = ?", arrayOf(key)).use { c -> if (c.moveToFirst()) c.getString(0) else null }

      val deviceId = value("sync_state", "device_id") ?: return null

      val state = JSONObject(value("sync_state", "state") ?: return null)

      // Not syncing yet: the first sync brings every note, nothing to announce.
      if (!state.optBoolean("started")) {
        return null
      }

      val device = JSONObject(value("device_settings", "all") ?: "{}")

      val prefs = JSONObject(value("settings", "all") ?: "{}")

      val notes = db.rawQuery("SELECT id FROM notes", null).use { c ->
        generateSequence { if (c.moveToNext()) c.getString(0) else null }.toSet()
      }

      return Local(
        deviceId,
        state.optJSONObject("read") ?: JSONObject(),
        device.optBoolean("notifyRemote", true),
        prefs.optString("language", "en"),
        notes,
      )
    }
  }

  private fun check() {
    // The app is open: it syncs and notifies by itself.
    if (ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
      return
    }

    val local = readLocal() ?: return

    if (!local.notify || !NotificationManagerCompat.from(applicationContext).areNotificationsEnabled()) {
      return
    }

    val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // What the app has read, or this worker has already announced, whichever is further along.
    val seen = JSONObject(prefs.getString(SEEN, null) ?: "{}")

    for (device in local.read.keys()) {
      if (local.read.getLong(device) > seen.optLong(device)) {
        seen.put(device, local.read.getLong(device))
      }
    }

    val reply = JSONObject(RemoteCheck.check(applicationContext, local.deviceId, seen.toString()))

    if (reply.has("error")) {
      Log.w(TAG, "background check: ${reply.getString("error")}")

      return
    }

    val names = reply.getJSONObject("names")

    val texts = TEXTS[local.lang] ?: TEXTS.getValue("en")

    // One entry per note: the latest batch's version wins.
    val notes = LinkedHashMap<String, JSONObject>()

    val list = reply.getJSONArray("notes")

    for (i in 0 until list.length()) {
      val note = list.getJSONObject(i)

      notes.remove(note.getString("id"))

      notes[note.getString("id")] = note
    }

    if (notes.isNotEmpty()) {
      announce(notes.values.toList(), names, local.notes, texts)
    }

    prefs.edit().putString(SEEN, reply.getJSONObject("seen").toString()).apply()
  }

  private fun announce(notes: List<JSONObject>, names: JSONObject, existing: Set<String>, texts: Map<String, String>) {
    val manager = applicationContext.getSystemService(NotificationManager::class.java)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, texts.getValue("channel"), NotificationManager.IMPORTANCE_DEFAULT))
    }

    fun deviceName(note: JSONObject) = names.optString(note.getString("device"), texts.getValue("anotherDevice"))

    fun title(note: JSONObject) = if (note.isNull("title") || note.getString("title").isBlank()) texts.getValue("untitled") else note.getString("title")

    // Same rule as features/sync/notify.ts: one per note, or one summary per device past 3.
    if (notes.size <= 3) {
      for (note in notes) {
        val id = note.getString("id")

        val body = texts.getValue(if (id in existing) "edited" else "new").replace("{device}", deviceName(note))

        post(manager, notificationId("sync:$id"), title(note), body, Uri.parse("com.waraqa.app://note").buildUpon().appendQueryParameter("id", id).build())
      }

      return
    }

    for ((device, group) in notes.groupBy { it.getString("device") }) {
      val heading = texts.getValue("many").replace("{count}", group.size.toString()).replace("{device}", deviceName(group[0]))

      post(manager, notificationId("sync-device:$device"), heading, group.joinToString(" · ") { title(it) }, null)
    }
  }

  /** notificationId in src/lib/ids.ts, so the app's own notification for a note and this one replace each other. */
  private fun notificationId(key: String) = key.hashCode() and 0x7fffffff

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

    private const val PREFS = "sync_check"

    private const val SEEN = "seen"

    private const val CHANNEL = "remote_changes"

    private const val WORK = "remote-check"

    // The app's own strings (src/i18n) aren't reachable from here; keep these in step with sync.notify*.
    private val TEXTS = mapOf(
      "en" to mapOf(
        "channel" to "Changes from other devices",
        "new" to "New note on {device}",
        "edited" to "Edited on {device}",
        "many" to "{count} notes changed on {device}",
        "untitled" to "Untitled",
        "anotherDevice" to "another device",
      ),
      "ar" to mapOf(
        "channel" to "تغييرات من أجهزة أخرى",
        "new" to "ملاحظة جديدة على {device}",
        "edited" to "عُدّلت على {device}",
        "many" to "تغيّرت {count} ملاحظات على {device}",
        "untitled" to "بلا عنوان",
        "anotherDevice" to "جهاز آخر",
      ),
    )

    /** Called when the app starts; keeps the existing schedule if there is one. */
    fun schedule(context: Context) {
      val request = PeriodicWorkRequestBuilder<SyncCheckWorker>(15, TimeUnit.MINUTES)
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .build()

      WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }
  }
}
