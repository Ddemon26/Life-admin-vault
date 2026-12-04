import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getRuntimeConfig } from "../config";

export function createPool(connectionString: string) {
  return new Pool({
    connectionString,
    connectionTimeoutMillis: 2_000,
    query_timeout: 2_000,
  });
}

let database: ReturnType<typeof connect> | undefined;

function connect() {
  const pool = createPool(getRuntimeConfig().DATABASE_URL);
  pool.on("error", () =>
    console.error("An idle PostgreSQL connection failed."),
  );
  return drizzle(pool);
}

export function getDatabase() {
  return (database ??= connect());
}

export type Database = ReturnType<typeof getDatabase>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
