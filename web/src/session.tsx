import { useSyncExternalStore } from "react";
import type { Session } from "../../src/exam/types.ts";
import { api } from "./api.ts";
import { say } from "./language.ts";

let current: Session | undefined;
const onLaptop: Session = { live: false };
const listeners = new Set<() => void>();

/** Asks the server who is signed in and how many exams are left today. */
export async function refreshSession(): Promise<void> {
  // Without an answer the page works as on a laptop; the server still checks every request.
  current = await api.session().catch(() => current ?? onLaptop);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  if (listeners.size === 0) void refreshSession();
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Undefined until the server has answered. */
export const useSession = () => useSyncExternalStore(subscribe, () => current);

/** A page load, not a request: GitHub shows its own page. */
export function SignIn({ className, short }: { className: string; short?: boolean }) {
  return (
    <a className={className} href="/sign-in/github">
      {short ? say("Giriş yap", "Sign in") : say("GitHub ile giriş yap", "Sign in with GitHub")}
    </a>
  );
}

/** Only the live site has accounts. */
export function Account() {
  const session = useSession();
  if (!session?.live) return null;
  if (!session.login) return <SignIn className="account" short />;
  const leave = async () => {
    await api.signOut().catch(() => undefined);
    location.assign("/");
  };
  return (
    <button
      type="button"
      className="account"
      onClick={leave}
      title={say(`${session.login} hesabından çık`, `Sign out of ${session.login}`)}
    >
      {say("Çıkış yap", "Sign out")}
    </button>
  );
}
