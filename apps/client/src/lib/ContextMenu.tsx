import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { Icon, type IconName } from "./Icon";
import { isMobile } from "./platform";

export type MenuItem = {
  label: string;
  icon: IconName;
  danger?: boolean;
  /** Shown at the end of the row, e.g. "Ctrl+D" (the caller handles the key itself). */
  shortcut?: string;
  onSelect: () => void;
};

type Menu = { x: number; y: number; items: MenuItem[] };

/** A right-click menu: pass `open` to `onContextMenu` and render `element`. */
export function useContextMenu() {
  const [menu, setMenu] = useState<Menu | null>(null);

  const open = (e: MouseEvent, items: MenuItem[]) => {
    e.preventDefault();

    // The innermost element's menu wins over its parents' menus.
    e.stopPropagation();

    setMenu({ x: e.clientX, y: e.clientY, items });
  };

  const element = menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />;

  return { open, element };
}

function ContextMenu(props: Menu & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  const [pos, setPos] = useState({ x: props.x, y: props.y });

  // Keep the menu on screen near the window's edges.
  useLayoutEffect(() => {
    const el = ref.current;

    if (!el) {
      return;
    }

    setPos({
      x: Math.max(0, Math.min(props.x, window.innerWidth - el.offsetWidth)),
      y: Math.max(0, Math.min(props.y, window.innerHeight - el.offsetHeight)),
    });

    el.querySelector("button")?.focus();
  }, [props.x, props.y]);

  const { onClose } = props;

  useEffect(() => {
    const outside = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();

    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();

    document.addEventListener("pointerdown", outside, true);

    document.addEventListener("keydown", key);

    window.addEventListener("blur", onClose);

    window.addEventListener("resize", onClose);

    return () => {
      document.removeEventListener("pointerdown", outside, true);

      document.removeEventListener("keydown", key);

      window.removeEventListener("blur", onClose);

      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      // Mouse coordinates are physical, so this uses left/top rather than logical start/end.
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-50 max-h-screen min-w-40 overflow-y-auto rounded-md bg-white py-1 text-sm text-gray-900 shadow-lg ring-1 ring-black/10"
      onContextMenu={(e) => e.preventDefault()}
    >
      {props.items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          // Finger-sized rows on Android (touch and hold opens this menu there).
          className={`flex w-full items-center gap-2 text-start ${isMobile ? "min-h-12 px-4 text-base" : "px-3 py-1.5"} hover:bg-gray-100 focus:bg-gray-100 focus:outline-none ${item.danger ? "text-red-700" : ""}`}
          onClick={() => {
            onClose();

            item.onSelect();
          }}
        >
          <Icon name={item.icon} />

          <span className="flex-1">{item.label}</span>

          {item.shortcut && (
            <span dir="ltr" className="ps-4 text-xs text-gray-500">
              {item.shortcut}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
