import { useEffect, useState } from "react";
import type { Preparation } from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Board, ChalkTitle } from "../board.tsx";
import { count } from "../labels.ts";
import { say } from "../language.ts";
import { useNoticePermission } from "../notice.ts";
import { Link } from "../router.tsx";

const POLL_MS = 1_500;
const STEPS = [
  {
    stage: "setup",
    text: say("Kod kapalı ortama kuruluyor", "Installing the code in a closed sandbox"),
  },
  {
    stage: "baseline",
    text: say("Testleri varsa iki kez çalıştırılıyor", "Running its tests twice, if it has any"),
  },
  {
    stage: "questions",
    text: say(
      "AI kodu okuyor, soruları deneyerek hazırlıyor",
      "The AI reads the code and tries out its questions",
    ),
  },
];
const TITLES: Partial<Record<Preparation["stage"], string>> = {
  consent: say("Önce iznin lazım.", "First we need your permission."),
  failed: say("Sözlü başlamadı.", "The viva did not start."),
};

/** Shown while the questions about the developer's own change are being proven. */
export function Preparing(props: { preparation: Preparation; onChange: () => void }) {
  const { preparation, onChange } = props;
  const { project, change, files, stage, tried } = preparation;
  const waiting = stage !== "consent" && stage !== "failed";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(onChange, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, onChange]);
  const current = STEPS.findIndex((step) => step.stage === stage);

  return (
    <Board className="stage preparing" label={say("Sözlü hazırlanıyor", "Preparing the viva")}>
      <div className="wall">
        <ChalkTitle>
          {TITLES[stage] ?? say("Soruların hazırlanıyor.", "Preparing your questions.")}
        </ChalkTitle>
        {waiting && (
          <>
            <ol className="progress" aria-live="polite">
              {STEPS.map((step, index) => (
                <li
                  key={step.stage}
                  className={index < current ? "done" : index === current ? "current" : ""}
                  aria-current={index === current ? "step" : undefined}
                >
                  <span>
                    {step.text}
                    {step.stage === "questions" &&
                      tried > 0 &&
                      say(` (${tried} deneme)`, ` (${count(tried, "try", "tries")})`)}
                  </span>
                </li>
              ))}
            </ol>
            <p className="lead">
              {say(
                "Birkaç dakika sürer. Bu sırada kodunu bir kez daha oku.",
                "It takes a few minutes. Read your code once more meanwhile.",
              )}
            </p>
            <Notice />
          </>
        )}
        {stage === "consent" && (
          <p className="lead">
            {say(
              "Soruları yazacak AI modeli senin bilgisayarında çalışmıyor.",
              "The AI model that will write the questions does not run on your computer.",
            )}
          </p>
        )}
        {stage === "failed" && <p className="lead">{preparation.error}</p>}
      </div>
      <div className="sheet">
        {stage === "consent" ? (
          <Consent preparation={preparation} onChange={onChange} />
        ) : stage === "failed" ? (
          <>
            {preparation.detail && (
              <details open>
                <summary>{say("Programın çıktısı", "The program's output")}</summary>
                {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long output scrolls */}
                <pre tabIndex={0}>{preparation.detail}</pre>
              </details>
            )}
            <p>
              {preparation.projectId ? (
                <Link to={`/project/${preparation.projectId}`}>
                  {say("Projeye dön ve yeniden dene", "Go back to the project and try again")}
                </Link>
              ) : (
                <>
                  {say(
                    "Yeniden denemek için projende şunu yaz:",
                    "To try again, type this in your project:",
                  )}{" "}
                  <code>viva</code>
                </>
              )}
            </p>
          </>
        ) : (
          <>
            <h2>{project}</h2>
            {change && <p>{change}</p>}
            <Files files={files} />
          </>
        )}
      </div>
    </Board>
  );
}

/** Offers to call the developer back, so that nobody has to watch this page. */
function Notice() {
  const { state, ask } = useNoticePermission();
  if (state === "default") {
    return (
      <p>
        <button type="button" className="link" onClick={ask}>
          {say("Hazır olunca bana haber ver", "Tell me when they are ready")}
        </button>
      </p>
    );
  }
  return (
    <p aria-live="polite">
      {state === "granted"
        ? say(
            "Başka sekmeye geçebilirsin, hazır olunca bildirim gelir. Bu sekmeyi kapatma.",
            "You can go to another tab; you will be notified. Keep this tab open.",
          )
        : say(
            "Başka sekmeye geçebilirsin, hazır olunca bu sekmenin başlığı değişir.",
            "You can go to another tab; the title of this one changes when they are ready.",
          )}
    </p>
  );
}

function Files({ files }: { files: string[] }) {
  return (
    <div>
      <h3>{say("Sorulacak dosyalar", "Files you will be asked about")}</h3>
      <ul className="file-list">
        {files.slice(0, 8).map((file) => (
          <li key={file}>
            <code>{file}</code>
          </li>
        ))}
      </ul>
      {files.length > 8 && (
        <p className="muted">
          {say(
            `ve ${files.length - 8} dosya daha`,
            `and ${count(files.length - 8, "more file", "more files")}`,
          )}
        </p>
      )}
    </div>
  );
}

function Consent({ preparation, onChange }: { preparation: Preparation; onChange: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const decide = async (allowed: boolean) => {
    setSaving(true);
    setError(undefined);
    try {
      await api.consent(preparation.id, allowed);
      onChange();
    } catch (cause) {
      setError((cause as Error).message);
    }
    setSaving(false);
  };
  return (
    <>
      <h2>
        {say(
          `${preparation.project} kodunu gönderelim mi?`,
          `Send the code of ${preparation.project}?`,
        )}
      </h2>
      <dl className="terms">
        <dt>{say("Nereye", "Where to")}</dt>
        <dd>{preparation.destination}</dd>
        <dt>{say("Ne gider", "What is sent")}</dt>
        <dd>
          {say(
            "Seçtiğin kod ve ilgili testler. AI gerek görürse projenin başka dosyalarını da okuyabilir. Kendi cümlelerinle anlattığın cevaplar da maddeleri ön işaretlemesi için gider.",
            "The code you chose and its tests. The AI may also read other files of the project if it needs them. Answers you give in your own words are sent too, so that it can suggest which points you made.",
          )}
        </dd>
        <dt>{say("Ne gitmez", "What is not sent")}</dt>
        <dd>
          {say(
            "Gizli dosyalar ve git'in yok saydıkları, örneğin",
            "Secret files and whatever git ignores, such as",
          )}{" "}
          <code>.env</code>.
        </dd>
      </dl>
      <Files files={preparation.files} />
      <p>
        {say(
          "Şirket kodunu, şirketinin izni yoksa gönderme.",
          "Do not send company code without your company's permission.",
        )}
      </p>
      <div className="actions">
        <button type="button" className="button" disabled={saving} onClick={() => decide(true)}>
          {say("İzin ver ve başla", "Allow and start")}
        </button>
        <button type="button" className="link" disabled={saving} onClick={() => decide(false)}>
          {say("Vazgeç", "Cancel")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="muted small">
        {say("Bu proje için bir daha sormayız.", "We will not ask again for this project.")}
      </p>
    </>
  );
}
