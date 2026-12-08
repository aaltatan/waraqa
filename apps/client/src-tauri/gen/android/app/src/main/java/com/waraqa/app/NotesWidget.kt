package com.waraqa.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.view.View
import android.widget.RemoteViews

/**
 * Home-screen widget: the notes of the group open in the app, one note at a time (tap the
 * paper's start or end edge for the previous or next one), lying on the next note's paper, with a
 * + button in the corner for a new note in that group. Phones have no floating notes, so this is
 * the Android counterpart of the desktop's notes.
 *
 * Two flippers move together on a flip: widget_stack (the notes) and widget_papers (the tilted
 * papers underneath, each the note after the one shown). Their animations are paired: the top
 * sheet slides off, the paper underneath rises into its place, and the note's text lands on it.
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

    manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_papers)
  }

  fun views(context: Context, widgetId: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.notes_widget)

    // A distinct data URI per widget, or Android reuses one adapter for every widget.
    val adapter = Intent(context, NotesWidgetService::class.java)
      .setData(Uri.parse("widget://$widgetId"))

    @Suppress("DEPRECATION")
    views.setRemoteAdapter(R.id.widget_stack, adapter)

    views.setEmptyView(R.id.widget_stack, R.id.widget_empty)

    // The papers underneath come from the same service, told apart by the URI's path.
    @Suppress("DEPRECATION")
    views.setRemoteAdapter(R.id.widget_papers, Intent(adapter).setData(Uri.parse("widget://$widgetId/papers")))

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

    // The group may have shrunk since the position was saved. Both flippers show the same index:
    // paper i is the note after note i.
    if (count > 0) {
      views.setDisplayedChild(R.id.widget_stack, shown(context, widgetId))

      views.setDisplayedChild(R.id.widget_papers, shown(context, widgetId))
    }

    // With one note there is no next one to lie underneath.
    views.setViewVisibility(R.id.widget_papers, if (count > 1) View.VISIBLE else View.GONE)

    // Tapping the paper opens the note it shows. A zone of the widget's own, not a click on the
    // flipper's card: flippers never report taps on their items, so per-card links don't fire.
    // Every flip redraws the widget, so the link follows the shown note.
    ids(context).getOrNull(shown(context, widgetId))?.let { id ->
      val note = Uri.parse("com.waraqa.app://note").buildUpon().appendQueryParameter("id", id).build()

      val tap = PendingIntent.getActivity(
        context,
        OPEN_CODE + widgetId,
        open(context, note),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

      views.setOnClickPendingIntent(R.id.widget_open, tap)
    }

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

    prefs.edit().putInt(position(id), (shown(context, id) + step).mod(count)).commit()

    // A full update, not showNext(): launchers drop partial flipper updates, and this also keeps
    // the widget's place when the launcher restarts.
    AppWidgetManager.getInstance(context).updateAppWidget(id, views(context, id))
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
     * saves them after each load, and a change redraws the widgets. Their count lets the edges
     * step and wrap around.
     */
    const val KEY_COLORS = "colors"

    /** The ids of those notes, in the same order ("id1,id2"), so a tap opens the shown one. */
    const val KEY_IDS = "ids"

    /** Request codes of the "open this note" taps start here, one per widget (+ uses 1). */
    private const val OPEN_CODE = 1000

    /** The name of the group the widgets show, or none for all notes (NotesWidgetService saves it). */
    const val KEY_GROUP = "group"

    private fun colors(context: Context): List<Int> =
      prefs(context).getString(KEY_COLORS, null).orEmpty().split(',').filter { it.isNotEmpty() }.map { it.toInt() }

    private fun ids(context: Context): List<String> =
      prefs(context).getString(KEY_IDS, null).orEmpty().split(',').filter { it.isNotEmpty() }

    /** The index of the note a widget shows (its saved position, kept inside the list). */
    private fun shown(context: Context, widgetId: Int): Int {
      val count = colors(context).size

      return if (count == 0) 0 else prefs(context).getInt(position(widgetId), 0) % count
    }

    /**
     * Redraws every widget once NotesWidgetService has loaded different notes (another count or
     * group), so the positions and the badge follow. A full update: launchers drop partial ones.
     */
    fun redraw(context: Context) {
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
