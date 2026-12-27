import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { ProjectRecord, ProjectView, ScopeChoice } from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Sheets } from "../brief.tsx";
import { Marks } from "../charts.tsx";
import { Failure, Prose, useLoad } from "../components.tsx";
import { count, formatDate, PULL_LABELS } from "../labels.ts";
import { lower, say } from "../language.ts";
import { useMedia } from "../motion.ts";
import { ProjectMap } from "../opening/project-map.tsx";
import { Link, navigate } from "../router.tsx";
import { refreshSession, SignIn, useSession } from "../session.tsx";

const filesIn = (files: number) => count(files, "file", "files");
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
      return say("Gönderilmemiş değişiklikler", "Changes not sent yet");
  }
};

type Exam = ProjectRecord["exams"][number];
const unfinished = ({ answered, questions }: Exam) => answered < questions;
const standing = ({ answered, questions, known, ...exam }: Exam) =>
  unfinished({ answered, questions, known, ...exam })
    ? say(
        `${questions} sorudan ${answered} tanesi cevaplandı`,
        `${answered} of ${count(questions, "question", "questions")} answered`,
      )
    : say(
        `${questions} sorudan ${known} tanesini bildin`,
        `${known} of ${count(questions, "question", "questions")} right`,
      );

/** How many exams stand at the top; with more, all of them are listed further down. */
const RECENT = 3;
const ALL_EXAMS = "sozluler";

