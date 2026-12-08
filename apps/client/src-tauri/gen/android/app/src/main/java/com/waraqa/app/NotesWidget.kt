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
import android.widget.RemoteViews

/**
 * Home-screen widget: the notes of the group open in the app as a stack of cards (flick up or
 * down to go through them, tap one to open it), with the group's name as a badge and a + button
 * for a new note in that group. Phones have no floating notes, so this is the Android counterpart
 * of the desktop's notes.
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

  private fun views(context: Context, widgetId: Int): RemoteViews {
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

    // The group these notes come from, as a badge pinned to the top corner.
    views.setTextViewText(R.id.widget_group, prefs(context).getString(KEY_GROUP, null) ?: context.getString(R.string.widget_all_notes))

    return views
  }

  private fun open(context: Context, link: Uri?): Intent =
    Intent(Intent.ACTION_VIEW, link, context, MainActivity::class.java)

  companion object {
    /** The name of the group the widgets show, or none for all notes (NotesWidgetService saves it). */
    const val KEY_GROUP = "group"

    fun prefs(context: Context): SharedPreferences = context.getSharedPreferences("notes_widget", Context.MODE_PRIVATE)

    /**
     * Redraws every widget once NotesWidgetService has found another group, so the badge
     * follows. A full update: launchers drop partial ones.
     */
    fun redraw(context: Context) {
      val manager = AppWidgetManager.getInstance(context)

      for (id in manager.getAppWidgetIds(ComponentName(context, NotesWidget::class.java))) {
        manager.updateAppWidget(id, NotesWidget().views(context, id))
      }
    }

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
