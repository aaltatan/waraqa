package com.waraqa.app

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.database.sqlite.SQLiteDatabase
import android.graphics.Color
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONObject
import java.io.File
import kotlin.math.pow

/**
 * Feeds NotesWidget's two flippers: the cards of the notes in the group open in the app, or (for a
 * "widget://<id>/papers" URI) the tilted papers underneath them, paper i in the color of note i + 1.
 */
class NotesWidgetService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
    Factory(applicationContext, papers = intent.data?.path == "/papers")
}

private class Card(val id: String, val title: String, val body: String, val color: String)

private class Factory(private val context: Context, private val papers: Boolean) : RemoteViewsService.RemoteViewsFactory {
  private var cards = emptyList<Card>()

  /** The name of the group the cards come from, or null for all notes (the widget's badge). */
  private var groupName: String? = null

  override fun onCreate() {}

  override fun onDestroy() {}

  override fun onDataSetChanged() {
    cards = try {
      loadCards()
    } catch (e: Exception) {
      // A database the app is migrating, or not created yet: show nothing rather than crash.
      Log.w("NotesWidget", "could not read notes", e)

      emptyList()
    }

    // The cards' factory alone keeps NotesWidget's record, so a change redraws the widget once.
    if (papers) {
      return
    }

    // NotesWidget steps through these (their count), opens the shown one's id on a tap, and its
    // badge names the group.
    val colors = cards.joinToString(",") { colorOf(it.color).toString() }

    val ids = cards.joinToString(",") { it.id }

    val prefs = NotesWidget.prefs(context)

    val changed = prefs.getString(NotesWidget.KEY_COLORS, null) != colors ||
      prefs.getString(NotesWidget.KEY_IDS, null) != ids ||
      prefs.getString(NotesWidget.KEY_GROUP, null) != groupName

    if (changed) {
      prefs.edit()
        .putString(NotesWidget.KEY_COLORS, colors)
        .putString(NotesWidget.KEY_IDS, ids)
        .putString(NotesWidget.KEY_GROUP, groupName)
        .commit()

      NotesWidget.redraw(context)
    }
  }

  /**
   * Reads the app's own SQLite file (tauri-plugin-sql keeps "sqlite:notes.db" in the app's data
   * folder). Read-only: the app stays the only writer.
   */
  private fun loadCards(): List<Card> {
    val file = File(context.dataDir, "notes.db")

    if (!file.exists()) {
      return emptyList()
    }

    val flags = SQLiteDatabase.OPEN_READONLY or SQLiteDatabase.NO_LOCALIZED_COLLATORS

    SQLiteDatabase.openDatabase(file.path, null, flags).use { db ->
      // The group open in the app (MobileApp saves it as visibleGroup); null = all notes.
      val group = db.rawQuery("SELECT value FROM device_settings WHERE key = 'all'", null).use { c ->
        val settings = if (c.moveToFirst()) JSONObject(c.getString(0)) else JSONObject()

        // optString turns a JSON null into "null", so check for it first.
        if (settings.isNull("visibleGroup")) null else settings.getString("visibleGroup")
      }

      groupName = group?.let {
        db.rawQuery("SELECT name FROM groups WHERE id = ?", arrayOf(it)).use { c -> if (c.moveToFirst()) c.getString(0) else null }
      }

      var sql = "SELECT id, title, content_text, color FROM notes WHERE trashed_at IS NULL AND archived_at IS NULL"

      if (group != null) {
        sql += " AND group_id = ?"
      }

      sql += " ORDER BY pinned DESC, updated_at DESC LIMIT 50"

      return db.rawQuery(sql, group?.let { arrayOf(it) }).use { c ->
        generateSequence { if (c.moveToNext()) c else null }
          .map { Card(c.getString(0), c.getString(1), c.getString(2), c.getString(3)) }
          .toList()
      }
    }
  }

  override fun getCount() = cards.size

  override fun getViewAt(position: Int): RemoteViews {
    if (papers) {
      val views = RemoteViews(context.packageName, R.layout.notes_widget_paper)

      views.setInt(R.id.widget_paper_fill, "setColorFilter", colorOf(cards[(position + 1) % cards.size].color))

      return views
    }

    val card = cards[position]

    val views = RemoteViews(context.packageName, R.layout.notes_widget_card)

    // Untitled notes show their first line as the title, as the app's cards do.
    val text = card.body.trim()

    val title = card.title.ifBlank { text.lineSequence().firstOrNull().orEmpty() }

    val body = if (card.title.isBlank()) text.substringAfter('\n', "").trim() else text

    val background = colorOf(card.color)

    val foreground = readableText(background)

    views.setInt(R.id.widget_card_fill, "setColorFilter", background)

    views.setTextViewText(R.id.widget_title, title)

    views.setTextColor(R.id.widget_title, foreground)

    views.setTextViewText(R.id.widget_body, body)

    views.setTextColor(R.id.widget_body, foreground)

    views.setTextViewText(R.id.widget_position, context.getString(R.string.widget_position, position + 1, cards.size))

    views.setTextColor(R.id.widget_position, foreground)

    // With one note there is nothing to flip to, so the arrows would only mislead.
    val arrows = if (cards.size > 1) View.VISIBLE else View.GONE

    for (arrow in arrayOf(R.id.widget_previous_icon, R.id.widget_next_icon)) {
      views.setInt(arrow, "setColorFilter", foreground)

      views.setViewVisibility(arrow, arrows)
    }

    views.setViewVisibility(R.id.widget_position, arrows)

    return views
  }

  /** Same colors as features/notes/colors.ts: a preset name, or a custom "#rrggbb". */
  private fun colorOf(color: String): Int {
    // shortcut: follows the phone's dark mode, not the app's own theme setting; read prefs.theme if asked.
    val dark = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    val hex = (if (dark) DARK_PALETTE else PALETTE)[color] ?: color

    return try {
      Color.parseColor(hex)
    } catch (e: IllegalArgumentException) {
      Color.parseColor(PALETTE.getValue("yellow"))
    }
  }

  /** Dark or light text, whichever has more contrast (readableTextColor in colors.ts). */
  private fun readableText(background: Int): Int {
    fun channel(c: Int): Double {
      val v = c / 255.0

      return if (v <= 0.03928) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
    }

    val l = 0.2126 * channel(Color.red(background)) + 0.7152 * channel(Color.green(background)) +
      0.0722 * channel(Color.blue(background))

    return if ((l + 0.05) / 0.05 >= 1.05 / (l + 0.05)) Color.parseColor("#1f1f1f") else Color.WHITE
  }

  override fun getLoadingView(): RemoteViews? = null

  override fun getViewTypeCount() = 1

  override fun getItemId(position: Int) = cards[position].id.hashCode().toLong()

  override fun hasStableIds() = true

  companion object {
    val PALETTE = mapOf(
      "yellow" to "#fff3a3", "green" to "#ccf2c2", "blue" to "#cbe4ff", "pink" to "#ffd3e4",
      "purple" to "#e3d4ff", "orange" to "#ffd9a6", "gray" to "#e2e2e2", "white" to "#ffffff",
    )

    val DARK_PALETTE = mapOf(
      "yellow" to "#4f4720", "green" to "#2b472a", "blue" to "#253a52", "pink" to "#522b3c",
      "purple" to "#3d3157", "orange" to "#573b1f", "gray" to "#3a3a3c", "white" to "#2c2c2e",
    )
  }
}
