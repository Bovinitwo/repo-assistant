import type { ReactNode } from "react";
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
} from "@/lib/share-deck";

export type ShareCardAccent = "indigo" | "cyan" | "amber";

const ACCENTS: Record<
  ShareCardAccent,
  { solid: string; soft: string; glow: string }
> = {
  indigo: {
    solid: "bg-[#5b5ce2]",
    soft: "bg-[#e8e7ff] text-[#3435a8]",
    glow: "bg-[#7778ff]",
  },
  cyan: {
    solid: "bg-[#078b91]",
    soft: "bg-[#d9f4f1] text-[#086a6f]",
    glow: "bg-[#40c6bf]",
  },
  amber: {
    solid: "bg-[#d86d2b]",
    soft: "bg-[#ffead6] text-[#9a451d]",
    glow: "bg-[#ff9d4e]",
  },
};

export function ShareCardFrame({
  repoName,
  page,
  accent,
  eyebrow,
  children,
}: {
  repoName: string;
  page: number;
  accent: ShareCardAccent;
  eyebrow: string;
  children: ReactNode;
}) {
  const colors = ACCENTS[accent];
  return (
    <article
      data-share-card
      style={{ width: SHARE_CARD_WIDTH, height: SHARE_CARD_HEIGHT }}
      className="relative box-border overflow-hidden bg-[#f7f3e9] p-20 font-sans text-[#101828]"
    >
      <div
        className={`absolute -right-52 -top-52 h-[620px] w-[620px] rounded-full opacity-[0.13] blur-[2px] ${colors.glow}`}
      />
      <div className="absolute right-16 top-16 grid grid-cols-5 gap-3 opacity-25">
        {Array.from({ length: 15 }, (_, index) => (
          <span
            key={index}
            className={`h-2.5 w-2.5 rounded-full ${
              index % 4 === 0 ? colors.solid : "bg-[#9ca3af]"
            }`}
          />
        ))}
      </div>

      <header className="relative z-10 flex items-center gap-4">
        <span className={`h-3 w-12 rounded-full ${colors.solid}`} />
        <span className="text-[28px] font-bold uppercase tracking-[0.18em] text-[#596579]">
          {eyebrow}
        </span>
      </header>

      <main className="relative z-10 mt-16">{children}</main>

      <footer className="absolute inset-x-20 bottom-14 z-10 flex items-center justify-between border-t-2 border-[#d9d4c9] pt-7 text-[28px] font-semibold text-[#596579]">
        <span className="max-w-[700px] truncate">{repoName}</span>
        <span>
          {String(page).padStart(2, "0")}/09 · Repo Assistant
        </span>
      </footer>
    </article>
  );
}

export function ShareSectionTitle({
  kicker,
  title,
  description,
}: {
  kicker: string;
  title: string;
  description?: string;
}) {
  return (
    <div>
      <p className="text-[28px] font-bold uppercase tracking-[0.16em] text-[#5b5ce2]">
        {kicker}
      </p>
      <h1 className="mt-5 max-w-[1030px] text-[76px] font-black leading-[1.08] tracking-[-0.04em]">
        {title}
      </h1>
      {description && (
        <p className="mt-7 max-w-[1020px] text-[34px] font-medium leading-[1.55] text-[#596579]">
          {description}
        </p>
      )}
    </div>
  );
}

export function ShareNumberBadge({
  children,
  accent = "indigo",
}: {
  children: ReactNode;
  accent?: ShareCardAccent;
}) {
  return (
    <span
      className={`inline-flex h-14 min-w-14 items-center justify-center rounded-full px-4 text-[28px] font-black ${ACCENTS[accent].soft}`}
    >
      {children}
    </span>
  );
}
