import { useCallback, useEffect, useRef, useState } from "react";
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
  isDone,
  isHalf,
  type Question,
  StageTitle,
} from "../exam-parts.tsx";
import {
  ANSWER_LABELS,
  CONFIDENCE_LABELS,
  percent,
  RATING_LABELS,
  TOLD_LABELS,
} from "../labels.ts";
import { transition } from "../motion.ts";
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
  if (!data) return <p className="message muted">Sözlü açılıyor…</p>;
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
                <h2>Sorarlarsa</h2>
                <p>
                  Biri bu iş hakkında soru sorduğunda ne diyeceğin. Projenin sayfasında da durur.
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
    <Board className="stage" label="Soru">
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
                <Verdict
                  correct={given.correct}
                  answer={question.given.answer}
                  reveal={question.reveal}
                />
              )
            )}
            {given.rationale && (
              <div className="evidence">
                <h3>Senin açıklaman</h3>
                <p className="pen">{given.rationale}</p>
                <fieldset className="scale">
                  <legend>Yukarıdaki açıklamayla tuttu mu?</legend>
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
              {finished ? "Sonucu gör" : "Sonraki soru"}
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
              Neden?
              <textarea
                className="pen"
                rows={1}
                maxLength={1000}
                placeholder="İstersen bir cümleyle anlat"
                value={rationale}
                onChange={(event) => setRationale(event.target.value)}
              />
            </label>
            <div className="lock">
              <button type="submit" className="button" disabled={!answer || !confidence || saving}>
                {saving ? "Kaydediliyor…" : "Cevabı kilitle"}
              </button>
              <p className="muted" aria-live="polite">
                {!answer
                  ? "Önce bir şık seç."
                  : !confidence
                    ? "Ne kadar emin olduğunu da seç."
                    : "Kilitledikten sonra değişmez."}
              </p>
            </div>
            <p className="muted small keys">
              Klavyeyle: <kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> şık, <kbd>1</kbd> <kbd>2</kbd>{" "}
              <kbd>3</kbd> eminlik, <kbd>Enter</kbd> kilitler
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
  const grade = percent(correct, predictions.length);
  const good = grade >= 80 || predictions.length === 0;
  const passed = good && explained === tells.length;
  return (
    <Board className="stage result-page" label="Sonuç">
      <div className="wall">
        <ChalkTitle>{passed ? "Otur, pekiyi." : "Yarın yine tahtadasın."}</ChalkTitle>
        <p className="lead">
          {certain > 0
            ? `${certain} soruda emindin ama yanıldın. İncelemeye oradan başla.`
            : passed
              ? "Bu kodu anlatabilecek durumdasın."
              : good
                ? "Ne olacağını biliyorsun ama tam anlatamadın. Yarın tekrar soracağız."
                : "Yanıldığın soruları yarın tekrar soracağız."}
        </p>
        {gaps > 0 && (
          <p>
            Bu sözlüde {gaps} test açığı gördün: kodun davranışı değişti ama projenin testleri fark
            etmedi.
          </p>
        )}
        {exam.details.note && <p>{exam.details.note}</p>}
        <p className="actions">
          <Link to="/analiz" className="button">
            Analizi aç
          </Link>
          <Link to={exam.details.projectId ? `/proje/${exam.details.projectId}` : "/projeler"}>
            {exam.details.projectId ? "Projeye dön" : "Kendi projeni bağla"}
          </Link>
        </p>
      </div>
      <div className="sheet">
        <div className="grade-row">
          <div>
            <h2>{exam.title}</h2>
            {exam.details.change && <p>{exam.details.change}</p>}
            <p className="muted">
              {predictions.length > 0 && `${predictions.length} tahminden ${correct} doğru`}
              {predictions.length > 0 && tells.length > 0 && <br />}
              {tells.length > 0 && `${tells.length} sorudan ${explained} tanesini tam anlattın`}
            </p>
          </div>
          {predictions.length > 0 && <Grade value={grade} />}
        </div>
        <ol className="answers">
          {questions.map((question, index) => (
            <li key={question.id}>
              <button type="button" onClick={() => onOpen(index)}>
                {isHalf(question) ? (
                  <b className="half" aria-hidden="true">
                    ½
                  </b>
                ) : (
                  <Mark correct={question.given?.correct ?? false} />
                )}
                <span>
                  <span className="visually-hidden">
                    {isHalf(question)
                      ? "Kısmen: "
                      : question.given?.correct
                        ? "Doğru: "
                        : "Yanlış: "}
                  </span>
                  <Prose text={question.question} />
                  {question.type === "tell" && question.given?.selfRating && (
                    <span className="muted">{TOLD_LABELS[question.given.selfRating]}.</span>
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
                      . Sen{" "}
                      <span className="pen">{CONFIDENCE_LABELS[question.given.confidence]}</span>{" "}
                      demiştin.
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
