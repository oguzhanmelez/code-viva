import { useEffect, useState } from "react";
import type { MissingTest, TestWriting } from "../../src/exam/types.ts";
import { api } from "./api.ts";
import { say } from "./language.ts";

const POLL_MS = 2_000;

/** Offered next to a proven gap. Nothing is written, sent or paid for until the button is pressed. */
export function MissingTestOffer(props: { exam: string; question: string; writer: string }) {
  const { exam, question, writer } = props;
  const [work, setWork] = useState<TestWriting>();
  const [error, setError] = useState<string>();
  const writing = work?.state === "writing";

  // Also when the page is reopened: the work goes on without it.
  useEffect(() => {
    let left = false;
    const look = () =>
      api.testOf(exam, question).then(
        (found) => {
          if (left) return;
          setError(undefined);
          setWork(found);
        },
        (cause: Error) => {
          if (!left) setError(cause.message);
        },
      );
    if (!writing) look();
    const timer = writing ? setInterval(look, POLL_MS) : undefined;
    return () => {
      left = true;
      clearInterval(timer);
    };
  }, [writing, exam, question]);

  const start = async () => {
    setError(undefined);
    try {
      setWork(await api.writeTest(exam, question));
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  if (work?.state === "done") return <Written test={work.test} />;
  return (
    <div className="evidence missing-test">
      <h3>{say("Bu açığı kapatacak bir test ister misin?", "Do you want a test for this gap?")}</h3>
      <div aria-live="polite">
        {writing ? (
          <p>
            {say(
              "AI testi yazıyor, test kapalı ortamda deneniyor. Birkaç dakika sürebilir. Sözlüye devam et, dönünce burada olur.",
              "The AI is writing the test, and it is tried in the closed sandbox. This can take a few minutes. Go on with the viva; it will be here when you come back.",
            )}
          </p>
        ) : (
          <p>
            {say(
              "AI bir test yazar. Test senin kodunda geçer, bu değişiklikte kırılırsa burada görürsün. Dosyalarına dokunulmaz.",
              "The AI writes a test. You see it here if it passes on your code and fails on this edit. Your files are not touched.",
            )}
          </p>
        )}
        {work?.state === "failed" && <p>{work.error}</p>}
      </div>
      {!writing && (
        <>
          <button type="button" className="button outline" disabled={!work} onClick={start}>
            {work?.state === "failed"
              ? say("Yeniden dene", "Try again")
              : say("Testi yaz", "Write the test")}
          </button>
          <p className="muted small">
            {say(`İlgili kod yine şuraya gider: ${writer}`, `The code goes to ${writer} again.`)}
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Written({ test }: { test: MissingTest }) {
  const { file, content, failingTests } = test;
  const [copied, setCopied] = useState<boolean>();
  const copy = () =>
    navigator.clipboard.writeText(content).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  const [name] = failingTests;
  return (
    <div className="evidence missing-test">
      <h3>{say("Açığı kapatan test", "The test that closes the gap")}</h3>
      <p>
        {say(
          "Senin kodunda iki kez geçti, bu değişiklikte iki kez kırıldı",
          "It passed twice on your code and failed twice on this edit",
        )}
        {name && (
          <>
            : <code>{name}</code>
          </>
        )}
        .
      </p>
      <figure>
        <figcaption>
          <code>{file}</code>
        </figcaption>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long lines scroll, also by keyboard */}
        <pre tabIndex={0}>{content.trimEnd()}</pre>
      </figure>
      <button type="button" className="button outline" onClick={copy}>
        {say("Testi kopyala", "Copy the test")}
      </button>
      <p className="muted small" aria-live="polite">
        {copied
          ? say("Kopyalandı.", "Copied.")
          : copied === false
            ? say("Kopyalanamadı. Elle seçip kopyala.", "Could not copy. Select the text yourself.")
            : say(
                "Testi AI yazdı. Projene eklemeden önce oku.",
                "The AI wrote this test. Read it before you add it to your project.",
              )}
      </p>
    </div>
  );
}
