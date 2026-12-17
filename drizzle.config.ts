import type { Config } from "drizzle-kit";

// Локально — SQLite. При переезде на Neon/Postgres меняются dialect + dbCredentials.
export default {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: "./harf.db",
  },
} satisfies Config;
