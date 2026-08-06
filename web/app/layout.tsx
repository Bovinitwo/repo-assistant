import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Repo Assistant",
  description: "本地代码仓库跟进与分析工具",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
