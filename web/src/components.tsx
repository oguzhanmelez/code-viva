import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { DiffLine } from "../../src/core/diff-view.ts";
import { ANSWERS, type Answer, type Reveal, type ScenarioView } from "../../src/exam/types.ts";
import { dedent, tokenize } from "./code.ts";
import { ANSWER_LABELS } from "./labels.ts";
import { say } from "./language.ts";
import { Circle, Mark } from "./pen.tsx";

export function useLoad<T>(load: () => Promise<T>, initial?: T) {
  const [data, setData] = useState<T | undefined>(initial);
  const [error, setError] = useState<string>();
  const reload = useCallback(() => {
    setError(undefined);
    load().then(setData, (cause: Error) => setError(cause.message));
  }, [load]);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

export function Failure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="message" role="alert">
      <p>
        <Prose text={message} />
      </p>
      <button type="button" className="button" onClick={onRetry}>
        {say("Tekrar dene", "Try again")}
      </button>
    </section>
  );
}

const SIGNS = { same: " ", quoted: " ", removed: "−", added: "+" };
const SPOKEN = {
  same: "",
  quoted: "",
  removed: say("Eski satır: ", "Old line: "),
  added: say("Yeni satır: ", "New line: "),
};

/** What the examiner chalks next to the changed line once the answer is locked. */
export function boardNote({ outcome, failingTests }: Pick<Reveal, "outcome" | "failingTests">) {
  if (outcome === "survived") return say("kimse fark etmedi", "nobody noticed");
  if (outcome === "hangs") return say("burada takıldı", "got stuck here");
  return failingTests.length > 1
    ? say(`${failingTests.length} test yakaladı`, `${failingTests.length} tests caught it`)
    : say("bir test yakaladı", "one test caught it");
}

/** The code on the board. With `write`, the edit is chalked in while the page opens. */
export function Diff(props: {
  file: string;
  lines: DiffLine[];
  write?: boolean;
  note?: string | undefined;
}) {
  const { file, write, note } = props;
  const lines = dedent(props.lines);
  const changed = lines.findLastIndex((line) => line.kind !== "same");
  const code = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const pre = code.current;
    const line = pre?.children[changed] as HTMLElement | undefined;
    if (pre && line) pre.scrollTop = line.offsetTop - pre.clientHeight / 2;
  }, [changed]);
  const added = lines.some((line) => line.kind === "added");
  return (
    <figure className={`diff${added ? "" : " only-removed"}${write ? " write" : ""}`}>
      <figcaption>{file}</figcaption>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long lines scroll, also by keyboard */}
      <pre ref={code} tabIndex={0}>
        {lines.map((line, index) => (
          <Fragment key={index}>
            <div className={`line ${line.kind}`}>
              <span className="number" aria-hidden="true">
                {line.number ?? ""}
              </span>
              <span className="sign" aria-hidden="true">
                {SIGNS[line.kind]}
              </span>
              <code>
                <span className="visually-hidden">{SPOKEN[line.kind]}</span>
                {line.kind === "same" || line.kind === "quoted"
                  ? tokenize(line.text, file).map((token, position) => (
                      <span key={position} className={`token-${token.kind}`}>
                        {token.text}
                      </span>
                    ))
                  : [
                      <span key="indent" className="indent">
                        {line.text.slice(0, line.text.search(/\S|$/))}
                      </span>,
                      <span key="edit" className="edit">
                        <span>{line.text.trimStart()}</span>
                      </span>,
                    ]}
                {line.text === "" && " "}
              </code>
            </div>
            {note && index === changed && (
              <div className="board-note">
                <svg viewBox="0 0 40 30" aria-hidden="true">
                  <path pathLength="1" d="M36 24C22 27 10 22 8 5M2 12l6-8 8 6" />
                </svg>
                {note}
              </div>
            )}
          </Fragment>
        ))}
      </pre>
    </figure>
  );
}

/** Model texts quote code with backticks; everything else stays plain text. */
export function Prose({ text }: { text: string }) {
  return text
    .split(/(`[^`]+`)/)
    .map((part, index) =>
      part.startsWith("`") && part.length > 2 ? <code key={index}>{part.slice(1, -1)}</code> : part,
    );
}

const LETTERS = ["A", "B", "C"];

/** The same three results for every "would a test notice?" question. */
export const TEST_CHOICES = ANSWERS.map((value) => ({
  value,
  label: ANSWER_LABELS[value].choice,
}));

