import TelegramGate from "@/components/TelegramGate";
import type { Metadata, Viewport } from "next";
import { Manrope, Noto_Naskh_Arabic } from "next/font/google";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-manrope",
  display: "swap",
});

const naskh = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  variable: "--font-naskh",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Harf — арабский по шагам",
  description: "Harf (حرف) — изучай арабский язык с нуля. A1, короткие уроки.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1F4E46",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru">
      <body className={`${manrope.variable} ${naskh.variable}`}>
        <div className="mx-auto min-h-dvh max-w-[480px]"><TelegramGate>{children}</TelegramGate></div>
      </body>
    </html>
  );
}
