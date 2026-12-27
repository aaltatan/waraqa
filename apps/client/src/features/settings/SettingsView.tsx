import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { isMobile } from "../../lib/platform";
import { acceleratorFromEvent, useHotkeyFailures } from "../desktop/hotkeys";
import { BackupSection } from "../backup/BackupSection";
import { SyncSection } from "../sync/SyncSection";
import { TagsSection } from "../tags/TagsSection";
import { TemplatesSection } from "../notes/TemplatePicker";
import { colorHex, FONT_SIZES, FONTS, PALETTE_NAMES, PALETTE_SET_NAMES } from "../notes/colors";
import { WrapSection } from "./WrapSection";
import { ACCENT_NAMES, FORMAT_BAR, HOTKEY_ACTIONS, REMINDER_SOUNDS, saveDevice, savePrefs, useSettings, useT, type Prefs } from "./settings";

const field = "rounded border border-gray-300 bg-white px-2 py-1";

/** Reminder sound → Sound file…: a .wav the scheduler plays itself (src-tauri/src/reminders.rs). */
async function pickSoundFile() {
  const path = await open({ multiple: false, directory: false, filters: [{ name: "WAV", extensions: ["wav"] }] });

  if (path) {
    await saveDevice({ reminderSound: "File", reminderSoundFile: path });
  }
}

