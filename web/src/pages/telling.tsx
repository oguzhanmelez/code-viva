import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import type {
  Confidence,
  PointMark,
  SelfRating,
  TellingReveal,
  TellingView,
} from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Board } from "../board.tsx";
import { Diff, Prose } from "../components.tsx";
import { type CardProps, ConfidenceScale, StageTitle, toldLabel } from "../exam-parts.tsx";
import { say } from "../language.ts";

/** A few words cannot explain anything. */
const MIN_LENGTH = 15;

/** "How does this work?" First in the developer's own words, then next to the real code. */
export function TellingCard(props: CardProps<TellingView>) {
  const { exam, question, index, onOpen } = props;
  const { given, reveal } = question;
  return (
    <Board className="stage" label={say("Soru", "Question")}>
      <div className="wall">
        <StageTitle exam={exam} question={question} index={index} onOpen={onOpen} />
        <p className={reveal ? "asked answered" : "asked"}>
          <Prose text={question.question} />
        </p>
        {reveal?.evidence.map(({ file, lines }) => (
          <Diff key={`${file}:${lines[0]?.number}`} file={file} lines={lines} />
        ))}
      </div>
      <div className="sheet">
        {given && reveal ? <Compare {...props} reveal={reveal} /> : <Tell {...props} />}
      </div>
    </Board>
  );
}

