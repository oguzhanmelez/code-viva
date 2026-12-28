import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { terminalLanguage } from "../../src/connector/terminal-language.ts";

test.each([
  [{}, "en"],
  [{ LANG: "C.UTF-8" }, "en"],
  [{ LANG: "tr_TR.UTF-8" }, "tr"],
  [{ LC_ALL: "", LANG: "tr_TR.UTF-8" }, "tr"],
  [{ LC_ALL: "en_US.UTF-8", LANG: "tr_TR.UTF-8" }, "en"],
  [{ VIVA_LANG: "en", LANG: "tr_TR.UTF-8" }, "en"],
  [{ VIVA_LANG: "tr", LANG: "en_US.UTF-8" }, "tr"],
  [{ LANG: "trv_TW" }, "en"],
])("the command speaks English unless the computer is Turkish: %j", (env, expected) => {
  expect(terminalLanguage(env)).toBe(expected);
});

test("the help text follows that language", () => {
  const main = fileURLToPath(new URL("../../src/connector/main.ts", import.meta.url));
  const help = (VIVA_LANG: string) =>
    spawnSync(process.execPath, [main, "--help"], { env: { VIVA_LANG }, encoding: "utf8" }).stdout;
  expect(help("en")).toContain("Starts a viva");
  expect(help("en")).not.toMatch(/[çğışöüÇĞİŞÖÜ]/);
  expect(help("tr")).toContain("sözlü başlatır");
});
