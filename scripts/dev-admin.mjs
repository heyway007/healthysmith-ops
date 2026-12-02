// Creates the first admin login on a DEV Supabase project (a fresh database has
// no users, and migration 0006 only promotes the original production login).
//
//   npm run db:dev-admin -- [email] [password]
//
// Defaults: admin@healthysmith-ops.local and a random password that is printed
// once. Safe to re-run: an existing login keeps its account and is made admin
// again (its password is only changed when you pass one).
//
// Refuses to run against the production project (the one in .env.production.local).
import { existsSync, readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const projectRef = (url) => new URL(url).hostname.split(".")[0];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing from .env.local");
  process.exit(1);
}

if (existsSync(".env.production.local")) {
  const prodUrl = readFileSync(".env.production.local", "utf8").match(/^NEXT_PUBLIC_SUPABASE_URL=(\S+)/m)?.[1];
  if (prodUrl && projectRef(prodUrl) === projectRef(url)) {
    console.error(`${projectRef(url)} is the PRODUCTION project. This script is for dev only.`);
    process.exit(1);
  }
}

const email = process.argv[2] || "admin@healthysmith-ops.local";
const given = process.argv[3];
const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const password =
  given ?? Array.from({ length: 14 }, () => alphabet[randomInt(alphabet.length)]).join("") + randomInt(10) + "a";

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

let userId;
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (created.error) {
  if (!/already|registered|exists/i.test(created.error.message)) {
    console.error("Could not create the login:", created.error.message);
    process.exit(1);
  }
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (error) throw error;
  userId = data.users.find((u) => u.email === email)?.id;
  if (!userId) throw new Error(`${email} exists but was not found`);
  if (given) await admin.auth.admin.updateUserById(userId, { password });
} else {
  userId = created.data.user.id;
}

const { error } = await admin.from("user_roles").upsert(
  {
    user_id: userId,
    roles: ["admin"],
    doc_permissions: ["view", "create", "edit", "cancel", "approve"],
    is_active: true,
  },
  { onConflict: "user_id" }
);
if (error) {
  console.error("Could not grant the admin role:", error.message);
  process.exit(1);
}

console.log(`Admin ready on ${projectRef(url)}`);
console.log(`  email:    ${email}`);
console.log(created.error && !given ? "  password: (unchanged)" : `  password: ${password}`);
