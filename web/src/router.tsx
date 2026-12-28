import { type MouseEvent, type ReactNode, useSyncExternalStore } from "react";
import { transition } from "./motion.ts";
import { currentAddress } from "./old-addresses.ts";

const opened = location.pathname + location.search;
if (currentAddress(opened) !== opened) history.replaceState(null, "", currentAddress(opened));

const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
window.addEventListener("popstate", notify);

export function navigate(to: string) {
  transition(() => {
    history.pushState(null, "", to);
    window.scrollTo({ top: 0, behavior: "instant" });
    notify();
  });
}

export function usePath(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => location.pathname + location.search,
  );
}

export function Link(props: {
  to: string;
  className?: string | undefined;
  /** Called when the link is pointed at or reached with the keyboard. */
  onShow?: () => void;
  children: ReactNode;
}) {
  const { to, children, className, onShow } = props;
  const follow = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    navigate(to);
  };
  const current = location.pathname === to ? "page" : undefined;
  return (
    <a
      href={to}
      onClick={follow}
      onPointerEnter={onShow}
      onFocus={onShow}
      className={className}
      aria-current={current}
    >
      {children}
    </a>
  );
}
