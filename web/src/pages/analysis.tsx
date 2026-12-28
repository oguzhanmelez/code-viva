import { useCallback, useState } from "react";
import { AnswerBoard } from "../answer-board.tsx";
import { api } from "../api.ts";
import { ChalkTitle } from "../board.tsx";
import { ChartCard, MoonKey, Moons, ReviewCalendar } from "../charts.tsx";
import { Failure, Prose, useLoad } from "../components.tsx";
import { ASPECT_LABELS, count, percent, share } from "../labels.ts";
import { say } from "../language.ts";
import { teacherNotes } from "../notes.ts";
import { Link, navigate } from "../router.tsx";
import { refreshSession } from "../session.tsx";

export function AnalysisPage({ sample }: { sample: boolean }) {
  const load = useCallback(() => api.analysis(sample), [sample]);
  const { data, error, reload } = useLoad(load);
  const [failure, setFailure] = useState<string>();
  if (error) return <Failure message={error} onRetry={reload} />;
  if (!data)
    return (
      <p className="message muted">{say("Analiz hazırlanıyor…", "Preparing the analysis…")}</p>
    );

  const told = data.told.filter((entry) => entry.total > 0);
  if (data.answers === 0 && told.length === 0) {
    return (
      <section className="message">
        <h1>{say("Henüz analiz edecek cevap yok", "No answers to analyse yet")}</h1>
        <p>
          {say(
            "İlk sözlünden sonra burada gelişimini, zayıf konularını ve test açıklarını görürsün.",
            "After your first viva you will see your progress, your weak topics and the gaps in your tests here.",
          )}
        </p>
        <p className="actions">
          <Link to="/projects" className="button">
            {say("Projeni bağla", "Connect your project")}
          </Link>
          <Link to="/analysis?sample">{say("Örnek analize bak", "See a sample analysis")}</Link>
        </p>
      </section>
    );
  }

  const startReview = async () => {
    setFailure(undefined);
    try {
      const { id } = await api.startReview();
      await api.exam(id);
      navigate(`/viva/${id}`);
    } catch (cause) {
      setFailure((cause as Error).message);
    }
  };
  const deleteData = async () => {
    if (
      !window.confirm(
        say(
          "Bütün sözlülerin, cevapların ve varsa hesabın silinecek. Bu geri alınamaz.",
          "All your vivas, your answers and, if you have one, your account will be deleted. This cannot be undone.",
        ),
      )
    )
      return;
    try {
      await api.deleteData();
      void refreshSession(); // On the live site the account is gone too.
      reload();
    } catch (cause) {
      setFailure((cause as Error).message);
    }
  };

  const certain = data.confidence.find((entry) => entry.confidence === 3);

  return (
    <div className="home analysis">
      <section className="board overview">
        {sample && (
          <p className="note">
            {say(
              "Bunlar örnek veri, senin cevapların değil.",
              "This is sample data, not your answers.",
            )}{" "}
            <Link to="/analysis">{say("Kendi analizime dön", "Back to my analysis")}</Link>
          </p>
        )}
        <h1 className="visually-hidden">{say("Analiz", "Analysis")}</h1>
        <dl className="figures">
          <div className="main-figure">
            <dt className="visually-hidden">{say("Doğru cevap", "Right answers")}</dt>
            <dd>
              <ChalkTitle as="h2">{share(percent(data.correct, data.answers))}</ChalkTitle>
            </dd>
            <dd>
              {say(
                `${data.exams} sözlüde ${data.answers} cevabın ${data.correct} tanesi doğru`,
                `${data.correct} of ${count(data.answers, "answer", "answers")} right in ${count(data.exams, "viva", "vivas")}`,
              )}
            </dd>
          </div>
          <div>
            <dt>{say("Emin olup yanıldığın", "Certain but wrong")}</dt>
            <dd>{certain ? certain.total - certain.correct : 0}</dd>
            <dd>
              {say(
                `${certain?.total ?? 0} “Eminim” cevabında`,
                `of ${count(certain?.total ?? 0, "“Certain” answer", "“Certain” answers")}`,
              )}
            </dd>
          </div>
          <div>
            <dt>{say("Doğru açıkladığın", "Explained correctly")}</dt>
            <dd>
              {data.explained.total
                ? share(percent(data.explained.correct, data.explained.total))
                : say("Yok", "None")}
            </dd>
            <dd>
              {data.explained.total
                ? say(
                    `${data.explained.total} açıklamada, kendi değerlendirmen`,
                    `of ${count(data.explained.total, "explanation", "explanations")}, judged by you`,
                  )
                : say("Değerlendirdiğin açıklama yok", "You have not judged any explanation")}
            </dd>
          </div>
        </dl>
        {data.log.length > 0 && (
          <AnswerBoard
            answers={data.log}
            {...(!sample && { onOpen: (id: string) => navigate(`/viva/${id}`) })}
          />
        )}
      </section>

      <div className="page">
        <section className="sheet advice">
          <div>
            <h2>{say("Öğretmenin notu", "The teacher's note")}</h2>
            <ul className="red-pen">
              {teacherNotes(data).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <p className="muted small">
              {say(
                "Cevaplarından hesaplanır, AI yorumu değildir.",
                "Calculated from your answers; no AI wrote this.",
              )}
            </p>
          </div>
          <div>
            <h2>
              {data.reviews.due > 0
                ? say(
                    `${data.reviews.due} soru tekrar bekliyor`,
                    `${count(data.reviews.due, "question", "questions")} to review`,
                  )
                : say("Bugün tekrar yok", "Nothing to review today")}
            </h2>
            <ReviewCalendar dates={data.reviews.dates} />
            {data.reviews.due > 0 && !sample && (
              <button type="button" className="button" onClick={startReview}>
                {say("Tekrara başla", "Start the review")}
              </button>
            )}
          </div>
        </section>
        {failure && <p role="alert">{failure}</p>}

        {told.length > 0 && (
          <div className="report">
            <ChartCard
              title={say("Sorulunca anlatabiliyor musun?", "Can you explain it when asked?")}
              note={say(
                "Her daire bir anlatımın, eskiden yeniye. Cevabın içinden kaç maddeyi söylediğini sen işaretledin.",
                "Each circle is one explanation, oldest first. You marked how many points of the answer you had said.",
              )}
              table={{
                head: [
                  say("Soru", "Question"),
                  say("Tam anlattığın", "Explained fully"),
                  say("Sorulan", "Asked"),
                ],
                rows: told.map((entry) => [ASPECT_LABELS[entry.aspect], entry.full, entry.total]),
              }}
            >
              <ul className="topics">
                {told.map((entry) => (
                  <li key={entry.aspect}>
                    <span>
                      {ASPECT_LABELS[entry.aspect]}
                      <span className="muted">
                        {say(
                          `${entry.total} anlatım`,
                          count(entry.total, "explanation", "explanations"),
                        )}
                      </span>
                    </span>
                    <Moons ratings={entry.recent} />
                    <b>
                      {entry.full}/{entry.total}
                    </b>
                  </li>
                ))}
              </ul>
              <MoonKey />
            </ChartCard>
            <QuestionList
              title={say("Bunları tam anlatamadın", "You could not fully explain these")}
              empty={say(
                "Sorulan her şeyi en son tam anlattın.",
                "You fully explained everything the last time you were asked.",
              )}
              items={data.untold}
            />
          </div>
        )}

        {!sample && (data.certainButWrong.length > 0 || data.gaps.length > 0) && (
          <div className="report">
            <QuestionList
              title={say("Emindin ama yanıldın", "Certain, but wrong")}
              empty={say(
                "Emin olduğun her soruyu bildin.",
                "You were right every time you were certain.",
              )}
              items={data.certainButWrong}
            />
            <QuestionList
              title={say("Gördüğün test açıkları", "Test gaps you have seen")}
              empty={say(
                "Henüz kanıtlanmış bir test açığı görmedin.",
                "You have not seen a proven test gap yet.",
              )}
              items={data.gaps}
            />
          </div>
        )}

        {!sample && (
          <p className="actions">
            <Link to="/analysis?sample">{say("Örnek analize bak", "See a sample analysis")}</Link>
            <button type="button" className="link" onClick={deleteData}>
              {say("Verilerimi sil", "Delete my data")}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

function QuestionList(props: {
  title: string;
  empty: string;
  items: { question: string; project: string; file: string }[];
}) {
  const { title, empty, items } = props;
  return (
    <section className="cell">
      <h2>{title}</h2>
      {items.length === 0 && <p className="muted">{empty}</p>}
      <ul className="plain">
        {items.map((item) => (
          <li key={`${item.project}/${item.question}`}>
            <Prose text={item.question} />
            <span className="muted">
              {item.project}/{item.file}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
