# Code Viva (Kod Sözlüsü)

Asks questions about a change an AI wrote; finds the correct answer by running the code in a closed sandbox.

- Why and scope: `INTENT.md`
- Plan, status, decisions: `PROGRESS.md`
- Deployment: `DEPLOY.md`

## Commands

| Task                         | Command                      |
| ---------------------------- | ---------------------------- |
| Install                      | `npm install`                |
| Development server           | `npm run dev`                |
| Production build             | `npm run build && npm start` |
| A viva on your own project   | `npm link`, then `viva`      |
| Format, types and unit tests | `npm run check`              |
| Tests that need Docker       | `npm run test:integration`   |

## Folders

- `src/core/`: applying a change, the sandbox, the verification gate. Never calls an AI.
- `src/agent/`: the agent that writes the questions, its prompt and the model connection.
- `src/connector/`: the `viva` command, the local server, the MCP server. Sends no code without permission given in the browser.
- `plugin/`: the Claude Code plugin: `/viva` Skill, hook, MCP settings. Only calls the `viva` command.
- `src/exam/`: shared types of a viva and the analysis.
- `src/server/`, `src/db/`: API and database. Never send the correct result before the answer.
- `src/live/`: the live site: GitHub sign-in, spending limits, server. Budget is reserved before going to the AI; do not change that order.
- `web/`: the React interface. The 3D board is in `web/src/opening/` and loads separately; do not import from it directly in a page.
- `content/`: verified questions of the ready projects. Do not edit results by hand. `content/en/` is only a translation.
- `evals/`: paid model measurements, with results in `evals/results/`. Say the estimated cost and get approval before running.
- `tests/fixtures/`: small sample projects in three languages. The gaps in their tests are there on purpose; do not fix them.
- `.claude/hooks/`: blocks reading `.env` and commits that contain secrets.

## Rules

- File names, code, comments, page addresses and documents are in English. Only the README is also in Turkish: when `README.md` changes, update `README.tr.md`.
- Every text a user sees is in two languages: `say("Türkçe", "English")` (`src/exam/language.ts`).
- Never ask the model for the correct answer to a question. `src/core/` decides.
- Code under examination runs only in the sandbox with the network off, never on the host machine.
- No key or environment variable is passed into the sandbox.
- Check a library's current documentation before using it.
- When a step is finished, update `PROGRESS.md`; also write down what did not work.
