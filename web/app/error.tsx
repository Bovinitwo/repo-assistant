"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <h1 className="text-2xl font-bold">页面加载失败</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error.message || "发生了未预期的错误，请重试。"}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 w-fit rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
      >
        重试
      </button>
    </main>
  );
}
