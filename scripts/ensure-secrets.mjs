// Sets Worker secrets after a deploy. Values come from the CI environment; secrets that
// must be stable but random (AUTH_SECRET, CRON_SECRET, BREVO_WEBHOOK_SECRET) are generated
// once if missing and never printed.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const envArgs = process.env.WRANGLER_ENV ? ["--env", process.env.WRANGLER_ENV] : [];
const run = (args, input) =>
  execFileSync("npx", ["wrangler", ...args, ...envArgs], { input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] });

const existing = new Set(JSON.parse(run(["secret", "list", "--format", "json"]) || "[]").map((s) => s.name));
const put = (name, value) => {
  run(["secret", "put", name], value);
  console.log(`secret ${name} set`);
};

for (const name of ["AUTH_SECRET", "CRON_SECRET", "BREVO_WEBHOOK_SECRET"]) {
  if (process.env[name]) put(name, process.env[name]);
  else if (!existing.has(name)) put(name, randomBytes(32).toString("base64url"));
}
for (const name of ["DATABASE_URL", "BREVO_API_KEY", "EMAIL_FROM", "EMAIL_FROM_NAME"]) {
  if (process.env[name]) put(name, process.env[name]);
}
// APP_URL: an explicit value wins; the deployed workers.dev URL is only a first-deploy
// fallback and must never overwrite the live custom-domain URL already stored.
const appUrl = process.env.APP_URL || (!existing.has("APP_URL") ? process.env.DEPLOYED_URL : "");
if (appUrl) put("APP_URL", appUrl.replace(/\/$/, ""));
