import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";
import path from "path";
import { loadEnv } from "@/lib/env";

// Загружаем .env до чтения переменных — нужно для скриптов (seed, drizzle-kit)
loadEnv();

// Единый клиент БД.
// - прод (Vercel) — удалённая libSQL/Turso из TURSO_DATABASE_URL
// - локально — файл harf.db рядом с проектом
const remoteUrl = process.env.TURSO_DATABASE_URL?.trim();
const authToken = process.env.TURSO_AUTH_TOKEN?.trim();

const localPath = path.join(process.cwd(), "harf.db").replace(/\\/g, "/");
const url = remoteUrl ? remoteUrl : `file:${localPath}`;

// В dev-режиме HMR пересоздаёт модули — держим один клиент в globalThis
const globalForDb = globalThis as unknown as {
  libsql?: Client;
};

const client = globalForDb.libsql ?? createClient({ url, authToken });

if (process.env.NODE_ENV !== "production") {
  globalForDb.libsql = client;
}

export const db = drizzle(client, { schema });
export { schema };
