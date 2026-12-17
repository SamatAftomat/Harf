import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 — нативный модуль, исключаем из бандла серверных компонентов
  serverExternalPackages: ["better-sqlite3"],
  // Явный корень проекта, чтобы Next не путался с lockfile в домашней папке
  outputFileTracingRoot: __dirname,
};

export default nextConfig;
