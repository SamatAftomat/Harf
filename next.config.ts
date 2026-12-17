import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @libsql/client — нативный модуль, исключаем из бандла серверных компонентов
  serverExternalPackages: ["@libsql/client"],
  // Явный корень проекта, чтобы Next не путался с lockfile в домашней папке
  outputFileTracingRoot: __dirname,
};

export default nextConfig;
