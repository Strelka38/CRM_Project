#!/usr/bin/env node
// Runs every *.test.ts / *.test.tsx under src and e2e with tsx, one process per file.
// Playwright smoke (*.spec.ts) is npm run test:smoke and is not included.
// Usage: npm test [-- <substring filter>]
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const filter = process.argv[2] ?? "";

function collect(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) collect(path, out);
    else if (/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

const files = ["src", "e2e"]
  .flatMap((dir) => collect(join(root, dir), []))
  .map((f) => relative(root, f))
  .filter((f) => f.includes(filter))
  .sort();

const failed = [];
for (const file of files) {
  const run = spawnSync("npx", ["tsx", file], { cwd: root, encoding: "utf8" });
  if (run.status === 0) {
    process.stdout.write(`ok   ${file}\n`);
  } else {
    failed.push(file);
    process.stdout.write(`FAIL ${file}\n${run.stdout}${run.stderr}\n`);
  }
}

process.stdout.write(`\n${files.length - failed.length}/${files.length} test files passed\n`);
process.exit(failed.length ? 1 : 0);
