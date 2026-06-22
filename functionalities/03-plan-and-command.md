# Functionality 03 — Plan & command

**Writes:** no (read-only) · **Network:** none · **Order:** composes 01–02

## Purpose
Produce the single, deterministic **plan** object that says exactly what would happen: the
preflight results, the env gap, whether the deploy is `ready` or `BLOCKED` (with reasons), and the
**exact `vercel` command string that would run**. This is what the default dry-run prints.

## Inputs
- Target project directory; `{ prod }` (target selector); the injected environment; optional env-file.

## Expected project structure
- Same as preflight/env-diff (a `package.json`, optionally `.vercel/project.json` and `.env.example`).

## How it works (deterministic)
1. Run preflight (01) and env-diff (02).
2. Build the command: `vercel` + `--prod` (only when `prod`) + `--cwd <project-dir>`. No `--yes`,
   so the deploy can never silently auto-create or re-link a project.
3. Compute `blockers`: missing CLI, unlinked project, undetectable framework, or any missing env
   var. `ready = blockers.length === 0`.
4. Return `{ projectDir, preflight, env, envMissing, ready, blockers, command, commandArgv, target }`.

## Output
The plan object (`planDeploy(...)`). The CLI renders it as text; `example-output/plan.json` is a
sample. The string is identical for a given input → reproducible.

## Safety
- Pure function: no writes, no spawn, no network. The command is *described*, not executed, here.

## Failure modes it prevents
- Surprise about what a deploy will do — the exact command and target are shown before any action.
- Accidental project creation/relink (no `--yes`).
- Deploying while blocked — `ready=false` stops the `--deploy` path downstream.
