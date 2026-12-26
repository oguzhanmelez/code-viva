import { useId, useState } from "react";
import type { BriefItem } from "../../src/exam/types.ts";
import { Diff, Prose } from "./components.tsx";
import { ASPECT_LABELS } from "./labels.ts";
import { lower, say } from "./language.ts";
import { useMedia } from "./motion.ts";

export interface Sheet {
  /** What the answers are about. Left out when there is only one sheet. */
  title?: string;
  entries: BriefItem[];
}

const SEARCH_FROM = 6;

/** What to say when somebody asks: pick a question, the answer hangs next to it with its lines. */
export function Sheets({ sheets }: { sheets: Sheet[] }) {
  const [wanted, setWanted] = useState("");
  const [picked, setPicked] = useState<string>();
  const beside = useMedia("(min-width: 56rem)");
  const answerId = useId();
  const total = sheets.reduce((sum, { entries }) => sum + entries.length, 0);
  const words = lower(wanted).split(/\s+/).filter(Boolean);
  const found = sheets
    .map((sheet, index) => ({
      title: sheet.title,
      entries: sheet.entries
        .map((entry, at) => ({ ...entry, id: `${index}-${at}` }))
        .filter(({ question, answer }) =>
          words.every((word) => lower(`${question} ${answer} ${sheet.title ?? ""}`).includes(word)),
        ),
    }))
    .filter(({ entries }) => entries.length > 0);
  const shown = found.flatMap(({ entries }) => entries);
  // On a wide screen the space next to the questions is never empty.
  const open = shown.find(({ id }) => id === picked) ?? (beside ? shown[0] : undefined);
  const answer = open && (
    <div className="sheet answer" id={answerId} key={open.id}>
      <p className="muted">{ASPECT_LABELS[open.aspect]}</p>
      <p className="pen">
        <Prose text={open.answer} />
      </p>
      {open.evidence.map(({ file, lines }) => (
        <div className="small-board" key={`${file}:${lines[0]?.number}`}>
          <Diff file={file} lines={lines} />
        </div>
      ))}
      <p className="muted small">
        {say(
          "Cevabı AI yazdı. Gösterilen satırların kodda gerçekten bulunduğu denetlendi.",
          "The AI wrote the answer. We checked that the lines shown really are in the code.",
        )}
      </p>
    </div>
  );
  return (
    <div className="sheets">
      <div className="faq">
        {total >= SEARCH_FROM && (
          <label className="field">
            {say("Ne sordular?", "What did they ask?")}
            <input
              type="search"
              value={wanted}
              onChange={(event) => setWanted(event.target.value)}
              placeholder={say(
                "örneğin: sınır, hata, yükleme",
                "for example: limit, error, upload",
              )}
            />
          </label>
        )}
        {found.length === 0 && (
          <p className="muted">
            {say("Bu kelimelerle bir cevap yok.", "No answer has these words.")}
          </p>
        )}
        {found.map(({ title, entries }, index) => (
          <section key={index}>
            {title && (
              <h3>
                <Prose text={title} />
              </h3>
            )}
            <ul>
              {entries.map(({ id, question }) => {
                const active = id === open?.id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-expanded={active}
                      aria-controls={active ? answerId : undefined}
                      onClick={() => setPicked(active && !beside ? undefined : id)}
                    >
                      <Prose text={question} />
                    </button>
                    {active && !beside && answer}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {beside && <div className="answer-side">{answer}</div>}
    </div>
  );
}
