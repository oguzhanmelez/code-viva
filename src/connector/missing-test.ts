import { rm } from "node:fs/promises";
import { configuredModel } from "../agent/model.ts";
import { type WrittenTest, writeGapTest } from "../agent/test-writer.ts";
import { createDockerSandbox } from "../core/docker-sandbox.ts";
import { detectConfig } from "../core/project.ts";
import type { Sandbox } from "../core/sandbox.ts";
import { verifyBaseline, verifyMutation } from "../core/verify.ts";
import { say } from "../exam/language.ts";
import type { Prediction } from "../exam/types.ts";
import { VivaError } from "./errors.ts";
import { findProjectRoot } from "./pending-change.ts";
import { copySnapshot, type OpenSandbox, openIfPossible } from "./prepare.ts";
import type { createProjects } from "./projects.ts";
import { resolveScope } from "./scope.ts";

const TIME_LIMIT_MS = 5 * 60_000;

export interface MissingTestOptions {
  question: Prediction;
  projects: ReturnType<typeof createProjects>;
  openSandbox?: OpenSandbox;
  budgetUsd?: number;
  onCost?: (costUsd: number) => void;
}

/** Can the model that is set up now still be asked? The developer allowed only one to see the code. */
export const canWriteTest = ({ edit, origin, proof }: Prediction): boolean =>
  edit !== undefined && proof !== undefined && configuredModel().destination === origin?.writer;

/**
 * Writes the test for a gap the developer saw in an exam. Only when they ask, and it never
 * touches their files: the result is something to read and copy.
 */
export async function writeMissingTest(options: MissingTestOptions): Promise<WrittenTest> {
  const { question, projects, openSandbox = createDockerSandbox, budgetUsd, onCost } = options;
  const { edit: mutation, origin, proof, explanation } = question;
  if (!mutation || !origin || !proof || !canWriteTest(question)) {
    throw new VivaError(
      say(
        "Bu soruyu hazırlayan AI artık ayarlı değil. Yeni bir sözlü başlat.",
        "The AI that prepared this question is no longer set up. Start a new viva.",
      ),
    );
  }
  const subject = await reopen(origin, projects);
  let root: string | undefined;
  let sandbox: Sandbox | undefined;
  try {
    root = await copySnapshot(subject.root);
    const config = await detectConfig(root).catch(() => undefined);
    if (config) sandbox = await openIfPossible(openSandbox, root, config);
    const baseline = config && sandbox && (await verifyBaseline(sandbox, config));
    if (!config || !sandbox || !baseline?.ok) {
      throw new VivaError(
        say(
          "Projenin testleri şu an kapalı ortamda çalışmıyor, bu yüzden yeni bir test denenemez.",
          "The project's tests do not run in the closed sandbox right now, so a new test cannot be tried.",
        ),
      );
    }
    const { durationMs: baselineMs } = baseline;
    // The code may have moved on since the exam.
    const now = await verifyMutation(root, sandbox, config, mutation, baselineMs);
    if (!now.valid) {
      throw new VivaError(
        say(
          "Bu kod sözlüden sonra değişmiş. Yeni hâli için yeni bir sözlü başlat.",
          "This code has changed since the viva. Start a new one about its new state.",
        ),
      );
    }
    if (now.outcome.kind !== "survived") {
      throw new VivaError(
        say(
          "Projenin testleri bunu artık fark ediyor. Yeni bir teste gerek kalmamış.",
          "The project's tests notice this now. No new test is needed.",
        ),
      );
    }
    const { model } = configuredModel();
    const written = await writeGapTest({
      model,
      root,
      sandbox,
      config,
      baselineMs,
      gap: { mutation, proof, explanation },
      ...(budgetUsd && { budgetUsd }),
      onCost: onCost ?? (() => undefined),
      abortSignal: AbortSignal.timeout(TIME_LIMIT_MS),
    }).catch((cause) => {
      // It may still be billed, so its price is unknown rather than nothing.
      onCost?.(0);
      throw new VivaError(
        say(
          "AI modeline ulaşılamadı ya da model yarıda kaldı.",
          "The AI model could not be reached or stopped halfway.",
        ),
        cause,
      );
    });
    if (!written) {
      throw new VivaError(
        say(
          "AI işe yarayan bir test yazamadı: denedikleri ya senin kodunda kırıldı ya da değişikliği fark etmedi.",
          "The AI could not write a test that works: its attempts failed on your code or did not notice the edit.",
        ),
      );
    }
    return written;
  } finally {
    await sandbox?.dispose();
    await subject.dispose();
    if (root) await rm(root, { recursive: true, force: true });
  }
}

async function reopen(
  origin: NonNullable<Prediction["origin"]>,
  projects: MissingTestOptions["projects"],
): Promise<{ root: string; dispose: () => Promise<void> }> {
  const { folder, scope } =
    "folder" in origin.from
      ? { folder: origin.from.folder, scope: { kind: "pending" } as const }
      : await projects
          .scope(origin.from.projectId, origin.from.choice)
          .then(({ project, scope }) => ({ folder: project.folder, scope }));
  // The change itself may have been pushed since; only the code as it is now matters here.
  if (scope.kind === "pending") {
    return { root: await findProjectRoot(folder), dispose: async () => undefined };
  }
  return resolveScope(folder, scope);
}
