# Functionality 02 — Env-var diff

**Writes:** no (read-only) · **Network:** none · **Order:** runs in preflight

## Purpose
Never deploy half-configured. Compare the env keys the app **declares it needs** (in
`.env.example`) against what is **actually present** in the environment, and list the gap. A
missing key is a hard blocker that aborts the plan with a clear list.

## Inputs
- Target project directory (for `.env.example`).
- The environment map to check against (`process.env`, or a merged `--env-file`) — injected.
- Optional explicit env-file path overriding `.env.example` as the declaration source.

## Expected project structure
- A `.env.example` at the project root listing required keys (the canonical convention). Values in
  the example are placeholders and are ignored — only key **names** matter.

## How it works (deterministic)
1. Read `.env.example` (or the provided file) and parse it into a set of KEY names. Handles
   `KEY=value`, `export KEY=value`, blank lines, and `#` comments; ignores malformed lines.
2. For each declared key, check whether it is present and non-empty in the injected environment.
3. Return `{ source, declared:[…sorted], missing:[…sorted] }`. Sorting makes output stable.

## Output
`env: { source, declared, missing }` plus a top-level `envMissing` array, folded into the plan's
blockers when non-empty.

## Safety
- **Secrets never leak.** Only key *names* are ever read into the diff or printed — values are
  tested for presence/emptiness and immediately discarded. The example output and self-test both
  assert no value appears in the serialized result.

## Failure modes it prevents
- A "successful" deploy that 500s at runtime because a required env var was never set.
- Silent partial configuration (some keys set, others missing) shipping to production.
- Leaking a secret value into deploy logs or a change record.
