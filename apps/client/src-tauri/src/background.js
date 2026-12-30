// Runs before the page's own scripts in the background sync's page (background.rs). It stands in for
// Tauri: `invoke` goes to Kotlin (SyncCheckWorker.kt), and events stay inside this page.
(() => {
  const callbacks = [];

  const listeners = {};

  const local = {
    "plugin:event|listen": ({ event, handler }) => {
      (listeners[event] ??= []).push(handler);

      return handler;
    },
    "plugin:event|emit": ({ event, payload }) => {
      for (const id of listeners[event] ?? []) {
        callbacks[id]({ event, id, payload });
      }

      return null;
    },
  };

  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "background" }, currentWebview: { label: "background", windowLabel: "background" } },
    transformCallback: (callback) => callbacks.push(callback) - 1,
    // shortcut: a call blocks this page until it's answered, so downloads run one by one; answer
    // later through a callback if a background round takes too long.
    invoke: async (cmd, args = {}) => {
      if (local[cmd]) {
        return local[cmd](args);
      }

      const reply = JSON.parse(Native.invoke(cmd, JSON.stringify(args)));

      if ("error" in reply) {
        throw reply.error;
      }

      return reply.ok;
    },
  };

  // Android's WebView has no Notification; "default" makes the plugin ask through `invoke`.
  window.Notification = { permission: "default" };
})();
