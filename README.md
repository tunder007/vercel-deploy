# @softeneers/vercel-deploy

> Deterministic, guard-railed Vercel deploys — preview by default, production only on --prod, dry-run by default, with preflight + post-deploy verification.

Zero runtime dependencies. Node ≥ 18. Part of the [Softeneers tools](https://github.com/tunder007/softeneers-tools) suite.

## Install

```bash
# one-off, no install
npx @softeneers/vercel-deploy

# or install globally
npm i -g @softeneers/vercel-deploy

# or as a dev dependency
npm i -D @softeneers/vercel-deploy
```

## Usage

```bash
vercel-deploy [path]   # plan; --prod for production, --write to execute
```

## What it does

See [`functionalities/`](./functionalities/) for the full per-feature documentation, and
[`example-output/`](./example-output/) for sample reports.

## Part of a suite

Install every Softeneers tool at once with the wrapper:

```bash
npm i -g softeneers-tools
softeneers-tools run vercel-deploy -- [args]
```

## License

MIT © 2026 Softeneers
