import { useCallback, useState } from "react";
import teaser from "../../../content/teaser.json" with { type: "json" };
import type { DiffLine } from "../../../src/core/diff-view.ts";
import { ConnectForm } from "../connect.tsx";
import { calm } from "../motion.ts";
import type { Opening as Content } from "./scene.ts";
import { ScrollScene } from "./scroll-scene.tsx";

export const PROMISE =
  "AI'ın yazdığı kodu biri sorduğunda anlatabil. Projeni bağla, sözlüye gir, cevaplar elinde kalsın.";

/** Whether this visitor gets the scene. Everyone else gets the same words without it. */
export const canPlay = () =>
  !calm() && !matchMedia("(forced-colors: active)").matches && hasWebGL();

let webGL: boolean | undefined;
/** Asked once: browsers take the drawing away from old canvases when there are too many. */
function hasWebGL(): boolean {
  if (webGL === undefined) {
    const context = document.createElement("canvas").getContext("webgl2");
    webGL = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webGL;
}

/** The real edit of the first question, cut to the lines around it. */
function content(): Content {
  const lines = teaser.diff as DiffLine[];
  const at = lines.findIndex(({ kind }) => kind === "removed");
  const [removed, added] = [lines[at]?.text ?? "", lines[at + 1]?.text ?? ""];
  const original = lines.filter(({ kind }) => kind !== "added");
  const plain = (text: string) => text.replace(/^\t\t/, "").replaceAll("\t", "  ");
  const [before, after] = [plain(removed), plain(added)];
  const column = [...before].findIndex((char, index) => char !== after[index]);
  return {
    lines: original.slice(at - 2, at + 4).map(({ text }) => plain(text)),
    changed: { line: 2, column, to: "1" },
    question: "Testler bunu fark eder mi?",
  };
}

const load = async (canvas: HTMLCanvasElement) => {
  // Loaded separately: the 3D library is larger than the rest of the page.
  const { createScene } = await import("./scene.ts");
  return createScene(canvas, content());
};

/** The first screen: a chalk writes the title, scrolling leads to the first question. */
export function Opening({ onFail }: { onFail: () => void }) {
  const [away, setAway] = useState(false);
  const progress = useCallback((value: number) => setAway(value > 0.05), []);
  return (
    <ScrollScene className="opening" load={load} onFail={onFail} onProgress={progress}>
      <h1 className="visually-hidden">Tahtaya kalk.</h1>
      <div className={away ? "opening-text wall away" : "opening-text wall"}>
        <p className="lead">{PROMISE}</p>
        <ConnectForm />
      </div>
    </ScrollScene>
  );
}
