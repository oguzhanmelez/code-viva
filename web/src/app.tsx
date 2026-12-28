import { useEffect } from "react";
import type { ScopeChoice } from "../../src/exam/types.ts";
import { language, say, switchLanguage } from "./language.ts";
import { AnalysisPage } from "./pages/analysis.tsx";
import { ExamPage } from "./pages/exam.tsx";
import { HomePage } from "./pages/home.tsx";
import { ProjectPage } from "./pages/project.tsx";
import { ProjectsPage } from "./pages/projects.tsx";
import { Link, usePath } from "./router.tsx";
import { Account } from "./session.tsx";

/** A pasted link that pointed at something inside the project. */
function suggestion(query: URLSearchParams): { suggested?: ScopeChoice } {
  const [pull, commit, branch] = ["pr", "commit", "branch"].map((name) => query.get(name));
  if (pull) return { suggested: { kind: "pull", number: Number(pull) } };
  if (commit) return { suggested: { kind: "commit", commit } };
  if (branch) return { suggested: { kind: "branch", branch } };
  return {};
}

const BRAND = say("Kod Sözlüsü", "Code Viva");

export function App() {
  const url = new URL(usePath(), location.origin);
  const exam = url.pathname.match(/^\/viva\/([\w-]+)$/)?.[1];
  const project = url.pathname.match(/^\/project\/(\w+)$/)?.[1];
  const titles: Record<string, string> = {
    "/analysis": say("Analiz", "Analysis"),
    "/projects": say("Projeler", "Projects"),
  };
  const title = exam
    ? say("Sözlü", "Viva")
    : project
      ? say("Proje", "Project")
      : titles[url.pathname];
  useEffect(() => {
    document.title = title ? `${title} · ${BRAND}` : BRAND;
  }, [title]);

  return (
    <>
      <header className="site-header">
        <Link to="/" className="brand">
          {BRAND}
        </Link>
        <nav aria-label={say("Ana menü", "Main menu")}>
          <Link to="/projects">{say("Projeler", "Projects")}</Link>
          <Link to="/analysis">{say("Analiz", "Analysis")}</Link>
          <Account />
          <button
            type="button"
            className="account"
            lang={language() === "tr" ? "en" : "tr"}
            aria-label={language() === "tr" ? "English" : "Türkçe"}
            onClick={switchLanguage}
          >
            {language() === "tr" ? "EN" : "TR"}
          </button>
        </nav>
      </header>
      <main>
        {exam ? (
          <ExamPage key={exam} id={exam} />
        ) : project ? (
          <ProjectPage key={url.href} id={project} {...suggestion(url.searchParams)} />
        ) : url.pathname === "/projects" ? (
          <ProjectsPage />
        ) : url.pathname === "/analysis" ? (
          <AnalysisPage sample={url.searchParams.has("sample")} />
        ) : url.pathname === "/" ? (
          <HomePage />
        ) : (
          <section className="message">
            <h1>{say("Böyle bir sayfa yok", "There is no such page")}</h1>
            <Link to="/" className="button">
              {say("Ana sayfaya dön", "Back to the home page")}
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
