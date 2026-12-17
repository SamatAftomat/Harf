# Harf (حرف) — арабский для русскоязычных

Мини-приложение для изучения арабского с нуля: короткие уроки, интервальные
повторения и понятный прогресс. Next.js (App Router) + TypeScript + Tailwind CSS v4
+ Drizzle ORM + SQLite.

## Что внутри

- **20 коротких уроков A1**, по 3 новых слова в каждом, темы идут блоками
  (приветствие, вежливость, числа, семья, дом, еда, цвета, дни, время).
- **Карточки слов** порциями по 3: арабское написание, транскрипция русскими
  буквами и перевод.
- **5 типов упражнений**: выбор перевода, выбор написания, соедини пары,
  собери предложение (тапы, без drag-and-drop), заполни пропуск.
- **Кривая забывания**: интервалы повторений `1 → 3 → 7 → 16 → 35` уроков,
  просроченные слова возвращаются в начало следующего урока.
- **Прогресс**: стрик, XP, гемы, заморозка стрика, карта уроков.

## Быстрый старт

```bash
npm install          # установить зависимости (один раз)
npm run db:push      # создать таблицы в harf.db
npm run seed         # наполнить БД словами, предложениями и 20 уроками
npm run dev          # запустить сайт → http://localhost:3000
```

Скрипт `npm run seed` идемпотентен по прогрессу: перед пересидом он сохраняет
пройденные уроки и прогресс слов и переносит их на новые id.

## Скрипты

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер на `localhost:3000` |
| `npm run build` | прод-сборка |
| `npm run start` | запуск прод-сборки |
| `npm run db:push` | создать/обновить схему БД (drizzle-kit push) |
| `npm run seed` | наполнить БД из `content/*.json` |

## Контент

- `content/words-a1.json` — 151 слово по темам.
- `content/sentences-a1.json` — 41 предложение для упражнений «пропуск» и «собери».
- Контент не захардкожен в коде — всё через JSON + `scripts/seed.ts`.
  Чтобы заменить лексику: правь JSON → `npm run seed`.

## Структура

```
content/                 JSON-контент (слова, предложения)
scripts/seed.ts          сид БД (20 уроков, миграция прогресса)
src/db/schema.ts         схема Drizzle
src/db/index.ts          клиент SQLite (better-sqlite3)
src/lib/session.ts       стрик, сила слова, интервальные повторения
src/lib/exercises.ts     сборка урока (порядок слов, генерация вариантов)
src/lib/client.ts        device_id в localStorage + fetch-хелперы
src/components/Flashcards.tsx        карточки слов (порции по 3)
src/components/exercises/*           5 типов упражнений
src/app/page.tsx                     онбординг
src/app/learn/page.tsx               карта уроков
src/app/lesson/[id]/page.tsx         экран урока
src/app/profile/page.tsx             профиль + заморозка стрика
src/app/api/*                        API-роуты
```

## Анонимность (152-ФЗ)

Никаких имён/email/телефонов. Только `device_id = crypto.randomUUID()` в
`localStorage`. БД хранит обезличенные записи, привязанные к `device_id`.

## Деплой

Локально БД — файл `harf.db` (SQLite). **На Vercel такой вариант не работает:**
файловая система read-only, а `/tmp` живёт только до перезапуска инстанса.

Рабочие варианты:

1. **Turso (libSQL)** — минимальные правки: заменить `drizzle-orm/better-sqlite3`
   на `drizzle-orm/libsql`, в `src/db/index.ts` читать `TURSO_DATABASE_URL` и
   `TURSO_AUTH_TOKEN`. Остальной код не меняется.
2. **Neon / Postgres** — поменять `dialect` в `drizzle.config.ts`, JSON-поля
   (`blocks`, `completed_lessons`) перевести в `jsonb`.
3. **Railway / Render / Fly.io** — оставить SQLite и подключить persistent volume.

## Что вне MVP

Нет аутентификации, платежей, лидербордов, сердец/жизней. Telegram Mini App —
следующий шаг (вёрстка mobile-first).
