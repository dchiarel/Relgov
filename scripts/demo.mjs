// Base de demonstração, separada da base real.
//   node scripts/demo.mjs seed   → apaga e monta de novo .data/demo (precisa de internet)
//   node scripts/demo.mjs mobilizacao → só os dados da mobilização, sem apagar a base (não duplica)
//   node scripts/demo.mjs        → abre o aplicativo nela, em http://localhost:3001
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const env = { ...process.env, DATABASE_URL: "pglite:./.data/demo", DEMO_MODE: "1" };
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", env, shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (process.argv[2] === "seed") {
  rmSync(".data/demo", { recursive: true, force: true });
  run("node", ["scripts/migrate.mjs"]);
  run("npx", ["tsx", "--tsconfig", "tsconfig.json", "scripts/demo-seed.mts"]);
} else if (process.argv[2] === "mobilizacao") {
  run("node", ["scripts/migrate.mjs"]);
  run("npx", ["tsx", "--tsconfig", "tsconfig.json", "scripts/demo-mobilizacao.mts"]);
} else {
  // Node direto, sem shell: ao fechar o servidor não sobra processo órfão segurando a porta.
  const r = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3001"], { stdio: "inherit", env });
  process.exit(r.status ?? 0);
}
