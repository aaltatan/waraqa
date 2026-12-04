import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../features/settings/settings";
import { Icon } from "./Icon";

export type Confirm = {
  onConfirm: () => void;
  /** The question, e.g. "Delete this note forever?" */
  title: string;
  /** What happens, and whether it can be undone. */
  message?: string;
  /** Text of the red button, e.g. "Delete forever". */
  action: string;
};

/**
 * A dialog for a destructive action: it says what will happen, and the action runs only after the
 * red button there is pressed. Esc, Cancel or a click outside closes it.
 */
export function ConfirmDialog(props: Confirm & { open: boolean; onClose: () => void }) {
  const t = useT();

  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;

    if (props.open && d && !d.open) {
      d.showModal();
    }

    if (!props.open && d?.open) {
      d.close();
    }
  }, [props.open]);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-lg bg-white p-0 text-start text-gray-900 shadow-xl backdrop:bg-black/40"
      onClick={(e) => e.target === e.currentTarget && close()}
      onClose={props.onClose}
    >
      <div className="flex gap-3 p-4">
        <span className="mt-0.5 shrink-0 self-start rounded-full bg-red-600/15 p-2 text-red-600">
          <Icon name="warning" className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <h2 dir="auto" className="font-semibold">
            {props.title}
          </h2>

          {props.message && (
            <p dir="auto" className="mt-1 text-sm text-gray-600">
              {props.message}
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2 bg-gray-50 px-4 py-3">
        <button type="button" autoFocus className="rounded px-3 py-1.5 text-sm hover:bg-gray-200" onClick={close}>
          {t("confirm.cancel")}
        </button>

        <button
          type="button"
          className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-[#fff] hover:bg-red-500"
          onClick={() => {
            close();

            props.onConfirm();
          }}
        >
          {props.action}
        </button>
      </div>
    </dialog>
  );
}

/** Ask for confirmation from code (e.g. a context menu item): render `element`, call `ask`. */
export function useConfirm() {
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const element = confirm && <ConfirmDialog {...confirm} open onClose={() => setConfirm(null)} />;

  return { ask: setConfirm, element };
}

/** A button that opens a {@link ConfirmDialog}. */
export function ConfirmButton(
  props: Confirm & {
    className?: string;
    /** Tooltip and screen-reader label, for icon-only buttons. */
    label?: string;
    children: ReactNode;
  },
) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={props.className}
        title={props.label}
        aria-label={props.label}
        onClick={() => setOpen(true)}
      >
        {props.children}
      </button>

      <ConfirmDialog {...props} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
