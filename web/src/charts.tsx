import type { ReactNode } from "react";
import type { SelfRating } from "../../src/exam/types.ts";
import { formatDate, TOLD_LABELS } from "./labels.ts";
import { lower, say } from "./language.ts";

export interface Table {
  head: string[];
  rows: (string | number)[][];
}

/** Title, chart and the same numbers as a table. */
export function ChartCard(props: {
  title: string;
  note: string;
  table: Table;
  children: ReactNode;
}) {
  const { title, note, table, children } = props;
  return (
    <section className="cell">
      <h2>{title}</h2>
      <p className="muted">{note}</p>
      {children}
      <details>
        <summary>{say("Tablo olarak göster", "Show as a table")}</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {table.head.map((cell) => (
                  <th key={cell} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, column) => (
                    <td key={column}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

const TICK = "M-6 1l4 5L6-6";
const CROSS = "M-5-5L5 5M5-5L-5 5";

/** One mark per question of an exam; the text next to it says the same. */
export function Marks(props: { known: number; wrong: number; open: number }) {
  const kinds = [
    ...Array<"tick">(props.known).fill("tick"),
    ...Array<"cross">(props.wrong).fill("cross"),
    ...Array<"open">(props.open).fill("open"),
  ];
  return (
    <span className="held-marks" aria-hidden="true">
      {kinds.map((kind, index) => (
        <svg key={index} viewBox="-9 -9 18 18" aria-hidden="true">
          {kind === "open" ? (
            <circle className="tick" r="2" />
          ) : (
            <path className={kind} d={kind === "tick" ? TICK : CROSS} />
          )}
        </svg>
      ))}
    </span>
  );
}

export function MarkKey() {
  const items = [
    ["tick", TICK, say("doğru", "right")],
    ["cross", CROSS, say("yanlış", "wrong")],
    ["cross sure", CROSS, say("emindin ama yanlış", "certain but wrong")],
  ] as const;
  return (
    <ul className="mark-key">
      {items.map(([className, path, label]) => (
        <li key={label}>
          <svg viewBox="-9 -9 18 18" aria-hidden="true">
            <path className={className} d={path} />
          </svg>
          {label}
        </li>
      ))}
    </ul>
  );
}

const RATINGS = { 3: "full", 2: "half", 1: "none" } as const;

function Moon({ rating }: { rating: SelfRating }) {
  return (
    <g className={`moon ${RATINGS[rating]}`}>
      <circle r="7" />
      {rating === 2 && <path d="M0-7A7 7 0 0 0 0 7Z" />}
    </g>
  );
}

/** How completely something was explained each time: full, half or not at all. */
export function Moons({ ratings }: { ratings: SelfRating[] }) {
  return (
    <svg className="form" viewBox="0 0 200 20" aria-hidden="true">
      {ratings.map((rating, index) => (
        <g key={index} transform={`translate(${10 + index * 20} 10)`}>
          <Moon rating={rating} />
        </g>
      ))}
    </svg>
  );
}

export function MoonKey() {
  return (
    <ul className="mark-key">
      {([3, 2, 1] as const).map((rating) => (
        <li key={rating}>
          <svg viewBox="-9 -9 18 18" aria-hidden="true">
            <Moon rating={rating} />
          </svg>
          {lower(TOLD_LABELS[rating])}
        </li>
      ))}
    </ul>
  );
}

const DAYS = 14;

/** How many questions come back on each of the next days; overdue ones count for today. */
export function ReviewCalendar({ dates }: { dates: string[] }) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const days = Array.from({ length: DAYS }, (_, index) => {
    const day = new Date(midnight);
    day.setDate(day.getDate() + index);
    return { day, count: 0 };
  });
  for (const date of dates) {
    const start = new Date(date).setHours(0, 0, 0, 0);
    const index = Math.max(0, Math.round((start - midnight) / 86_400_000));
    const entry = days[index];
    if (entry) entry.count++;
  }
  const later = dates.length - days.reduce((sum, { count }) => sum + count, 0);
  const max = Math.max(1, ...days.map(({ count }) => count));
  return (
    <figure className="calendar">
      <ol>
        {days.map(({ day, count }, index) => (
          <li key={day.getTime()} className={index === 0 ? "today" : undefined}>
            <span className="visually-hidden">{formatDate(day.toISOString())}: </span>
            <b>{count || ""}</b>
            <i style={{ height: `${(count / max) * 4.5}rem` }} aria-hidden="true" />
            <span aria-hidden="true">{day.getDate()}</span>
          </li>
        ))}
      </ol>
      <figcaption className="muted">
        {say(
          "Önümüzdeki iki haftada tekrar gelecek sorular",
          "Questions that come back in the next two weeks",
        )}
        {later > 0 && say(`. ${later} soru daha sonra`, `. ${later} more after that`)}.
      </figcaption>
    </figure>
  );
}
