import { useEffect, useState, type ReactNode } from "react";

/** A destructive button that needs a second click within 3 s; the first click swaps in `confirmLabel`. */
export function ConfirmButton(props: {
  onConfirm: () => void;
  confirmLabel: string;
  className?: string;
  children: ReactNode;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) {
      return;
    }

    const timer = setTimeout(() => setArmed(false), 3000);

    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      className={props.className}
      onClick={() => {
        if (armed) {
          setArmed(false);

          props.onConfirm();

          return;
        }

        setArmed(true);
      }}
    >
      {armed ? props.confirmLabel : props.children}
    </button>
  );
}
