"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="zh-CN">
      <body>
        <main style={{ padding: 32, fontFamily: "sans-serif" }}>
          <h1>Repo Assistant 加载失败</h1>
          <button type="button" onClick={reset}>
            重试
          </button>
        </main>
      </body>
    </html>
  );
}
