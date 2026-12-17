import { NextRequest, NextResponse } from "next/server";

// Вебхук Telegram-бота: отвечает на /start и показывает кнопку с мини-аппом.
// Бот живёт на том же Vercel, отдельный сервер не нужен.
//
// Переменные окружения:
//   BOT_TOKEN           — токен из BotFather
//   APP_URL             — адрес приложения (опционально, иначе берётся из Vercel)
//   TELEGRAM_SECRET     — секрет вебхука (опционально, для защиты от чужих запросов)

const START_TEXT =
  "Привет! Это Harf — арабский с нуля, короткими уроками.\n\n" +
  "Приложение открывается кнопкой «Открыть» внизу 👇\n" +
  "Нажми — и начнём.";

const HELP_TEXT =
  "Открой приложение кнопкой «Открыть» внизу 👇 — там уроки, слова и прогресс.";

function appUrl(): string | null {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;

  return null;
}

// Обрезаем токен: часто его вставляют в env с пробелом или переносом строки,
// тогда запрос к Telegram уходит на битый URL и бот молча ничего не отправляет.
function botToken(): string | null {
  const raw = process.env.BOT_TOKEN;
  if (!raw) return null;
  const token = raw.replace(/\s+/g, "");
  return token.length > 0 ? token : null;
}

async function tg(method: string, payload: unknown) {
  const token = botToken();
  if (!token) return { ok: false, description: "BOT_TOKEN is empty" } as const;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    return data ?? { ok: res.ok };
  } catch (e) {
    return { ok: false, description: String(e) } as const;
  }
}

export async function POST(req: NextRequest) {
  if (!botToken()) {
    return NextResponse.json(
      { ok: false, error: "BOT_TOKEN is not set" },
      { status: 500 }
    );
  }

  // Проверка секрета вебхука, если он задан
  const expected = process.env.TELEGRAM_SECRET;
  if (expected && req.headers.get("x-telegram-bot-api-secret-token") !== expected) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const update = await req.json().catch(() => null);
  const message = update?.message ?? update?.edited_message;
  const chatId = message?.chat?.id;

  if (!chatId) return NextResponse.json({ ok: true });

  const text: string = message.text ?? "";
  const url = appUrl();

  const keyboard = url
    ? { inline_keyboard: [[{ text: "Открыть", web_app: { url } }]] }
    : undefined;

  let sent: unknown = null;

  if (text.startsWith("/start")) {
    sent = await tg("sendMessage", {
      chat_id: chatId,
      text: START_TEXT,
      reply_markup: keyboard,
    });
  } else if (text.startsWith("/help") || text === "") {
    sent = await tg("sendMessage", {
      chat_id: chatId,
      text: HELP_TEXT,
      reply_markup: keyboard,
    });
  }

  // Отдаём результат отправки, чтобы ошибку Telegram было видно снаружи
  return NextResponse.json({ ok: true, sent });
}

// Telegram иногда проверяет эндпоинт GET-запросом
export async function GET() {
  return NextResponse.json({ ok: true });
}
