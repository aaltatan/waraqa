package com.waraqa.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.widget.RemoteViews

/**
 * Home-screen widget: the notes of the group open in the app, one note at a time (tap the
 * paper's start or end edge for the previous or next one), with a + button in the corner for a new note in that group. Phones have no floating notes,
 * so this is the Android counterpart of the desktop's notes.
 *
 * Taps open the app through deep links (com.waraqa.app://note?id=… and com.waraqa.app://new),
 * handled in share.rs like a share.
 */
class NotesWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) {
      manager.updateAppWidget(id, views(context, id))
    }

    manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_stack)
  }

  /** [behind]: the note whose paper lies behind, when it isn't simply the next one (mid-flip). */
  fun views(context: Context, widgetId: Int, behind: Int? = null): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.notes_widget)

    // A distinct data URI per widget, or Android reuses one adapter for every widget.
    val adapter = Intent(context, NotesWidgetService::class.java)
      .setData(Uri.parse("widget://$widgetId"))

    @Suppress("DEPRECATION")
    views.setRemoteAdapter(R.id.widget_stack, adapter)

    views.setEmptyView(R.id.widget_stack, R.id.widget_empty)

    // Each card fills in its own note link (NotesWidgetService); the template must stay mutable.
    val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0

    views.setPendingIntentTemplate(
      R.id.widget_stack,
      PendingIntent.getActivity(context, 0, open(context, null), PendingIntent.FLAG_UPDATE_CURRENT or mutable),
    )

    val add = PendingIntent.getActivity(
      context,
      1,
      open(context, Uri.parse("com.waraqa.app://new")),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    views.setOnClickPendingIntent(R.id.widget_add, add)

    views.setOnClickPendingIntent(R.id.widget_empty, add)

    views.setOnClickPendingIntent(R.id.widget_previous, flip(context, widgetId, ACTION_PREVIOUS))

    views.setOnClickPendingIntent(R.id.widget_next, flip(context, widgetId, ACTION_NEXT))

    val count = colors(context).size

    // The group may have shrunk since the position was saved.
    if (count > 0) {
      views.setDisplayedChild(R.id.widget_stack, shown(context, widgetId))
    }

    nextPaper(context, widgetId, views, behind)

    // The group these notes come from, as a badge pinned to the paper's top corner.
    views.setTextViewText(R.id.widget_group, prefs(context).getString(KEY_GROUP, null) ?: context.getString(R.string.widget_all_notes))

    return views
  }

  /** Edge taps come back here: show the previous or next note of that widget. */
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)

    if (id == AppWidgetManager.INVALID_APPWIDGET_ID || intent.action !in setOf(ACTION_PREVIOUS, ACTION_NEXT)) {
      super.onReceive(context, intent)

      return
    }

    val prefs = prefs(context)

    val count = colors(context).size

    if (count == 0) {
      return
    }

    val step = if (intent.action == ACTION_NEXT) 1 else -1

    val old = shown(context, id)

    prefs.edit().putInt(position(id), (old + step).mod(count)).commit()

    // While the note lifts into place, the paper behind keeps showing what lay there (the note
    // now lifting, for next): repainting it at once would show the note after it too early.
    val manager = AppWidgetManager.getInstance(context)

    // A full update, not showNext(): launchers drop partial flipper updates, and this also keeps
    // the widget's place when the launcher restarts.
    manager.updateAppWidget(id, views(context, id, behind = old + 1))

    // Then lay the following note behind it, once the flip has settled (scaled like the
    // animation itself by the phone's animation speed setting).
    val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)

    val pending = goAsync()

    Handler(Looper.getMainLooper()).postDelayed({
      manager.updateAppWidget(id, views(context, id))

      pending.finish()
    }, (FLIP_MS * scale).toLong())
  }

  private fun flip(context: Context, widgetId: Int, action: String): PendingIntent {
    val intent = Intent(context, NotesWidget::class.java)
      .setAction(action)
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)

    // A distinct request code per widget and direction, or the PendingIntents replace each other.
    val code = widgetId * 2 + if (action == ACTION_NEXT) 1 else 0

    return PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun open(context: Context, link: Uri?): Intent =
    Intent(Intent.ACTION_VIEW, link, context, MainActivity::class.java)

  companion object {
    private const val ACTION_PREVIOUS = "com.waraqa.app.widget.PREVIOUS"

    private const val ACTION_NEXT = "com.waraqa.app.widget.NEXT"

    /**
     * The colors of the notes the widgets show, in order ("-256,-3355444"): NotesWidgetService
     * saves them after each load. Their count lets the edges step and wrap around, and the next
     * one tints the paper behind.
     */
    const val KEY_COLORS = "colors"

    /** The name of the group the widgets show, or none for all notes (NotesWidgetService saves it). */
    const val KEY_GROUP = "group"

    /** How long a flip takes to settle (widget_note_in), before the paper behind is repainted. */
    private const val FLIP_MS = 560L

    private fun colors(context: Context): List<Int> =
      prefs(context).getString(KEY_COLORS, null).orEmpty().split(',').filter { it.isNotEmpty() }.map { it.toInt() }

    /** The index of the note a widget shows (its saved position, kept inside the list). */
    private fun shown(context: Context, widgetId: Int): Int {
      val count = colors(context).size

      return if (count == 0) 0 else prefs(context).getInt(position(widgetId), 0) % count
    }

    /** Tints the paper behind with the next note's color, or hides it when there is no other note. */
    private fun nextPaper(context: Context, widgetId: Int, views: RemoteViews, behind: Int? = null) {
      val colors = colors(context)

      val visibility = if (colors.size > 1) View.VISIBLE else View.GONE

      views.setViewVisibility(R.id.widget_next_paper, visibility)

      views.setViewVisibility(R.id.widget_next_paper_edge, visibility)

      if (colors.size > 1) {
        views.setInt(R.id.widget_next_paper, "setColorFilter", colors[(behind ?: (shown(context, widgetId) + 1)).mod(colors.size)])
      }
    }

    /**
     * Repaints every widget once NotesWidgetService has loaded different notes, so the paper
     * behind shows the new next one. A full update: launchers drop partial ones.
     */
    fun updateNextPapers(context: Context) {
      val manager = AppWidgetManager.getInstance(context)

      for (id in manager.getAppWidgetIds(ComponentName(context, NotesWidget::class.java))) {
        manager.updateAppWidget(id, NotesWidget().views(context, id))
      }
    }

    /** Each widget's shown note, as an index into the list NotesWidgetService loads. */
    private fun position(widgetId: Int) = "position_$widgetId"

    fun prefs(context: Context): SharedPreferences = context.getSharedPreferences("notes_widget", Context.MODE_PRIVATE)

    /** Reloads every widget's notes (after the app was used, so edits show up on the home screen). */
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)

      val ids = manager.getAppWidgetIds(ComponentName(context, NotesWidget::class.java))

      // A full update, not only the notes: after an app update Android keeps showing the old
      // version's views (with its old buttons) until the provider sends new ones.
      if (ids.isNotEmpty()) {
        NotesWidget().onUpdate(context, manager, ids)
      }
    }
  }
}
