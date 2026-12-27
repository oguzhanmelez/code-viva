export interface RunOptions {
  command: string;
  /** Replaces one file for this run only. */
  overlay?: { file: string; content: string };
  timeoutMs: number;
}

export interface RunResult {
  exitCode: number | null;
  timedOut: boolean;
  output: string;
  durationMs: number;
}

/** A prepared project. Every run starts from the same clean state, without network. */
export interface Sandbox {
  run(options: RunOptions): Promise<RunResult>;
  dispose(): Promise<void>;
}

/** Makes any text one word for the shell, so that nothing in it is ever run as a command. */
export const quote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;
