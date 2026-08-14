"use client";
import { Globe } from "lucide-react";
import { useT, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

interface Props {
  variant?: "default" | "compact";
  className?: string;
}

/** Two-way language toggle: EN / 中文.
 *
 *  Compact variant renders as a single button showing the *other* locale
 *  (i.e. what you'll switch to when you click); used inside dense headers.
 *  Default variant renders two pill buttons — used prominently on the
 *  landing page so first-time visitors see the choice immediately. */
export function LanguageSwitcher({ variant = "default", className = "" }: Props) {
  const { locale, setLocale, t } = useT();

  if (variant === "compact") {
    const other: Locale = locale === "en" ? "zh" : "en";
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setLocale(other)}
        title={t("lang.label")}
        className={className}
      >
        <Globe className="h-3.5 w-3.5" />
        <span className="ml-1 text-xs">
          {other === "en" ? "EN" : "中文"}
        </span>
      </Button>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("lang.label")}
      className={`inline-flex items-center gap-1 rounded-md border border-border bg-background p-0.5 ${className}`}
    >
      <button
        type="button"
        onClick={() => setLocale("en")}
        className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
          locale === "en"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`}
        aria-pressed={locale === "en"}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLocale("zh")}
        className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
          locale === "zh"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`}
        aria-pressed={locale === "zh"}
      >
        中文
      </button>
    </div>
  );
}
