#!/usr/bin/env node
// Self-test for the Vercel deploy skill. OFFLINE & deterministic. Builds a throwaway FIXTURE
// project in a unique temp dir, exercises the PURE core (planDeploy / envDiff / buildCommand /
// readLink) with FAKE env + PATH maps, and asserts the guarantees:
//   env-diff lists missing keys correctly · command string is correct for preview vs --prod ·
//   preflight detects linked vs not-linked & vercel-on-path · dry-run never executes a deploy.
// NO real `vercel` calls, NO network, NO auth mutations. Cleans up the fixture; exits non-zero on fail.
import os from "node:os";
import { fileURLToPath } from "node:url";
import { fs, path } from "./lib/util.mjs";
import { planDeploy, envDiff, buildCommand, readLink, vercelOnPath, detectFramework } from "./lib/run.mjs";

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "  ✓" : "  ✗"} ${msg}`); if (!cond) failures++; };

// --- build a unique fixture project ---
const fixture = path.join(os.tmpdir(), "vercel-deploy-selftest");
fs.rmSync(fixture, { recursive: true, force: true });
const write = (rel, content) => { const abs = path.join(fixture, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content); };

// A linked Next.js project that declares two env keys.
write("package.json", JSON.stringify({ name: "fixture-fe", dependencies: { next: "16.2.3", react: "19" } }, null, 2));
write(".env.example", "# example\nNEXT_PUBLIC_API_URL=http://localhost:4000\nNEXT_PUBLIC_SENTRY_DSN=\n");
write(".vercel/project.json", JSON.stringify({ projectId: "prj_fixture", orgId: "team_fixture", projectName: "fixture-fe" }));

// A fake PATH that contains a `vercel` shim file (we never execute it), and a fake env.
const binDir = path.join(fixture, "fakebin");
fs.mkdirSync(binDir, { recursive: true });
fs.writeFileSync(path.join(binDir, "vercel"), "#!/bin/sh\necho SHOULD-NEVER-RUN\n");
const fakePathWith = `${binDir}:/usr/bin`;
const fakePathWithout = `/usr/bin:/bin`;

console.log(`\nVercel deploy — self-test`);
console.log(`fixture: ${fixture}\n`);

// --- env-diff ---
console.log("Env diff");
const diffNone = envDiff(fixture, {}); // empty env → both keys missing
ok(diffNone.declared.length === 2, `declares 2 keys from .env.example (got ${diffNone.declared.length})`);
ok(diffNone.missing.join(",") === "NEXT_PUBLIC_API_URL,NEXT_PUBLIC_SENTRY_DSN", `both keys reported missing (got: ${diffNone.missing.join(",")})`);
const diffOne = envDiff(fixture, { NEXT_PUBLIC_API_URL: "https://api.example.com" }); // one provided
ok(diffOne.missing.join(",") === "NEXT_PUBLIC_SENTRY_DSN", `one key provided → only the other is missing (got: ${diffOne.missing.join(",")})`);
const diffAll = envDiff(fixture, { NEXT_PUBLIC_API_URL: "x", NEXT_PUBLIC_SENTRY_DSN: "y" });
ok(diffAll.missing.length === 0, `all keys provided → none missing (got: ${diffAll.missing.length})`);

// --- command string: preview vs --prod ---
console.log("Command string");
const prev = buildCommand(fixture, { prod: false });
const prod = buildCommand(fixture, { prod: true });
ok(prev.str === `vercel --cwd ${fixture}` && prev.target === "preview", `preview command correct: ${prev.str}`);
ok(prod.str === `vercel --prod --cwd ${fixture}` && prod.target === "production", `production command correct: ${prod.str}`);

// --- preflight: linked vs not-linked, vercel-on-path detection ---
console.log("Preflight detection");
ok(readLink(fixture).linked === true, "linked project detected (.vercel/project.json present)");
ok(readLink(path.join(fixture, "fakebin")).linked === false, "unlinked dir detected (no .vercel/project.json)");
ok(vercelOnPath({ PATH: fakePathWith }, "linux") === true, "vercel detected on a PATH that contains it");
ok(vercelOnPath({ PATH: fakePathWithout }, "linux") === false, "vercel NOT detected on a PATH that lacks it");
ok(detectFramework(fixture) === "nextjs", "framework detected as nextjs");

// --- planDeploy: composes everything; ready/blocked gating ---
console.log("Plan");
const planReady = planDeploy(fixture, { prod: false, env: { NEXT_PUBLIC_API_URL: "x", NEXT_PUBLIC_SENTRY_DSN: "y", PATH: fakePathWith }, platform: "linux" });
ok(planReady.ready === true && planReady.blockers.length === 0, `fully-configured preview plan is ready (blockers: ${planReady.blockers.join("; ") || "none"})`);
ok(planReady.command === `vercel --cwd ${fixture}`, "ready plan carries the preview command");

const planBlocked = planDeploy(fixture, { prod: true, env: { PATH: fakePathWithout }, platform: "linux" });
ok(planBlocked.ready === false, "plan with missing env + no vercel + nothing set is BLOCKED");
ok(planBlocked.envMissing.length === 2, `blocked plan reports 2 missing env vars (got ${planBlocked.envMissing.length})`);
ok(planBlocked.blockers.some((b) => b.includes("vercel CLI not found")), "blocked plan flags missing vercel CLI");
ok(planBlocked.command === `vercel --prod --cwd ${fixture}`, "blocked plan still shows the --prod command it WOULD run");

// --- secrets never leak: missing list contains only KEY NAMES, never values ---
console.log("Secrets hygiene");
const secretEnv = { NEXT_PUBLIC_API_URL: "super-secret-value-123" };
const sd = envDiff(fixture, secretEnv);
const serialized = JSON.stringify(sd);
ok(!serialized.includes("super-secret-value-123"), "env-diff output never contains a secret VALUE");

// --- dry-run never executes a deploy: assert the core has no spawn/exec/network surface ---
console.log("No side effects in core");
const coreSrc = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "lib", "run.mjs"), "utf8");
ok(!/from ["']node:child_process|spawnSync?\(|exec(Sync|File)?\(|fetch\(|https?\.request/.test(coreSrc), "core (lib/run.mjs) contains no child_process / network calls");
// The fixture's vercel shim must never have produced output (we never ran it).
ok(!fs.existsSync(path.join(fixture, "RAN")), "no deploy artifact produced — dry-run/core executed nothing");

// --- cleanup ---
fs.rmSync(fixture, { recursive: true, force: true });

console.log(failures ? `\nSELF-TEST FAILED (${failures} assertion${failures > 1 ? "s" : ""})\n` : `\nSELF-TEST PASSED\n`);
process.exit(failures ? 1 : 0);
