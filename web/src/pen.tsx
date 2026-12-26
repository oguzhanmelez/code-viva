import { say } from "./language.ts";

/** Everything drawn by hand: blue is the developer's pen, red is the examiner's. */

export function Circle() {
  return (
    <svg className="circle" viewBox="0 0 48 48" aria-hidden="true">
      <path pathLength="1" d="M35 8C22 1 6 8 5 24s13 21 25 18 17-18 11-28S22 3 13 11" />
    </svg>
  );
}

export function Mark({ correct }: { correct: boolean }) {
  return (
    <svg className="mark" viewBox="0 0 48 48" aria-hidden="true">
      {correct ? (
        <path pathLength="1" d="M7 27c4 3 7 8 9 13C21 25 30 13 43 6" />
      ) : (
        <>
          <path pathLength="1" d="M9 8c9 10 19 21 31 32" />
          <path pathLength="1" className="second" d="M39 9C28 19 17 30 9 41" />
        </>
      )}
    </svg>
  );
}

/** Two long strokes over a whole sentence. */
export function CrossOut() {
  return (
    <svg className="cross-out" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
      <path pathLength="1" d="M8 12C90 34 200 62 292 92" />
      <path pathLength="1" className="second" d="M288 8C200 30 100 66 12 90" />
    </svg>
  );
}

export function Underline() {
  return (
    <svg className="underline" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true">
      <path pathLength="1" d="M4 9C90 3 200 2 296 7 200 8 110 12 40 20" />
    </svg>
  );
}

export function Grade({ value }: { value: number }) {
  return (
    <p className="grade">
      <span className="visually-hidden">{say("Notun:", "Your grade:")} </span>
      {value}
      <svg viewBox="0 0 200 130" preserveAspectRatio="none" aria-hidden="true">
        <path
          pathLength="1"
          d="M150 14C92-6 14 16 8 66c-5 44 62 62 112 54 52-8 80-40 70-70C178 14 112 4 62 18"
        />
      </svg>
    </p>
  );
}