function Tell({ exam, question, onChange }: CardProps<TellingView>) {
  const [words, setWords] = useState("");
  const [confidence, setConfidence] = useState<Confidence>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const missing =
    words.trim().length < MIN_LENGTH
      ? say("Bir iki cümleyle anlat.", "Explain it in a sentence or two.")
      : confidence
        ? undefined
        : say("Ne kadar emin olduğunu da seç.", "Also choose how certain you are.");

  const submit = async () => {
    if (missing || !confidence || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const answer = { confidence, rationale: words.trim() };
      onChange({ ...question, ...(await api.tell(exam.id, question.id, answer)) });
    } catch (cause) {
      setError((cause as Error).message);
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
      }}
    >
      <label className="rationale tell">
        {say("Biri sana sordu. Ne dersin?", "Somebody asked you. What do you say?")}
        <textarea
          className="pen"
          rows={6}
          maxLength={2000}
          placeholder={say(
            "Koda bakmadan, kendi cümlelerinle",
            "In your own words, without looking at the code",
          )}
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
      </label>
      {question.reader && (
        <p className="muted small">
          {say(
            `Yazdığını, maddeleri ön işaretlemesi için AI okur: ${question.reader}`,
            `The AI reads what you write, to suggest which points you made: ${question.reader}`,
          )}
        </p>
      )}
      <ConfidenceScale value={confidence} onChange={setConfidence} />
      <div className="lock">
        <button type="submit" className="button" disabled={missing !== undefined || saving}>
          {saving ? say("Kaydediliyor…", "Saving…") : say("Cevabı göster", "Show the answer")}
        </button>
        <p className="muted" aria-live="polite">
          {missing ??
            say("Gösterdikten sonra değiştiremezsin.", "You cannot change it after that.")}
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Compare(props: CardProps<TellingView> & { reveal: TellingReveal }) {
  const { exam, question, finished, reveal, onChange, onNext } = props;
  const { given } = question;
  const { explanation, points, check } = reveal;
  /** Undefined until the developer ticks something; then their choice stands. */
  const [chosen, setChosen] = useState<number[]>();
  const [marks, setMarks] = useState<PointMark[] | "reading" | "none">(
    question.reader ? "reading" : "none",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const result = useRef<HTMLDivElement>(null);
  const rated = given?.selfRating ?? null;
  // Focus moves here when the answer appears, not when a judged one is reopened.
  useEffect(() => {
    if (rated === null) result.current?.focus();
  }, [rated]);
  const asked = question.reader !== undefined && rated === null;
  useEffect(() => {
    if (!asked) return;
    let left = false;
    api
      .marks(exam.id, question.id)
      .catch(() => ({ marks: undefined }))
      .then((found) => {
        if (!left) setMarks(found.marks ?? "none");
      });
    return () => {
      left = true;
    };
  }, [asked, exam.id, question.id]);
  if (!given) return null;

  const suggested = Array.isArray(marks) ? marks : [];
  const said = chosen ?? suggested.flatMap((mark, index) => (mark.said ? [index] : []));

  const save = async () => {
    const selfRating: SelfRating = said.length === points.length ? 3 : said.length > 0 ? 2 : 1;
    setSaving(true);
    setError(undefined);
    try {
      await api.rate(exam.id, question.id, selfRating, said.length);
      const judged = { selfRating, pointsSaid: said.length, correct: selfRating === 3 };
      onChange({ ...question, given: { ...given, ...judged } });
      onNext();
    } catch (cause) {
      setError((cause as Error).message);
      setSaving(false);
    }
  };

  return (
    <div ref={result} tabIndex={-1} className="result">
      <div className="evidence">
        <h3>{say("Sen ne dedin?", "What did you say?")}</h3>
        <p className="pen">{given.rationale}</p>
      </div>
      <div>
        <h2>{say("Cevap", "Answer")}</h2>
        <p>
          <Prose text={explanation} />
        </p>
      </div>
      {check && (
        <details>
          <summary>
            {say("Bu, kod çalıştırılarak da denendi", "This was also tried by running the code")}
          </summary>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long programs scroll */}
          <pre tabIndex={0}>{check.program}</pre>
          <p>
            {say("Çıktısı:", "Output:")} <code>{check.output}</code>
          </p>
        </details>
      )}
      {rated === null ? (
        <>
          <fieldset className="points">
            <legend>{say("Hangilerini söyledin?", "Which of these did you say?")}</legend>
            <p className="muted small" aria-live="polite">
              {hint(marks, question.reader !== undefined)}
            </p>
            {points.map((point, index) => (
              <label key={point}>
                <input
                  type="checkbox"
                  checked={said.includes(index)}
                  onChange={() =>
                    setChosen(
                      said.includes(index) ? said.filter((i) => i !== index) : [...said, index],
                    )
                  }
                />
                <span>
                  <Prose text={point} />
                  <Note mark={suggested[index]} />
                </span>
              </label>
            ))}
          </fieldset>
          <div className="lock">
            <button type="button" className="button" disabled={saving} onClick={save}>
              {say("Kaydet ve devam et", "Save and continue")}
            </button>
            <p className="muted" aria-live="polite">
              {say(
                `${points.length} maddeden ${said.length} tanesi`,
                `${said.length} of ${points.length} points`,
              )}
            </p>
          </div>
        </>
      ) : (
        <>
          <div>
            <h3>{toldLabel(question)}</h3>
            <ul className="red-pen">
              {points.map((point) => (
                <li key={point}>
                  <Prose text={point} />
                </li>
              ))}
            </ul>
          </div>
          <button type="button" className="button" onClick={onNext}>
            {finished ? say("Sonucu gör", "See the result") : say("Sonraki soru", "Next question")}
          </button>
        </>
      )}
      <p className="muted small">
        {say(
          "Cevabı AI yazdı. Tahtadaki satırların projende gerçekten bulunduğu kodla denetlendi.",
          "The AI wrote the answer. Code checked that the lines on the board really are in your project.",
        )}
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function hint(marks: PointMark[] | "reading" | "none", hasReader: boolean): string {
  if (marks === "reading") {
    return say(
      "AI cevabını okuyor. Beklemeden kendin de işaretleyebilirsin.",
      "The AI is reading your answer. You can also tick the points yourself.",
    );
  }
  if (marks !== "none") {
    return say(
      "AI ön işaretledi. Yanılmış olabilir, son sözü sen söylersin.",
      "The AI ticked these for you. It can be wrong; you have the last word.",
    );
  }
  return hasReader
    ? say(
        "AI cevabını okuyamadı. Maddelerle sen karşılaştır.",
        "The AI could not read your answer. Compare it with the points yourself.",
      )
    : say(
        "Cevabını maddelerle sen karşılaştır; burada puanı AI vermez.",
        "Compare your answer with the points yourself; no AI grades it here.",
      );
}

/** Why the AI ticked a point, or left it open. */
function Note({ mark }: { mark: PointMark | undefined }) {
  if (mark?.quote) {
    return <small className="pen">{say(`Sözün: “${mark.quote}”`, `You: “${mark.quote}”`)}</small>;
  }
  if (!mark?.reason) return null;
  return (
    <small>
      <Prose text={mark.reason} />
    </small>
  );
}
