import { useEffect, useState } from "react";
import type { Preparation } from "../../../src/exam/types.ts";
import { api } from "../api.ts";
import { Board, ChalkTitle } from "../board.tsx";
import { Link } from "../router.tsx";

const POLL_MS = 1_500;
const STEPS = [
  { stage: "setup", text: "Kod kapalı ortama kuruluyor" },
  { stage: "baseline", text: "Testleri varsa iki kez çalıştırılıyor" },
  { stage: "questions", text: "AI kodu okuyor, soruları deneyerek hazırlıyor" },
];
const TITLES: Partial<Record<Preparation["stage"], string>> = {
  consent: "Önce iznin lazım.",
  failed: "Sözlü başlamadı.",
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
    <Board className="stage preparing" label="Sözlü hazırlanıyor">
      <div className="wall">
        <ChalkTitle>{TITLES[stage] ?? "Soruların hazırlanıyor."}</ChalkTitle>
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
                    {step.stage === "questions" && tried > 0 && ` (${tried} deneme)`}
                  </span>
                </li>
              ))}
            </ol>
            <p className="lead">Birkaç dakika sürer. Bu sırada kodunu bir kez daha oku.</p>
          </>
        )}
        {stage === "consent" && (
          <p className="lead">Soruları yazacak AI modeli senin bilgisayarında çalışmıyor.</p>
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
                <summary>Programın çıktısı</summary>
                {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long output scrolls */}
                <pre tabIndex={0}>{preparation.detail}</pre>
              </details>
            )}
            <p>
              {preparation.projectId ? (
                <Link to={`/proje/${preparation.projectId}`}>Projeye dön ve yeniden dene</Link>
              ) : (
                <>
                  Yeniden denemek için projende <code>viva</code> yaz.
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

function Files({ files }: { files: string[] }) {
  return (
    <div>
      <h3>Sorulacak dosyalar</h3>
      <ul className="file-list">
        {files.slice(0, 8).map((file) => (
          <li key={file}>
            <code>{file}</code>
          </li>
        ))}
      </ul>
      {files.length > 8 && <p className="muted">ve {files.length - 8} dosya daha</p>}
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
      <h2>{preparation.project} kodunu gönderelim mi?</h2>
      <dl className="terms">
        <dt>Nereye</dt>
        <dd>{preparation.destination}</dd>
        <dt>Ne gider</dt>
        <dd>
          Seçtiğin kod ve ilgili testler. AI gerek görürse projenin başka dosyalarını da okuyabilir.
        </dd>
        <dt>Ne gitmez</dt>
        <dd>
          <code>.env</code> gibi gizli dosyalar ve git'in yok saydıkları.
        </dd>
      </dl>
      <Files files={preparation.files} />
      <p>Şirket kodunu, şirketinin izni yoksa gönderme.</p>
      <div className="actions">
        <button type="button" className="button" disabled={saving} onClick={() => decide(true)}>
          İzin ver ve başla
        </button>
        <button type="button" className="link" disabled={saving} onClick={() => decide(false)}>
          Vazgeç
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="muted small">Bu proje için bir daha sormayız.</p>
    </>
  );
}
