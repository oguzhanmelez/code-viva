import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import type {
  Confidence,
  SelfRating,
  TellingReveal,
  TellingView,
} from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Board } from "../board.tsx";
import { Diff, Prose } from "../components.tsx";
import { type CardProps, ConfidenceScale, StageTitle } from "../exam-parts.tsx";
import { TOLD_LABELS } from "../labels.ts";

/** A few words cannot explain anything. */
const MIN_LENGTH = 15;

/** "How does this work?" First in the developer's own words, then next to the real code. */
export function TellingCard(props: CardProps<TellingView>) {
  const { exam, question, index, onOpen } = props;
  const { given, reveal } = question;
  return (
    <Board className="stage" label="Soru">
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
      ? "Bir iki cümleyle anlat."
      : confidence
        ? undefined
        : "Ne kadar emin olduğunu da seç.";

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
        Biri sana sordu. Ne dersin?
        <textarea
          className="pen"
          rows={6}
          maxLength={2000}
          placeholder="Koda bakmadan, kendi cümlelerinle"
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
      </label>
      <ConfidenceScale value={confidence} onChange={setConfidence} />
      <div className="lock">
        <button type="submit" className="button" disabled={missing !== undefined || saving}>
          {saving ? "Kaydediliyor…" : "Cevabı göster"}
        </button>
        <p className="muted" aria-live="polite">
          {missing ?? "Gösterdikten sonra değiştiremezsin."}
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
  const [said, setSaid] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const result = useRef<HTMLDivElement>(null);
  const rated = given?.selfRating ?? null;
  // Focus moves here when the answer appears, not when a judged one is reopened.
  useEffect(() => {
    if (rated === null) result.current?.focus();
  }, [rated]);
  if (!given) return null;

  const save = async () => {
    const selfRating: SelfRating = said.length === points.length ? 3 : said.length > 0 ? 2 : 1;
    setSaving(true);
    setError(undefined);
    try {
      await api.rate(exam.id, question.id, selfRating);
      onChange({ ...question, given: { ...given, selfRating, correct: selfRating === 3 } });
      onNext();
    } catch (cause) {
      setError((cause as Error).message);
      setSaving(false);
    }
  };

  return (
    <div ref={result} tabIndex={-1} className="result">
      <div className="evidence">
        <h3>Sen ne dedin?</h3>
        <p className="pen">{given.rationale}</p>
      </div>
      <div>
        <h2>Cevap</h2>
        <p>
          <Prose text={explanation} />
        </p>
      </div>
      {check && (
        <details>
          <summary>Bu, kod çalıştırılarak da denendi</summary>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long programs scroll */}
          <pre tabIndex={0}>{check.program}</pre>
          <p>
            Çıktısı: <code>{check.output}</code>
          </p>
        </details>
      )}
      {rated === null ? (
        <>
          <fieldset className="points">
            <legend>Hangilerini söyledin?</legend>
            {points.map((point, index) => (
              <label key={point}>
                <input
                  type="checkbox"
                  checked={said.includes(index)}
                  onChange={() =>
                    setSaid(
                      said.includes(index) ? said.filter((i) => i !== index) : [...said, index],
                    )
                  }
                />
                <span>
                  <Prose text={point} />
                </span>
              </label>
            ))}
          </fieldset>
          <div className="lock">
            <button type="button" className="button" disabled={saving} onClick={save}>
              Kaydet ve devam et
            </button>
            <p className="muted" aria-live="polite">
              {points.length} maddeden {said.length} tanesi
            </p>
          </div>
        </>
      ) : (
        <>
          <div>
            <h3>{TOLD_LABELS[rated]}</h3>
            <ul className="red-pen">
              {points.map((point) => (
                <li key={point}>
                  <Prose text={point} />
                </li>
              ))}
            </ul>
          </div>
          <button type="button" className="button" onClick={onNext}>
            {finished ? "Sonucu gör" : "Sonraki soru"}
          </button>
        </>
      )}
      <p className="muted small">
        Cevabı AI yazdı. Tahtadaki satırların projende gerçekten bulunduğu kodla denetlendi.
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
