import { type FormEvent, useId, useRef, useState } from "react";
import type { ScopeChoice } from "../../src/exam/types.ts";
import { api } from "./api.ts";
import { navigate } from "./router.tsx";
import { SignIn, useSession } from "./session.tsx";

/** A link to a pull request opens the project with that pull request already chosen. */
const query = (choice: ScopeChoice | undefined) => {
  if (choice?.kind === "pull") return `?pr=${choice.number}`;
  if (choice?.kind === "commit") return `?commit=${choice.commit}`;
  if (choice?.kind === "branch") return `?dal=${encodeURIComponent(choice.branch)}`;
  return "";
};

/** Where everything starts: the developer's own project. */
export function ConnectForm() {
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const hint = useId();
  const session = useSession();
  const connect = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!source.trim()) return field.current?.focus();
    setBusy(true);
    setError(undefined);
    try {
      const { project, suggested } = await api.connect(source);
      navigate(`/proje/${project.id}${query(suggested)}`);
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };
  if (session?.live && !session.login) {
    const failed = new URLSearchParams(location.search).get("giris") === "olmadi";
    return (
      <div className="connect">
        <SignIn className="button" />
        <p>
          Herkese açık depolarınla günde {session.perDay} sözlü hazırlayabilirsin. Yalnız kullanıcı
          adını öğreniriz; depolarına erişim istemeyiz.
        </p>
        {failed && <p role="alert">Giriş tamamlanmadı. Tekrar dene.</p>}
      </div>
    );
  }
  return (
    <form className="connect" onSubmit={connect}>
      <label>
        Projeni bağla
        <input
          ref={field}
          type="text"
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder="github.com/sen/projen"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={500}
          aria-describedby={hint}
        />
      </label>
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Proje okunuyor…" : "Projeyi aç"}
      </button>
      <p id={hint}>
        {session?.live
          ? `Herkese açık depo, PR ya da commit linki olur. Seçtiğin kod soruları yazması için AI modeline gönderilir. Bugün ${session.left ?? 0} sözlü hakkın var.`
          : "Depo, PR ya da commit linki olur. Bilgisayarındaki klasörün tam yolunu da yazabilirsin."}
      </p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
