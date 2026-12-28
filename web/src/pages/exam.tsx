import { useCallback, useEffect, useRef, useState } from "react";
import { gradeOf } from "../../../src/exam/grade.ts";
import type {
  Answer,
  Confidence,
  ExamView,
  PredictionView,
  Preparation,
  ScenarioView,
  SelfRating,
} from "../../../src/exam/types.ts";
import { api, openedExams } from "../api.ts";
import { Board, ChalkTitle } from "../board.tsx";
import { Sheets } from "../brief.tsx";
import {
  AnswerChoices,
  boardNote,
  Diff,
  Failure,
  Prose,
  RunVerdict,
  TEST_CHOICES,
  useLoad,
  Verdict,
} from "../components.tsx";
import {
  type CardProps,
  ConfidenceScale,
  fraction,
  isDone,
  isHalf,
  type Question,
  StageTitle,
  toldLabel,
} from "../exam-parts.tsx";
import { ANSWER_LABELS, CONFIDENCE_LABELS, count, RATING_LABELS } from "../labels.ts";
import { say } from "../language.ts";
import { MissingTestOffer } from "../missing-test.tsx";
import { transition } from "../motion.ts";
import { useReadyNotice } from "../notice.ts";
import { Grade, Mark } from "../pen.tsx";
import { Link } from "../router.tsx";
import { Preparing } from "./preparing.tsx";
import { TellingCard } from "./telling.tsx";

export function ExamPage({ id }: { id: string }) {
  const load = useCallback(() => api.exam(id), [id]);
  const { data, error, reload, setData } = useLoad<ExamView | Preparation>(
    load,
    openedExams.get(id),
  );
  useReadyNotice(data);
  // Undefined until the developer moves: a reopened exam continues where it stopped.
  const [chosen, setChosen] = useState<number>();
  // The sheet with the answers is sent only once every question is answered.
  const sheetReady =
    data &&
    !("stage" in data) &&
    data.hasBrief &&
    !data.details.brief &&
    data.questions.every(({ given }) => given);
  useEffect(() => {
    if (sheetReady) reload();
  }, [sheetReady, reload]);
  if (error) return <Failure message={error} onRetry={reload} />;
  if (!data) return <p className="message muted">{say("Sözlü açılıyor…", "Opening the viva…")}</p>;
  if ("stage" in data) return <Preparing preparation={data} onChange={reload} />;

  const exam = data;
  const { brief } = exam.details;
  const { questions } = exam;
  const firstOpen = questions.findIndex((question) => !isDone(question));
  const index = chosen ?? (firstOpen === -1 ? questions.length : firstOpen);
  const question = questions[index];
  const update = (changed: Question) => {
    // Stay here to show the result; the first open question is now the next one.
    setChosen(index);
    setData({ ...exam, questions: questions.map((q) => (q.id === changed.id ? changed : q)) });
  };

  const open = (position: number) =>
    transition(() => {
      setChosen(position);
      window.scrollTo({ top: 0, behavior: "instant" });
    });

  if (!question) {
    return (
      <>
        <Result exam={exam} onOpen={open} />
        {brief && (
          <section className="home">
            <div className="page">
              <div className="section-title">
                <h2>{say("Sorarlarsa", "If they ask")}</h2>
                <p>
                  {say(
                    "Biri bu iş hakkında soru sorduğunda ne diyeceğin. Projenin sayfasında da durur.",
                    "What to say when somebody asks about this work. It stays on the project's page too.",
                  )}
                </p>
              </div>
              <Sheets sheets={[{ entries: brief }]} />
            </div>
          </section>
        )}
      </>
    );
  }
  // The current question counts as done here: moving on means that its answer was just saved.
  const next = questions.findIndex((other, at) => at !== index && !isDone(other));
  const shared = {
    exam,
    index,
    onChange: update,
    finished: firstOpen === -1,
    onOpen: open,
    onNext: () => open(next === -1 ? questions.length : next),
  };
  return question.type === "tell" ? (
    <TellingCard key={question.id} question={question} {...shared} />
  ) : (
    <ChoiceCard key={question.id} question={question} {...shared} />
  );
}

