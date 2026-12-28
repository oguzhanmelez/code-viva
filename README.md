# Code Viva

**English** · [Türkçe](README.tr.md)

[![Code Viva's home page: "Take the chalk." written in chalk on a blackboard](docs/cover-en.jpg)](https://kod-sozlusu.onrender.com)

Code Viva (Kod Sözlüsü in Turkish) gives you a short oral exam, a viva, about code an AI wrote, before you ship it. **An AI asks the questions; really running the code decides the correct answer.**

## Try it now

| | How | What you need |
|---|---|---|
| **On the website** | **[kod-sozlusu.onrender.com](https://kod-sozlusu.onrender.com)** (switch to EN at the top right) | Nothing for the ready projects. A GitHub sign-in to connect your own public repository |
| **On your computer** | The three commands below, then the `http://localhost:4600/?key=…` address printed in the terminal | [Node.js](https://nodejs.org) 22.18+ |

```bash
git clone https://github.com/oguzhanmelez/code-viva.git
```

```bash
cd code-viva
```

```bash
npm install && npm start
```

The last command prints an address; **open it exactly as printed, including the key at the end**. The key stops other pages on your computer from using the site.

The ready projects work without an account, an AI key or Docker. To try your own project on your computer, see [Use it on your own project](#use-it-on-your-own-project). The website runs on a free server; if nobody has visited for a while, the first load can take up to a minute. The website is in Turkish and English.

## Introduction video

What it does in under two minutes, with voice and subtitles: **[Watch in English](https://youtu.be/9_zqGYzHLqI)** · **[Watch in Turkish](https://youtu.be/t1gK90YsCmI)** (YouTube)

An AI made the video: the scenes were built with [HyperFrames](https://github.com/heygen-com/hyperframes), the screens are real recordings of the app, and the voice is AI-generated. Music: "Happy Beats / Business Moves", Sascha Ende, [ende.app](https://ende.app) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Sound effects: Kenney (CC0).

## What it asks

![The viva screen: the changed line of code on the left, the question and the failed tests on the right](docs/exam-en.jpg)

You connect a GitHub link or a folder on your computer and choose what to be asked about: a pull request, a commit, a part of the project, or a change you have not pushed yet. There are four kinds of question:

- **How did we build it?** "Do we fetch the records page by page, or all at once?" Every viva starts with this one. It mentions no code names, so anyone who knows the product could ask it. You explain first, then see the answer with the lines it rests on.
- **What happens?** "What happens if someone uploads a file over the limit?" The correct option comes from the output of a small program that runs the project's code.
- **Explain:** "What is the limit, what if it goes wrong, why is it like this?" You answer this in your own words too. The AI writes the answers to "How did we build it?" and "Explain"; the lines and numbers in them are checked to really exist in the code.
- **Would the tests notice?** "If this line changed like this, would a test fail?" The result comes from running the tests. A project without tests does not get this kind. If a gap that no test notices turns up, the AI can write the missing test if you want; you only see it after it has been run and shown to pass on your code and fail on the broken version.

When the viva ends, an **"If they ask"** section opens on the project's page: what somebody might ask about that work, with the answers and the related lines of code.

## Status

| Part | Status |
|---|---|
| Core that runs a change in a sandbox and verifies it | Ready (JavaScript, Python and Go sample projects) |
| Agent that writes the questions | Ready ([measured on 11 open source files](#measurement-how-often-is-the-ai-wrong-about-its-own-question)) |
| Web app and analysis | Ready |
| Connector: `viva` command, MCP server, Skill, hook | Ready (tried on macOS, not tried on Windows or Linux) |
| Writing the missing test (optional) | Ready; the real model wrote a working test for 7 out of 7 gaps in three open source projects ([results](evals/results/missing-tests.json)) |
| Connecting with a GitHub link | Ready, public repositories only |
| Live site: GitHub sign-in, daily allowance, spending limit | Live at [kod-sozlusu.onrender.com](https://kod-sozlusu.onrender.com). A viva on one's own project has not been tried on the live site yet |
| English interface and questions | Ready; English questions written by the real model have not been tried yet. The `viva` command speaks English too |
| Moving your score from your computer to the live site | Not available |

Why it was made: [INTENT.md](INTENT.md). Plan and decisions: [PROGRESS.md](PROGRESS.md). Deployment: [DEPLOY.md](DEPLOY.md).

## Use it on your own project

You also need Docker running and an AI model.

1. In the `code-viva` folder you downloaded, run `npm install && npm link`. The `viva` command now works in every folder.
2. Copy `.env.example` to `.env` and add your OpenRouter key.
3. Run `viva open`, then paste a GitHub link or the path of a folder into the page that opens.

You can also skip the page and just run `viva` in the folder where you made changes. `viva` finds the code changes you have not pushed yet, asks for permission in the browser the first time, and prepares the questions. This takes a few minutes. The command and the questions are in English, or in Turkish if your computer is set to Turkish; `VIVA_LANG=en` or `VIVA_LANG=tr` decides.

| Command | What it does |
|---|---|
| `viva` | Starts a viva on everything you have not pushed |
| `viva src/cart.ts` | Asks about this file only |
| `viva --base main` | Compares with the git version you choose |
| `viva open` | Opens the interface and the analysis |
| `viva stop` | Stops the local server in the background (it stops by itself after two unused hours) |

**With Claude Code:** after the two commands below, type `/viva` to take the viva in the chat. Before a `git push`, it reminds you if there is code without a viva; it does not stop the push.

```bash
claude plugin marketplace add .
```

```bash
claude plugin install code-viva@code-viva
```

For other tools that support MCP, the server command is `viva mcp`.

**If the project cannot be installed in the sandbox**, or no test command is found, you still get a viva, but with fewer questions, and the screen says why. For a full viva, add a `viva.json` to your project:

```json
{ "image": "ruby:3.4", "install": "bundle install", "test": "bundle exec rake test" }
```

Tests run without internet and with 2 GB of memory. Leave slow tests out of the `test` command.

## How it works

```mermaid
flowchart LR
  P[GitHub link, folder<br>or change] --> A[Question agent<br>AI]
  A <-->|"try"| S[Sandbox<br>Docker / Vercel Sandbox]
  A --> K{Verification gate<br>code}
  S -->|"real result"| K
  K -->|"questions that pass"| W[Viva and analysis<br>React interface]
  K -->|"rejected"| A
  W <--> D[(Postgres<br>answers, weak topics)]
  C[Claude Code<br>MCP, Skill, hook] --> W
```

| Part | Job | Where |
|---|---|---|
| Interface | Connecting a project, the viva, analysis charts | `web/` |
| Question agent | Reads the code, tries small changes, writes the questions | `src/agent/` |
| Verification gate and sandbox | Runs the change, decides the correct answer, drops questions without proof | `src/core/` |
| Data and memory | Answers, analysis, review schedule | `src/db/`, `src/exam/` |
| Connector | `viva` command, local server, MCP server | `src/connector/`, `plugin/` |
| Live site | Sign-in, daily allowance, spending limit | `src/live/` |

The same interface runs in two places: on the live site and on your own computer.

## Measurement: how often is the AI wrong about its own question?

Before each change, the model predicts the result; then the code is really run. 26 December 2026, DeepSeek V4.1 Flash, 11 open source files (JavaScript, Python, Go):

| | Result |
|---|---|
| Wrong predictions | **4 in 90 valid changes** (4%) |
| Wrong answers from always saying "a test fails" | 41 in 90 |
| Changes that could not be run | 2 in 92; the gate dropped them and they never became questions |
| Questions prepared | 50 of 55. In one viva the model thought at length and stopped without writing any question; it happened twice more in an extra run. It now gets a reminder and carries on; this fix has not been tried with the real model yet |
| Proven test gaps | 23: the behaviour changes and no test notices |
| Cost | About 1 cent per viva |

Because the code gives the correct answer, these 4 mistakes do not reach the user. One model, one run; 10 short of the target of 100 changes. Records: [evals/results](evals/results). Details: [PROGRESS.md](PROGRESS.md#8-measurements).

## Course topics

| Area | Topic | Where |
|---|---|---|
| Context | System prompt | `src/agent/prompt.ts`: instructions built for the question kind and the language |
| Context | Context engineering | `src/agent/context.ts`: the changed code first, then the tests that mention it; a budget of 60,000 characters, secrets removed |
| Context | Memory | `src/exam/analysis.ts`, `src/server/store.ts`: weak topics are stored and asked again when they are due |
| Action | Agent, agent SDK | `src/agent/question-agent.ts`: the AI SDK's `ToolLoopAgent`, with step and cost limits |
| Action | Tool | In the same file: `read_file`, `search_code`, `try_mutation`, `probe_behaviour`, `check_claim` |
| Action | MCP | `src/connector/mcp.ts`: starting a viva, answering, and weak topics; tried with MCP Inspector |
| Action | Skill | `plugin/skills/viva/SKILL.md`: `/viva` |
| Control | Hook | `plugin/hooks/hooks.json`: reminder before `git push`. `.claude/hooks/`: blocks commits that contain secrets |
| Control | Harness | `src/core/verify.ts`, `src/agent/gate.ts`: verifies the result by running it twice, sends back questions that do not pass |
| Control | Observability | The steps, tokens, cost and duration of every viva: `~/.code-viva/traces` |
| **Control (in depth)** | **Evaluation** | `evals/`: a measurement that compares the AI's prediction with the running code |

RAG was not used: the code being examined is known, and the agent finds what it needs by file name and text search.

## Why these tools

| Tool | Why |
|---|---|
| Docker, Vercel Sandbox | Code from elsewhere should not run on the host machine; both turn the network off after installation |
| AI SDK, OpenRouter | The model changes with one line; the measurement compared models on the same code |
| DeepSeek V4.1 Flash | Its questions were correct and clear in the comparison; 4 wrong predictions in 90 changes, about 1 cent per viva |
| MCP TypeScript SDK | So that a viva can start from any tool that supports MCP |
| PGlite, Neon, Drizzle | Both are Postgres: a file on your computer, a server on the live site, one schema |
| Hono, React, Vite | The same API and interface run in both places |
| Render | A viva takes minutes and needs `git`; function-based hosting was not enough |

## Where your code goes

- A copy of the GitHub repository is downloaded to your computer. Nothing in the repository is changed.
- The tests run on your computer, in a Docker container with the network off.
- The changed files and the related tests go to the model that writes the questions; the model can also read other files in the project if it needs to. Secret files such as `.env` and files ignored by git are not sent.
- What you write in your own words for an "Explain" question goes to the same model too; it suggests which points you made, and you have the last word. In the ready projects it is not sent.
- You are asked for permission the first time for each project. If you do not allow it, nothing is sent.
- If your code must not leave your computer, use your own model (such as Ollama) with `VIVA_MODEL_URL` and `VIVA_MODEL` in `.env`. The question quality of small local models has not been measured.
- Your answers are stored in the `~/.code-viva` folder.

## Development

| Task | Command |
|---|---|
| Development server | `npm run dev` |
| Format, types and unit tests | `npm run check` |
| Tests that need Docker | `npm run test:integration` |

## Sources

The code samples in `content/` come from [quick-lru](https://github.com/sindresorhus/quick-lru) (MIT), [python-slugify](https://github.com/un33k/python-slugify) (MIT) and [golang-lru](https://github.com/hashicorp/golang-lru) (MPL-2.0), and are subject to their own licenses.
