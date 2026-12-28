import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectFile } from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Failure, useLoad } from "../components.tsx";
import { ConnectForm } from "../connect.tsx";
import { TOPIC_LABELS } from "../labels.ts";
import { say } from "../language.ts";
import { calm, useMedia } from "../motion.ts";
import { ProjectMap } from "../opening/project-map.tsx";
import { Link, navigate } from "../router.tsx";
import { useSession } from "../session.tsx";

const BESIDE = { left: 0.4, right: 0, top: 0.1, bottom: 0.06 };
const ABOVE = { left: 0, right: 0, top: 0.02, bottom: 0.02 };

/** The developer's own projects first; the ready ones are only for trying it out. */
export function ProjectsPage() {
  const session = useSession();
  const visitor = session?.live === true && !session.login;
  const load = useCallback(
    async () => (session === undefined || visitor ? [] : api.projects()),
    [session, visitor],
  );
  const { data: projects, error, reload, setData } = useLoad(load);
  const [shown, setShown] = useState<string>();
  const [maps, setMaps] = useState<Record<string, ProjectFile[]>>({});
  const wide = useMedia("(min-width: 56rem)");
  const current = shown ?? projects?.[0]?.id;
  // Without a map there is room for the ready projects on the first screen.
  const bare = visitor || (session !== undefined && projects?.length === 0);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<{ name: string; source: string }>();
  const [failure, setFailure] = useState<string>();
  const undo = useRef<HTMLButtonElement>(null);
  // The button that was pressed is gone, so the keyboard continues at the way back.
  useEffect(() => {
    if (removed) undo.current?.focus();
  }, [removed]);
  const change = async (work: () => Promise<unknown>, then?: typeof removed) => {
    setBusy(true);
    setFailure(undefined);
    try {
      await work();
      setData(await api.projects());
      setShown(undefined);
      setRemoved(then);
    } catch (cause) {
      setFailure((cause as Error).message);
    }
    setBusy(false);
  };
  useEffect(() => {
    if (!current || maps[current]) return;
    api
      .projectFiles(current)
      .then((files) => setMaps((known) => ({ ...known, [current]: files })))
      // A folder that was moved has no map; opening it explains why.
      .catch(() => undefined);
  }, [current, maps]);
  return (
    <div className="home">
      <section
        className={bare ? "board shelf bare" : "board shelf"}
        aria-label={say("Projelerin", "Your projects")}
      >
        {!bare && (
          <ProjectMap files={current ? maps[current] : undefined} insets={wide ? BESIDE : ABOVE} />
        )}
        <div className="wall">
          <h1>
            {session && projects?.length === 0
              ? say("İlk projeni bağla.", "Connect your first project.")
              : say("Hangi proje?", "Which project?")}
          </h1>
          {projects && projects.length > 0 && (
            <ul className="own-projects">
              {projects.map(({ id, name, source }) => (
                <li key={id}>
                  <Link
                    to={`/project/${id}`}
                    className={id === current ? "shown" : undefined}
                    onShow={() => setShown(id)}
                  >
                    {name}
                    <span>{source.replace("https://", "")}</span>
                  </Link>
                  <button
                    type="button"
                    className="link"
                    disabled={busy}
                    onClick={() => change(() => api.removeProject(id), { name, source })}
                    aria-label={say(`${name}: listeden çıkar`, `Remove ${name} from the list`)}
                  >
                    {say("Listeden çıkar", "Remove")}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {removed && (
            <p role="status">
              {say(
                `${removed.name} listeden çıktı. Koduna dokunulmadı, sözlülerin duruyor.`,
                `${removed.name} is off the list. Its code was not touched and your vivas are kept.`,
              )}{" "}
              <button
                ref={undo}
                type="button"
                className="link"
                disabled={busy}
                onClick={() => change(() => api.connect(removed.source))}
              >
                {busy ? say("Geri alınıyor…", "Bringing it back…") : say("Geri al", "Undo")}
              </button>
            </p>
          )}
          {failure && <p role="alert">{failure}</p>}
          {error && (
            <p role="alert">
              {error}{" "}
              <button type="button" className="link" onClick={reload}>
                {say("Tekrar dene", "Try again")}
              </button>
            </p>
          )}
          <ConnectForm known={projects?.map(({ source }) => source) ?? []} />
        </div>
      </section>
      <Examples />
    </div>
  );
}

function Examples() {
  const { data: examples, error, reload } = useLoad(api.examples);
  const [starting, setStarting] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const start = async (slug: string) => {
    setStarting(slug);
    setFailure(undefined);
    try {
      const { id } = await api.startExample(slug);
      // The cover needs a moment to open; the first question loads meanwhile.
      const cover = new Promise((done) => setTimeout(done, calm() ? 0 : 450));
      await Promise.all([api.exam(id), cover]);
      navigate(`/viva/${id}`);
    } catch (cause) {
      setFailure((cause as Error).message);
      setStarting(undefined);
    }
  };
  return (
    <section className="page" aria-labelledby="examples">
      <div className="section-title">
        <h2 id="examples">{say("Önce denemek istersen", "Want to try it first?")}</h2>
        <p>
          {say(
            "Üç açık kaynak projeden hazır sorular. Beş soru, birkaç dakika.",
            "Ready questions from three open source projects. Five questions, a few minutes.",
          )}
        </p>
      </div>
      {error && <Failure message={error} onRetry={reload} />}
      {failure && <p role="alert">{failure}</p>}
      <ul className="notebooks">
        {examples?.map((example) => (
          <li
            key={example.slug}
            className={starting === example.slug ? "notebook open" : "notebook"}
          >
            <div className="leaf" aria-hidden="true">
              {say("Soru 1", "Question 1")}
            </div>
            <div className="cover">
              <div className="label">
                <h3>{example.name}</h3>
                <p>{example.description}</p>
                <dl>
                  <dt>{say("Dili", "Language")}</dt>
                  <dd>{example.language}</dd>
                  <dt>{say("Konuları", "Topics")}</dt>
                  <dd>{example.topics.map((topic) => TOPIC_LABELS[topic]).join(", ")}</dd>
                </dl>
                <button
                  type="button"
                  className="button"
                  disabled={starting !== undefined}
                  onClick={() => start(example.slug)}
                  aria-label={say(
                    `${example.name} sözlüsüne başla`,
                    `Start the ${example.name} viva`,
                  )}
                >
                  {starting === example.slug
                    ? say("Hazırlanıyor…", "Preparing…")
                    : say("Sözlüye başla", "Start the viva")}
                </button>
              </div>
              <a href={example.repo}>
                {say("Kaynak kodu", "Source code")} ({example.license})
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
