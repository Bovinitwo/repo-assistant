"use client";
import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { cn } from "@/lib/utils";

/**
 * Renders a chunk of Markdown produced by an agent inside the chat panel.
 *
 * - GitHub-flavored markdown (tables, task lists, strikethrough, autolinks)
 * - Code block syntax highlighting via highlight.js (github-dark theme)
 * - Compact styling to fit in a 30vw chat panel
 * - Streaming-safe: incomplete markdown renders gracefully
 *
 * Wrapped in React.memo so ancestor re-renders (e.g. per-keystroke input
 * state change in ChatPanel) don't force expensive markdown/highlight
 * re-parsing on stable historical messages.
 */
export const MarkdownBlock = React.memo(function MarkdownBlock({
  text,
}: {
  text: string;
}) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { ignoreMissing: true }]]}
        components={{
          p: ({ node, ...props }) => (
            <p className="my-1.5 whitespace-pre-wrap break-words leading-relaxed" {...props} />
          ),
          h1: ({ node, ...props }) => (
            <h1 className="mb-1 mt-3 text-sm font-bold" {...props} />
          ),
          h2: ({ node, ...props }) => (
            <h2 className="mb-1 mt-3 text-sm font-bold" {...props} />
          ),
          h3: ({ node, ...props }) => (
            <h3 className="mb-1 mt-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground" {...props} />
          ),
          ul: ({ node, ...props }) => (
            <ul className="my-1.5 list-disc space-y-0.5 pl-4" {...props} />
          ),
          ol: ({ node, ...props }) => (
            <ol className="my-1.5 list-decimal space-y-0.5 pl-4" {...props} />
          ),
          li: ({ node, ...props }) => <li className="leading-relaxed" {...props} />,
          strong: ({ node, ...props }) => (
            <strong className="font-semibold text-foreground" {...props} />
          ),
          em: ({ node, ...props }) => <em className="italic" {...props} />,
          hr: () => <hr className="my-2 border-border" />,
          blockquote: ({ node, ...props }) => (
            <blockquote
              className="my-1.5 border-l-2 border-border pl-3 text-muted-foreground"
              {...props}
            />
          ),
          a: ({ node, ...props }) => (
            <a
              className="text-primary underline underline-offset-2 hover:opacity-80"
              target="_blank"
              rel="noreferrer"
              {...props}
            />
          ),
          table: ({ node, ...props }) => (
            <div className="my-2 max-w-full overflow-x-auto rounded-md border border-border">
              <table className="w-full border-collapse text-[11px]" {...props} />
            </div>
          ),
          thead: ({ node, ...props }) => (
            <thead className="bg-muted/60" {...props} />
          ),
          th: ({ node, ...props }) => (
            <th
              className="border-b border-border px-2 py-1 text-left font-semibold"
              {...props}
            />
          ),
          td: ({ node, ...props }) => (
            <td className="border-b border-border px-2 py-1 align-top" {...props} />
          ),
          tr: ({ node, ...props }) => (
            <tr className="hover:bg-muted/30" {...props} />
          ),
          code({ node, className, children, ...props }: any) {
            const isInline = !className;
            if (isInline) {
              return (
                <code
                  className={cn(
                    "rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground",
                    className
                  )}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            // block code: className is like "language-python" — the highlighter
            // has already wrapped children with hljs classes, so we just
            // preserve them and let hljs theme colorize.
            return (
              <code className={cn("hljs font-mono text-[11px]", className)} {...props}>
                {children}
              </code>
            );
          },
          pre: ({ node, children, ...props }) => (
            <pre
              className="my-2 overflow-x-auto rounded-md bg-slate-900 p-3 text-slate-100"
              {...props}
            >
              {children}
            </pre>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
