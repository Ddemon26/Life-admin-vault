import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { getRuntimeConfig } from "../config";

const pool = new Pool({
  connectionString: getRuntimeConfig().DATABASE_URL,
  connectionTimeoutMillis: 5_000,
});

try {
  // Hold the lock on the same connection until Drizzle finishes its transaction.
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [487564251]);
    await migrate(drizzle(client), {
      migrationsFolder: fileURLToPath(
        new URL("./migrations/", import.meta.url),
      ),
    });
  } finally {
    client.release(true);
  }
} finally {
  await pool.end();
}
