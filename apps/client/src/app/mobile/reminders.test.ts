import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  active: vi.fn(),
  pending: vi.fn(),
  cancel: vi.fn(),
  removeActive: vi.fn(),
  Schedule: {
    at: (date: Date, repeating: boolean, allowWhileIdle: boolean) => ({ at: { date, repeating, allowWhileIdle } }),
  },
}));

vi.mock("@tauri-apps/plugin-notification", () => plugin);

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

vi.mock("../../features/reminders/reminders", () => ({
  dueAt: (r: { fire_at: number }) => r.fire_at,
  listPending: vi.fn(),
}));

vi.mock("../../features/settings/settings", () => ({
  useSettings: { getState: () => ({ prefs: { language: "en" } }) },
}));

const { invoke } = await import("@tauri-apps/api/core");

const { listPending } = await import("../../features/reminders/reminders");

const { notificationId } = await import("../../lib/ids");

const { scheduleMobileReminders } = await import("./reminders");

const reminder = (id: string, inMs: number) =>
  ({ id, note_id: `note-${id}`, title: "Call", fire_at: Date.now() + inMs }) as Awaited<
    ReturnType<typeof listPending>
  >[number];

/** What getActive in the plugin's NotificationPlugin.kt returns: no `extra`. */
const shown = (id: number, group: string | null) => ({
  id,
  tag: null,
  title: "t",
  body: "b",
  group,
  groupSummary: false,
  data: {},
});

type Sent = { notifications: { id: number; group: string; sourceJson: string }[] };

const scheduled = () =>
  vi
    .mocked(invoke)
    .mock.calls.filter(([command]) => command === "plugin:notification|batch")
    .flatMap(([, args]) => (args as Sent).notifications);

beforeEach(() => {
  vi.clearAllMocks();

  plugin.active.mockResolvedValue([]);

  plugin.pending.mockResolvedValue([]);

  vi.mocked(listPending).mockResolvedValue([]);
});

describe("Android reminders", () => {
  it("schedules while another notification is showing, and leaves that one alone", async () => {
    plugin.active.mockResolvedValue([shown(5, "note:n9"), shown(6, null)]);

    vi.mocked(listPending).mockResolvedValue([reminder("r1", 60_000)]);

    await scheduleMobileReminders();

    expect(scheduled().map((n) => n.id)).toEqual([notificationId("r1")]);

    expect(plugin.removeActive).not.toHaveBeenCalled();
  });

  it("clears a shown reminder finished elsewhere, but not one still due", async () => {
    const due = notificationId("r1");

    plugin.active.mockResolvedValue([shown(due, "reminder:note-r1"), shown(7, "reminder:note-r2")]);

    vi.mocked(listPending).mockResolvedValue([reminder("r1", -60_000)]);

    await scheduleMobileReminders();

    expect(plugin.removeActive).toHaveBeenCalledWith([{ id: 7, tag: null }]);

    expect(scheduled()).toEqual([]);
  });

  it("cancels saved alarms of reminders that are gone", async () => {
    plugin.pending.mockResolvedValue([{ id: 8 }]);

    await scheduleMobileReminders();

    expect(plugin.cancel).toHaveBeenCalledWith([8]);
  });

  it("saves what Android needs to restore the alarm after a restart and open the note on a tap", async () => {
    vi.mocked(listPending).mockResolvedValue([reminder("r1", 60_000)]);

    await scheduleMobileReminders();

    // The plugin saves sourceJson, and on boot builds the alarm again from it.
    const saved = JSON.parse(scheduled()[0].sourceJson) as { id: number; sourceJson: string; schedule: unknown };

    const alarm = { id: notificationId("r1"), group: "reminder:note-r1", schedule: { at: { allowWhileIdle: true } } };

    expect(saved).toMatchObject(alarm);

    expect(JSON.parse(saved.sourceJson)).toMatchObject(alarm);

    expect(saved).not.toHaveProperty("extra");
  });
});
