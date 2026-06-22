# Vercel Deploy — skill specification (AI-optimized)

> **Source of truth for this skill.** This `.md` is written for AI agents (dense, machine-parseable).
> The human view is [`README.html`](./README.html), generated from this file. Per project
> convention: **`.md` = AI optimization, `.html` = human view.**

The Vercel Deploy skill takes a frontend from working tree → deployed URL **the same way every
time**, with guardrails: it runs a read-only preflight, diffs required env vars, prints the exact
command it would run, and — only when explicitly armed — deploys (preview by default, production on
`--prod`) and verifies the live routes. It is **dry-run by default**; nothing is executed without
`--deploy`.

- **Task:** [`../04-skill-vercel-deploy.md`](../04-skill-vercel-deploy.md)
- **Status:** built (self-test passing)
- **Targets:** Claude Code · Codex · Cursor (one source of truth, three projections)
- **Reference app:** `lumen-code/frontend` (a real Next.js 16 app already linked to Vercel).

---

## 1. The problem it solves

> Deploys were done ad-hoc (commit `a7801c2 "adaugare qr si post pe vercel + railway"`).

Ad-hoc deploys are unrepeatable and easy to get wrong: deploying an unlinked dir, shipping with a
missing env var, or accidentally pushing to production. This skill makes the deploy **boring and
reproducible** — a deterministic plan you can read before anything happens — and folds the
verification step in so "deployed" means "verified live."

---

## 2. What it does (functionalities)

A pipeline of **5 functionalities**, each documented under [`functionalities/`](./functionalities/)
on a uniform schema (Purpose · Inputs · Expected project structure · How it works · Output ·
Safety · Failure modes it prevents).

| # | Functionality | Side effects? |
|---|---|---|
| 01 | [Preflight](./functionalities/01-preflight.md) | no (read-only) |
| 02 | [Env-var diff](./functionalities/02-env-diff.md) | no (read-only) |
| 03 | [Plan & command](./functionalities/03-plan-and-command.md) | no (read-only) |
| 04 | [Deploy modes (preview/prod)](./functionalities/04-deploy-modes.md) | yes — gated by `--deploy` |
| 05 | [Post-deploy verify](./functionalities/05-post-deploy-verify.md) | network — only on real deploy |

Functionalities 01–03 are pure and always run (they build the plan); 04 executes it only behind
`--deploy`; 05 verifies the live URL only after a real deploy.

---

## 3. Expected input

| Input | Required | Default | Notes |
|---|---|---|---|
| `<project-dir>` | yes | — | The frontend to deploy. |
| `--prod` | no | off (preview) | Target production. Preview is the safe default. |
| `--deploy` | no | off (dry-run) | Arm execution. Without it, prints a plan and runs nothing. |
| `--env-file <path>` | no | `process.env` | Diff required keys against this file's keys instead of the ambient env. |

**Invocation per agent**
- **Claude Code:** `/vercel-deploy <dir> [--prod] [--deploy]` (Skill tool).
- **Codex:** read `AGENTS.md` "Deploying (Vercel)" → run `scripts/deploy.mjs <dir>`.
- **Cursor:** rule `vercel-deploy.mdc` → same script.

**Default is a dry-run.** Nothing is deployed unless `--deploy` is passed.

---

## 4. Expected structure of projects it works in

Opinionated to **Next.js** (the LUMEN stack) but degrades gracefully for any framework Vercel
supports.

| Signal it detects | Looks like | How it's used |
|---|---|---|
| **CLI present** | `vercel` on `PATH` | preflight check (existence only — never spawned to detect) |
| **Linked** | `.vercel/project.json` with `projectId`+`orgId` | confirms the target project; surfaces `projectName` |
| **Framework** | `package.json` deps (`next`, `vite`, `nuxt`, …) | reported; `next` → opinionated Next.js defaults |
| **Required env** | `.env.example` (key names) | diffed against the environment; missing keys block the deploy |

`lumen-code/frontend` is the canonical reference: a linked `lumen-frontend` Vercel project with a
`.env.example` declaring `NEXT_PUBLIC_API_URL`.

---

## 5. The contract it produces (and the guarantees it enforces)

Every run produces a deterministic **plan** (`planDeploy(projectDir, {prod})`):

```jsonc
{ "projectDir": "<project-dir>",
  "preflight": { "vercelOnPath": true, "linked": true, "projectName": "fixture-fe", "framework": "nextjs" },
  "env": { "source": ".env.example", "declared": ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SENTRY_DSN"], "missing": [] },
  "envMissing": [],
  "ready": true,
  "blockers": [],
  "command": "vercel --prod --cwd <project-dir>",
  "target": "production" }
```

