# Deployment

The site runs on three free services. You open the accounts and create the keys; the keys go only into Render's environment variables, never into the repository.

| Service | Job | Limit of the free plan |
|---|---|---|
| **Render** | Runs the site and the agent that prepares the questions | Sleeps after 15 minutes without visitors; the first load takes up to a minute |
| **Neon** | Accounts, vivas, spending records | Enough for this |
| **Vercel Sandbox** | Runs a visitor's code in a virtual machine with the network off | 5 hours of processor time a month, 10 machines at once |

## Steps

1. **Repository:** The code must be on GitHub.
2. **Neon:** Create a project in the Frankfurt region and copy the connection address → `DATABASE_URL`. The site creates the tables itself on its first start.
3. **Vercel:** Create an empty project. In the account settings, create an access token that is **limited to this project** → `VERCEL_TOKEN`. Team id → `VERCEL_TEAM_ID`, project id → `VERCEL_PROJECT_ID`.
4. **OpenRouter:** Create a separate key for the site and set the key's own spending limit to $5 → `OPENROUTER_API_KEY`.
5. **GitHub sign-in:** Settings → Developer settings → OAuth Apps → New. Keys → `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`. Callback address:

   ```text
   https://kod-sozlusu.onrender.com/sign-in/github/callback
   ```

   The address from before, `/giris/github/donus`, works too, so the registration can be changed at any time without interrupting sign-in.

6. **Render:** New → Blueprint, choose the repository. `render.yaml` is read and the values above are asked for.
7. **Automatic deployment:** Install [Render's GitHub app](https://github.com/apps/render) and choose only this repository with "Only select repositories". Without it, Render does not notice new code and you must deploy every version by hand.
8. If Render gave a different address, correct the callback address on GitHub.

If step 3 is skipped, the site still works, but questions are prepared only by reading the code: "What happens?" and test questions are not asked.

## Releasing a new version

Push to `main`. When CI is green on GitHub, Render deploys the new version by itself (`autoDeployTrigger: checksPass` in `render.yaml`).

If it does not, choose **Manual Deploy → Deploy latest commit** on the service's page in Render. It takes about a minute. "Deploy a specific commit" turns automatic deployment off.

## Try after deploying

- Take a viva on a ready project without signing in.
- Sign in, connect a small public repository and have a viva prepared. Render's log shows what it cost.
- Sign out and sign in with another account: the first account's project must not be visible.

## Spending limits

| Variable | Default | Meaning |
|---|---|---|
| `VIVA_EXAMS_PER_DAY` | 3 | Vivas one person can have prepared in a day |
| `VIVA_EXAM_USD` | 0.05 | Highest AI cost of one viva |
| `VIVA_DAY_USD` | 0.50 | The site's AI budget for one day |
| `VIVA_TOTAL_USD` | 5 | The site's total AI budget |
| `VIVA_MACHINE_MINUTES` | 200 | Processor minutes of the virtual machines in the last 30 days. Vercel gives the whole account 300 minutes; when they run out, questions are prepared only by reading the code |

The AI reading an "Explain" answer is paid from this budget too: $0.01 is reserved for each reading, then the real amount is recorded. It does not count towards the daily vivas; at most 30 readings per person per day (`src/live/spending.ts`).

Use a point for decimals when you change a value (`0.5`). When the budget runs out, the ready projects stay open.

## Trying it on this computer

Start a Postgres with Docker, fill in the "Live site" values from `.env.example`, and set `PUBLIC_URL=http://localhost:10000` and `VIVA_SANDBOX=docker`:

```bash
npm run build && npm run start:live
```
