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

// Берём адрес приложения. Если он битый (заглушка из .env.example или http),
// кнопку не ставим — иначе Telegram отклонит сообщение целиком.
function appUrl(): string | null {
  const candidates = [
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : null,
  ];

  for (const raw of candidates) {
    const value = raw?.trim().replace(/\/$/, "");
    if (!value) continue;
    if (!/^https:\/\/[^\s<>]+$/.test(value)) continue;
    if (value.includes("vercel.app") && value.includes("<")) continue;
    return value;
  }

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

// Сообщение важнее кнопки: если клавиатуру Telegram отверг — шлём без неё.
async function send(chatId: number, text: string, keyboard: unknown) {
  if (keyboard) {
    const first: any = await tg("sendMessage", {
      chat_id: chatId,
      text,
      reply_markup: keyboard,
    });
    if (first?.ok) return first;

    const retry = await tg("sendMessage", { chat_id: chatId, text });
    return { keyboard_failed: first, plain: retry };
  }

  return tg("sendMessage", { chat_id: chatId, text });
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

  // На любое сообщение человек должен получить ответ — иначе кажется, что бот сломан
  const body = text.startsWith("/start") ? START_TEXT : HELP_TEXT;
  const sent = await send(chatId, body, keyboard);

  return NextResponse.json({ ok: true, appUrl: url, sent });
}

// Telegram иногда проверяет эндпоинт GET-запросом
export async function GET() {
  return NextResponse.json({ ok: true });
}
