package com.waraqa.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.content.IntentCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Before super: the deep-link plugin reads the starting intent when it loads. An activity
    // restored after Android killed the app gets its task's old intent back, maybe a widget link
    // handled long ago: drop that, or reopening the app would open that note again.
    intent = if (savedInstanceState != null) Intent(Intent.ACTION_MAIN) else asDeepLink(intent)

    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    // Syncing while the app is closed (SyncCheckWorker.kt).
    SyncCheckWorker.schedule(this)

    setIconShortcuts()

    // Edge-to-edge apps aren't resized for the keyboard, so the note's formatting bar would sit under
    // it. Lift the page by the keyboard's full height: once lifted, the page no longer reaches the
    // navigation bar, so its own env(safe-area-inset-bottom) drops to 0 and there's no double gap.
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      view.setPadding(0, 0, 0, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
      insets
    }
  }

  override fun onNewIntent(intent: Intent) {
    val link = asDeepLink(intent)

    // Also the activity's intent: when Android restarts a killed app for a widget tap or a share,
    // the link arrives here before the deep-link plugin has loaded, and the plugin reads this when
    // it does (share.rs then picks it up as the launch link).
    setIntent(link)

    super.onNewIntent(link)
  }

  override fun onStop() {
    super.onStop()

    // Leaving the app: show its edits on the home-screen widget. Again a moment later, since the
    // page may still be saving the last keystrokes, and once more after the sync on leaving, which
    // can bring other devices' notes.
    NotesWidget.refresh(this)

    window.decorView.postDelayed({ NotesWidget.refresh(this) }, 2000)

    window.decorView.postDelayed({ NotesWidget.refresh(this) }, 8000)
  }

  override fun onDestroy() {
    super.onDestroy()

    // The page is gone, maybe in the middle of a sync round: the background may sync now.
    BackgroundSync.appClosed()
  }

  /**
   * The commands shown when the app's icon is touched and held, each a link handled in share.rs.
   * Set here rather than in a shortcuts.xml, because Android closes and restarts a running app to
   * open a shortcut listed there.
   */
  private fun setIconShortcuts() {
    val shortcuts = listOf(
      Triple("new", R.string.widget_new_note, R.drawable.shortcut_new),
      Triple("find", R.string.shortcut_find, R.drawable.shortcut_find),
      Triple("reminders", R.string.shortcut_reminders, R.drawable.shortcut_reminders),
    ).mapIndexed { rank, (link, label, icon) ->
      ShortcutInfoCompat.Builder(this, link)
        .setShortLabel(getString(label))
        .setIcon(IconCompat.createWithResource(this, icon))
        .setIntent(Intent(Intent.ACTION_VIEW, Uri.parse("com.waraqa.app://$link"), this, MainActivity::class.java))
        .setRank(rank)
        .build()
    }

    ShortcutManagerCompat.setDynamicShortcuts(this, shortcuts)
  }

  /**
   * A tapped notification arrives as a plain launch carrying the notification's JSON, whose group
   * is "reminder:<noteId>" or "note:<noteId>" (src/lib/androidNotification.ts). Opened as the link
   * the widget uses, so the note also opens when the tap starts the app.
   *
   * "Share → Waraqa" from another app arrives as ACTION_SEND, but the deep-link plugin only passes
   * on VIEW links: turn it into com.waraqa.app://share?text=… (handled in share.rs). A picture goes as
   * its address (image=content://…), which this activity may read for as long as it lives.
   */
  private fun asDeepLink(intent: Intent): Intent {
    // The key is spelled this way in the plugin (TauriNotificationManager.kt).
    intent.getStringExtra("LocalNotficationObject")?.let { json ->
      // Any app can start this activity, so the JSON may be anything.
      val noteId = runCatching { JSONObject(json).optString("group").substringAfter(':', "") }.getOrDefault("")

      return if (noteId.isEmpty()) intent else Intent(Intent.ACTION_VIEW, Uri.parse("com.waraqa.app://note").buildUpon().appendQueryParameter("id", noteId).build())
    }

    if (intent.action != Intent.ACTION_SEND) {
      return intent
    }

    val link = Uri.Builder().scheme("com.waraqa.app").authority("share")

    if (intent.type?.startsWith("image/") == true) {
      val image = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java) ?: return intent

      link.appendQueryParameter("image", image.toString())

      sharedText(intent)?.let { link.appendQueryParameter("text", it) }
    } else if (intent.type?.startsWith("text/") == true) {
      link.appendQueryParameter("text", sharedText(intent) ?: return intent)
    } else {
      return intent
    }

    return Intent(Intent.ACTION_VIEW, link.build())
  }

  private fun sharedText(intent: Intent): String? {
    val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return null

    // Browsers share a page as its title (subject) and its link (text).
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)

    return if (subject.isNullOrBlank() || text.startsWith(subject)) text else "$subject\n$text"
  }
}
