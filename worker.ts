import { PgBoss } from "pg-boss";
import { getRuntimeConfig } from "./src/server/config";

const boss = new PgBoss({ connectionString: getRuntimeConfig().DATABASE_URL });
boss.on("error", () =>
  console.error("The background worker reported an error."),
);

await boss.start();
console.info("Background worker ready.");

function stop() {
  void boss.stop().catch(() => {
    console.error("The background worker could not shut down cleanly.");
    process.exit(1);
  });
}

process.once("SIGINT", stop);
process.once("SIGTERM", stop);
