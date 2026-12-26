import { useCallback, useState } from "react";
import evidence from "../../../content/evidence.json" with { type: "json" };
import type { DiffLine } from "../../../src/core/diff-view.ts";
import type { Answer } from "../../../src/exam/types.ts";
import { Board, ChalkTitle } from "../board.tsx";
import { AnswerChoices, boardNote, Diff, Prose, TEST_CHOICES, Verdict } from "../components.tsx";
import { ConnectForm } from "../connect.tsx";
import { teaser } from "../content.ts";
import { ANSWER_LABELS } from "../labels.ts";
import { say } from "../language.ts";
import { useSeen } from "../motion.ts";
import { CodeWalk } from "../opening/code-walk.tsx";
import { canPlay, Opening, PROMISE, TITLE } from "../opening/opening.tsx";
import { CrossOut, Underline } from "../pen.tsx";
import { Link } from "../router.tsx";

export function HomePage() {
  const [scene, setScene] = useState(canPlay);
  const stopScene = useCallback(() => setScene(false), []);
  return (
    <div className="home">
      {scene && <Opening onFail={stopScene} />}
      <Hero titled={!scene} />
      <CodeWalk scene={scene} onFail={stopScene} />
      <Evidence />
      <Closing />
    </div>
  );
}

/** Short enough to see the changed line without scrolling. */
const teaserLines = (teaser.diff as DiffLine[]).slice(6, -6);

/** The product itself: one real question, answerable without starting anything. */
function Hero({ titled }: { titled: boolean }) {
  const [answer, setAnswer] = useState<Answer>();
  const outcome = teaser.outcome as Answer;
  return (
    <Board className="hero">
      {titled && (
        <>
          <ChalkTitle>{TITLE.join(" ")}</ChalkTitle>
          <p className="lead">{PROMISE}</p>
          <ConnectForm />
        </>
      )}
      <div className="stage" id="soru">
        <Diff
          file={`${teaser.project}/${teaser.file}`}
          lines={teaserLines}
          write={titled}
          note={answer && boardNote({ ...teaser, outcome })}
        />
        <div className="sheet" aria-live="polite">
          {answer ? (
            <>
              <Verdict
                correct={answer === outcome}
                answer={answer}
                reveal={{ ...teaser, outcome }}
              />
              <p className="actions">
                <Link to="/projeler" className="button">
                  {say("Kendi kodunla dene", "Try it with your own code")}
                </Link>
                <button type="button" className="link" onClick={() => setAnswer(undefined)}>
                  {say("Soruya dön", "Back to the question")}
                </button>
              </p>
            </>
          ) : (
            <>
              <p className="ask">
                <Prose text={teaser.question} />
              </p>
              <AnswerChoices choices={TEST_CHOICES} value={answer} onChange={setAnswer} />
            </>
          )}
        </div>
      </div>
    </Board>
  );
}

/** A recorded case where the model was wrong and running the code showed it. */
function Evidence() {
  const said = useSeen<HTMLDivElement>();
  const truth = useSeen<HTMLDivElement>();
  return (
    <section className="proof" aria-labelledby="how">
      <h2 id="how">
        {say("Cevap anahtarını AI yazmaz.", "The AI does not write the answer key.")}
      </h2>
      <Diff file={`${evidence.project}/${evidence.file}`} lines={evidence.diff as DiffLine[]} />
      <div ref={said.ref} className={said.seen ? "claim seen" : "claim"}>
        <h3>
          {say(
            `${evidence.model} bu değişiklik için ne dedi?`,
            `What did ${evidence.model} say about this change?`,
          )}
        </h3>
        <p>
          {ANSWER_LABELS[evidence.predicted as Answer].choice}
          <CrossOut />
        </p>
      </div>
      <div ref={truth.ref} className={truth.seen ? "truth seen" : "truth"}>
        <h3>{say("Kod çalışınca ne oldu?", "What happened when the code ran?")}</h3>
        <p>{ANSWER_LABELS[evidence.outcome as Answer].result}</p>
        <Underline />
        <p>
          {say("Kırılan test:", "The test that failed:")} <code>{evidence.failingTests[0]}</code>
        </p>
      </div>
      <p className="lead">
        {say(
          "Bu yüzden her cevap, internete kapalı bir ortamda kodun kendisine sorulur. Çalışmayan ya da her seferinde farklı sonuç veren soru sana hiç gelmez.",
          "So every answer comes from the code itself, running in a sandbox without internet. A question that does not run, or gives a different result each time, never reaches you.",
        )}
      </p>
    </section>
  );
}

function Closing() {
  return (
    <Board className="closing">
      <ChalkTitle as="h2" still>
        {say("Sıra sende.", "Your turn.")}
      </ChalkTitle>
      <div className="wall">
        <ConnectForm />
        <p className="actions">
          <Link to="/projeler">{say("Hazır projeyle dene", "Try a ready project")}</Link>
          <Link to="/analiz?ornek">{say("Örnek analize bak", "See a sample analysis")}</Link>
        </p>
      </div>
    </Board>
  );
}
