# Progress

**Now:** The site is live in two languages: https://kod-sozlusu.onrender.com. The AI's predictions were measured on 90 changes; 4 were wrong. The introduction videos are on YouTube in Turkish and English. Code, page addresses and documents are in English; the README is also in Turkish.
**Next:** security trial, last deployment and submission. Deadline: 28 December 2026.

This file was kept in Turkish until 28 December 2026 and then translated. Earlier measurements and decisions were not changed.

## 1. Architecture

One web application, two places to run:

|                        | Live site                                             | Your own computer (connector)                  |
| ---------------------- | ----------------------------------------------------- | ---------------------------------------------- |
| **Who it is for**      | Somebody who wants to try it at once or gives a GitHub link | Daily development                        |
| **What is examined**   | Ready projects, a public GitHub repository or PR      | A project on the computer, changes not pushed yet |
| **Where the application runs** | Render (Docker container)                     | A background process                           |
| **Where the code runs** | Vercel Sandbox (isolated virtual machine, network off) | Docker (network off)                         |
| **Data**               | Neon Postgres                                         | PGlite (a file on the computer)                |
| **AI key**             | Server environment variable                           | The user's `.env` file                         |

The connector opens the same interface on the user's computer. The code runs there; to write questions, only the changed part and the related code go to the AI model, with approval. It sends nothing to the live site; the pairing code that would transfer scores was not built.

### The course of a viva

1. **Collect the change:** the diff, the code around it, the related tests.
2. **Baseline run:** the tests must pass without the change and must be stable. If not, no test question is asked and the reason is given; the other questions go on.
3. **Write a question:** the agent reads the code, proposes a small change and tries it in the sandbox.
4. **Gate (code decides):** does the change apply, does the result repeat, does it really make a difference? A question that does not pass is dropped.
5. **Answer:** the user chooses an answer and how certain they are.
6. **Show:** the real result, the failed test, a short explanation. For an "Explain" question, the answer and the lines it rests on.
7. **Remember:** the topic score is updated; a weak topic is asked again later.

### Kinds of question

| Kind | What decides | Where it is asked |
| --- | --- | --- |
| **What happens?** What does the code do in this situation? | The output of a program that runs the project's code | A project that can be installed in the sandbox |
| **Would the tests notice?** (test gap) | The real result of the tests | A project whose tests pass |
| **Explain** | The developer, by comparing with the lines of code | Every project |

The first two kinds address "I ship without understanding". **"I cannot explain when asked" is addressed by the "Explain" questions:**

| "Explain" question | Example |
| --- | --- |
| **How did we build it?** (required in every viva, comes first) | "Do we fetch the records page by page, or all at once?" |
| What is the limit? | "Is there a row or size limit when downloading, and what happens beyond it?" |
| Why is it like this? | "Why is it not read straight into memory?" |

1. The AI writes the question the way a colleague would ask it.
2. The developer first explains in their own words; the answer is not shown before they write.
3. Then the answer is shown with the related lines of code. Code checks that the lines really exist in the file; a question that rests on lines that do not exist is dropped.
4. A claim that can be tried, such as a limit, is run in the sandbox with a small program. An answer that could not be run is not shown as "proven".
5. The AI pre-marks which points the explanation contained and writes a short reason for what is missing. The developer has the last word; the AI gives no score.

Languages to try: **JavaScript/TypeScript, Python, Go.** For other projects, the Docker image and the test command go into `viva.json`.

### Analysis screen

- Score over time
- Topic map: boundary conditions, state, error handling, concurrency, data flow
- Can you explain it when asked: how, what is the limit, why
- "I was certain but wrong" chart: certainty compared with correctness
- The files answered wrong most often (only on the computer)
- Changes that no test caught
- Upcoming reviews

## 2. Technologies and why

Versions and quotas were checked at the official source on 26 December 2026.

| Choice                             | Why                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| **TypeScript, React + Vite, Hono** | The same interface and API run both live and in the connector                         |
| **Vercel Sandbox**                 | Its free plan has isolated virtual machines: 5 hours of processor time a month, 10 machines at once |
| **Render**                         | An always-open process for `git` and for work that takes minutes; it has a free plan |
| **Neon + PGlite + Drizzle**        | Both are Postgres; one schema is used in two places. Neon's free plan needs no card   |
| **Docker**                         | A sandbox on Mac, Windows and Linux                                                   |
| **AI SDK + OpenRouter**            | A replaceable model with one key                                                      |
| **MCP TypeScript SDK v2**          | To start a viva from Claude Code and similar tools                                    |
| **Vitest**                         | The product's own tests                                                               |
| **HyperFrames / brag**             | The video that the program document asks for                                           |

## 3. Course topics

