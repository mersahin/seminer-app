// Fails when two Drizzle migrations share a number, or when drizzle/meta/_journal.json
// and the SQL files disagree. Catches the collision when two branches (e.g. two Claude
// accounts working in parallel) each add "the next" migration. See CLAUDE.md §4.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "drizzle");
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const tags = JSON.parse(readFileSync(join(dir, "meta", "_journal.json"), "utf8")).entries.map((e) => e.tag);
const errors = [];

const byNum = new Map();
for (const f of sql) {
  const num = f.slice(0, 4);
  byNum.set(num, [...(byNum.get(num) ?? []), f]);
}
for (const [num, files] of byNum) if (files.length > 1) errors.push(`duplicate migration number ${num}: ${files.join(", ")}`);

const files = new Set(sql.map((f) => f.replace(/\.sql$/, "")));
for (const t of tags) if (!files.has(t)) errors.push(`journal lists ${t} but drizzle/${t}.sql is missing`);
for (const f of files) if (!tags.includes(f)) errors.push(`drizzle/${f}.sql is not in drizzle/meta/_journal.json`);

tags.forEach((t, i) => {
  if (Number(t.slice(0, 4)) !== i) errors.push(`journal entry ${i} is ${t}; numbers must run 0000, 0001, … without gaps`);
});

if (errors.length) {
  console.error("Migration check failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`Migrations OK (${sql.length} files, last ${tags.at(-1)})`);
