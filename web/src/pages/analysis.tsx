import { useCallback, useState } from "react";
import { AnswerBoard } from "../answer-board.tsx";
import { api } from "../api.ts";
import { ChalkTitle } from "../board.tsx";
import { ChartCard, MoonKey, Moons, ReviewCalendar } from "../charts.tsx";
import { Failure, Prose, useLoad } from "../components.tsx";
import { ASPECT_LABELS, percent } from "../labels.ts";
import { teacherNotes } from "../notes.ts";
import { Link, navigate } from "../router.tsx";
import { refreshSession } from "../session.tsx";

export function AnalysisPage({ sample }: { sample: boolean }) {
  const load = useCallback(() => api.analysis(sample), [sample]);
  const { data, error, reload } = useLoad(load);
  const [failure, setFailure] = useState<string>();
  if (error) return <Failure message={error} onRetry={reload} />;
  if (!data) return <p className="message muted">Analiz hazırlanıyor…</p>;

  const told = data.told.filter((entry) => entry.total > 0);
  if (data.answers === 0 && told.length === 0) {
    return (
      <section className="message">
        <h1>Henüz analiz edecek cevap yok</h1>
        <p>İlk sözlünden sonra burada gelişimini, zayıf konularını ve test açıklarını görürsün.</p>
        <p className="actions">
          <Link to="/projeler" className="button">
            Projeni bağla
          </Link>
          <Link to="/analiz?ornek">Örnek analize bak</Link>
        </p>
      </section>
    );
  }

  const startReview = async () => {
    setFailure(undefined);
    try {
      const { id } = await api.startReview();
      await api.exam(id);
      navigate(`/sozlu/${id}`);
    } catch (cause) {
      setFailure((cause as Error).message);
    }
  };
  const deleteData = async () => {
    if (
      !window.confirm("Bütün sözlülerin, cevapların ve varsa hesabın silinecek. Bu geri alınamaz.")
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
            Bunlar örnek veri, senin cevapların değil. <Link to="/analiz">Kendi analizime dön</Link>
          </p>
        )}
        <h1 className="visually-hidden">Analiz</h1>
        <dl className="figures">
          <div className="main-figure">
            <dt className="visually-hidden">Doğru cevap</dt>
            <dd>
              <ChalkTitle as="h2">{`%${percent(data.correct, data.answers)}`}</ChalkTitle>
            </dd>
            <dd>
              {data.exams} sözlüde {data.answers} cevabın {data.correct} tanesi doğru
            </dd>
          </div>
          <div>
            <dt>Emin olup yanıldığın</dt>
            <dd>{certain ? certain.total - certain.correct : 0}</dd>
            <dd>{certain?.total ?? 0} “Eminim” cevabında</dd>
          </div>
          <div>
            <dt>Doğru açıkladığın</dt>
            <dd>
              {data.explained.total
                ? `%${percent(data.explained.correct, data.explained.total)}`
                : "Yok"}
            </dd>
            <dd>
              {data.explained.total
                ? `${data.explained.total} açıklamada, kendi değerlendirmen`
                : "Değerlendirdiğin açıklama yok"}
            </dd>
          </div>
        </dl>
        {data.log.length > 0 && (
          <AnswerBoard
            answers={data.log}
            {...(!sample && { onOpen: (id: string) => navigate(`/sozlu/${id}`) })}
          />
        )}
      </section>

      <div className="page">
        <section className="sheet advice">
          <div>
            <h2>Öğretmenin notu</h2>
            <ul className="red-pen">
              {teacherNotes(data).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <p className="muted small">Cevaplarından hesaplanır, AI yorumu değildir.</p>
          </div>
          <div>
            <h2>
              {data.reviews.due > 0
                ? `${data.reviews.due} soru tekrar bekliyor`
                : "Bugün tekrar yok"}
            </h2>
            <ReviewCalendar dates={data.reviews.dates} />
            {data.reviews.due > 0 && !sample && (
              <button type="button" className="button" onClick={startReview}>
                Tekrara başla
              </button>
            )}
          </div>
        </section>
        {failure && <p role="alert">{failure}</p>}

        {told.length > 0 && (
          <div className="report">
            <ChartCard
              title="Sorulunca anlatabiliyor musun?"
              note="Her daire bir anlatımın, eskiden yeniye. Cevabın içinden kaç maddeyi söylediğini sen işaretledin."
              table={{
                head: ["Soru", "Tam anlattığın", "Sorulan"],
                rows: told.map((entry) => [ASPECT_LABELS[entry.aspect], entry.full, entry.total]),
              }}
            >
              <ul className="topics">
                {told.map((entry) => (
                  <li key={entry.aspect}>
                    <span>
                      {ASPECT_LABELS[entry.aspect]}
                      <span className="muted">{entry.total} anlatım</span>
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
              title="Bunları tam anlatamadın"
              empty="Sorulan her şeyi en son tam anlattın."
              items={data.untold}
            />
          </div>
        )}

        {!sample && (data.certainButWrong.length > 0 || data.gaps.length > 0) && (
          <div className="report">
            <QuestionList
              title="Emindin ama yanıldın"
              empty="Emin olduğun her soruyu bildin."
              items={data.certainButWrong}
            />
            <QuestionList
              title="Gördüğün test açıkları"
              empty="Henüz kanıtlanmış bir test açığı görmedin."
              items={data.gaps}
            />
          </div>
        )}

        {!sample && (
          <p className="actions">
            <Link to="/analiz?ornek">Örnek analize bak</Link>
            <button type="button" className="link" onClick={deleteData}>
              Verilerimi sil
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
