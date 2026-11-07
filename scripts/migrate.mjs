#!/usr/bin/env node
/**
 * Deploy-time database migrator (node-postgres, `pg`).
 *
 * Runs during `npm run build` — on every Vercel deploy — applying pending files
 * in ../migrations to DATABASE_URL. Each file is applied in one transaction and
 * recorded in a `_migrations` table, so it runs once and is safe to re-run.
 *
 * The read is non-recursive, so the opt-in auth schema under migrations/auth/
 * is not applied to an app that never asked for sign-in.
 *
 * No DATABASE_URL (local / preview builds) -> skip; the PGLite fallback applies
 * the same files at startup instead (see src/lib/db.ts).
 */
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { migrationSources, pendingMigrations } from "./migration-plan.mjs";

const databaseUrl = process.env.DATABASE_URL;

// Vercel preview builds may inherit a production DATABASE_URL. Never mutate a
// shared database from a preview build unless an operator explicitly opts in.
if (
  process.env.VERCEL_ENV === "preview" &&
  process.env.SOLVEX_ALLOW_PREVIEW_MIGRATIONS !== "true"
) {
  console.log(
    "[migrate] Vercel preview deployment — skipping database migrations unless SOLVEX_ALLOW_PREVIEW_MIGRATIONS=true.",
  );
  process.exit(0);
}

if (!databaseUrl) {
  console.log(
    "[migrate] DATABASE_URL not set — skipping (the PGLite fallback migrates itself).",
  );
  process.exit(0);
}

function secureMigrationUrl(connectionString) {
  try {
    const url = new URL(connectionString);
    // Neon transaction pooling rejects the startup "options" parameter.
    // Role changes are applied transaction-locally by the application pool.
    url.searchParams.delete("options");
    const sslmode = url.searchParams.get("sslmode");
    if (sslmode && ["prefer", "require", "verify-ca"].includes(sslmode.toLowerCase())) {
      url.searchParams.set("sslmode", "verify-full");
    }
    return url.toString();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL");
  }
}

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const authEnabled = process.env.VITE_AUTH_ENABLED === "true";
const requiredAuthEnvironment = ["GROK_AUTH_CLIENT_ID", "GROK_AUTH_CLIENT_SECRET", "GROK_AUTH_ISSUER", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"];
if (authEnabled) {
  const missing = requiredAuthEnvironment.filter((key) => !process.env[key]?.trim());
  if (missing.length) {
    console.error("[migrate] VITE_AUTH_ENABLED=true but required auth configuration is missing: " + missing.join(", "));
    process.exit(1);
  }
}

async function main() {
  let entries;
  try {
    entries = await readdir(migrationsDir);
  } catch {
    console.log("[migrate] no migrations/ directory — nothing to do.");
    return;
  }
  const basePaths = entries.map((name) => join(migrationsDir, name));
  let authPaths = [];
  if (authEnabled) {
    const authDir = join(migrationsDir, "auth");
    const authEntries = await readdir(authDir);
    authPaths = authEntries.map((name) => join(authDir, name));
  }
  const sources = migrationSources(basePaths, authPaths, authEnabled);
  // An app with no schema of its own must not pay for a database connection.
  if (pendingMigrations(sources, []).length === 0) {
    console.log("[migrate] no migrations — nothing to do.");
    return;
  }

  const pool = new pg.Pool({ connectionString: secureMigrationUrl(databaseUrl), max: 1 });
  const client = await pool.connect();
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    const applied = (await client.query("SELECT name FROM _migrations")).rows.map(
      (r) => r.name,
    );

    let count = 0;
    for (const { name, path } of pendingMigrations(sources, applied)) {
      const text = await readFile(path, "utf8");
      try {
        await client.query("BEGIN");
        // pg's simple-query protocol runs a whole multi-statement file at once.
        await client.query(text);
        await client.query("INSERT INTO _migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (err) {
        console.error(`[migrate] error applying ${name}`);
        try {
          await client.query("ROLLBACK");
        } catch {
          // ROLLBACK fails when the connection died — keep the original error.
        }
        throw err;
      }
      console.log(`[migrate] applied ${name}`);
      count += 1;
    }
    console.log(count ? `[migrate] done — ${count} migration(s) applied.` : "[migrate] up to date.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[migrate] failed:", err?.message || err);
  // pg errors carry the context needed to debug a bad SQL file.
  for (const key of ["code", "detail", "hint", "position", "where"]) {
    if (err?.[key] != null) console.error(`[migrate]   ${key}: ${err[key]}`);
  }
  process.exit(1);
});
