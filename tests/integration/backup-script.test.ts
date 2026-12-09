import { beforeEach, expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Roda o deploy/backup.sh de verdade, com pg_dump e rclone de mentira no PATH.
const slash = (p: string) => p.replaceAll("\\", "/");
const SCRIPT = slash(resolve("deploy/backup.sh"));
let dir: string;
let local: string;
let remote: string;
let status: string;
let log: string;

beforeEach(() => {
  dir = slash(mkdtempSync(join(tmpdir(), "relgov-backup-")));
  local = `${dir}/copias`;
  remote = `${dir}/onedrive`;
  status = `${local}/ultimo-envio.txt`;
  log = `${dir}/rclone.log`;
  mkdirSync(`${dir}/bin`);
  mkdirSync(remote);
  const tool = (name: string, body: string) => {
    writeFileSync(`${dir}/bin/${name}`, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(`${dir}/bin/${name}`, 0o755);
  };
  tool("pg_dump", `for i in $(seq 1 50); do echo "insert into tabela values ($i, 'linha de teste');"; done`);
  tool(
    "rclone",
    `echo "$*" >> "${log}"
case "$1" in
  copyto) [ "$FAKE_FAIL" = copyto ] && exit 1; dst="\${3##*[:/]}"; cp "$2" "${remote}/$dst" ;;
  check) [ "$FAKE_FAIL" = check ] && exit 1; exit 0 ;;
  delete) exit 0 ;;
esac`,
  );
});

function run(env: Record<string, string>) {
  const envFile = `${dir}/relgov.env`;
  writeFileSync(envFile, Object.entries({ DATABASE_URL: "postgres://relgov:abc123@127.0.0.1:5432/relgov", ...env }).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
  return spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}/bin:/usr/bin:/bin:${process.env.PATH}`, RELGOV_ENV_FILE: envFile, RELGOV_BACKUP_DIR: local, FAKE_FAIL: env.FAKE_FAIL ?? "" },
  });
}

const rcloneCalls = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);
const today = () => spawnSync("bash", ["-c", "date +%F"], { encoding: "utf8" }).stdout.trim();

test("faz a cópia, envia ao OneDrive, confere, apaga lá as de mais de 60 dias e anota a data do envio", () => {
  const r = run({ BACKUP_REMOTE: "relgov-cofre:", BACKUP_STATUS_FILE: status });
  expect(r.status, r.stderr).toBe(0);
  const name = `${today()}.sql.gz`;
  expect(readdirSync(local)).toContain(name);
  expect(readdirSync(remote)).toEqual([name]);
  const calls = rcloneCalls();
  expect(calls[0]).toMatch(new RegExp(`^copyto ${local}/${name} relgov-cofre:${name}`));
  expect(calls[1]).toMatch(/^check /);
  expect(calls[2]).toMatch(/^delete --min-age 60d .*relgov-cofre:$/);
  expect(Number.isNaN(Date.parse(readFileSync(status, "utf8").trim()))).toBe(false);
  expect(r.stdout).toContain("enviada ao OneDrive");
});

test("pasta no destino recebe a barra; envio que falha dá erro, guarda a cópia local e não anota envio", () => {
  const r = run({ BACKUP_REMOTE: "onedrive:RelGov/copias", BACKUP_STATUS_FILE: status, FAKE_FAIL: "copyto" });
  expect(r.status).not.toBe(0);
  expect(rcloneCalls()[0]).toContain(`onedrive:RelGov/copias/${today()}.sql.gz`);
  expect(readdirSync(local)).toContain(`${today()}.sql.gz`);
  expect(existsSync(status)).toBe(false);
});

test("conferência que falha também dá erro e não anota envio", () => {
  const r = run({ BACKUP_REMOTE: "relgov-cofre:", BACKUP_STATUS_FILE: status, FAKE_FAIL: "check" });
  expect(r.status).not.toBe(0);
  expect(existsSync(status)).toBe(false);
});

test("sem BACKUP_REMOTE a cópia fica só no servidor, com aviso no registro", () => {
  const r = run({});
  expect(r.status, r.stderr).toBe(0);
  expect(rcloneCalls()).toEqual([]);
  expect(r.stdout + r.stderr).toContain("AVISO");
});

test("pg_dump que falha não deixa arquivo vazio no servidor nem chama o envio", () => {
  writeFileSync(`${dir}/bin/pg_dump`, "#!/usr/bin/env bash\necho 'conexão recusada' >&2\nexit 1\n");
  const r = run({ BACKUP_REMOTE: "relgov-cofre:", BACKUP_STATUS_FILE: status });
  expect(r.status).not.toBe(0);
  expect(existsSync(local) ? readdirSync(local).filter((f) => f.endsWith(".sql.gz")) : []).toEqual([]);
  expect(rcloneCalls()).toEqual([]);
  expect(r.stderr).toContain("ERRO");
});