Guarantees:
1. **Preview is the default**; production requires explicit `--prod`.
2. **Dry-run is the default**; nothing executes without `--deploy`.
3. **Missing env vars abort the plan** with a clear list — never deploy half-configured.
4. **The exact command is shown** before any execution (no `--yes` → no silent project creation).
5. **Post-deploy, key routes are curled** for HTTP 200; non-200 fails loudly.
6. **No secrets are printed** — only env-var *key names* ever appear.

---

## 6. Output

- **Dry-run (default):** a printed plan (preflight ✓/✗, env diff, exact command, ready/BLOCKED).
  Sample: [`example-output/dry-run.txt`](./example-output/dry-run.txt) and
  [`example-output/plan.json`](./example-output/plan.json).
- **`--deploy`:** the live `vercel` output, the captured deployment URL, and a per-route
  verification report (✓/✗ `<route>` → `<code>`).

---

## 7. Safety & determinism guarantees

- **Dry-run by default.** Side effects exist only behind `--deploy`; production needs `--prod` too.
- **Pure core.** [`scripts/lib/run.mjs`](./scripts/lib/run.mjs) (`planDeploy`, `envDiff`,
  `buildCommand`, `readLink`, `vercelOnPath`, `detectFramework`, `verifyRoutes`) has **no**
  `console`, writes, network, or child processes. All ambient inputs (env, PATH, fs) are injected,
  so it is deterministic and offline-testable. The CLI ([`deploy.mjs`](./scripts/deploy.mjs)) does
  the I/O.
- **Refuses blocked deploys.** `--deploy` re-checks `ready` and exits non-zero if any blocker
  remains (missing CLI/link/env).
- **No secrets in logs.** Only key names are read/printed; the self-test asserts no value leaks.
- **Self-test never deploys.** It exercises only the pure core with fake env/PATH maps — no real
  `vercel` call, no network, no auth mutation.

---

## 8. Acceptance criteria (from the task)

- [x] Preflight: `vercel` on PATH; project linked (`.vercel/project.json`) detected.
- [x] Env vars diffed against `.env.example`; abort with a clear list if missing.
- [x] Preview is the default; production requires explicit `--prod`.
- [x] Post-deploy: curls key routes and reports status codes; fails on non-200 (real deploy only).
- [x] No secrets printed to logs.
- [x] Dry-run by default; the self-test never runs a real deploy.

## 9. Build status & what's next

- ✅ This spec + the 5 functionality docs + human [`README.html`](./README.html).
- ✅ **Implementation:** [`scripts/`](./scripts/) — zero-dependency Node.js. Pure core
  `lib/run.mjs`, shared `lib/util.mjs`, the thin `deploy.mjs` CLI (dry-run by default ·
  `--deploy` · `--prod` · `--env-file`), and `self-test.mjs`.
- ✅ **Cross-tool shells:** `.claude/skills/vercel-deploy/SKILL.md` and
  `.cursor/rules/vercel-deploy.mdc` — both wrap `deploy.mjs`.
- ✅ **Self-test:** `node scripts/self-test.mjs` builds a throwaway fixture under
  `/tmp/vercel-deploy-selftest` and asserts env-diff correctness, preview vs `--prod` command
  strings, linked/not-linked + vercel-on-path detection, secret hygiene, and that the core has no
  side effects. **SELF-TEST PASSED.**
- ⬜ Optional: a deploy record (commit · URL · target · timestamp) written on real deploys; richer
  per-framework verify-route lists.

### How to run
```
node tasks/skill-vercel-deploy/scripts/deploy.mjs <project-dir>                 # dry-run plan (read-only)
node tasks/skill-vercel-deploy/scripts/deploy.mjs <project-dir> --deploy        # preview deploy + verify
node tasks/skill-vercel-deploy/scripts/deploy.mjs <project-dir> --prod --deploy # production deploy + verify
node tasks/skill-vercel-deploy/scripts/self-test.mjs                            # offline gate
```
Default is dry-run (read-only). Execution is gated behind `--deploy`; production behind `--prod`.

## References
- [`../04-skill-vercel-deploy.md`](../04-skill-vercel-deploy.md) — the task.
- [`../skill-workspace-optimizer/`](../skill-workspace-optimizer/) — exemplar skill (structure/style).
- `lumen-code/frontend` — the real Next.js app this skill is calibrated against (read-only reference).
- Installed `vercel` CLI 54.x; pairs with the `vercel:deploy` / `vercel:vercel-cli` guidance.
