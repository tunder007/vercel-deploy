# Functionality 01 — Preflight

**Writes:** no (read-only) · **Network:** none · **Order:** runs first

## Purpose
Confirm the deploy can even be attempted before anything is run — the gate that turns "deploy"
into a boring, predictable operation instead of an ad-hoc gamble. Three read-only checks:
is the `vercel` CLI available, is the project linked, and what framework is this.

## Inputs
- Target project directory.
- The ambient environment (`process.env`) — injected, so it is deterministic in tests.

## Expected project structure
- A directory with a `package.json` (for framework detection).
- Optionally `.vercel/project.json` (present once `vercel link` has been run).

## How it works (deterministic)
1. **vercel on PATH** — walk the `PATH` entries looking for an executable named `vercel`
   (`vercel.cmd`/`vercel.exe` on win32). It does **not** spawn the binary; existence is enough.
2. **Linked** — read `.vercel/project.json`; the project counts as linked only if it carries both
   `projectId` and `orgId`. The `projectName` is surfaced for the plan header.
3. **Framework** — parse `package.json` deps: `next` → `nextjs` (opinionated default for this
   stack), then `vite`, `create-react-app`, `nuxt`, `sveltekit`, `astro`, else `other`/`unknown`.

## Output
Part of the plan object: `preflight: { vercelOnPath, linked, projectName, framework }`.

## Safety
- 100% read-only: no spawn, no network, no auth calls. Reads only `package.json` and
  `.vercel/project.json`.

## Failure modes it prevents
- Attempting a deploy with no CLI installed (cryptic shell error).
- Deploying an unlinked directory (would interactively prompt to create/link a project mid-run).
- Applying the wrong build settings because the framework was assumed rather than detected.
