/**
 * One command for the whole evaluation: unit tests, offline benchmarks, stress test (if the
 * server is running), and plots. Usage: npm run bench:all
 */
import { spawnSync } from "node:child_process";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";

function run(label: string, cmd: string) {
  console.log(`\n=== ${label}: ${cmd}`);
  const r = spawnSync(cmd, { stdio: "inherit", shell: true });
  if (r.status !== 0) {
    console.error(`${label} failed with exit code ${r.status}`);
    process.exit(r.status ?? 1);
  }
}

async function serverUp() {
  try {
    return (await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

async function main() {
  run("Unit and integration tests", "npm test");
  run("RQ1/RQ2 accuracy (30 seeds)", "npm run bench:accuracy");
  run("Ablation (30 seeds)", "npm run bench:ablation");
  run("Fault injection sweep", "npm run bench:faults");
  run("Scalability (10 runs per size)", "npm run bench:scaling");
  if (await serverUp()) run("Stress ramp (3 repetitions)", "npm run bench:stress");
  else console.warn(`\nServer at ${BASE} is not running: stress test skipped. Start it with "npm run start" and run "npm run bench:stress".`);
  run("Plots", "npm run plots");
  console.log("\nAll results are in results/, figures in paper/figures/.");
}

main();
