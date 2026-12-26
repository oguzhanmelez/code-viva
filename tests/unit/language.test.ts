import { expect, test } from "vitest";
import { choiceProblems } from "../../src/agent/gate.ts";
import { instructionsFor } from "../../src/agent/prompt.ts";
import { say } from "../../src/exam/language.ts";
import { inLanguage } from "../../src/server/language.ts";

test("work that goes on in the background keeps the language of its request", async () => {
  const later = inLanguage("en", async () => {
    await new Promise((done) => setTimeout(done, 5));
    return say("Bitti", "Done");
  });
  expect(say("Bitti", "Done")).toBe("Bitti");
  expect(await later).toBe("Done");
});

test("tells the model which language to write in, with examples in that language", () => {
  const counts = { edits: 1, runs: 1, tells: 2, brief: true };
  const [turkish, english] = [instructionsFor(counts, "tr"), instructionsFor(counts, "en")];
  expect(turkish).toContain("natural, simple Turkish");
  expect(turkish).toContain("yoksa hepsini birden mi?");
  expect(english).toContain("natural, simple English");
  expect(english).toContain("page by page, or all at once?");
  expect(english).not.toMatch(/Turkish|[çğışöüÇĞİŞÖÜ]/);
  expect(turkish + english).not.toMatch(/LANGUAGE|CHOICE_EXAMPLES/);
});

test("an English choice question names both ways, without names from the code", () => {
  expect(choiceProblems("Is the file uploaded in one piece, or in parts?", "en")).toEqual([]);
  expect(choiceProblems("How is the file uploaded?", "en")).toHaveLength(1);
  expect(choiceProblems("Does uploadFile send one piece, or parts?", "en")).toHaveLength(1);
  expect(choiceProblems("Is the file uploaded in one piece, or in parts?", "tr")).toHaveLength(1);
});
