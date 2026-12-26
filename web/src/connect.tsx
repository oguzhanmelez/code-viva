import { type FormEvent, useCallback, useId, useRef, useState } from "react";
import type { ScopeChoice } from "../../src/exam/types.ts";
import { api } from "./api.ts";
import { useLoad } from "./components.tsx";
import { formatDate } from "./labels.ts";
import { navigate } from "./router.tsx";
import { SignIn, useSession } from "./session.tsx";

/** A link to a pull request opens the project with that pull request already chosen. */
const query = (choice: ScopeChoice | undefined) => {
  if (choice?.kind === "pull") return `?pr=${choice.number}`;
  if (choice?.kind === "commit") return `?commit=${choice.commit}`;
  if (choice?.kind === "branch") return `?dal=${encodeURIComponent(choice.branch)}`;
  return "";
};

const MATCHES = 30;
const same = (text: string) => text.trim().toLocaleLowerCase("tr").replaceAll("ı", "i");

/** Where everything starts: the developer's own project. `known` turns on the list to pick from. */
export function ConnectForm({ known }: { known?: string[] }) {
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const hint = useId();
  const session = useSession();
  const login = session?.live ? session.login : undefined;
  const picking = known !== undefined && login !== undefined;
  const loadRepos = useCallback(async () => (picking ? api.repos() : []), [picking]);
  const { data: repos, error: noRepos } = useLoad(loadRepos);
  const wanted = same(source);
  const connected = new Set(known?.map(same));
  const offered = (repos ?? []).filter(
    (repo) => !connected.has(same(repo.source)) && same(repo.name).includes(wanted),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // A name instead of a link: the repository that is left in the list is meant.
    const exact = offered.find((repo) => same(repo.name) === wanted);
    const only = offered.length === 1 ? offered[0] : undefined;
    void connect((wanted && (exact ?? only)?.source) || source);
  };
  const connect = async (source: string) => {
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
    <form className="connect" onSubmit={submit}>
      <label>
        Projeni bağla
        <input
          ref={field}
          type="text"
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder={
            picking && repos?.length ? "Depo ara ya da link yapıştır" : "github.com/sen/projen"
          }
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
      {picking && !repos && !noRepos && <p>GitHub'daki depoların getiriliyor…</p>}
      {noRepos && <p>Depoların şu an getirilemedi. Link yapıştırarak devam edebilirsin.</p>}
      {offered.length > 0 && (
        <fieldset className="repos">
          <legend>GitHub'daki herkese açık depoların</legend>
          <ul>
            {offered.slice(0, MATCHES).map(({ name, source, language, pushedAt }) => (
              <li key={source}>
                <button type="button" disabled={busy} onClick={() => connect(source)}>
                  <strong>{name}</strong>
                  <span>
                    {[language, pushedAt && formatDate(pushedAt)].filter(Boolean).join(", ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </form>
  );
}
