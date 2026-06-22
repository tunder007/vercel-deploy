// Core: preflight → env-diff → plan/command. PURE — no console, no writes, no network, no child
// processes. All ambient inputs (env, PATH probe, fs) are injected via `env` so the same function
// is exercised identically by the CLI and the offline self-test. The CLI does the side effects.
import { fs, path, posix, readText, readJSON, parseEnvKeys } from "./util.mjs";

// Detect whether the `vercel` binary is on PATH, deterministically and WITHOUT spawning it.
// Walks PATH dirs looking for an executable named `vercel` (or `vercel.cmd` on win32).
export function vercelOnPath(env = process.env, platform = process.platform) {
  const PATH = env.PATH || env.Path || "";
  if (!PATH) return false;
  const sep = platform === "win32" ? ";" : ":";
  const names = platform === "win32" ? ["vercel.cmd", "vercel.exe", "vercel"] : ["vercel"];
  for (const dir of PATH.split(sep)) {
    if (!dir) continue;
    for (const n of names) {
      try { if (fs.existsSync(path.join(dir, n))) return true; } catch { /* ignore */ }
    }
  }
  return false;
}

// Read `.vercel/project.json` → linked iff it exists and carries projectId + orgId.
export function readLink(projectDir) {
  const j = readJSON(path.join(projectDir, ".vercel", "project.json"));
  if (j && j.projectId && j.orgId) {
    return { linked: true, projectId: j.projectId, projectName: j.projectName || null };
  }
  return { linked: false, projectId: null, projectName: null };
}

// Framework detection from package.json deps. Next.js is the opinionated default for this stack.
export function detectFramework(projectDir) {
  const pkg = readJSON(path.join(projectDir, "package.json"));
  if (!pkg) return "unknown";
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  if (deps.next) return "nextjs";
  if (deps.vite) return "vite";
  if (deps["react-scripts"]) return "create-react-app";
  if (deps.nuxt) return "nuxt";
  if (deps["@sveltejs/kit"]) return "sveltekit";
  if (deps.astro) return "astro";
  return "other";
}

// Env-var diff: keys declared in `.env.example` (or an explicit env-file) that are NOT present in
// the provided environment map. Returns a SORTED list of missing KEY NAMES only — never values.
// `env` is the injected environment (defaults to process.env in the CLI; a fake map in tests).
export function envDiff(projectDir, env = process.env, envFile = null) {
  const examplePath = envFile || path.join(projectDir, ".env.example");
  const text = readText(examplePath);
  const required = parseEnvKeys(text);
  const missing = [...required].filter((k) => env[k] == null || env[k] === "").sort();
  return {
    source: posix(path.relative(projectDir, examplePath)) || ".env.example",
    declared: [...required].sort(),
    missing
  };
}

// Build the exact `vercel` command that WOULD run (preview vs production). No `--yes` so we never
// silently re-link/create projects; `--cwd` pins the target dir.
export function buildCommand(projectDir, { prod = false } = {}) {
  const args = ["vercel"];
  if (prod) args.push("--prod");
  args.push("--cwd", projectDir);
  return { argv: args, str: args.join(" "), target: prod ? "production" : "preview" };
}

// Top-level planner. Pure: returns the plan object the CLI prints and the self-test asserts on.
//   { projectDir, preflight:{vercelOnPath,linked,projectName,framework}, env:{...}, envMissing:[],
//     ready, blockers:[], command, target }
export function planDeploy(projectDir, opts = {}) {
  const { prod = false, env = process.env, platform = process.platform, envFile = null } = opts;
  const onPath = vercelOnPath(env, platform);
  const link = readLink(projectDir);
  const framework = detectFramework(projectDir);
  const diff = envDiff(projectDir, env, envFile);
  const cmd = buildCommand(projectDir, { prod });

  // Blockers gate an actual deploy. Missing env is a hard blocker — never deploy half-configured.
  const blockers = [];
  if (!onPath) blockers.push("vercel CLI not found on PATH");
  if (!link.linked) blockers.push("project not linked (.vercel/project.json missing or incomplete)");
  if (framework === "unknown") blockers.push("no package.json found — cannot detect framework");
  if (diff.missing.length) blockers.push(`missing ${diff.missing.length} env var(s): ${diff.missing.join(", ")}`);

  return {
    projectDir,
    preflight: { vercelOnPath: onPath, linked: link.linked, projectName: link.projectName, framework },
    env: diff,
    envMissing: diff.missing,
    ready: blockers.length === 0,
    blockers,
    command: cmd.str,
    commandArgv: cmd.argv,
    target: cmd.target
  };
}

// Routes to curl for post-deploy verification (200 expected). Frameworks share `/` as the smoke
// route; callers can extend. Pure helper — the CLI is what actually performs the HTTP requests.
export function verifyRoutes(framework = "nextjs") {
  return ["/"];
}
