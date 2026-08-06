"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError, CommitInfo, RepoSummary, displayError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SyncPanel } from "@/components/sync-panel";
import { ArchitecturePanel } from "@/components/architecture-panel";
import { ChatPanel } from "@/components/chat-panel";
import { BranchSelector } from "@/components/branch-selector";
import { formatTime } from "@/lib/utils";
import { ArrowLeft, Trash2 } from "lucide-react";

export default function RepoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [repo, setRepo] = useState<RepoSummary | null>(null);
  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [syncHistory, setSyncHistory] = useState<any[]>([]);
  const [tab, setTab] = useState("overview");
  const [error, setError] = useState<string | null>(null);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<{ text: string; seq: number } | null>(null);
  const [externalChatSession, setExternalChatSession] = useState<
    { sessionId: string; label: string; seq: number } | null
  >(null);
  const [favoritesRefreshKey, setFavoritesRefreshKey] = useState(0);
  const [chatWidth, setChatWidth] = useState<number>(() => {
    if (typeof window === "undefined") return 480;
    const saved = parseInt(localStorage.getItem("chat-panel-width") || "", 10);
    return Number.isFinite(saved) && saved >= 280 ? saved : 480;
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("chat-panel-width", String(chatWidth));
    }
  }, [chatWidth]);

  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = chatWidth;
    const maxWidth = () => Math.floor(window.innerWidth * 0.7);
    const minWidth = 280;
    const onMove = (ev: MouseEvent) => {
      // dragging left (delta < 0) → chat panel gets wider
      const delta = startX - ev.clientX;
      const w = Math.max(minWidth, Math.min(maxWidth(), startWidth + delta));
      setChatWidth(w);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  function askChat(question: string) {
    setChatCollapsed(false);
    setChatPrefill({ text: question, seq: (chatPrefill?.seq || 0) + 1 });
  }

  function streamInChat(sessionId: string, label: string) {
    setChatCollapsed(false);
    setExternalChatSession({
      sessionId,
      label,
      seq: (externalChatSession?.seq || 0) + 1,
    });
  }

  async function refresh() {
    try {
      const [r, c, h] = await Promise.all([
        api.getRepo(id),
        api.repoCommits(id, 15),
        api.syncHistory(id),
      ]);
      setRepo(r);
      setCommits(c.commits);
      setSyncHistory(h.items);
    } catch (e) {
      setError(displayError(e));
    }
  }

  useEffect(() => {
    refresh();
  }, [id]);

  async function del() {
    if (!confirm(`确定移除仓库 "${repo?.name}"？（不会删除本地文件）`)) return;
    await api.deleteRepo(id);
    router.push("/");
  }

  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      </main>
    );
  }
  if (!repo) return <main className="p-6 text-sm text-muted-foreground">加载中...</main>;

  const langs = countLangs(commits.length ? syncHistory.flatMap((h: any) => h.changed_files || []) : []);

  return (
    <div
      className={`flex gap-6 py-8 ${
        chatCollapsed ? "px-[5vw]" : "pl-[5vw] pr-[5vw]"
      }`}
    >
      <main className="min-w-0 flex-1">
        <div className="mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3 w-3" /> 返回列表
          </Link>
        </div>

      <header className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{repo.name}</h1>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
            {repo.path}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <BranchSelector
              repoId={id}
              currentBranch={repo.current_branch || repo.default_branch}
              isClean={repo.is_clean}
              onSwitched={refresh}
            />
            {repo.head_sha && (
              <span className="font-mono text-xs text-muted-foreground">
                HEAD {repo.head_sha.slice(0, 8)}
              </span>
            )}
            {repo.is_clean === true && <Badge variant="success">clean</Badge>}
            {repo.is_clean === false && <Badge variant="warning">dirty</Badge>}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={del}>
          <Trash2 className="h-3.5 w-3.5" /> 移除
        </Button>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">概览</TabsTrigger>
          <TabsTrigger value="architecture">架构</TabsTrigger>
          <TabsTrigger value="sync">同步</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">上次同步</p>
                <p className="mt-1 text-lg font-semibold">
                  {formatTime(repo.last_synced_at)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">同步次数</p>
                <p className="mt-1 text-lg font-semibold">{syncHistory.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">最近 commit</p>
                <p className="mt-1 text-lg font-semibold">{commits.length}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-5">
              <h3 className="mb-3 text-sm font-semibold">最近 commits</h3>
              <ul className="space-y-1.5">
                {commits.map((c) => (
                  <li key={c.sha} className="flex gap-3 text-xs">
                    <span className="font-mono text-muted-foreground">
                      {c.short_sha}
                    </span>
                    <span className="w-24 truncate text-muted-foreground">
                      {c.author}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {c.message.split("\n")[0]}
                    </span>
                    <span className="text-muted-foreground">
                      {formatTime(c.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="architecture">
          <ArchitecturePanel
            repo={repo}
            onAskChat={askChat}
            onStreamSession={streamInChat}
            favoritesRefreshKey={favoritesRefreshKey}
          />
        </TabsContent>

        <TabsContent value="sync">
          <SyncPanel repo={repo} onSynced={refresh} />
          <Card>
            <CardContent className="p-5">
              <h3 className="mb-3 text-sm font-semibold">同步时间线</h3>
              {syncHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground">尚无同步记录</p>
              ) : (
                <ul className="space-y-2">
                  {syncHistory.map((h) => (
                    <li key={h.id} className="rounded-md border border-border p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={h.source === "agent_session" ? "warning" : "outline"}
                          >
                            {h.source === "agent_session" ? "agent" : "manual"}
                          </Badge>
                          <span className="font-mono text-muted-foreground">
                            {h.from_sha?.slice(0, 8)} → {h.to_sha.slice(0, 8)}
                          </span>
                          <span>{h.commit_count} commits</span>
                        </div>
                        <span className="text-muted-foreground">
                          {formatTime(h.synced_at)}
                        </span>
                      </div>
                      {h.changed_files?.length > 0 && (
                        <p className="mt-1 text-muted-foreground">
                          {h.changed_files.length} 个文件变更
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      </main>

      {!chatCollapsed && (
        <aside
          style={{ width: chatWidth }}
          className="relative sticky top-4 hidden h-[calc(100vh-2rem)] flex-shrink-0 lg:block"
        >
          {/* Drag handle sits on the left edge, spilling slightly into the gap */}
          <div
            onMouseDown={startResize}
            className="group absolute -left-3 bottom-0 top-0 z-20 flex w-3 cursor-col-resize items-center justify-center"
            title="拖拽调整宽度"
          >
            <div className="h-full w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-primary/50" />
          </div>
          <ChatPanel
            repo={repo}
            prefill={chatPrefill}
            externalSession={externalChatSession}
            onToggle={() => setChatCollapsed(true)}
            onFavoriteAdded={() => setFavoritesRefreshKey((k) => k + 1)}
          />
        </aside>
      )}
      {chatCollapsed && (
        <ChatPanel
          repo={repo}
          collapsed
          onToggle={() => setChatCollapsed(false)}
        />
      )}
    </div>
  );
}

function countLangs(files: string[]): Record<string, number> {
  const acc: Record<string, number> = {};
  for (const f of files) {
    const ext = f.split(".").pop() || "?";
    acc[ext] = (acc[ext] || 0) + 1;
  }
  return acc;
}
