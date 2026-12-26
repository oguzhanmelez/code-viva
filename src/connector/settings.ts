import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Where this package lives; the command itself runs inside other projects. */
export const PACKAGE_ROOT = fileURLToPath(new URL("../..", import.meta.url));

export const KEY_PARAM = "anahtar";
export const APP_NAME = "code-viva";
export const dataFolder = () => process.env.VIVA_HOME ?? join(homedir(), ".code-viva");
export const port = () => Number(process.env.VIVA_PORT ?? 4600);
export const baseUrl = () => `http://localhost:${port()}`;

export interface SavedProject {
  name: string;
  /** The GitHub address or the folder the developer gave. */
  source: string;
  folder: string;
  usedAt: string;
}

export interface Settings {
  /** One developer per computer, so the browser and the command share one workspace. */
  workspaceId: string;
  /** Proves that a request comes from this user's own programs, not from a web page. */
  token: string;
  /** Project folder -> where the developer agreed to send its code. */
  allowed: Record<string, string>;
  /** Git ids of file versions that were in an exam. The push reminder skips them. */
  examined: string[];
  projects: Record<string, SavedProject>;
}

const MAX_EXAMINED = 2_000;
const file = () => join(dataFolder(), "settings.json");

export function readSettings(): Settings | undefined {
  if (!existsSync(file())) return undefined;
  return JSON.parse(readFileSync(file(), "utf8"));
}

/** What the browser proves itself with. Derived, so the address bar never shows the token. */
export const pageKey = ({ token }: Pick<Settings, "token">) =>
  createHash("sha256").update(`page:${token}`).digest("hex");

/** An address that lets a browser in. For the developer's eyes only. */
export function openUrl(url: string, settings = readSettings()): string {
  if (!settings) return url;
  const address = new URL(url);
  address.searchParams.set(KEY_PARAM, pageKey(settings));
  return address.href;
}

/** Only the local server writes, so changes cannot overwrite each other. */
export function openSettings() {
  mkdirSync(dataFolder(), { recursive: true, mode: 0o700 });
  const settings: Settings = {
    workspaceId: randomUUID(),
    token: randomBytes(32).toString("hex"),
    allowed: {},
    examined: [],
    projects: {},
    ...readSettings(),
  };
  const save = () => {
    // Renamed into place, so a reader never sees half a file.
    writeFileSync(`${file()}.new`, JSON.stringify(settings, null, 2), { mode: 0o600 });
    renameSync(`${file()}.new`, file());
  };
  save();
  return {
    settings,
    allow(root: string, destination: string) {
      settings.allowed[root] = destination;
      save();
    },
    saveProject(id: string, project: SavedProject) {
      settings.projects[id] = project;
      save();
    },
    removeProject(id: string) {
      delete settings.projects[id];
      save();
    },
    addExamined(ids: string[]) {
      const all = new Set([...settings.examined, ...ids]);
      settings.examined = [...all].slice(-MAX_EXAMINED);
      save();
    },
  };
}
