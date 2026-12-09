import { defineConfig } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  // O servidor de desenvolvimento compila cada tela na primeira visita.
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  },
  webServer: {
    command: `node scripts/e2e-seed.mjs && npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: { DATABASE_URL: "pglite:./.data/e2e", SOURCES_FIXTURE: "1", APP_URL: `http://localhost:${PORT}`, CRON_SECRET: "e2e", MOB_SMTP_HOST: "127.0.0.1", MOB_SMTP_PORT: "2526" /* mesma porta de SMTP_PORT em tests/e2e/mobilizacao.spec.ts */, MOB_MAIL_FROM: "Fecomércio-RS <mobilizacao@e2e.test>" },
  },
});
