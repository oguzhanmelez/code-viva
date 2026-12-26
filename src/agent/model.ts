import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";

/** Chosen by measurement; see "Model seçimi" in PROGRESS.md. */
export const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash-1214";

export function createModel(
  id = DEFAULT_MODEL,
  apiKey = process.env.OPENROUTER_API_KEY,
): LanguageModel {
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is missing. See .env.example.");
  const openrouter = createOpenRouter({ apiKey });
  return openrouter(id, {
    usage: { include: true },
    // Project code is sent along, so skip providers that keep or train on it.
    provider: {
      data_collection: "deny",
      require_parameters: true,
      // Hosts of open models differ in precision; heavily compressed copies answer worse.
      // "unknown" stays allowed because closed models never state theirs.
      quantizations: ["fp8", "int8", "fp16", "bf16", "fp32", "unknown"],
      // The same model costs up to 45 times more elsewhere. Other hosts remain as fallback.
      sort: "price",
    },
  });
}

export interface ConfiguredModel {
  model: LanguageModel;
  /** Who receives the code, in words the developer can judge. */
  destination: string;
  /** False when the model runs on this computer. */
  leavesComputer: boolean;
}

/** The developer's own model address wins, for code that must not go to OpenRouter. */
export function configuredModel(env: NodeJS.ProcessEnv = process.env): ConfiguredModel {
  const id = env.VIVA_MODEL || undefined;
  if (env.VIVA_MODEL_URL) {
    if (!id) throw new Error("VIVA_MODEL_URL needs VIVA_MODEL, the name of the model.");
    const { hostname, host } = new URL(env.VIVA_MODEL_URL);
    const provider = createOpenAICompatible({
      name: "custom",
      baseURL: env.VIVA_MODEL_URL,
      ...(env.VIVA_MODEL_KEY && { apiKey: env.VIVA_MODEL_KEY }),
    });
    return {
      model: provider(id),
      destination: `${host} (${id})`,
      leavesComputer: !["localhost", "127.0.0.1", "[::1]"].includes(hostname),
    };
  }
  return {
    model: createModel(id, env.OPENROUTER_API_KEY),
    destination: `OpenRouter (${id ?? DEFAULT_MODEL})`,
    leavesComputer: true,
  };
}
