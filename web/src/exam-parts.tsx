import type { Confidence, ExamView, PublicQuestion } from "../../src/exam/types.ts";
import { ASPECT_LABELS, CONFIDENCE_LABELS, TOPIC_LABELS } from "./labels.ts";
import { Mark } from "./pen.tsx";

export type Question = ExamView["questions"][number];

/** What both kinds of question need from the exam around them. */
export interface CardProps<T extends Question> {
  exam: ExamView;
  question: T;
  index: number;
  finished: boolean;
  onChange: (question: T) => void;
  onOpen: (index: number) => void;
  onNext: () => void;
}

/** Judged by the developer, and only complete when that happened. */
export const isDone = ({ type, given }: Question) =>
  given !== undefined && (type !== "tell" || given.selfRating !== null);

/** Some of the points were mentioned: neither right nor wrong. */
export const isHalf = ({ type, given }: Question) => type === "tell" && given?.selfRating === 2;

export function StageTitle(props: {
  exam: ExamView;
  question: PublicQuestion;
  index: number;
  onOpen: (index: number) => void;
}) {
  const { exam, question, index, onOpen } = props;
  const subject =
    question.type === "tell"
      ? `Anlat: ${ASPECT_LABELS[question.aspect]}`
      : question.type === "run"
        ? "Ne olur?"
        : `Testler görür mü? ${TOPIC_LABELS[question.topic]}`;
  return (
    <div className="stage-title">
      <h1>{exam.title}</h1>
      <Boxes exam={exam} index={index} onOpen={onOpen} />
      <p>
        Soru {index + 1} / {exam.questions.length}. {subject}
      </p>
    </div>
  );
}

/** One box per question, ticked like a teacher's notebook. Answered ones can be reopened. */
function Boxes(props: { exam: ExamView; index: number; onOpen: (index: number) => void }) {
  const { exam, index, onOpen } = props;
  const firstOpen = exam.questions.findIndex((question) => !isDone(question));
  return (
    <nav className="boxes" aria-label="Sorular">
      {exam.questions.map((question, position) => {
        const { id, given } = question;
        const done = isDone(question);
        const half = isHalf(question);
        const state = done ? (half ? ", kısmen" : given?.correct ? ", doğru" : ", yanlış") : "";
        return (
          <button
            key={id}
            type="button"
            aria-label={`Soru ${position + 1}${state}`}
            aria-current={position === index ? "step" : undefined}
            disabled={!done && position !== firstOpen}
            onClick={() => position !== index && onOpen(position)}
          >
            {half ? "½" : done && given ? <Mark correct={given.correct} /> : position + 1}
          </button>
        );
      })}
    </nav>
  );
}

export function ConfidenceScale(props: {
  value: Confidence | undefined;
  onChange: (value: Confidence) => void;
}) {
  return (
    <fieldset className="scale">
      <legend>Ne kadar eminsin?</legend>
      {([1, 2, 3] as const).map((value) => (
        <label key={value}>
          <input
            type="radio"
            name="confidence"
            checked={props.value === value}
            onChange={() => props.onChange(value)}
          />
          {CONFIDENCE_LABELS[value]}
        </label>
      ))}
    </fieldset>
  );
}
