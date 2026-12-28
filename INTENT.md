# Code Viva: Intent

> **Status:** Approved, 26 December 2026. Written in Turkish; translated into English on 28 December 2026.

## Why

These days I mostly have an AI write my code. When the tests pass, I sometimes ship it without fully understanding it. Then somebody asks "why is this like this?" and I cannot explain.

Asking the AI does not solve this: the AI knowing the answer does not mean that I know it. And the AI can be wrong about its own answer too.

## What

Code Viva gives me a short oral exam before I ship a change an AI wrote. **An AI asks the questions; really running the code decides the correct answer.**

Example: "If this `<` becomes `<=`, do the tests fail?" I guess, the tool tries the change in a closed sandbox and shows the real result.

## Who it is for

- **Me first:** every day, while writing code with an AI.
- **Then** every developer who has an AI write code.

## What it should do

1. **It should step in during development.** It should suggest a short viva before code is shipped. It should be possible to skip it, and it should not block the work.
2. **I should be able to connect my own environment.** A small connector on my computer runs the code there; the live site shows the exam and the analysis.
3. **I should be able to give a GitHub link.** I should be able to start a viva from a repository, PR or commit link. I should choose what is asked about: a commit, a PR, a part of the project, or a change I have not pushed.
4. **It should be possible to try it with ready projects.** Somebody who comes to the site for the first time should be able to take a sample viva without installing anything or entering a key.
5. **It should not depend on a language.** It should work on every project whose tests run with one command. The README should say clearly which languages it was really tried in.
6. **It should make me able to explain when asked.** When somebody asks "how is the Excel file uploaded, does it go in parts, what is our download limit?", I should be able to answer. I should explain first, then see the answer with its place in the code. The answers should stay somewhere I can open later.
7. **It should ask only proven questions.** A question that does not run, gives a different result each time, or makes no difference should never be shown to me.
8. **It should analyse the viva.** With charts: progress over time, strong and weak topics, the files I get wrong most, the questions I was certain about but got wrong.
9. **It should remember my weak topics** and ask them again later.
10. **It should also show the gaps in my tests.** If no test catches a change, it should say so.

## Out of scope

- Fixing the code or writing it for me
- Ranking employees, grading them, or producing reports for managers
- Claiming that it "makes better developers": we have no measurement long enough to prove that
- Finding test gaps in projects without tests (the other questions work there too)

## Security and privacy

- Code under examination runs only in an environment with the network off and with limited time and memory.
- To write questions, the changed part of the code is sent to an AI model. The tool says this clearly at first use and asks for approval. Company code must not be examined without permission.
- The API key stays only in the user's own environment. The repository contains no keys and no company or customer data.

## How we measure success

| Criterion                                                                                | Target                                                    |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Answer key:** comparing answers given only by the AI with those found by running       | The AI's error rate is measured on at least 100 questions and published |
| **Invalid questions:** among those shown to the user                                     | 0                                                         |
| **Languages:** working from start to finish on real open source projects                 | At least 3 languages                                      |
| **Installation:** on somebody else's computer                                            | One command                                               |
| **Security:** attempts to escape the sandbox and to steer the questions                  | All are blocked, the result is published                  |
| **My own use:** my first and last viva score on this project's code                      | Published; it says clearly that this is one person        |

**As of 27 December 2026:** The answer key was measured on 90 valid changes and the AI was wrong on 4; that is 10 short of the target of 100. It worked with real projects in three languages (JavaScript, Python, Go). The security trial, an installation on somebody else's computer and my own score are still missing. Details: [PROGRESS.md](PROGRESS.md#8-measurements).

## First evidence

In a small preliminary trial, two models each wrote 30 questions and answers about three open source JavaScript libraries. When the answers were really run, 4 answers of the strong model and 12 of the small model turned out wrong. 4 questions of the small model did not run at all. The sample is small; the main measurement will be done with the product.
