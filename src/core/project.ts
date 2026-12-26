import { execFile } from "node:child_process";
import { copyFile, lstat, mkdir, readdir, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** How to install, compile-check and test a project inside its container image. */
export interface ProjectConfig {
  image: string;
  /** Runs once with network access while the image is built. */
  install: string;
  /** Rejects mutations that do not even compile. `{file}` is the mutated file. */
  check?: string;
  /** Empty when the project has no tests. */
  test: string;
}

const SKIPPED_DIRS = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", "dist"]);
const SECRET_FILE = /(^|\/)(\.env(\..+)?|\.npmrc|\.netrc|\.pypirc|id_[a-z0-9]+|.+\.(pem|key|p12))$/;

export const isSecretFile = (file: string): boolean =>
  !file.endsWith(".env.example") && SECRET_FILE.test(file);

/** Files that go into the sandbox. Ignored and secret-looking files never do. */
export async function listProjectFiles(root: string): Promise<string[]> {
  let files: string[];
  try {
    const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
    const { stdout } = await run("git", args, { cwd: root, maxBuffer: 1 << 26 });
    files = stdout.split("\0").filter(Boolean);
  } catch {
    files = await walk(root, "");
  }
  return [...new Set(files)].filter((file) => !isSecretFile(file));
}

async function walk(root: string, dir: string): Promise<string[]> {
  const entries = await readdir(join(root, dir), { withFileTypes: true });
  const nested = entries.map(async (entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : walk(root, path);
    return entry.isFile() ? [path] : [];
  });
  return (await Promise.all(nested)).flat();
}

/** Copies regular files only: a symlink, even on a parent folder, could lead outside. */
export async function copyProject(root: string, files: string[], target: string): Promise<void> {
  const base = await realpath(root);
  for (const file of files) {
    const source = resolve(base, file);
    const real = await realpath(source).catch(() => undefined);
    if (real !== source || !isInside(base, real) || !(await lstat(real)).isFile()) continue;
    const destination = join(target, file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }
}

/** Reads a project file, refusing any path that leads outside the project. */
export async function readProjectFile(root: string, file: string): Promise<string> {
  const base = await realpath(root);
  const path = resolve(base, file);
  if (isAbsolute(file) || !isInside(base, path) || !isInside(base, await realpath(path))) {
    throw new Error(`Path is outside the project: ${file}`);
  }
  return readFile(path, "utf8");
}

function isInside(base: string, path: string): boolean {
  const rel = relative(base, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** `viva.json` wins; otherwise the language is recognised from its manifest. */
export async function detectConfig(root: string): Promise<ProjectConfig> {
  const read = (file: string) => readFile(join(root, file), "utf8").catch(() => undefined);
  const custom = await read("viva.json");
  if (custom !== undefined) return parseConfig(custom);

  const packageJson = await read("package.json");
  if (packageJson !== undefined) {
    const script: unknown = JSON.parse(packageJson).scripts?.test;
    // `npm init` writes a placeholder that always fails.
    const tested = typeof script === "string" && !script.includes("no test specified");
    const hasLock = (await read("package-lock.json")) !== undefined;
    return {
      image: "node:24-alpine",
      install: `npm ${hasLock ? "ci" : "install"} --ignore-scripts --no-audit --no-fund`,
      check: 'case "{file}" in *.js|*.mjs|*.cjs) node --check "{file}";; esac',
      test: tested ? "npm test" : "",
    };
  }
  if ((await read("go.mod")) !== undefined) {
    return {
      image: "golang:1-alpine",
      install: "go mod download && go vet ./... && go test -run '^$' ./...",
      check: "go build ./...",
      test: "go test ./...",
    };
  }
  const requirements = (await read("requirements.txt")) !== undefined;
  const pyproject = (await read("pyproject.toml")) !== undefined;
  if (requirements || pyproject) {
    const target = requirements ? "-r requirements.txt" : "-e .";
    return {
      image: "python:3.14-slim",
      install: `pip install --user --no-cache-dir pytest ${target}`,
      check: 'python -m py_compile "{file}"',
      test: "python -m pytest -q -p no:cacheprovider",
    };
  }
  throw new Error("Unknown project type. Add a viva.json with image, install and test.");
}

function parseConfig(text: string): ProjectConfig {
  const { image, install, check, test } = JSON.parse(text) as Record<string, unknown>;
  if (typeof image !== "string" || !/^[a-z0-9][\w./:@-]*$/i.test(image)) {
    throw new Error("viva.json: image must be a container image name.");
  }
  if (typeof install !== "string" || !["string", "undefined"].includes(typeof test)) {
    throw new Error("viva.json: install and test must be strings.");
  }
  return {
    image,
    install,
    test: typeof test === "string" ? test : "",
    ...(typeof check === "string" && { check }),
  };
}
