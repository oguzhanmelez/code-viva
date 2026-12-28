import { type FormEvent, useCallback, useId, useRef, useState } from "react";
import type { ScopeChoice } from "../../src/exam/types.ts";
import { api } from "./api.ts";
import { useLoad } from "./components.tsx";
import { formatDate } from "./labels.ts";
import { lower, say } from "./language.ts";
import { Link, navigate } from "./router.tsx";
import { SignIn, useSession } from "./session.tsx";

/** A link to a pull request opens the project with that pull request already chosen. */
const query = (choice: ScopeChoice | undefined) => {
  if (choice?.kind === "pull") return `?pr=${choice.number}`;
  if (choice?.kind === "commit") return `?commit=${choice.commit}`;
  if (choice?.kind === "branch") return `?branch=${encodeURIComponent(choice.branch)}`;
  return "";
};

const MATCHES = 30;
const same = (text: string) => lower(text.trim()).replaceAll("ı", "i");

/** The two ways in: your own project, or a ready one that needs no account. */
export function Start() {
  return (
    <div className="ways-in">
      <ConnectForm />
      <p className="actions">
        <Link to="/projects">
          {say("Hesap açmadan hazır projeyle dene", "Try a ready project, no account needed")}
        </Link>
        <Link to="/analysis?sample">{say("Örnek analize bak", "See a sample analysis")}</Link>
      </p>
    </div>
  );
}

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
  const offered = (repos ?? []).filter((repo) => same(repo.name).includes(wanted));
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
      navigate(`/project/${project.id}${query(suggested)}`);
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };
  if (session?.live && !session.login) {
    const failed = new URLSearchParams(location.search).get("sign-in") === "failed";
    return (
      <div className="connect">
        <SignIn className="button" />
        <p>
          {say(
            `Herkese açık depolarınla günde ${session.perDay} sözlü hazırlayabilirsin. Yalnız kullanıcı adını öğreniriz; depolarına erişim istemeyiz.`,
            `You can prepare ${session.perDay} vivas a day from your public repositories. We only learn your username and ask for no access to your repositories.`,
          )}
        </p>
        {failed && (
          <p role="alert">
            {say("Giriş tamamlanmadı. Tekrar dene.", "Signing in did not finish. Try again.")}
          </p>
        )}
      </div>
    );
  }
  return (
    <form className="connect" onSubmit={submit}>
      <label>
        {say("Projeni bağla", "Connect your project")}
        <input
          ref={field}
          type="text"
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder={
            picking && repos?.length
              ? say("Depo ara ya da link yapıştır", "Search or paste a link")
              : say("github.com/sen/projen", "github.com/you/project")
          }
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={500}
          aria-describedby={hint}
        />
      </label>
      <button type="submit" className="button" disabled={busy}>
        {busy ? say("Proje okunuyor…", "Reading the project…") : say("Projeyi aç", "Open project")}
      </button>
      <p id={hint}>
        {session?.live
          ? say(
              `Herkese açık depo, PR ya da commit linki olur. Seçtiğin kod soruları yazması için AI modeline gönderilir. Bugün ${session.left ?? 0} sözlü hakkın var.`,
              `A link to a public repository, pull request or commit works. The code you choose is sent to an AI model that writes the questions. Vivas left today: ${session.left ?? 0}.`,
            )
          : say(
              "Depo, PR ya da commit linki olur. Bilgisayarındaki klasörün tam yolunu da yazabilirsin.",
              "A link to a repository, pull request or commit works. So does the full path of a folder on your computer.",
            )}
      </p>
      {login && !picking && (
        <p>
          <Link to="/projects">
            {say("GitHub depolarından seç", "Choose from your GitHub repositories")}
          </Link>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {picking && !repos && !noRepos && (
        <p>{say("GitHub'daki depoların getiriliyor…", "Loading your repositories from GitHub…")}</p>
      )}
      {noRepos && (
        <p>
          {say(
            "Depoların şu an getirilemedi. Link yapıştırarak devam edebilirsin.",
            "Your repositories could not be loaded right now. You can still paste a link.",
          )}
        </p>
      )}
      {offered.length > 0 && (
        <fieldset className="repos">
          <legend>
            {say("GitHub'daki herkese açık depoların", "Your public repositories on GitHub")}
          </legend>
          <ul>
            {offered.slice(0, MATCHES).map(({ name, source, language, pushedAt }) => (
              <li key={source}>
                <button type="button" disabled={busy} onClick={() => connect(source)}>
                  <strong>{name}</strong>
                  <span>
                    {[
                      connected.has(same(source)) && say("projelerinde var", "in your projects"),
                      language,
                      pushedAt && formatDate(pushedAt),
                    ]
                      .filter(Boolean)
                      .join(", ")}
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
