# Functionality 04 — Deploy modes (preview / production)

**Writes:** yes — side effects, **gated by `--deploy`** · **Network:** only on `--deploy` · **Order:** after the plan

## Purpose
Execute the planned deploy — but **only when explicitly asked**, and with preview as the safe
default. Production requires `--prod`; any actual execution requires `--deploy`. This is the one
functionality with side effects, and it is dry-run by default.

## Inputs
- The plan from functionality 03; flags `--prod` (target) and `--deploy` (arm execution).

## Expected project structure
- A linked, env-complete project (otherwise the plan is `BLOCKED` and execution is refused).

## How it works (deterministic)
1. **Default (no `--deploy`):** print the plan and exit. Nothing is spawned, written, or sent.
2. **`--deploy`:** first re-check `plan.ready`. If any blocker exists (e.g. a missing env var),
   **refuse** and exit non-zero — never deploy half-configured.
3. If ready, run `commandArgv` via `child_process.spawnSync` — `vercel` (preview) or
   `vercel --prod` (production). The exact command was already shown in the plan.
4. Capture stdout, extract the last `https://…` URL as the deployment URL, and hand it to
   post-deploy verify (functionality 05).

## Output
- Dry-run: the printed plan.
- `--deploy`: the live deploy output + captured URL, then the verification report.

## Safety
- **Dry-run by default.** Side effects exist only behind `--deploy`.
- **Preview by default.** Production needs an explicit `--prod`.
- Blocked plans are refused before any command runs.
- The execution path is **never** taken by the self-test (which only exercises the pure core), so
  no test or build ever runs a real `vercel deploy`.

## Failure modes it prevents
- Accidental production deploys (double gate: `--prod` *and* `--deploy`).
- Deploying despite known blockers.
- A test suite or CI accidentally shipping a real deployment.