/** Questions with choices: running the code decides which one is right. */
function ChoiceCard(props: CardProps<PredictionView | ScenarioView>) {
  const { exam, question, index, finished, onChange, onOpen, onNext } = props;
  const { given, reveal } = question;
  const choices: { value: string; label: string }[] =
    question.type === "run"
      ? question.options.map((label, position) => ({ value: `${position}`, label }))
      : TEST_CHOICES;
  const [answer, setAnswer] = useState<string>();
  const [confidence, setConfidence] = useState<Confidence>();
  const [rationale, setRationale] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const result = useRef<HTMLDivElement>(null);
  const answeredHere = useRef(false);

  useEffect(() => {
    if (given && answeredHere.current) result.current?.focus();
  }, [given]);

  const submit = async () => {
    if (!answer || !confidence || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const saved = await api.answer(exam.id, question.id, {
        ...(question.type === "run" ? { option: Number(answer) } : { answer: answer as Answer }),
        confidence,
        rationale,
      });
      answeredHere.current = true;
      onChange({ ...question, ...saved } as typeof question);
    } catch (cause) {
      setError((cause as Error).message);
    }
    setSaving(false);
  };

  // No dependency list: the handler always sees the current answer.
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const target = event.target as Element;
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (target.closest("textarea")) return;
      if (event.key === "Enter") {
        if (target.closest("a, button, input, summary")) return;
        if (given) onNext();
        else submit();
        return;
      }
      if (given) return;
      const choice = choices["abc".indexOf(event.key.toLowerCase())];
      const level = ([1, 2, 3] as const)["123".indexOf(event.key)];
      if (choice) setAnswer(choice.value);
      if (level) setConfidence(level);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });

  const rate = async (selfRating: SelfRating) => {
    if (!given) return;
    try {
      await api.rate(exam.id, question.id, selfRating);
      onChange({ ...question, given: { ...given, selfRating } } as typeof question);
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  return (
    <Board className="stage" label={say("Soru", "Question")}>
      <div className="wall">
        <StageTitle exam={exam} question={question} index={index} onOpen={onOpen} />
        {question.type === "run" ? (
          <>
            <p className={reveal ? "asked answered" : "asked"}>
              <Prose text={question.question} />
            </p>
            {question.reveal?.evidence.map(({ file, lines }) => (
              <Diff key={`${file}:${lines[0]?.number}`} file={file} lines={lines} />
            ))}
          </>
        ) : (
          <Diff
            file={`${question.project}/${question.file}`}
            lines={question.diff}
            note={question.reveal && boardNote(question.reveal)}
          />
        )}
      </div>
      <div className="sheet">
        {question.type !== "run" && (
          <p className="ask">
            <Prose text={question.question} />
          </p>
        )}
        {given && reveal ? (
          <div ref={result} tabIndex={-1} className="result">
            {question.type === "run" ? (
              <RunVerdict
                correct={given.correct}
                chosen={question.options[question.given?.option ?? -1] ?? ""}
                question={question}
              />
            ) : (
              question.given &&
              question.reveal && (
                <>
                  <Verdict
                    correct={given.correct}
                    answer={question.given.answer}
                    reveal={question.reveal}
                  />
                  {question.reveal.testWriter && (
                    <MissingTestOffer
                      exam={exam.id}
                      question={question.id}
                      writer={question.reveal.testWriter}
                    />
                  )}
                </>
              )
            )}
            {given.rationale && (
              <div className="evidence">
                <h3>{say("Senin açıklaman", "Your explanation")}</h3>
                <p className="pen">{given.rationale}</p>
                <fieldset className="scale">
                  <legend>
                    {say("Yukarıdaki açıklamayla tuttu mu?", "Did it match the explanation above?")}
                  </legend>
                  {([3, 2, 1] as const).map((value) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="rating"
                        checked={given.selfRating === value}
                        onChange={() => rate(value)}
                      />
                      {RATING_LABELS[value]}
                    </label>
                  ))}
                </fieldset>
              </div>
            )}
            <button type="button" className="button" onClick={onNext}>
              {finished
                ? say("Sonucu gör", "See the result")
                : say("Sonraki soru", "Next question")}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <AnswerChoices choices={choices} value={answer} onChange={setAnswer} />
            <ConfidenceScale value={confidence} onChange={setConfidence} />
            <label className="rationale">
              {say("Neden?", "Why?")}
              <textarea
                className="pen"
                rows={1}
                maxLength={1000}
                placeholder={say("İstersen bir cümleyle anlat", "One sentence, if you like")}
                value={rationale}
                onChange={(event) => setRationale(event.target.value)}
              />
            </label>
            <div className="lock">
              <button type="submit" className="button" disabled={!answer || !confidence || saving}>
                {saving
                  ? say("Kaydediliyor…", "Saving…")
                  : say("Cevabı kilitle", "Lock the answer")}
              </button>
              <p className="muted" aria-live="polite">
                {!answer
                  ? say("Önce bir şık seç.", "Choose an option first.")
                  : !confidence
                    ? say("Ne kadar emin olduğunu da seç.", "Also choose how certain you are.")
                    : say("Kilitledikten sonra değişmez.", "You cannot change it after locking.")}
              </p>
            </div>
            <p className="muted small keys">
              {say("Klavyeyle:", "Keyboard:")} <kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd>{" "}
              {say("şık", "option")}, <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>{" "}
              {say("eminlik", "certainty")}, <kbd>Enter</kbd> {say("kilitler", "locks")}
            </p>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Board>
  );
}

function Result({ exam, onOpen }: { exam: ExamView; onOpen: (index: number) => void }) {
  const { questions } = exam;
  const predictions = questions.filter((question) => question.type !== "tell");
  const tells = questions.filter((question) => question.type === "tell");
  const correct = predictions.filter((question) => question.given?.correct).length;
  const explained = tells.filter((question) => question.given?.correct).length;
  const certain = predictions.filter((q) => q.given?.confidence === 3 && !q.given.correct).length;
  const gaps = questions.filter((q) => q.type === undefined && q.reveal?.proof).length;
  const grade = gradeOf(questions);
  const passed = grade >= 80 && explained === tells.length;
  return (
    <Board className="stage result-page" label={say("Sonuç", "Result")}>
      <div className="wall">
        <ChalkTitle>
          {passed
            ? say("Otur, pekiyi.", "Sit down, excellent.")
            : say("Yarın yine tahtadasın.", "Back to the board tomorrow.")}
        </ChalkTitle>
        <p className="lead">
          {certain > 0
            ? say(
                `${certain} soruda emindin ama yanıldın. İncelemeye oradan başla.`,
                `You were certain but wrong on ${count(certain, "question", "questions")}. Start your review there.`,
              )
            : passed
              ? say("Bu kodu anlatabilecek durumdasın.", "You are ready to explain this code.")
              : correct === predictions.length
                ? say(
                    "Ne olacağını biliyorsun ama tam anlatamadın. Yarın tekrar soracağız.",
                    "You know what happens but could not fully explain it. We will ask again tomorrow.",
                  )
                : say(
                    "Yanıldığın soruları yarın tekrar soracağız.",
                    "We will ask the questions you missed again tomorrow.",
                  )}
        </p>
        {gaps > 0 && (
          <p>
            {say(
              `Bu sözlüde ${gaps} test açığı gördün: kodun davranışı değişti ama projenin testleri fark etmedi.`,
              `You saw ${count(gaps, "gap", "gaps")} in the tests: the code behaved differently and the project's tests did not notice.`,
            )}
          </p>
        )}
        {exam.details.note && <p>{exam.details.note}</p>}
        <p className="actions">
          <Link to="/analysis" className="button">
            {say("Analizi aç", "Open the analysis")}
          </Link>
          <Link to={exam.details.projectId ? `/project/${exam.details.projectId}` : "/projects"}>
            {exam.details.projectId
              ? say("Projeye dön", "Back to the project")
              : say("Kendi projeni bağla", "Connect your own project")}
          </Link>
        </p>
      </div>
      <div className="sheet">
        <div className="grade-row">
          <div>
            <h2>{exam.title}</h2>
            {exam.details.change && <p>{exam.details.change}</p>}
            <p className="muted">
              {predictions.length > 0 &&
                say(
                  `${predictions.length} tahminden ${correct} doğru`,
                  `${correct} of ${count(predictions.length, "prediction", "predictions")} right`,
                )}
              {predictions.length > 0 && tells.length > 0 && <br />}
              {tells.length > 0 &&
                say(
                  `${tells.length} sorudan ${explained} tanesini tam anlattın`,
                  `${explained} of ${count(tells.length, "question", "questions")} fully explained`,
                )}
            </p>
          </div>
          <Grade value={grade} />
        </div>
        <ol className="answers">
          {questions.map((question, index) => (
            <li key={question.id}>
              <button type="button" onClick={() => onOpen(index)}>
                {isHalf(question) ? (
                  <b className="half" aria-hidden="true">
                    {fraction(question)}
                  </b>
                ) : (
                  <Mark correct={question.given?.correct ?? false} />
                )}
                <span>
                  <span className="visually-hidden">
                    {isHalf(question)
                      ? say("Kısmen: ", "Partly: ")
                      : question.given?.correct
                        ? say("Doğru: ", "Right: ")
                        : say("Yanlış: ", "Wrong: ")}
                  </span>
                  <Prose text={question.question} />
                  {question.type === "tell" && question.given?.selfRating && (
                    <span className="muted">{toldLabel(question)}.</span>
                  )}
                  {question.type !== "tell" && question.reveal && question.given && (
                    <span className="muted">
                      <Prose
                        text={
                          question.type === "run"
                            ? (question.options[question.reveal.correctOption] ?? "")
                            : ANSWER_LABELS[question.reveal.outcome].result
                        }
                      />
                      . {say("Sen", "You said")}{" "}
                      <span className="pen">{CONFIDENCE_LABELS[question.given.confidence]}</span>
                      {say(" demiştin.", ".")}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </Board>
  );
}