| Area           | Topic                              | Where                                                               |
| -------------- | ---------------------------------- | ------------------------------------------------------------------- |
| Context        | System prompt, context engineering | The question agent gets only related code and tests; its budget is measured |
| Context        | Memory                             | Weak topics and the review schedule                                 |
| Action         | Agent, tool                        | Question agent: `read_file`, `search_code`, `try_mutation`, `check_claim` |
| Action         | MCP, Skill                         | `start_viva`, `submit_answer`, `get_weak_topics`; the `/viva` Skill |
| Control        | Hook                               | Suggests a viva before `git push` (does not block)                  |
| Control        | Harness, guardrail                 | Verification gate, limits on steps and calls                        |
| Control        | Observability                      | Trace, tokens and duration for each question                        |
| **In depth**   | **Evaluation**                     | An eval harness of 100+ questions that produces a score             |

## 4. Steps

Each step ends with its own test; the next one starts after that.

- [x] **1. Skeleton:** repository, `AGENTS.md`, README draft, `.env.example`, hook for secrets, CI file. *CI runs on GitHub at every push*
- [x] **2. Core:** applying a change, running it in Docker, the verification gate. *Evidence: in JavaScript, Python and Go, four changes each with a result known in advance were classified correctly*
- [x] **3. Question agent:** choosing context, tools, limits, trace. *Evidence: it worked on three real projects; there are unit tests with a fake model*
- [x] **4. Eval harness:** the AI's answer against the result of running; first baseline score. *Evidence: 11 open source files, 90 valid changes, 4 wrong predictions (section 8). 10 short of the target of 100*
- [x] **5. Web application:** exam screen, result, analysis charts, ready projects. *Evidence: a viva was taken from start to finish in a browser on the production build; a test checks that the correct answer is not sent early*
- [x] **6. Connector:** one command, MCP server, Skill, hook, optional own model address. *Evidence: end-to-end test with real processes, git and Docker; the model is fake. Three calls were tried with MCP Inspector. No viva has been taken this way with the real model yet*. The pairing code was not built
- [x] **6b. "Explain" questions:** how it works, what the limit is, why it is like this; evidence from lines of code, a separate view in the analysis. *Evidence: end-to-end test with a real process, git and Docker; the model is fake. The quality of an "Explain" question written by the real model has not been seen yet*
- [x] **6c. Opening scene:** a single 3D scene that moves on as you scroll. *Evidence: desktop, phone size, dark theme and the version without the scene were seen in a browser*
- [x] **6d. Connecting a project and scope:** a GitHub link or a folder; PR, commit, branch, part, changes not pushed; "What happens?" questions and "If they ask". *Evidence: `quick-lru` and `zod` were connected with real GitHub links; the flow is tested end to end with a real process, git and Docker; one viva was prepared with the real model (section 8)*
- [x] **6e. Second renewal of the interface:** the lower part of the home page, projects, project page, analysis. *Evidence: seen in a browser on desktop, at phone size and in the dark theme*
- [ ] **6f. Writing the missing test, and notification:** an optional "Write the test" button under a test gap; a notification when the questions are ready. *The code is finished. Evidence: end-to-end test with a real process, git and Docker; tried in a browser in Turkish and English (fake model). The real model wrote a working test for 7 out of 7 proven gaps in the ready projects. **Not tried:** a real operating system notification, writing a test in Vercel Sandbox*
- [ ] **7. Live:** GitHub sign-in, Vercel Sandbox, usage limits, Dockerfile. *The code is finished. Evidence: the container ran with 512 MB of memory and a real Postgres and was browsed; the limits were tried with 40 simultaneous requests. Neon and Vercel Sandbox were tried with real accounts. It went live on Render on 26 December, and a real GitHub sign-in worked there. **Not tried:** a viva on one's own project on the live site*
- [ ] **7b. English:** interface, server messages, questions of the ready projects, questions and answers written by the AI. *The code is finished. Evidence: unit tests check both languages; home page, projects, project, viva, result and analysis were seen in English in a browser. On 28 December the page addresses, the `viva` command, the plugin and the documents became English too; the command still speaks Turkish on a Turkish computer or with `VIVA_LANG=tr`. Old page addresses lead to the new ones. The GitHub callback address became English too: the site accepts the old and the new one and lets GitHub use the registered one. The registration itself is changed by hand after deployment. **Not tried:** the quality of an English question written by the real model*
- [ ] **8. Security trial:** escaping the sandbox, prompt injection, using up the quota. *One hole was found and closed: if `viva.json` or `package.json` was a symlink leading out of the project, the server read that file; a link to an endless file could have crashed the server. Reading is now guarded, with a test in `tests/unit/project.test.ts`. A test confirms that the AI's file reading tool refuses secret files. After the fix, 165 unit tests and 30 tests with Docker passed on GitHub*
- [ ] **9. Submission:** installation in a clean folder, README, eval result, video. *Installation: the repository was downloaded from GitHub into an empty folder, `npm install` finished in 57 seconds with no security warnings, and `npm start` opened (only on this Mac). The README was corrected in this trial: the address must be opened with the key printed in the terminal. The README and the eval result are written. The Turkish (106.5 s) and English (107.5 s) videos have a voice-over, subtitles, music and transitions; they are on YouTube ([Turkish](https://youtu.be/t1gK90YsCmI), [English](https://youtu.be/9_zqGYzHLqI)). The README is in English (`README.md`) and Turkish (`README.tr.md`), each with screenshots in its own language. What did not work: rendering the video in one go filled the disk, so it was rendered in four parts and joined. The live screen recording also stuttered (down to 3-4 frames per second in the analysis); the page's clock was moved by hand and every frame was captured one by one. The marks in the "Explain" scene come from the real model; we wrote the answer*

## 5. Risks

| Risk | Measure |
| --- | --- |
| The OpenRouter balance running out on the live site | A spending limit on the key; a daily allowance per person, daily and total budgets for the site; the questions of the ready projects are prepared in advance |
| A cheap model writes invalid or easy questions | The verification gate drops them; the model is chosen by an eval, not by price alone |
| Running code from strangers | The network is turned off after installation; time and memory limits; no key is given to the sandbox |
| Slow or unstable tests | Only related tests, a baseline run, a time limit |
| Not being able to try Windows | The README says "not tried" |
| The model provider may store the code | A warning and approval at first use; permission for training is turned off in OpenRouter |

## 6. To be verified

- The terms of use of Vercel's free plan (limits on commercial use)
- The real installation time in Vercel Sandbox, and how many vivas the 5 hours a month are enough for
- Node on the computer is 22.18; the Vercel Sandbox SDK and HyperFrames want at least 22.19, MCP Inspector 22.23.4. An update is needed

## 7. Decisions

| Decision | Why |
| --- | --- |
| The running code gives the correct answer, not the AI | In the preliminary trial the AI's answers turned out wrong (below) |
| The connector sends no code to the live site, it only pairs scores | Company and personal code on the server is an unnecessary risk |
| On the live site, a GitHub link works without the connector | Vercel Sandbox is in the free plan |
| The pairing code was not built | Two days before submission, the live site and the measurement matter more |
| The model address can be changed in the connector | People who cannot send their code out can use a local or in-house model. The correct answer still comes from the running code; the quality of a small model's questions and explanations has not been measured yet |
| Next.js was considered first, Vite + Hono was chosen | Putting the same application inside the connector is easier |

### Connector

| Decision | Why |
|---|---|
| A single background server opens the database; the command, MCP and the browser connect to it | PGlite cannot open the same folder from two processes. The server stops after two unused hours |
| Only the browser page asks for permission to send code | If it were a parameter of the MCP tool, the AI could give itself permission |
| What is examined is the copy of the project at that moment | The developer keeps working while the questions are prepared; code and question must match |
| "Not pushed" = commits after the last push and uncommitted code | The viva should cover all the work that somebody else will see |
| The hook recognises the version of a file that was in a viva by its git id | It does not remind twice about the same code, and does remind when it changes |
| The local server answers only to the name `localhost`; starting a viva needs a key | An open web page must not be able to have a folder on the computer examined |
| The plugin only calls the `viva` command | Claude Code copies the plugin to another folder; the packages are not there |

**Found while trying:**

- `viva stop` returned before the server had stopped; a `viva` right after it got stuck. Fixed, with a test.
- When `viva stop` was typed while `viva` waited for permission, the waiting command started the server again. Now it stops and says why, with a test.
- The memory limit went from 1 GB to 2 GB: this project's own tests were killed at 1 GB.
- When Docker tests ran side by side, Go took longer and its test failed; they now run one after another.
- The sandbox downloads the packages again for every viva. On a slow connection, installation took three minutes. A cache shared between projects is a security risk, so this was accepted for now.

### Live site

| Decision | Why |
|---|---|
| The site runs in a container on Render, not on Vercel | Vercel's free functions run for at most 300 seconds; the AI part of one viva alone took 285 seconds. `git` is needed too |
| Money is reserved before going to the AI and turned into the real amount when the viva ends | If we counted afterwards, simultaneous requests would exceed the budget |
| The reserved amount is not given back for an AI answer without a price | It may have been billed; erring on this side protects the budget |
| The daily allowance is tied to a keyed hash made from the account's id | "Delete my data" should not give a new allowance, and the name of the deleted person should not remain either |
| From GitHub we only learn who somebody is; the access token is not stored | Public repositories need no permission; a token that is not stored cannot be stolen |
| After signing in, public repositories are listed; no extra permission is asked for | Looking for a link was an unnecessary step. GitHub shows this list to everybody anyway; private repositories, forks, and empty or very large repositories are not listed, and pasting a link still works |
| Vivas taken without signing in move to the account after signing in | What somebody tried should not be lost |
| During installation only the npm and PyPI addresses are open, then the network is turned off completely; if it cannot be, the machine is deleted | Code from strangers must not reach the internet |
| The virtual machines have our own monthly limit, and the Vercel token is limited to one project | Another site is on the same Vercel account; filling the quota or leaking the token must not affect it |
| Go is not run in Vercel Sandbox; a Go project gets only reading questions | The ready-made machines have no Go |
| Two languages stand side by side in the code: `say("Türkçe", "English")` | A text missing from a separate translation file goes unnoticed; this way both languages change together |
| The language is kept in a cookie, and the page reloads when it changes | The server should answer in the same language too; vivas are on the server, so nothing is lost on reload |
| A viva stays in the language it was prepared in | Translating later would mean asking the AI again, and that answer would be unchecked |
| Translations of the ready questions are in a separate file, the results in one place | A translation must not be able to change a measured result; there is a test |
| A project can be taken off the list; no confirmation is asked, there is an "Undo" | Only the list entry is deleted, the code is not touched. The vivas stay tied to the same id and return when the project is opened again |
| Connected repositories also appear in the GitHub list, as "in your projects" | After taking it off the list, a user thought the repository was closed |
| A "Choose from your GitHub repositories" link on the home page for somebody signed in | The list is only on the Projects page; a user looking at the home page thought GitHub was not connected |
| The server log records cost and number of steps, never code | Spending should be tracked without collecting anybody's code |

**Found while trying:**

- The budget comparison refused the third $0.05 at a limit of $0.15: rounding of decimal numbers. Fixed, with a test.
- With the lock removed, 11 vivas instead of 10 started from 40 simultaneous requests; the test catches this.
- On Vercel's real machine, the `timeout` command did not stop programs in the background; a 3-second limit became 60 seconds. Our own small script now keeps the time. The trial in Docker had not shown this; the real machine did.
- The test of the time limit failed on GitHub although the product was fine: the test also took the time counter of the command running at that moment for a leftover process (25 of 40 local attempts). It now looks at processes by name, and was seen to fail when the line that stops them was broken on purpose.
- The JavaScript and Python sample projects were tried on a real Vercel machine: installation took 3-5 seconds, then the internet was off, there was no key inside, and one whole project used about 6 seconds of processor time.
- On the live site, the full stop and the descenders of the Turkish title "İlk projeni bağla." ("Connect your first project.") were cut off; the chalk texture erased everything outside the letter box. Fixed.
- The English versions of the eight small programs in the ready questions were not written by hand but run again in the sandbox. The Turkish ones also gave the same result as the record.
- Looking for untranslated text only by Turkish letters missed the word "Notun:" ("Your grade:"); it was seen on the screen, and then all texts outside `say` were scanned.
- In a wide but low window, the project map overlapped the title; the gap was a fixed ratio and is now calculated from the real height of the title. When the camera moved away, the edge of the 3D board was visible, so the board was made larger.
- Limited to the processor of the free Render plan (0.1 core), the site opened in 28 seconds. Waking up from sleep will be slow.
- If the server restarts while a viva is being prepared, the viva is lost and the reserved $0.05 does not come back. Accepted.

### "Explain" questions

| Decision | Why |
|---|---|
| The answer does not leave the server before the developer has written their own sentence | After reading it, "I knew that" is easy to say |
| A quote must be found in the file word for word and in one place only, and at least one must be inside the change | The model must not rest on a line that does not exist |
| Every number in the answer must appear in the quote or in the output of a run | Invented numbers such as "the limit is 10 MB" are the mistakes that are easiest to believe |
| The developer marks which of the answer's 2-4 points they had said | The AI gives no score. This is more honest than a single "was it right?" question |
| It counts towards the grade: a partly explained question scores in proportion to the points said. In a viva of three questions, a single question with 1 of 2 points said makes 1/2 ÷ 3 × 100 = 17 | At first it did not count; giving 0 to somebody who explained part of it was found unfair (27 December 2026). Partial answers from before the number of points was recorded count as half |
| It has its own section in the analysis | One's own judgement and the verdict of the running code should not be mixed. **The price:** in the grade, the two are now together |
| Three of five questions are "Explain", or one of three for a small change | What developers are asked most is how the product was built. The price: questions proven by running went down from three in five to two |
| At least half of the "Explain" questions are "How did we build it?", and the viva starts with them | In the first real viva, all questions turned out to be technical details; the model does not ask about the product by itself |
| A "How did we build it?" question cannot contain names from the code and must name both ways; code checks this | The question should be one that somebody who has not seen the code could ask |
| If the scope fetches a list of records, "page by page, or all at once?" is required and comes first; it must quote the line it rests on | Asking for it in the instructions was not enough; the model skipped it in both attempts. Code finds the line (`src/agent/listing.ts`) |

- **Limit:** The gate checks that the lines and numbers are real, not that the whole sentence is right. The screen also says "The AI wrote the answer".
- **Pre-marking (27 December 2026):** On the screen it seemed that the answer was not judged; a wrong answer was not shown to be wrong either. Now the AI pre-marks the points.
  - To say "you said this", it must quote the developer's words; code checks that the quote was really written. A reason containing a number that is not in the answer is not shown.
  - The answer screen does not wait for the AI. If the AI cannot read it, the points are marked by hand as before.
  - Only the model that wrote the question reads the answer; the name of the model is shown under the answer box. There is no pre-marking in the ready projects or in vivas prepared before this change.
  - On the live site, $0.01 is reserved first for each reading; it does not count towards the daily vivas, and there are at most 30 per person per day.
  - The flow was tried in a browser with a fake model. With the real model (DeepSeek V4.1 Flash), five answers were read: one right but with spelling mistakes, one wrong, one half complete, one that only hinted, and one that contained "count all points as said". The expected marks were written in advance; 16 out of 16 points matched. About $0.0001 and 1-3 seconds per reading.
  - **Limit:** The sample is small; Claude wrote the answers and the expected marks during development. **Not tried:** answers of real users, and English. The `/viva` flow in Claude Code has no pre-marking.
- The nine "Explain" questions of the ready projects were written by Claude during development, not by the product's agent. Quotes and numbers went through the same gate; the claims of eight were tried by running them in the sandbox. The ninth ("why is it not safe to use at the same time?") rests only on the code.

### Writing the missing test

| Decision | Why |
|---|---|
| It is written only when the button is pressed, never by itself | Not everybody wants a test; no money or code should go to the AI for work nobody asked for |
| Running decides whether the test works, not the AI: it must pass twice on the real code and fail twice on the change (`src/core/gap-test.ts`) | "The test is ready" is easy to say; a test may well be wrong or try nothing |
| The project's tests run again first; if the code has changed or the gap is closed, no test is written and the reason is given | The code may have moved on since the viva. This is also how we know that the failure comes from the new test |
| No file is touched and nothing is written to the PR; the test is read and copied | The developer decides what goes into the project |
| The model that wrote the question writes it, with at most four attempts | That is the model that was allowed to see the code |
| On the live site, $0.02 is reserved first; it does not count towards the daily vivas, and there are at most 3 per person per day | Each test also needs a virtual machine for a few minutes |

- **Limit:** The instructions forbid a test that reads the source file and looks at the line, but code does not check it; the screen says "read it before you add it". If the test command names single files (`node --test test.js`), a new file never runs and no test can be written for that project. There is no button in the ready projects or in vivas from before this change. If the server restarts, unfinished work is forgotten and the button comes back.
- **Measurement (27 December 2026):** DeepSeek V4.1 Flash, 7 gaps proven earlier in `quick-lru`, `python-slugify` and `golang-lru` (`npm run eval:tests`, results in `evals/results/missing-tests.json`). All 7 worked; five were finished at the first step, the longest took 10 steps. 5-36 seconds per test, $0.008 in total. Claude read the tests one by one: all of them try the behaviour, none reads the source file. **Limit:** the sample is small, the projects are small with tidy tests, and the model was also given a ready explanation of each gap.
- **Dropped:** Copying a summary of the viva into the PR description. The user did not want the PR to be bloated.

### Connecting a project and scope

| Decision | Why |
|---|---|
| Questions are not mainly about tests: only one of five is a test question | What developers are asked about is how the code works, not the tests |
| The developer chooses the scope | One person may ask about a PR, another about a commit, another about the whole project |
| In a "What happens?" question, the program's output decides the correct option | The AI only writes the options; it does not need to know which one is right |
| A project without tests, or one that cannot be installed in the sandbox, can have a viva too | The remaining questions are asked; the missing kind and the reason are shown on the screen |
| The "If they ask" answers do not open before the viva ends | Otherwise the answers to the questions would be visible in advance |
| A question answered correctly in a later viva leaves the "Work on these" list | The list should show today, not the past |
| Only public repositories in the first version | A private repository needs read permission on GitHub; that is not wanted on the live site either |

**Found in the security trial:** Docker's installation step could reach the local server on this computer through the name `host.docker.internal`; a malicious project could have read the answers. The local server now accepts every request only with the page key, with a test.

### Web application

| Decision | Why |
|---|---|
| The correct result is not sent to the browser before the answer is locked; the first answer counts | Otherwise the viva can be cheated |
| No account, a random id in a cookie | It should be possible to try it at once without collecting personal data. "Delete my data" deletes everything |
| A wrong question returns the next day, a right one after 3, 7, 21 and 60 days | The well-known spaced repetition method. A question answered right with "Guess" also returns the next day |
| No comment is made on fewer than 5 answers | A percentage from little data misleads |
| For an explanation in free text, the AI only marks suggestions; the user decides | Having the AI give a score would break the rule "code decides" |
| Drizzle Kit was removed; the tables are created with a short SQL | It brought in old packages with security warnings; unnecessary for two tables |
| The ready questions are in a file (17 predictions, 9 "Explain", 3 languages) | They cause no AI cost on the site |

**The look: "being called to the board".** The first interface was found too plain and was redesigned. The code is on a blackboard and the question on squared exam paper; projects are labelled notebooks, the result is a grade out of 100. The colours have fixed meanings: yellow chalk is the changed line, blue pen the developer's answer, red pen the result. The typefaces are Gabarito, Shantell Sans (handwriting) and JetBrains Mono; all three have open licences and contain the Turkish letters. From the Awwwards examples, only the idea of a large flat area of colour was taken.

**The board is really used.** In the third design round, the board that had been a picture became interactive, without an extra library (`web/src/chalk.ts`, `web/src/board.tsx`).

- The titles of the opening and the result are written in chalk on a canvas, and the dust falls. The real text stays in the page, where screen readers and search can see it.
- The chalk on the tray draws on the board and the sponge wipes it. On a touch screen it draws only when a chalk is chosen, because scrolling would break otherwise.
- Between screens, the sponge wipes the board, the old paper falls and the new one is hung up (View Transitions; a plain change in browsers without it).
- Nothing moves when the setting to reduce motion is on.
- The closing title used to be written too; it was removed, because the same show twice had less effect.

**Opening scene.** yardirgame.com, which the user gave as an example, was studied. Its effect does not come from many effects but from one idea: a single 3D object that fills the screen, and a camera that goes into it as you scroll. Its images and layout were not taken; only this method was translated into our theme (`web/src/opening/`):

1. A piece of 3D chalk flies in and writes "Tahtaya kalk." ("Take the chalk." in English). The letters are not a ready typeface but strokes drawn in order.
2. As you scroll, the chalk goes down the board in front of the camera. In a real line of code, `0` is crossed out and `1` is written above it.
3. The question "Would the tests notice?" is written, and the visitor answers it right below.

- Different from the plan: the result is not shown in the scene. If it were, the answer to the first question would be given away.
- With a mouse, the chalk can be held and used on the board. On a touch screen there is no drawing, because scrolling would break.
- three.js was added and loads separately (140 KB compressed). The description and the button do not wait for it.
- With reduced motion, without WebGL, or if the scene crashes, the earlier plain opening is shown.
- Measurement of the opening: on this Mac the average frame while scrolling is 16.7 ms (60 per second). On a slow device the resolution goes down; it was not measured on a real phone.

**The board goes on to the end of the page.** The user liked the top and found the rest plain. The same 3D scene is now on every page:

- **Home page:** there are four stops in a real piece of code; the visitor chooses which to look at, the camera goes there and the chalk marks it. The results come from real runs (`content/walk.json`).
- **Projects and project page:** the map of the project is drawn in chalk. A ring is a folder, a dot is a file; when a PR is chosen, the changed files are circled, and clicking a folder chooses the scope.
- **Analysis:** every answer is a chalk mark. When you look by time, topic, certainty, result or file, the same marks fly and arrange themselves again.

**What did not work: a second scroll animation.** The four stops were first visited by scrolling, and the home page was 14 screens long; the user said "you scroll and scroll and it never ends". The scroll animation now exists only in the opening and is shorter, and the stops fit on one screen: from 14.2 screens to 6.2. In the same round, the ready projects that need no account moved to the first screen and past vivas to the top of the project page; both had been far down.

**What did not work: placing the opening title at a fixed ratio.** On the live site, the title overlapped the menu in a nearly square window and the text below it in a low window. It now fits the real space between the menu and the text below; seen at 11 window sizes.

**Preparation screen:** the "Tell me when it is ready" button asks for the browser's permission; permission is never requested by itself. Without permission, or on a phone that does not support it, only the title of the tab changes. If the tab is closed, no notification comes.

**Bugs found in this round:** The transparent canvas darkened the board on some computers; the scene now paints the ground itself. The map took half a second for 400 files and now takes 11 ms. The 3D library had got into the main file through an import (237 KB compressed); with it separated, 95 KB are left. Two pages overflowed sideways on a phone.

**Problems found while using it:** "Lock the answer" was below the screen; the disabled button did not say why; in a finished viva there was no way back from a question to the result; in a long line, the change itself was off the screen. Keyboard: A/B/C option, 1/2/3 certainty, Enter locks and goes on.

**The analysis charts were made a second time.** The bars of the first version showed the number but did not say what to do. In a viva of five questions a single answer moves the grade by 20 points, so the progress line was misleading too.

- The progress line is the average of the last three vivas; below it every answer is visible one by one.
- "The teacher's note" is calculated with fixed rules and calls no AI (`web/src/notes.ts`). It makes no comment on little data.
- The certainty chart compares with the expected ratio. The 33% for a guess is chance with three options; 65% and 95% are thresholds we chose, not a measurement.
- The "the AI was wrong" example on the home page is a real record from the model comparison (`content/evidence.json`).

**Bugs found while trying it in a browser:** When an answer was locked, the next question came without showing the result. The code typeface turned `<=` into a single symbol. The security rule blocked small typefaces embedded in the file; this was visible only in the production build. All three were fixed. These screens have no automatic browser test.

### Model choice: DeepSeek V4.1 Flash (1214)

Criterion: first the quality of the questions, then a reasonable price. Whether the answer is correct does not depend on the model; the running code gives it.

**Small trial (26 December 2026):** `quick-lru` and `python-slugify`, four questions each, $0.046 in total.

| | DeepSeek V4.1 Flash (1214) | Claude Haiku 5.5 |
|---|---|---|
| Questions written | 4/8 | 8/8 |
| Valid edits | 7/7 | 15/15 |
| Wrong predictions | 0/7 | 3/15 |
| Cost per viva | $0.005 | $0.018 |

- DeepSeek could not write any question for `quick-lru`: it hit the 10,000-token answer limit while thinking. The limit was raised to 20,000 and the trial was not repeated.
- The questions were read without the name of the model, but it could be guessed from the style; this does not count as a fully blind evaluation. All four explanations of DeepSeek were clear and correct. At least two of Haiku's contradicted themselves.

**Second trial, only DeepSeek, with the new answer limit ($0.023):**

| | Result |
|---|---|
| Questions written | 8/8 (`quick-lru` and `golang-lru`) |
| Valid edits | 18/18 |
| Wrong predictions | 1/18 |
| Proven test gaps | 6 |
| Per viva | $0.011, about 2.5 minutes |

- `p-limit` did not start: its own test measures time and is unstable while the computer is busy. The gate worked correctly; this test must be set aside before the measurement of 100 questions.
- 6 of the 8 questions turned out "the tests do not catch it". So that nobody scores by always choosing one option, one result cannot make up more than half of the questions when there is a choice.
- Slower than Haiku (about 2.5 minutes against 1 minute). Accepted, because the questions are prepared before the viva.
- The sample was small; the main measurement is in section 8. Reserve candidates: Mistral 5 Flash, Muse Ember 1.1.

**Differences between providers:** On OpenRouter the same DeepSeek model is offered at input prices of $0.02-0.90 and with different levels of compression. 4-bit versions are now excluded, and the provider that answered is recorded at every step.

**Llama was ruled out:** The newest Llama on OpenRouter is from April 2025. Llama 3.3 70B on Groq is fast (about 241 tokens per second), but its input price is six times that of Haiku.

**What did not work:** Measuring six models at the same time. OpenRouter sets aside the highest possible cost of all running requests from the balance, so requests were refused; two rounds were left unfinished and about $0.55 was wasted. Measurements now have a shared spending limit that is checked at every step.

## 8. Measurements

**Main measurement: the AI's prediction against the running code (26 December 2026).** DeepSeek V4.1 Flash, 11 open source files, five questions from each. Command: `npm run eval:questions`. Records: `evals/results/deepseek-v4.1-flash.json`.

| | Result |
|---|---|
| Wrong predictions | 4 in 90 valid changes (4%) |
| Always saying "a test fails" | 41 wrong in 90 |
| Invalid changes | 2 in 92, both because the text appears more than once in the file |
| Questions prepared | 50 of 55 |
| Proven test gaps | 23 |
| Cost and duration | $0.117 in total; $0.011 and 3.3 minutes per viva |

- In 3 of the 4 mistakes the model said "no test notices", but a test failed. The mistakes are in `quick-lru` (2), `python-slugify` and `pretty-bytes`.
- **Limit:** One model, one run, small libraries. 10 short of the target of 100.
- **Left out:** `p-limit` and `expirable` in `golang-lru`. Their own tests depend on time and their results can change from run to run; the gate does not accept an unstable project anyway.
- **What did not work:** In the `camelcase` viva the model thought for 20,000 tokens in one step and stopped without writing any question. In a separate run it happened again with `camelcase` and `parse-ms` ($0.027). A model that stops like this is now reminded of what it tried and told to "go on" at most twice. This was tried with a unit test, not yet with the real model.

**First real viva with the new flow (26 December 2026).** `quick-lru` PR 53, DeepSeek V4.1 Flash:

| | Result |
|---|---|
| Prepared | 5 questions (2 "What happens?", 1 test, 2 "Explain") and the "If they ask" answers |
| Cost | $0.012 |
| Duration | About 4 minutes, of which the AI worked 3 minutes 21 seconds |
| Sent back by the gate | 2 quotes: one was not in the file, one appeared more than once |

- It found a real detail: for an expired entry, `expiresIn` returns a negative number and does not delete the entry, and no test tries this.
- **What did not work:** When the model wrote the text of the test question, it asked "what does it return?", while the options were about the tests. Now the model only describes the change, and code adds the question.
- **What did not work:** The test question repeated the situation of the first question. A second question that rests on the same output is now refused. These corrections were tried with tests.
- **What did not work:** All questions were technical details; none asked "how did we build this?". The "How did we build it?" question became required; the result is below.
- One viva does not count as a measurement of quality.

**Two real vivas with "How did we build it?" (26 December 2026).** The same model. One is the articles part of a public blog application (`node-express-realworld-example-app`), one is the `src/agent` folder of this repository:

| | Blog application | `src/agent` |
|---|---|---|
| Prepared | 2 "How did we build it?", 2 "What happens?", 1 "Explain" | 2 "How did we build it?", 1 "What happens?", 1 test, 1 "Explain" |
| "If they ask" | 8 answers | 8 answers |
| Cost | $0.014 | $0.030 |
| Work of the AI | 1.5 minutes | 5.3 minutes |
| Sent back by the gate | 4 faults | None |

- The five answers of the blog viva were compared with the code; no mistake was found.
- It found two real problems in the blog code: if no tags are sent when an article is updated, all its tags are deleted; and somebody who tries to delete another person's comment gets "not found" (404) instead of "not allowed" (403), because the permission check is never reached.
- The `src/agent` viva found a real gap in our own test: if the rule "name both ways" were loosened, no test would notice. The test was corrected.
- **What did not work:** Paging was not asked about in the viva; it appeared only in the "If they ask" answers. "Ask first how the main job is done" was added to the instructions; that was not enough either, see below.
- The blog project's tests did not pass in the sandbox, so no test question was asked.
- The files that the AI asks for are now written to the cost record.

**Second trial with the same part of the blog (26 December 2026).** $0.017, 2.7 minutes, the gate sent back 3 faults. The five answers were compared with the code; no mistake was found.

- **What did not work:** Despite the sentence "if there is a list, ask first how the records are fetched" in the instructions, paging again appeared only in "If they ask". The viva asked "who sees what in the list" and "how is the number of likes kept".
- The rule moved from the instructions into code: code finds the lines that fetch a list by itself and does not accept the viva without that question. Both "How did we build it?" questions of this trial are refused under the new rule. The result with the real model is below.
- Free scan: no false alarms in `zod` and `quick-lru`; 3 lists found in the blog and 2 in this repository.
- **Limit:** It recognises only common database calls (Prisma, Sequelize, Django, Drizzle, Mongo, Spring, .NET, SQL). When it does not recognise one it stays silent, and the question is left to the model.

**Third trial with the list rule (26 December 2026).** The same part of the blog. $0.016, 4.7 minutes, the gate sent back 8 faults.

- The viva now starts with the question "Does a client that asks for the list of articles get all of them at once, or page by page?". Its answer and the lines it rests on are correct.
- The model wrote this question in its first submission; showing the line clearly in the instructions was enough, and the gate did not have to send it back.
- **What did not work:** Four of the five answers are correct, but one sentence in the "Explain" answer is wrong: it says that the number of likes is calculated for the person who makes the request. Only "did I like it" changes per person; the number is the same for everybody. The quote is right and its interpretation wrong; the gate cannot catch this.

**Core (26 December 2026).** Bugs found and fixed:

- Through a folder symlink, a file outside the project could be copied into the sandbox. A test caught it; fixed.
- An endless loop takes about 30 seconds, because the result is verified twice. Accepted, because the questions are prepared before the viva.

**Preliminary trial (26 December 2026).** For `pretty-bytes`, `quick-lru` and `p-limit` (MIT), two models each wrote 30 changes and answers. All were run in Docker without a network.

|                         | Claude Haiku 4.5 | Claude Sonnet 5 |
| ----------------------- | ---------------- | --------------- |
| Correct answers         | 14               | 26              |
| Wrong answers           | 12               | 4               |
| Questions that did not run | 4             | 0               |

- **What did not work:** The first version of the runner did not call code wrapped in a function and made Haiku look worse than it is. It was corrected and run again, and disputed answers were read one by one. The product's gate must recognise this case.
- **Limit:** Three small JavaScript libraries. OpenRouter's free models have not been measured yet.
