// Makes a DEV Supabase project grant exactly what production grants.
//
// Why: Supabase projects created recently no longer give anon / authenticated /
// service_role access to the tables and functions that migrations create in
// `public` (older projects, like production, still do). Our migrations don't
// contain GRANTs, so on a new project every page fails with "permission denied".
//
//   npm run db:dev-grants
//
// Reads the table / column / function privileges of production (read-only,
// .env.production.local) and applies them to the dev project (.env.local), and
// sets the default privileges so later migrations come out the same way.
// Re-run it after `npm run db:push` adds tables or functions.
// Refuses to write to the production project.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const ROLES = ["anon", "authenticated", "service_role"];
const projectRef = (u) => new URL(u).hostname.split(".")[0];
const q = (id) => `"${id.replace(/"/g, '""')}"`;
const ssl = { rejectUnauthorized: false };

if (!existsSync(".env.production.local")) {
  console.error(".env.production.local is needed to read production's privileges.");
  process.exit(1);
}
const prodEnv = readFileSync(".env.production.local", "utf8");
const prodDb = prodEnv.match(/^DIRECT_URL="?([^"\r\n]+)"?/m)?.[1];
const prodApi = prodEnv.match(/^NEXT_PUBLIC_SUPABASE_URL=(\S+)/m)?.[1];
const devDb = process.env.DIRECT_URL;
if (!prodDb || !prodApi || !devDb || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error("DIRECT_URL / NEXT_PUBLIC_SUPABASE_URL missing from .env.local or .env.production.local");
  process.exit(1);
}
if (projectRef(process.env.NEXT_PUBLIC_SUPABASE_URL) === projectRef(prodApi)) {
  console.error("The target is the PRODUCTION project. This script only writes to dev.");
  process.exit(1);
}

// --- read production ---------------------------------------------------------
const prod = new Client({ connectionString: prodDb, ssl });
await prod.connect();
await prod.query("set default_transaction_read_only = on");
const roleName = "coalesce(r.rolname, 'PUBLIC')";
const rels = (
  await prod.query(`
    select c.relname, c.relkind, ${roleName} as role, x.privilege_type
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    cross join lateral aclexplode(c.relacl) x
    left join pg_roles r on r.oid = x.grantee
    where c.relkind in ('r','p','v','m','S','f') and pg_get_userbyid(c.relowner) = 'postgres'`)
).rows;
const cols = (
  await prod.query(`
    select c.relname, a.attname, ${roleName} as role, x.privilege_type
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    cross join lateral aclexplode(a.attacl) x
    left join pg_roles r on r.oid = x.grantee
    where a.attnum > 0 and not a.attisdropped and pg_get_userbyid(c.relowner) = 'postgres'`)
).rows;
const funcs = (
  await prod.query(`
    select p.oid::regprocedure::text as sig, ${roleName} as role, x.privilege_type
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    cross join lateral aclexplode(p.proacl) x
    left join pg_roles r on r.oid = x.grantee
    where pg_get_userbyid(p.proowner) = 'postgres' and p.prokind in ('f','p')`)
).rows;
await prod.end();

const keep = (r) => ROLES.includes(r.role) || r.role === "PUBLIC";
const group = (rows, key) => {
  const m = new Map();
  for (const r of rows.filter(keep)) {
    const k = key(r);
    if (!m.has(k)) m.set(k, new Map());
    const byRole = m.get(k);
    if (!byRole.has(r.role)) byRole.set(r.role, new Set());
    byRole.get(r.role).add(r.privilege_type);
  }
  return m;
};
const relGrants = group(rels, (r) => r.relname);
const colGrants = group(cols, (r) => `${r.relname}\u0000${r.attname}`);
const funcGrants = group(funcs, (r) => r.sig);

// --- apply to dev --------------------------------------------------------------
const dev = new Client({ connectionString: devDb, ssl });
await dev.connect();
const counts = { relations: 0, columns: 0, functions: 0 };
try {
  await dev.query("begin");

  // Future objects get what production's get.
  for (const [kind, what] of [["tables", "all"], ["sequences", "all"], ["functions", "all"]]) {
    await dev.query(
      `alter default privileges for role postgres in schema public grant ${what} on ${kind} to ${ROLES.join(", ")}`
    );
  }

  const devRels = (
    await dev.query(`
      select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      where c.relkind in ('r','p','v','m','S','f') and pg_get_userbyid(c.relowner) = 'postgres'`)
  ).rows;
  for (const { relname, relkind } of devRels) {
    const target = `${relkind === "S" ? "sequence" : "table"} public.${q(relname)}`;
    await dev.query(`revoke all on ${target} from ${ROLES.join(", ")}`);
    for (const [role, privs] of relGrants.get(relname) ?? []) {
      await dev.query(`grant ${[...privs].join(", ")} on ${target} to ${role === "PUBLIC" ? "public" : role}`);
    }
    counts.relations++;
  }

  for (const [key, byRole] of colGrants) {
    const [rel, col] = key.split("\u0000");
    for (const [role, privs] of byRole) {
      const list = [...privs].map((p) => `${p} (${q(col)})`).join(", ");
      await dev.query(`grant ${list} on table public.${q(rel)} to ${role === "PUBLIC" ? "public" : role}`);
      counts.columns++;
    }
  }

  const devFuncs = (
    await dev.query(`
      select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
      where pg_get_userbyid(p.proowner) = 'postgres' and p.prokind in ('f','p')`)
  ).rows;
  for (const { sig } of devFuncs) {
    await dev.query(`revoke all on function ${sig} from public, ${ROLES.join(", ")}`);
    const byRole = funcGrants.get(sig);
    if (!byRole) {
      // No explicit ACL in production = the built-in default: everyone may execute.
      await dev.query(`grant execute on function ${sig} to public`);
    } else {
      for (const role of byRole.keys()) {
        await dev.query(`grant execute on function ${sig} to ${role === "PUBLIC" ? "public" : role}`);
      }
    }
    counts.functions++;
  }

  await dev.query("commit");
  console.log(
    `Dev privileges now match production: ${counts.relations} tables/views/sequences, ` +
      `${counts.columns} column grants, ${counts.functions} functions.`
  );
} catch (err) {
  await dev.query("rollback").catch(() => {});
  console.error("Failed, nothing was changed:", err.message);
  process.exitCode = 1;
} finally {
  await dev.end();
}
