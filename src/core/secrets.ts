/** Shapes of well-known credentials. Shared by the commit guard and the model boundary. */
export const SECRET_PATTERN =
  /sk-or-v1-[a-f0-9]{16,}|sk-ant-[\w-]{16,}|sk-proj-[\w-]{16,}|AIza[\w-]{30,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|AKIA[0-9A-Z]{16}|npg_\w{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

/** Applied to every piece of project text before a model sees it. */
export function redactSecrets(text: string): string {
  return text.replace(new RegExp(SECRET_PATTERN, "g"), "[REDACTED]");
}
