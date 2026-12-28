#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { say } from "../exam/language.ts";
import type { Preparation } from "../exam/types.ts";
import { speak } from "../server/language.ts";
import {
  ensureServer,
  examUrl,
  isPreparation,
  isRunning,
  localApi,
  pause,
  stopServer,
} from "./client.ts";
import { VivaError } from "./errors.ts";
import { createMcpServer } from "./mcp.ts";
import { unexaminedFiles } from "./pending-change.ts";
import { baseUrl, openUrl, readSettings } from "./settings.ts";
import { terminalLanguage } from "./terminal-language.ts";

const help = () =>
  say(
    `Kod Sözlüsü: göndermeden önce kodunu anlat.

  viva [dosya...]      Gönderilmemiş değişiklikten sözlü başlatır
    --base <sürüm>     Karşılaştırılacak git sürümü (varsayılan: son gönderilen)
    --no-open          Tarayıcıyı açmaz
  viva open            Arayüzü ve analizi açar
  viva stop            Arka plandaki yerel sunucuyu kapatır
  viva remind          Gönderilecek dosyalardan sözlüsü yapılmayanları söyler
  viva mcp             MCP sunucusu (Claude Code gibi araçlar başlatır)

  VIVA_LANG=en         İngilizce konuşur`,
    `Code Viva: explain your code before you ship it.

  viva [file...]       Starts a viva on the changes you have not pushed
    --base <revision>  Git revision to compare with (default: the last push)
    --no-open          Does not open the browser
  viva open            Opens the interface and the analysis
  viva stop            Stops the local server in the background
  viva remind          Lists the files you are about to push without a viva
  viva mcp             MCP server (started by tools such as Claude Code)

  VIVA_LANG=tr         Speaks Turkish`,
  );

const stageText = (stage: Preparation["stage"]) =>
  ({
    consent: say("Tarayıcıda iznini bekliyor", "Waiting for your permission in the browser"),
    setup: say("Proje kapalı ortama kuruluyor", "Installing the project in a closed sandbox"),
    baseline: say("Projenin testleri iki kez çalıştırılıyor", "Running the project's tests twice"),
    questions: say(
      "AI soru arıyor, her soru çalıştırılarak kanıtlanıyor",
      "The AI is looking for questions; each one is proven by running it",
    ),
    failed: say("Olmadı", "It did not work"),
  })[stage];

function openBrowser(url: string) {
  const openers: Partial<Record<NodeJS.Platform, [string, ...string[]]>> = {
    darwin: ["open"],
    win32: ["cmd", "/c", "start", ""],
  };
  const [command, ...args] = openers[process.platform] ?? ["xdg-open"];
  // The address is printed too, so a missing browser is not a problem.
  spawn(command, [...args, url], { stdio: "ignore", detached: true })
    .on("error", () => undefined)
    .unref();
}

async function startExam(paths: string[], base: string | undefined, open: boolean) {
  const target = { folder: process.cwd(), paths, ...(base && { base }) };
  const { id, project, files } = await localApi.prepare(target);
  const count = files.length;
  const found = say(
    `${count} dosyada değişiklik var.`,
    `${count} changed ${count === 1 ? "file" : "files"}.`,
  );
  console.log(`${project}: ${found}\n${examUrl(id)}\n`);
  if (open) openBrowser(openUrl(examUrl(id)));
  for (let shown: string | undefined; ; await pause(1_000)) {
    // Asking would start the server again, and what was being prepared is gone with the old one.
    if (!(await isRunning())) {
      throw new VivaError(
        say(
          "Yerel sunucu kapandı, sözlü yarıda kaldı.",
          "The local server stopped, so the viva was not finished.",
        ),
      );
    }
    const exam = await localApi.exam(id);
    if (!isPreparation(exam)) {
      const ready = exam.questions.length;
      console.log(
        say(
          `Hazır: ${ready} soru seni bekliyor.`,
          `Ready: ${ready} ${ready === 1 ? "question is" : "questions are"} waiting for you.`,
        ),
      );
      return;
    }
    if (exam.stage === "failed") throw new VivaError(exam.error ?? "", exam.detail);
    if (exam.stage !== shown) console.log(`  ${stageText(exam.stage)}…`);
    shown = exam.stage;
  }
}

async function reminder(folder: string): Promise<string | undefined> {
  const files = await unexaminedFiles(folder, readSettings()?.examined ?? []);
  if (files.length === 0) return undefined;
  const names = files.slice(0, 3).join(", ");
  const more = files.length - 3;
  return say(
    `Sözlüsü yapılmamış kod gönderiyorsun: ${names}${more > 0 ? ` ve ${more} dosya daha` : ""}.`,
    `You are pushing code without a viva: ${names}${more > 0 ? ` and ${more} more` : ""}.`,
  );
}

/** Claude Code hook before `git push`. It only suggests: it never blocks and never fails. */
async function pushHook() {
  try {
    const { cwd, tool_input } = JSON.parse(readFileSync(0, "utf8"));
    if (!/\bgit\b[^;&|]*\bpush\b/.test(tool_input?.command ?? "")) return;
    const message = await reminder(cwd);
    if (!message) return;
    const hookSpecificOutput = {
      hookEventName: "PreToolUse",
      additionalContext: `${message} Mention once that /viva starts a short oral exam about it. Do not start it yourself.`,
    };
    const systemMessage = `${message} ${say("İstersen /viva yaz.", "Type /viva if you like.")}`;
    console.log(JSON.stringify({ systemMessage, hookSpecificOutput }));
  } catch {
    // A broken reminder must not get in the way of a push.
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: "string" },
      "no-open": { type: "boolean", default: false },
      background: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) return console.log(help());
  switch (positionals[0]) {
    case "serve": {
      const { startServer } = await import("./server.ts");
      return startServer({ background: values.background });
    }
    case "mcp":
      serveStdio(() => createMcpServer(localApi));
      return;
    case "hook":
      return pushHook();
    case "remind": {
      const message = await reminder(process.cwd());
      return console.log(
        message
          ? `${message} ${say("Başlatmak için: viva", "To start one: viva")}`
          : say("Bekleyen sözlü yok.", "No viva is waiting."),
      );
    }
    case "open":
      await ensureServer();
      console.log(openUrl(baseUrl()));
      if (!values["no-open"]) openBrowser(openUrl(baseUrl()));
      return;
    case "stop":
      return console.log(
        (await stopServer())
          ? say("Kapatıldı.", "Stopped.")
          : say("Zaten kapalı.", "It was not running."),
      );
    default:
      return startExam(positionals, values.base, !values["no-open"]);
  }
}

speak(terminalLanguage());
main().catch((cause: unknown) => {
  if (cause instanceof VivaError) {
    console.error(`\n${cause.message}`);
    if (cause.detail) console.error(`\n${cause.detail}`);
  } else console.error(cause);
  process.exitCode = 1;
});