/** What somebody who comes back looks for: first what was left half done, then the newest. */
function Recent({ exams, sheets }: ProjectRecord) {
  if (exams.length === 0) return null;
  const first = [...exams.filter(unfinished), ...exams.filter((exam) => !unfinished(exam))];
  return (
    <section className="recent" aria-labelledby="recent">
      <h2 id="recent">{say("Sözlülerin", "Your vivas")}</h2>
      <ul>
        {first.slice(0, RECENT).map((exam) => (
          <li key={exam.id}>
            <Link to={`/sozlu/${exam.id}`}>
              <span className="recent-name">
                <Prose text={exam.change} />
              </span>
              <span className="muted">
                {unfinished(exam) ? (
                  <>
                    <b>{say("Devam et", "Continue")}</b> {exam.answered}/{exam.questions}
                  </>
                ) : (
                  say(
                    `${exam.known}/${exam.questions} bildin`,
                    `${exam.known}/${exam.questions} right`,
                  )
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {exams.length > RECENT && (
        <button
          type="button"
          className="link"
          onClick={() => document.getElementById(ALL_EXAMS)?.scrollIntoView()}
        >
          {say(`Hepsini gör (${exams.length})`, `See all (${exams.length})`)}
        </button>
      )}
      {sheets.length === 0 && (
        <p className="muted small">
          {say(
            "Birini bitirince, insanların soracağı şeyler ve cevapları bu sayfada açılır.",
            "Finish one, and what people will ask opens on this page together with the answers.",
          )}
        </p>
      )}
    </section>
  );
}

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
        <p>{say("Bu projeyi görmek için giriş yap.", "Sign in to see this project.")}</p>
        <SignIn className="button" />
      </section>
    );
  }
  if (error) return <Failure message={error} onRetry={reload} />;
  if (!project)
    return <p className="message muted">{say("Proje okunuyor…", "Reading the project…")}</p>;
  return (
    <div className="home">
      <Desk project={project} suggested={suggested} record={record} />
      {record && <Record record={record} />}
    </div>
  );
}

const BESIDE = { left: 0, right: 0.44, bottom: 0.08 };
/** The map stays below the title and the exams, but keeps a third of the board. */
const belowTitle = (title: HTMLElement | null) => {
  const board = title?.parentElement?.offsetHeight;
  const top = title && board ? (title.offsetTop + title.offsetHeight) / board : 0.24;
  return { ...BESIDE, top: Math.min(0.66, top) };
};
const ABOVE = { left: 0, right: 0, top: 0.02, bottom: 0.02 };

/** The map of the project with the sheet beside it: choosing in one shows in the other. */
function Desk(props: {
  project: ProjectView;
  suggested?: ScopeChoice | undefined;
  record: ProjectRecord | undefined;
}) {
  const { project, suggested, record } = props;
  const [choice, setChoice] = useState<ScopeChoice | undefined>(
    suggested ?? (project.pending.length > 0 ? { kind: "pending" } : undefined),
  );
  const [pullFiles, setPullFiles] = useState<Record<number, string[]>>({});
  const title = useRef<HTMLDivElement>(null);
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
    <section className="board desk" aria-label={say("Yeni sözlü", "New viva")}>
      <div className="wall" ref={title}>
        <h1>{project.name}</h1>
        <p className="lead">
          {say(
            "Hangi işi anlatabilmek istiyorsun? Haritadan ya da listeden seç.",
            "Which work do you want to be able to explain? Choose it on the map or in the list.",
          )}
        </p>
        {record && <Recent {...record} />}
      </div>
      <ProjectMap
        files={project.files}
        marked={marked()}
        insets={wide ? () => belowTitle(title.current) : ABOVE}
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
      ["pending", say("Gönderilmemiş", "Not sent yet"), pending.length],
      ["pull", "PR", pulls.length],
      ["commit", "Commit", commits.length],
      ["part", say("Projenin bir bölümü", "A part of the project"), parts.length],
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
          note: say(
            `${formatDate(date)}, ${files} dosya`,
            `${formatDate(date)}, ${filesIn(files)}`,
          ),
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
              title: path === "." ? say("Projenin tamamı", "The whole project") : path,
              note: tooBig
                ? say(
                    `${files} dosya, bir sözlü için çok büyük`,
                    `${filesIn(files)}, too large for one viva`,
                  )
                : say(`${files} dosya`, filesIn(files)),
              blocked: tooBig,
            }))
          : [];
  // A link can point at something older than the lists show, and the map at a single file.
  const tooBig =
    choice?.kind === "part" && parts.some((part) => part.path === choice.paths[0] && part.tooBig);
  if (choice && kind !== "pending" && !rows.some((row) => same(choice, row.choice))) {
    rows.unshift({ choice, title: nameOf(choice), note: say("Seçtiğin", "Your choice") });
  }
  const shown = rows.filter(({ title }) => lower(title).includes(lower(wanted.trim())));

  return (
    <form className="sheet picker" onSubmit={start}>
      <fieldset className="scale">
        <legend>{say("Kapsam", "Scope")}</legend>
        {tabs.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="kind" checked={kind === value} onChange={() => open(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      {kind === "pending" ? (
        <div>
          <p>
            {say(
              `Henüz kimseye göndermediğin ${pending.length} dosya:`,
              `${filesIn(pending.length)} you have not sent to anyone yet:`,
            )}
          </p>
          <ul className="file-list">
            {pending.slice(0, 8).map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
          {pending.length > 8 && (
            <p className="muted">
              {say(
                `ve ${pending.length - 8} dosya daha`,
                `and ${count(pending.length - 8, "more file", "more files")}`,
              )}
            </p>
          )}
        </div>
      ) : (
        <>
          {rows.length > 8 && (
            <label className="field">
              {say("Ara", "Search")}
              <input
                type="search"
                value={wanted}
                onChange={(event) => setWanted(event.target.value)}
              />
            </label>
          )}
          <fieldset className="scopes">
            <legend className="visually-hidden">
              {say("Neden sorulsun?", "What should the questions be about?")}
            </legend>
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
            {shown.length === 0 && (
              <p className="muted">
                {say("Böyle bir şey bulunamadı.", "Nothing like that was found.")}
              </p>
            )}
          </fieldset>
        </>
      )}
      <label className="field">
        {say(
          "Özellikle neyi anlatabilmek istiyorsun?",
          "What do you especially want to be able to explain?",
        )}
        <input
          type="text"
          className="pen"
          value={focus}
          maxLength={300}
          onChange={(event) => setFocus(event.target.value)}
          placeholder={say(
            "İstersen yaz: dosya sınırı aşılınca ne oluyor",
            "Optional: what happens when a file is too large",
          )}
        />
      </label>
      <div className="lock">
        <button type="submit" className="button" disabled={!choice || tooBig || busy}>
          {busy
            ? say("Kod okunuyor…", "Reading the code…")
            : say("Sözlüyü hazırla", "Prepare the viva")}
        </button>
        <p className="muted" aria-live="polite">
          {!choice
            ? say(
                "Önce haritadan ya da listeden seç.",
                "Choose something on the map or in the list first.",
              )
            : tooBig
              ? say(
                  "Bu bölüm bir sözlü için çok büyük. İçinden bir dosya ya da klasör seç.",
                  "This part is too large for one viva. Choose a file or folder inside it.",
                )
              : say(
                  "Soruların hazırlanması birkaç dakika sürer.",
                  "Preparing your questions takes a few minutes.",
                )}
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
          <h2>{say("Sorarlarsa", "If they ask")}</h2>
          <p>
            {say(
              "İlk sözlünü bitirince burası dolar: insanların bu iş hakkında soracağı şeyler, cevapları ve cevabın dayandığı satırlar.",
              "This fills up after your first viva: what people will ask about this work, the answers and the lines they rest on.",
            )}
          </p>
        </div>
      </section>
    );
  }
  return (
    <>
      {sheets.length > 0 && (
        <section className="page">
          <div className="section-title">
            <h2>{say("Sorarlarsa", "If they ask")}</h2>
            <p>
              {say(
                "Biri bu iş hakkında soru sorduğunda buraya bak.",
                "Look here when somebody asks about this work.",
              )}
            </p>
          </div>
          <Sheets sheets={sheets.map(({ change, entries }) => ({ title: change, entries }))} />
        </section>
      )}
      {unclear.length + gaps.length > 0 && (
        <section className="page pinned">
          {unclear.length > 0 && (
            <div className="sheet">
              <h2>{say("Bunlara çalış", "Work on these")}</h2>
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
              <h2>{say("Testlerin görmediği yerler", "What the tests do not see")}</h2>
              <ul className="study">
                {gaps.map(({ examId, question, file }) => (
                  <li key={`${examId}:${question}`}>
                    <h3>
                      <Prose text={question} />
                    </h3>
                    <p className="muted small">
                      <Link to={`/sozlu/${examId}`}>
                        {say("Sözlüde gör", "See it in the viva")}
                      </Link>
                      , {file}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {exams.length > RECENT && (
        <section className="page" id={ALL_EXAMS}>
          <div className="section-title">
            <h2>{say("Bütün sözlülerin", "All your vivas")}</h2>
          </div>
          <ul className="held">
            {exams.map((exam) => (
              <li key={exam.id}>
                <Link to={`/sozlu/${exam.id}`}>
                  <span className="held-name">
                    <Prose text={exam.change} />
                  </span>
                  <Marks
                    known={exam.known}
                    wrong={exam.answered - exam.known}
                    open={exam.questions - exam.answered}
                  />
                  <span className="muted">
                    {formatDate(exam.date)}, {standing(exam)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
