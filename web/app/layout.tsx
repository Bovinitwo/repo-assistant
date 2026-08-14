import type { Metadata } from "next";
import "./globals.css";
import { LocaleProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Repo Assistant",
  description:
    "Understand any local git repo — architecture map, module portraits, and an agent-driven chat.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Start with `en` on the server to keep hydration deterministic; the
  // LocaleProvider swaps `<html lang>` client-side if the user has saved
  // Chinese as their preference.
  return (
    <html lang="en">
      <body>
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
