import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { ProjectRecord, ProjectView, ScopeChoice } from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Sheets } from "../brief.tsx";
import { Marks } from "../charts.tsx";
import { Failure, Prose, useLoad } from "../components.tsx";
import { formatDate, PULL_LABELS } from "../labels.ts";
import { useMedia } from "../motion.ts";
import { ProjectMap } from "../opening/project-map.tsx";
import { Link, navigate } from "../router.tsx";
import { refreshSession, SignIn, useSession } from "../session.tsx";

type Kind = ScopeChoice["kind"];
const same = (a: ScopeChoice | undefined, b: ScopeChoice) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A name for what was chosen when the lists do not show it. */
const nameOf = (choice: ScopeChoice) => {
  switch (choice.kind) {
    case "branch":
      return choice.branch;
    case "commit":
      return choice.commit.slice(0, 7);
    case "pull":
      return `PR ${choice.number}`;
    case "part":
      return choice.paths.join(", ");
    case "pending":
      return "Gönderilmemiş değişiklikler";
  }
};

/** One connected project: what to be asked about, and what earlier exams left behind. */
export function ProjectPage({ id, suggested }: { id: string; suggested?: ScopeChoice }) {
  const load = useCallback(() => api.project(id), [id]);
  const loadRecord = useCallback(() => api.projectRecord(id), [id]);
  const { data: project, error, reload } = useLoad(load);
  const { data: record } = useLoad(loadRecord);
  const session = useSession();
  if (session?.live && !session.login) {
    return (
      <section className="message">
        <p>Bu projeyi görmek için giriş yap.</p>
        <SignIn className="button" />
      </section>
    );
  }
  if (error) return <Failure message={error} onRetry={reload} />;
  if (!project) return <p className="message muted">Proje okunuyor…</p>;
  return (
    <div className="home">
      <Desk project={project} suggested={suggested} />
      {record && <Record record={record} />}
    </div>
  );
}

const BESIDE = { left: 0, right: 0.44, top: 0.24, bottom: 0.05 };
const ABOVE = { left: 0, right: 0, top: 0.02, bottom: 0.02 };

/** The map of the project with the sheet beside it: choosing in one shows in the other. */
function Desk(props: { project: ProjectView; suggested?: ScopeChoice | undefined }) {
  const { project, suggested } = props;
  const [choice, setChoice] = useState<ScopeChoice | undefined>(
    suggested ?? (project.pending.length > 0 ? { kind: "pending" } : undefined),
  );
  const [pullFiles, setPullFiles] = useState<Record<number, string[]>>({});
  const wide = useMedia("(min-width: 56rem)");
  const pull = choice?.kind === "pull" ? choice.number : undefined;
  useEffect(() => {
    if (pull === undefined) return;
    let left = false;
    // The map is an extra: without the names the exam still works.
    api
      .pullFiles(project.id, pull)
      .then((files) => !left && setPullFiles((known) => ({ ...known, [pull]: files })))
      .catch(() => undefined);
    return () => {
      left = true;
    };
  }, [project.id, pull]);

  const marked = () => {
    switch (choice?.kind) {
      case "pending":
        return project.pending;
      case "commit":
        return project.commits.find(({ id }) => id === choice.commit)?.paths ?? [];
      case "pull":
        return pullFiles[choice.number] ?? [];
      case "part":
        return project.files
          .map(({ path }) => path)
          .filter((file) =>
            choice.paths.some(
              (path) => path === "." || file === path || file.startsWith(`${path}/`),
            ),
          );
      default:
        return [];
    }
  };
  return (
    <section className="board desk" aria-label="Yeni sözlü">
      <div className="wall">
        <h1>{project.name}</h1>
        <p className="lead">Hangi işi anlatabilmek istiyorsun? Haritadan ya da listeden seç.</p>
      </div>
      <ProjectMap
        files={project.files}
        marked={marked()}
        insets={wide ? BESIDE : ABOVE}
        onPick={(path) => setChoice({ kind: "part", paths: [path] })}
      />
      <Picker project={project} choice={choice} onChoose={setChoice} />
    </section>
  );
}

