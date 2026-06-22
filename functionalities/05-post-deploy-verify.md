# Functionality 05 — Post-deploy verify

**Writes:** no · **Network:** yes (HTTP GET) — **only on a real `--deploy`** · **Order:** runs last

## Purpose
Make "deployed" mean "verified live." After a real deploy, curl the key routes of the returned
URL and confirm each answers `HTTP 200`; fail loudly otherwise. Closes the loop so a green run is
proof the site is actually reachable, not just that the CLI exited 0.

## Inputs
- The deployment URL captured from the `vercel` stdout (functionality 04).
- The detected framework (selects the route list).

## Expected project structure
- None beyond a reachable deployment URL. Route selection is framework-aware.

## How it works (deterministic)
1. `verifyRoutes(framework)` returns the routes to probe (default `/` — the universal smoke route;
   extend per framework as needed). This selection is a **pure** function.
2. For each route, GET `<url><route>` via `curl -s -o /dev/null -w '%{http_code}'` and compare to
   `200`.
3. Report `✓/✗ <route> → <code>` per route; overall success requires all `200`.

## Output
- A per-route status report and an overall pass/fail; the CLI exits non-zero if any route fails.

## Safety
- The network calls happen **only** after a real `--deploy`. The route list (`verifyRoutes`) lives
  in the pure core and is unit-tested; the actual HTTP requests live in the CLI and are **not**
  exercised by the offline self-test.
- No secrets are sent or printed — only the public deployment URL and status codes.

## Failure modes it prevents
- Reporting "deployed" when the site returns 500/404 (build succeeded but app is broken).
- Silent regressions on a key route after a deploy.
- A false-green CI gate that never actually hit the running site.
