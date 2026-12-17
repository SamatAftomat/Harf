import type { Config } from "drizzle-kit";
import { loadEnv } from "./src/lib/env";

// Локально — SQLite-файл harf.db, на хостинге — Turso (libSQL).
loadEnv();

const remoteUrl = process.env.TURSO_DATABASE_URL?.trim();

export default {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: {
    url: remoteUrl || "file:harf.db",
    authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
  },
} satisfies Config;