export function SettingsView() {
  const t = useT();

  const { prefs, device, dark } = useSettings();

  const failed = useHotkeyFailures((s) => s.failed);

  const [autostart, setAutostart] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isMobile) {
      void isEnabled().then(setAutostart);
    }
  }, []);

  async function toggleAutostart(on: boolean) {
    await (on ? enable() : disable());

    setAutostart(await isEnabled());
  }

  return (
    // Sections are set apart here, once, so each section file only says what it holds.
    <div className="max-w-xl [&>section]:space-y-3 [&>section+section]:border-t [&>section+section]:border-gray-200 [&>section+section]:pt-6 [&>section]:pb-6 [&>section>h2]:text-base [&>section>h2]:font-semibold">
      <section className="space-y-3">
        <h2 className="font-semibold">{t("settings.general")}</h2>

        <label className="flex items-center gap-3">
          <span className="w-32">{t("settings.language")}</span>

          <select
            value={prefs.language}
            onChange={(e) => void savePrefs({ language: e.target.value as "en" | "ar" })}
            className={field}
          >
            <option value="en">English</option>

            <option value="ar">العربية</option>
          </select>
        </label>

        <label className="flex items-center gap-3">
          <span className="w-32">{t("settings.theme")}</span>

          <select
            value={prefs.theme}
            onChange={(e) => void savePrefs({ theme: e.target.value as Prefs["theme"] })}
            className={field}
          >
            <option value="system">{t("settings.themeSystem")}</option>

            <option value="light">{t("settings.themeLight")}</option>

            <option value="dark">{t("settings.themeDark")}</option>
          </select>
        </label>

        <label className="flex items-center gap-3">
          <span className="w-32">{t("settings.palette")}</span>

          <select
            value={prefs.palette}
            onChange={(e) => void savePrefs({ palette: e.target.value as Prefs["palette"] })}
            className={field}
          >
            {PALETTE_SET_NAMES.map((p) => (
              <option key={p} value={p}>
                {t(`settings.palette.${p}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-3">
          <span className="w-32">{t("settings.accent")}</span>

          <select
            value={prefs.accent}
            onChange={(e) => void savePrefs({ accent: e.target.value as Prefs["accent"] })}
            className={field}
          >
            {ACCENT_NAMES.map((a) => (
              <option key={a} value={a}>
                {t(`settings.accent.${a}`)}
              </option>
            ))}
          </select>

          <span className="size-4 rounded-full bg-accent" aria-hidden />
        </label>

        {!isMobile && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={prefs.roundedNotes}
              onChange={(e) => void savePrefs({ roundedNotes: e.target.checked })}
            />

            {t("settings.roundedNotes")}
          </label>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">{t("settings.newNotes")}</h2>

        <div className="flex items-center gap-3">
          <span className="w-32">{t("note.color")}</span>

          <div className="flex gap-1.5">
            {PALETTE_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                title={t(`color.${name}`)}
                aria-label={t(`color.${name}`)}
                aria-pressed={prefs.noteColor === name}
                onClick={() => void savePrefs({ noteColor: name })}
                className="size-6 rounded-full border border-black/20 aria-pressed:ring-2 aria-pressed:ring-gray-700"
                style={{ backgroundColor: colorHex(name, dark, prefs.palette) }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-32">{t("note.font")}</span>

          <select
            value={prefs.noteFontFamily}
            onChange={(e) => void savePrefs({ noteFontFamily: e.target.value })}
            className={field}
          >
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>

          <select
            aria-label={t("note.fontSize")}
            value={prefs.noteFontSize}
            onChange={(e) => void savePrefs({ noteFontSize: Number(e.target.value) })}
            className={field}
          >
            {FONT_SIZES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </section>

      <WrapSection />

      {/* Autostart and fading apply to desktop notes. */}
      {!isMobile && (
        <section className="space-y-3">
          <h2 className="font-semibold">{t("settings.thisComputer")}</h2>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={autostart ?? false}
              disabled={autostart === null}
              onChange={(e) => void toggleAutostart(e.target.checked)}
            />

            {t("settings.autostart")}
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={device.fadeUnfocused}
              onChange={(e) => void saveDevice({ fadeUnfocused: e.target.checked })}
            />

            {t("settings.fade")}
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={device.noteShadow}
              onChange={(e) => void saveDevice({ noteShadow: e.target.checked })}
            />

            {t("settings.noteShadow")}
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={device.hoverButtons}
              onChange={(e) => void saveDevice({ hoverButtons: e.target.checked })}
            />

            {t("settings.hoverButtons")}
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={device.showTitle}
              onChange={(e) => void saveDevice({ showTitle: e.target.checked })}
            />

            {t("settings.showTitle")}
          </label>

          <label className="flex items-center gap-3">
            <span>{t("settings.formatBar")}</span>

            <select
              value={device.formatBar}
              onChange={(e) => void saveDevice({ formatBar: e.target.value as typeof device.formatBar })}
              className={field}
            >
              {FORMAT_BAR.map((v) => (
                <option key={v} value={v}>
                  {t(`settings.formatBar.${v}`)}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-3">
              <span>{t("settings.reminderSound")}</span>

              <select
                value={device.reminderSound}
                onChange={(e) => {
                  const sound = e.target.value as typeof device.reminderSound;

                  // Choosing "Sound file…" asks for the file; cancelling keeps the old sound.
                  void (sound === "File" ? pickSoundFile() : saveDevice({ reminderSound: sound }));
                }}
                className={field}
              >
                {REMINDER_SOUNDS.map((v) => (
                  <option key={v} value={v}>
                    {t(`settings.reminderSound.${v}`)}
                  </option>
                ))}
              </select>
            </label>

            {device.reminderSound === "File" && (
              <button
                type="button"
                onClick={() => void pickSoundFile()}
                title={device.reminderSoundFile}
                className={`${field} max-w-60 truncate`}
              >
                {device.reminderSoundFile.split(/[\\/]/).pop() || t("settings.reminderSound.choose")}
              </button>
            )}
          </div>
        </section>
      )}

      <SyncSection />

      <TagsSection />

      <TemplatesSection />

      <BackupSection />

      {/* Global hotkeys exist on Windows only. */}
      {!isMobile && (
        <section className="space-y-3">
          <h2 className="font-semibold">{t("settings.hotkeys")}</h2>

          <p className="text-sm text-gray-500">{t("settings.hotkeyHint")}</p>

          {HOTKEY_ACTIONS.map((action) => (
            <label key={action} className="flex items-center gap-3">
              <span className="w-48">{t(`hotkey.${action}`)}</span>

              <input
                readOnly
                dir="ltr"
                value={device.hotkeys[action]}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    return;
                  }

                  e.preventDefault();

                  const accelerator = e.key === "Backspace" ? "" : acceleratorFromEvent(e);

                  if (accelerator !== null) {
                    void saveDevice({ hotkeys: { ...device.hotkeys, [action]: accelerator } });
                  }
                }}
                className={`${field} w-44 text-center`}
              />
            </label>
          ))}

          {failed.map((keys) => (
            <p key={keys} role="alert" className="text-sm text-red-700">
              {t("settings.hotkeyFailed", { keys })}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
