#!/usr/bin/env node
// Vercel deploy — CLI. Deterministic, guard-railed deploy of a frontend to Vercel.
// Usage: node deploy.mjs <project-dir> [--prod] [--deploy] [--env-file <path>]
//   default (no --deploy) : DRY-RUN — print the plan only; write/run/network NOTHING.
//   --prod                : target production (preview is the default).
//   --deploy              : actually run the planned `vercel` command, then verify routes.
//   --env-file <path>     : diff required keys against this file's environment instead of process env.
// Secrets are never printed: only KEY NAMES of missing vars are shown.
import { spawnSync } from "node:child_process";
import { fs, path, parseEnvKeys, readText } from "./lib/util.mjs";
import { planDeploy, verifyRoutes } from "./lib/run.mjs";

function parseArgs(argv) {
  const a = { dir: null, prod: false, deploy: false, envFile: null };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i];
    if (t === "--prod") a.prod = true;
    else if (t === "--deploy") a.deploy = true;
    else if (t === "--env-file") a.envFile = rest[++i];
    else if (!t.startsWith("--") && a.dir == null) a.dir = t;
  }
  return a;
}

// Merge process.env with an optional --env-file so the diff reflects what the deploy would see.
// Values are loaded only to test presence; they are never printed.
function buildEnv(envFile) {
  if (!envFile) return process.env;
  const text = readText(envFile);
  if (text == null) { console.error(`--env-file not found: ${envFile}`); process.exit(2); }
  const merged = { ...process.env };
  for (const k of parseEnvKeys(text)) if (merged[k] == null) merged[k] = "set-via-env-file";
  return merged;
}

function printPlan(plan, { deploy }) {
  const pf = plan.preflight;
  console.log(`\nVercel deploy — ${plan.projectName || path.basename(plan.projectDir)}  (target: ${plan.target}${deploy ? ", --deploy" : ", dry-run"})`);
  console.log(`\nPreflight`);
  console.log(`  ${pf.vercelOnPath ? "✓" : "✗"} vercel CLI on PATH`);
  console.log(`  ${pf.linked ? "✓" : "✗"} project linked${pf.projectName ? ` (${pf.projectName})` : ""}`);
  console.log(`  ${pf.framework !== "unknown" ? "✓" : "✗"} framework: ${pf.framework}`);

  console.log(`\nEnv vars (declared in ${plan.env.source}: ${plan.env.declared.length})`);
  if (plan.envMissing.length) console.log(`  ✗ MISSING (${plan.envMissing.length}): ${plan.envMissing.join(", ")}`);
  else console.log(`  ✓ all declared keys present`);

  console.log(`\nCommand that WOULD run:\n  ${plan.command}`);

  if (!plan.ready) {
    console.log(`\n⚠ BLOCKED — resolve before deploying:`);
    for (const b of plan.blockers) console.log(`    • ${b}`);
  } else {
    console.log(`\n✓ Ready to deploy.`);
  }
}

// Post-deploy verification: curl key routes, expect HTTP 200. ONLY runs after a real deploy.
function verify(baseUrl, framework) {
  if (!baseUrl) { console.log(`Verify: no deployment URL captured; skipped.`); return true; }
  let allOk = true;
  console.log(`\nPost-deploy verify (${baseUrl})`);
  for (const route of verifyRoutes(framework)) {
    const url = baseUrl.replace(/\/$/, "") + route;
    const r = spawnSync("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", url], { encoding: "utf8" });
    const code = (r.stdout || "").trim();
    const ok = code === "200";
    if (!ok) allOk = false;
    console.log(`  ${ok ? "✓" : "✗"} ${route} → ${code || "no response"}`);
  }
  return allOk;
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.dir) { console.error(`Usage: node deploy.mjs <project-dir> [--prod] [--deploy] [--env-file <path>]`); process.exit(2); }
  const projectDir = path.resolve(args.dir);
  if (!fs.existsSync(projectDir)) { console.error(`Project dir not found: ${projectDir}`); process.exit(2); }

  const env = buildEnv(args.envFile);
  const plan = planDeploy(projectDir, { prod: args.prod, env, envFile: args.envFile });
  printPlan(plan, { deploy: args.deploy });

  if (!args.deploy) {
    console.log(`\n(dry-run — nothing executed. Re-run with --deploy to actually deploy.)\n`);
    process.exit(0);
  }

  // --deploy path: refuse if any blocker is present (e.g. missing env). Never deploy half-configured.
  if (!plan.ready) {
    console.error(`\n✗ Refusing to deploy: ${plan.blockers.length} blocker(s) above.\n`);
    process.exit(1);
  }

  console.log(`\nDeploying…  ${plan.command}`);
  const r = spawnSync(plan.commandArgv[0], plan.commandArgv.slice(1), { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(`\n✗ vercel exited with code ${r.status}.`);
    if (r.stderr) console.error(r.stderr.trim());
    process.exit(r.status || 1);
  }
  // Vercel prints the deployment URL on stdout; capture the last https URL it emitted.
  const out = (r.stdout || "").trim();
  console.log(out);
  const urls = out.match(/https:\/\/[^\s]+/g) || [];
  const url = urls[urls.length - 1] || null;

  const ok = verify(url, plan.preflight.framework);
  console.log(ok ? `\n✓ Deployed & verified: ${url}\n` : `\n✗ Deployed to ${url} but a route failed verification.\n`);
  process.exit(ok ? 0 : 1);
}

main();