export function AnswerChoices<T extends string>(props: {
  choices: { value: T; label: string }[];
  value: T | undefined;
  onChange: (answer: T) => void;
}) {
  return (
    <fieldset className="choices">
      <legend className="visually-hidden">{say("Ne olur?", "What happens?")}</legend>
      {props.choices.map(({ value, label }, index) => (
        <label key={value} className="choice">
          <input
            type="radio"
            name="answer"
            checked={props.value === value}
            onChange={() => props.onChange(value)}
          />
          <span className="letter" aria-hidden="true">
            {LETTERS[index]}
            <Circle />
          </span>
          <span>
            <Prose text={label} />
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function Verdict(props: { correct: boolean; answer: Answer; reveal: Reveal }) {
  const { correct, answer, reveal } = props;
  const { outcome, failingTests, explanation, proof } = reveal;
  return (
    <div className="verdict">
      <div className="ruling">
        <Mark correct={correct} />
        <div>
          <h2>{ANSWER_LABELS[outcome].result}</h2>
          <p>
            {correct ? say("Bildin.", "Correct.") : say("Bilemedin.", "Not this time.")}{" "}
            {say("Cevabın:", "Your answer:")}{" "}
            <span className="pen">{ANSWER_LABELS[answer].choice}</span>
          </p>
        </div>
      </div>
      {failingTests.length > 0 && (
        <div className="evidence">
          <h3>
            {failingTests.length > 1
              ? say(
                  `Kırılan ${failingTests.length} test`,
                  `The ${failingTests.length} tests that failed`,
                )
              : say("Kırılan test", "The test that failed")}
          </h3>
          <ul>
            {failingTests.slice(0, 3).map((name) => (
              <li key={name}>
                <code>{name}</code>
              </li>
            ))}
          </ul>
          {failingTests.length > 3 && (
            <p>
              {say(
                `ve ${failingTests.length - 3} test daha`,
                `and ${failingTests.length - 3} more`,
              )}
            </p>
          )}
        </div>
      )}
      {proof && (
        <div className="evidence">
          <h3>
            {say(
              "Ama davranış değişti: bu bir test açığı",
              "But the behaviour changed: this is a gap in the tests",
            )}
          </h3>
          <dl>
            <dt>{say("Önce", "Before")}</dt>
            <dd>
              <code>{proof.original}</code>
            </dd>
            <dt>{say("Sonra", "After")}</dt>
            <dd>
              <code>{proof.mutated}</code>
            </dd>
          </dl>
        </div>
      )}
      <p>
        <Prose text={explanation} />
      </p>
      <p className="muted small">
        {say(
          "Sonuç, kod kapalı ortamda çalıştırılarak bulundu. Açıklamayı AI yazdı.",
          "The result comes from running the code in a closed sandbox. The AI wrote the explanation.",
        )}
      </p>
    </div>
  );
}

/** The result of a "what happens if" question: what the program printed settles it. */
export function RunVerdict(props: { correct: boolean; chosen: string; question: ScenarioView }) {
  const { correct, chosen, question } = props;
  const { reveal } = question;
  if (!reveal) return null;
  return (
    <div className="verdict">
      <div className="ruling">
        <Mark correct={correct} />
        <div>
          <h2>
            <Prose text={question.options[reveal.correctOption] ?? ""} />
          </h2>
          <p>
            {correct ? say("Bildin.", "Correct.") : say("Bilemedin.", "Not this time.")}{" "}
            {say("Cevabın:", "Your answer:")}{" "}
            <span className="pen">
              <Prose text={chosen} />
            </span>
          </p>
        </div>
      </div>
      <div className="evidence">
        <h3>{say("Kod çalıştırılınca", "When the code runs")}</h3>
        <p>
          <code>{reveal.output}</code>
        </p>
        <details>
          <summary>{say("Çalıştırılan program", "The program that ran")}</summary>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long programs scroll */}
          <pre tabIndex={0}>{reveal.program}</pre>
        </details>
      </div>
      <p>
        <Prose text={reveal.explanation} />
      </p>
      <p className="muted small">
        {say(
          "Doğru şıkkı programın çıktısı belirledi. Soruyu ve açıklamayı AI yazdı.",
          "The program's output decided which option is right. The AI wrote the question and the explanation.",
        )}
      </p>
    </div>
  );
}
