import { useEffect } from "react";
import type { ScopeChoice } from "../../src/exam/types.ts";
import { AnalysisPage } from "./pages/analysis.tsx";
import { ExamPage } from "./pages/exam.tsx";
import { HomePage } from "./pages/home.tsx";
import { ProjectPage } from "./pages/project.tsx";
import { ProjectsPage } from "./pages/projects.tsx";
import { Link, usePath } from "./router.tsx";
import { Account } from "./session.tsx";

/** A pasted link that pointed at something inside the project. */
function suggestion(query: URLSearchParams): { suggested?: ScopeChoice } {
  const [pull, commit, branch] = ["pr", "commit", "dal"].map((name) => query.get(name));
  if (pull) return { suggested: { kind: "pull", number: Number(pull) } };
  if (commit) return { suggested: { kind: "commit", commit } };
  if (branch) return { suggested: { kind: "branch", branch } };
  return {};
}

export function App() {
  const url = new URL(usePath(), location.origin);
  const exam = url.pathname.match(/^\/sozlu\/([\w-]+)$/)?.[1];
  const project = url.pathname.match(/^\/proje\/(\w+)$/)?.[1];
  const titles: Record<string, string> = { "/analiz": "Analiz", "/projeler": "Projeler" };
  const title = exam ? "Sözlü" : project ? "Proje" : titles[url.pathname];
  useEffect(() => {
    document.title = title ? `${title} · Kod Sözlüsü` : "Kod Sözlüsü";
  }, [title]);

  return (
    <>
      <header className="site-header">
        <Link to="/" className="brand">
          Kod Sözlüsü
        </Link>
        <nav aria-label="Ana menü">
          <Link to="/projeler">Projeler</Link>
          <Link to="/analiz">Analiz</Link>
          <Account />
        </nav>
      </header>
      <main>
        {exam ? (
          <ExamPage key={exam} id={exam} />
        ) : project ? (
          <ProjectPage key={url.href} id={project} {...suggestion(url.searchParams)} />
        ) : url.pathname === "/projeler" ? (
          <ProjectsPage />
        ) : url.pathname === "/analiz" ? (
          <AnalysisPage sample={url.searchParams.has("ornek")} />
        ) : url.pathname === "/" ? (
          <HomePage />
        ) : (
          <section className="message">
            <h1>Böyle bir sayfa yok</h1>
            <Link to="/" className="button">
              Ana sayfaya dön
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
