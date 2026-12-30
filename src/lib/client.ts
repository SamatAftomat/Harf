"use client";


let account = ''
export function getLegacyId() {
  return localStorage.getItem('harf_device_id')
}
export function setAccount(key: string) {
  account = key
}
export function getDeviceId() {
  return account
}
export function telegramHeaders() {
  const app = (window as Window & { Telegram?: { WebApp?: { initData: string } } }).Telegram?.WebApp
  return { 'x-telegram-init-data': app?.initData ?? '' }
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: telegramHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return res.json();
}

export async function apiPost<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { ...telegramHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error("request failed"), { data });
  return data as T;
}
