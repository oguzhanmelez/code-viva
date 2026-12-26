#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { Preparation } from "../exam/types.ts";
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

const HELP = `Kod Sözlüsü: göndermeden önce kodunu anlat.

  viva [dosya...]      Gönderilmemiş değişiklikten sözlü başlatır
    --base <sürüm>     Karşılaştırılacak git sürümü (varsayılan: son gönderilen)
    --no-open          Tarayıcıyı açmaz
  viva open            Arayüzü ve analizi açar
  viva stop            Arka plandaki yerel sunucuyu kapatır
  viva remind          Gönderilecek dosyalardan sözlüsü yapılmayanları söyler
  viva mcp             MCP sunucusu (Claude Code gibi araçlar başlatır)`;

const STAGES: Record<Preparation["stage"], string> = {
  consent: "Tarayıcıda iznini bekliyor",
  setup: "Proje kapalı ortama kuruluyor",
  baseline: "Projenin testleri iki kez çalıştırılıyor",
  questions: "AI soru arıyor, her soru çalıştırılarak kanıtlanıyor",
  failed: "Olmadı",
};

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
  console.log(`${project}: ${files.length} dosyada değişiklik var.\n${examUrl(id)}\n`);
  if (open) openBrowser(openUrl(examUrl(id)));
  for (let shown: string | undefined; ; await pause(1_000)) {
    // Asking would start the server again, and what was being prepared is gone with the old one.
    if (!(await isRunning())) throw new VivaError("Yerel sunucu kapandı, sözlü yarıda kaldı.");
    const exam = await localApi.exam(id);
    if (!isPreparation(exam)) {
      console.log(`Hazır: ${exam.questions.length} soru seni bekliyor.`);
      return;
    }
    if (exam.stage === "failed") throw new VivaError(exam.error ?? "", exam.detail);
    if (exam.stage !== shown) console.log(`  ${STAGES[exam.stage]}…`);
    shown = exam.stage;
  }
}

async function reminder(folder: string): Promise<string | undefined> {
  const files = await unexaminedFiles(folder, readSettings()?.examined ?? []);
  if (files.length === 0) return undefined;
  const rest = files.length > 3 ? ` ve ${files.length - 3} dosya daha` : "";
  return `Sözlüsü yapılmamış kod gönderiyorsun: ${files.slice(0, 3).join(", ")}${rest}.`;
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
    const systemMessage = `${message} İstersen /viva yaz.`;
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
  if (values.help) return console.log(HELP);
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
      return console.log(message ? `${message} Başlatmak için: viva` : "Bekleyen sözlü yok.");
    }
    case "open":
      await ensureServer();
      console.log(openUrl(baseUrl()));
      if (!values["no-open"]) openBrowser(openUrl(baseUrl()));
      return;
    case "stop":
      return console.log((await stopServer()) ? "Kapatıldı." : "Zaten kapalı.");
    default:
      return startExam(positionals, values.base, !values["no-open"]);
  }
}

main().catch((cause: unknown) => {
  if (cause instanceof VivaError) {
    console.error(`\n${cause.message}`);
    if (cause.detail) console.error(`\n${cause.detail}`);
  } else console.error(cause);
  process.exitCode = 1;
});
