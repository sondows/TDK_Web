import assert from "node:assert/strict";
import { readdir, readFile, writeFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const cfg = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectTimeout: 5000 };
const test = await mysql.createConnection({ ...cfg, database: "TDK_POS_TEST" });
const prod = await mysql.createConnection({ ...cfg, database: "TDK_POS" });
try {
  for (const [conn, name] of [[test, "TDK_POS_TEST"], [prod, "TDK_POS"]]) { const [[row]] = await conn.query("SELECT DATABASE() name"); assert.equal(row.name, name); }
  const [objects] = await test.query("SELECT TABLE_SCHEMA,TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA IN ('TDK_POS_TEST','TDK_POS')");
  const present = (db, name) => objects.some(x => x.TABLE_SCHEMA === db && x.TABLE_NAME.toLowerCase() === name.toLowerCase());
  const files = (await readdir("db-migrations")).filter(x => x.endsWith(".sql")).sort();
  const lines = ["# DB migration inventory (object presence only; structure and history require review)", "", "| SQL | Objects referenced by CREATE/ALTER | TEST | Production |", "| --- | --- | --- | --- |"]; let count = 0;
  for (const file of files) {
    const sql = (await readFile(`db-migrations/${file}`, "utf8")).replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const matches = [...sql.matchAll(/\b(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW)|ALTER\s+TABLE)\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:`?(?:TDK_POS_TEST|TDK_POS)`?\.)?`?([a-zA-Z0-9_]+)`?/gi)];
    const tables = [...new Set(matches.map(m => m[1]))];
    const status = db => !tables.length ? "REVIEW_REQUIRED (no static object)" : tables.every(t => present(db, t)) ? "REVIEW_REQUIRED (objects exist; definition not proven)" : tables.some(t => present(db, t)) ? "REVIEW_REQUIRED (some objects absent)" : "REVIEW_REQUIRED (objects absent)";
    lines.push(`| ${file} | ${tables.join(", ") || "—"} | ${status("TDK_POS_TEST")} | ${status("TDK_POS")} |`); count++;
  }
  await writeFile("migration-inventory-20261214.md", lines.join("\n") + "\n", "utf8");
  const priority = ["ai_knowledge_entries", "menu_localization_sources", "menu_localization_entries", "ai_knowledge_localization_sources", "ai_knowledge_localization_entries", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests"];
  const results = [];
  for (const name of priority) {
    const inTest = present("TDK_POS_TEST", name), inProd = present("TDK_POS", name); let equal = null;
    if (inTest && inProd) { const [a] = await test.query(`SHOW CREATE TABLE \`${name}\``), [b] = await prod.query(`SHOW CREATE TABLE \`${name}\``); equal = a[0]["Create Table"].replace(/ AUTO_INCREMENT=\d+/g, "") === b[0]["Create Table"].replace(/ AUTO_INCREMENT=\d+/g, ""); }
    results.push({ name, test: inTest, production: inProd, definitionsMatch: equal });
  }
  console.log(JSON.stringify({ fileCount: count, report: "migration-inventory-20261214.md", priority: results }));
} finally { await test.end(); await prod.end(); }
