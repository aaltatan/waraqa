package com.waraqa.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews

/**
 * Home-screen widget: the notes of the group open in the app, one card at a time (swipe through
 * them), with a + button in the corner for a new note in that group. Phones have no floating notes,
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

    return views
  }

  private fun open(context: Context, link: Uri?): Intent =
    Intent(Intent.ACTION_VIEW, link, context, MainActivity::class.java)

  companion object {
    /** Reloads every widget's notes (after the app was used, so edits show up on the home screen). */
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)

      val ids = manager.getAppWidgetIds(ComponentName(context, NotesWidget::class.java))

      if (ids.isNotEmpty()) {
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_stack)
      }
    }
  }
}
