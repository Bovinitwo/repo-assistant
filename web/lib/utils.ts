import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { currentLocale } from "@/lib/i18n";
import { parseApiDate } from "@/lib/api-time";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const TIME_LABELS = {
  en: {
    never: "never",
    just_now: "just now",
    min: (n: number) => `${n} min ago`,
    hour: (n: number) => `${n} h ago`,
    day: (n: number) => `${n} d ago`,
  },
  zh: {
    never: "从未",
    just_now: "刚刚",
    min: (n: number) => `${n} 分钟前`,
    hour: (n: number) => `${n} 小时前`,
    day: (n: number) => `${n} 天前`,
  },
} as const;

export function formatTime(iso: string | null | undefined): string {
  const l = currentLocale() === "zh" ? "zh" : "en";
  const T = TIME_LABELS[l];
  if (!iso) return T.never;
  const d = parseApiDate(iso);
  const diff = Date.now() - d.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return T.just_now;
  if (min < 60) return T.min(min);
  const h = Math.floor(min / 60);
  if (h < 24) return T.hour(h);
  const day = Math.floor(h / 24);
  if (day < 30) return T.day(day);
  return d.toLocaleDateString(l === "zh" ? "zh-CN" : "en-US");
}
