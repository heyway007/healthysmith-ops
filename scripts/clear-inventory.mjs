// Clears the TRANSACTIONAL data of คลังสินค้า & ผลิต (inventory & production)
// so the section starts empty again. Products (master data) are kept.
//
// What is cleared:
//   production orders / items / receipts, the stock ledger (in / out / count /
//   production movements, which also carries every lot), stock-document
//   cancellations, the stock register (ทะเบียนสต๊อก), the audit-log rows about
//   those tables, and the document counters MO / FG / IN / OUT / CNT / SR
//   (the next document is number 0001 again).
//
//   npm run db:clear-inventory                    DEV DB: show what would go (dry run)
//   npm run db:clear-inventory -- --yes           DEV DB: back up, then clear
//   npm run db:clear-inventory:prod               PRODUCTION: dry run
//   npm run db:clear-inventory:prod -- --yes      PRODUCTION: back up, then clear
//
// The database comes from DIRECT_URL in the env file the npm script loads
// (.env.local = dev, .env.production.local = production). The production
// project is only touched with --prod (which only the :prod script passes),
// and --prod is refused on anything else. The rows are saved to backups/
// before anything is deleted.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const args = new Set(process.argv.slice(2));
const confirmed = args.has("--yes");
const allowProd = args.has("--prod");

const TABLES = [
  "production_receipt_items",
  "production_receipts",
  "production_order_items",
  "production_orders",
  "stock_movements",
  "stock_document_cancellations",
  "stock_register_entries",
];
const DOC_TYPES = ["production_order", "production_receipt", "stock_in", "stock_out", "stock_count", "stock_register"];

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL (or DATABASE_URL) is missing from the env file.");
  process.exit(1);
}
const { hostname, port, pathname } = new URL(url);

// Which environment is this? Compare the target's Supabase project with the
// production one in .env.production.local.
const projectRef = (u) => new URL(u).hostname.split(".")[0];
const prodUrl = existsSync(".env.production.local")
  ? readFileSync(".env.production.local", "utf8").match(/^NEXT_PUBLIC_SUPABASE_URL=(\S+)/m)?.[1]
  : undefined;
if (!prodUrl || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error("Can't tell dev from production: NEXT_PUBLIC_SUPABASE_URL is missing from the env file or .env.production.local doesn't exist.");
  process.exit(1);
}
const isProd = projectRef(process.env.NEXT_PUBLIC_SUPABASE_URL) === projectRef(prodUrl);

console.log(`Target: ${isProd ? "PRODUCTION" : "DEV"} database ${hostname}:${port || 5432}${pathname}`);
if (isProd && !allowProd) {
  console.error("That is the PRODUCTION database. Use `npm run db:clear-inventory:prod` if you really mean it.");
  process.exit(1);
}
if (allowProd && !isProd) {
  console.error("--prod was given but the target is not the production database.");
  process.exit(1);
}

const db = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await db.connect();

try {
  const snapshot = {};
  for (const t of TABLES) {
    snapshot[t] = (await db.query(`select * from public.${t}`)).rows;
  }
  snapshot.document_number_sequences = (
    await db.query("select * from public.document_number_sequences where doc_type = any($1)", [DOC_TYPES])
  ).rows;
  snapshot.audit_logs = (
    await db.query("select * from public.audit_logs where table_name = any($1)", [TABLES])
  ).rows;

  console.log("\nRows that would be cleared:");
  for (const [name, rows] of Object.entries(snapshot)) {
    if (name !== "document_number_sequences") console.log(`  ${name.padEnd(30)} ${rows.length}`);
  }

  if (!confirmed) {
    console.log("\nDry run only. Add --yes to back up and clear.");
  } else {
    mkdirSync("backups", { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = `backups/inventory-${isProd ? "prod" : "dev"}-${stamp}.json`;
    writeFileSync(file, JSON.stringify({ takenAt: new Date().toISOString(), host: hostname, ...snapshot }, null, 2));
    console.log(`\nBackup written to ${file}`);

    await db.query("begin");
    // One statement so the foreign keys between these tables don't block it.
    // TRUNCATE skips the row triggers, so no audit rows are written for the
    // deletion; the audit rows about these tables are removed after it.
    await db.query(`truncate table ${TABLES.map((t) => `public.${t}`).join(", ")}`);
    await db.query(
      "update public.document_number_sequences set current_number = 0, last_reset_at = null where doc_type = any($1)",
      [DOC_TYPES]
    );
    await db.query("delete from public.audit_logs where table_name = any($1)", [TABLES]);
    await db.query("commit");
    console.log("Cleared. Products were left as they are.");
  }
} catch (err) {
  await db.query("rollback").catch(() => {});
  console.error("\nFailed, nothing was changed:", err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