function Picker(props: {
  project: ProjectView;
  choice: ScopeChoice | undefined;
  onChoose: (choice: ScopeChoice | undefined) => void;
}) {
  const { project, choice, onChoose: setChoice } = props;
  const { pending, commits, pulls, parts } = project;
  const tabs = (
    [
      ["pending", "Gönderilmemiş", pending.length],
      ["pull", "PR", pulls.length],
      ["commit", "Commit", commits.length],
      ["part", "Projenin bir bölümü", parts.length],
    ] as const
  ).filter(([, , count]) => count > 0);
  const [tab, setKind] = useState<Kind>(tabs[0]?.[0] ?? "part");
  // Choosing on the map turns to the list that holds the choice.
  const kind = choice?.kind ?? tab;
  const [wanted, setWanted] = useState("");
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const open = (next: Kind) => {
    setKind(next);
    setWanted("");
    setChoice(next === "pending" ? { kind: "pending" } : undefined);
  };
  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (!choice || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const { id } = await api.startProject(project.id, choice, focus);
      void refreshSession();
      navigate(`/sozlu/${id}`);
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };

  const rows: { choice: ScopeChoice; title: string; note: string; blocked?: boolean }[] =
    kind === "commit"
      ? commits.map(({ id, title, date, files }) => ({
          choice: { kind, commit: id },
          title,
          note: `${formatDate(date)}, ${files} dosya`,
        }))
      : kind === "pull"
        ? pulls.map(({ number, title, date, state }) => ({
            choice: { kind, number },
            title: `${number}: ${title}`,
            note: `${PULL_LABELS[state]}, ${formatDate(date)}`,
          }))
        : kind === "part"
          ? parts.map(({ path, files, tooBig }) => ({
              choice: { kind, paths: [path] },
              title: path === "." ? "Projenin tamamı" : path,
              note: tooBig ? `${files} dosya, bir sözlü için çok büyük` : `${files} dosya`,
              blocked: tooBig,
            }))
          : [];
  // A link can point at something older than the lists show, and the map at a single file.
  const tooBig =
    choice?.kind === "part" && parts.some((part) => part.path === choice.paths[0] && part.tooBig);
  if (choice && kind !== "pending" && !rows.some((row) => same(choice, row.choice))) {
    rows.unshift({ choice, title: nameOf(choice), note: "Seçtiğin" });
  }
  const shown = rows.filter(({ title }) =>
    title.toLocaleLowerCase("tr").includes(wanted.trim().toLocaleLowerCase("tr")),
  );

  return (
    <form className="sheet picker" onSubmit={start}>
      <fieldset className="scale">
        <legend>Kapsam</legend>
        {tabs.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="kind" checked={kind === value} onChange={() => open(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      {kind === "pending" ? (
        <div>
          <p>Henüz kimseye göndermediğin {pending.length} dosya:</p>
          <ul className="file-list">
            {pending.slice(0, 8).map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
          {pending.length > 8 && <p className="muted">ve {pending.length - 8} dosya daha</p>}
        </div>
      ) : (
        <>
          {rows.length > 8 && (
            <label className="field">
              Ara
              <input
                type="search"
                value={wanted}
                onChange={(event) => setWanted(event.target.value)}
              />
            </label>
          )}
          <fieldset className="scopes">
            <legend className="visually-hidden">Neden sorulsun?</legend>
            {shown.map((row) => (
              <label key={JSON.stringify(row.choice)}>
                <input
                  type="radio"
                  name="scope"
                  checked={same(choice, row.choice)}
                  disabled={row.blocked}
                  onChange={() => setChoice(row.choice)}
                />
                <span>
                  {row.title}
                  <span className="muted">{row.note}</span>
                </span>
              </label>
            ))}
            {shown.length === 0 && <p className="muted">Böyle bir şey bulunamadı.</p>}
          </fieldset>
        </>
      )}
      <label className="field">
        Özellikle neyi anlatabilmek istiyorsun?
        <input
          type="text"
          className="pen"
          value={focus}
          maxLength={300}
          onChange={(event) => setFocus(event.target.value)}
          placeholder="İstersen yaz: dosya sınırı aşılınca ne oluyor"
        />
      </label>
      <div className="lock">
        <button type="submit" className="button" disabled={!choice || tooBig || busy}>
          {busy ? "Kod okunuyor…" : "Sözlüyü hazırla"}
        </button>
        <p className="muted" aria-live="polite">
          {!choice
            ? "Önce haritadan ya da listeden seç."
            : tooBig
              ? "Bu bölüm bir sözlü için çok büyük. İçinden bir dosya ya da klasör seç."
              : "Soruların hazırlanması birkaç dakika sürer."}
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Record({ record: { exams, sheets, unclear, gaps } }: { record: ProjectRecord }) {
  if (exams.length === 0) {
    return (
      <section className="page">
        <div className="section-title">
          <h2>Sorarlarsa</h2>
          <p>
            İlk sözlünü bitirince burası dolar: insanların bu iş hakkında soracağı şeyler, cevapları
            ve cevabın dayandığı satırlar.
          </p>
        </div>
      </section>
    );
  }
  return (
    <>
      <section className="page">
        <div className="section-title">
          <h2>Sorarlarsa</h2>
          <p>Biri bu iş hakkında soru sorduğunda buraya bak.</p>
        </div>
        {sheets.length > 0 ? (
          <Sheets sheets={sheets.map(({ change, entries }) => ({ title: change, entries }))} />
        ) : (
          <p>Bir sözlüyü sonuna kadar bitirince cevaplar burada açılır.</p>
        )}
      </section>
      {unclear.length + gaps.length > 0 && (
        <section className="page pinned">
          {unclear.length > 0 && (
            <div className="sheet">
              <h2>Bunlara çalış</h2>
              <ul className="study">
                {unclear.map(({ examId, question, file, explanation }) => (
                  <li key={`${examId}:${question}`}>
                    <h3>
                      <Prose text={question} />
                    </h3>
                    <p className="correction">
                      <Prose text={explanation} />
                    </p>
                    <p className="muted small">{file}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {gaps.length > 0 && (
            <div className="sheet">
              <h2>Testlerin görmediği yerler</h2>
              <ul className="study">
                {gaps.map(({ examId, question, file }) => (
                  <li key={`${examId}:${question}`}>
                    <h3>
                      <Prose text={question} />
                    </h3>
                    <p className="muted small">
                      <Link to={`/sozlu/${examId}`}>Sözlüde gör</Link>, {file}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      <section className="page">
        <div className="section-title">
          <h2>Sözlülerin</h2>
        </div>
        <ul className="held">
          {exams.map(({ id, change, date, questions, answered, known }) => (
            <li key={id}>
              <Link to={`/sozlu/${id}`}>
                <span className="held-name">
                  <Prose text={change} />
                </span>
                <Marks known={known} wrong={answered - known} open={questions - answered} />
                <span className="muted">
                  {formatDate(date)},{" "}
                  {answered < questions
                    ? `${questions} sorudan ${answered} tanesi cevaplandı`
                    : `${questions} sorudan ${known} tanesini bildin`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
