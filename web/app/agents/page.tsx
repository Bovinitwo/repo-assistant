"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, AgentInfo, AgentTestResult, ApiError, displayError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Save, PlayCircle, CheckCircle2, XCircle, Loader2 } from "lucide-react";

export default function AgentsPage() {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      setAgents(await api.listAgents());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> 返回列表
        </Link>
      </div>

      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          Repo Assistant
        </p>
        <h1 className="mt-1 text-3xl font-bold">Agent 配置</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          配置 code agent 的命令行。<strong>本工具不管理任何 API 凭证</strong> ——
          请确保 CLI 已在本机安装并可直接运行（认证由 CLI 自己负责）。
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-muted-foreground">加载中...</p>
      ) : (
        <div className="space-y-4">
          {agents.map((a) => (
            <AgentCard key={a.id} agent={a} onSaved={refresh} />
          ))}
        </div>
      )}
    </main>
  );
}

function AgentCard({
  agent,
  onSaved,
}: {
  agent: AgentInfo;
  onSaved: () => void;
}) {
  const [command, setCommand] = useState(agent.command);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AgentTestResult | null>(null);

  const preview = command.replaceAll("{task}", "'<你的任务>'");

  const dirty = command !== agent.command;

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      await api.updateAgent(agent.id, command.trim());
      setSavedTick(true);
      setTimeout(() => setSavedTick(false), 1500);
      onSaved();
    } catch (e) {
      setSaveError(displayError(e));
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setTesting(true);
    setTestResult(null);
    try {
      if (dirty) {
        await api.updateAgent(agent.id, command.trim());
        onSaved();
      }
      const r = await api.testAgent(agent.id, "你是谁？请用一句话简短回答。");
      setTestResult(r);
    } catch (e) {
      setTestResult({
        ok: false,
        error: displayError(e),
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">{agent.display_name}</h3>
            <div className="mt-1 flex items-center gap-2">
              <Badge variant="outline" className="font-mono">
                {agent.id}
              </Badge>
              <span className="text-xs text-muted-foreground">
                parser: <code className="rounded bg-muted px-1">{agent.parser}</code>
              </span>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Shell 命令 <span className="text-red-500">*</span>
          </label>
          <Textarea
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            rows={3}
            className="font-mono text-xs"
            placeholder="claude -p {task} --output-format stream-json --verbose"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            整条命令通过 <code>/bin/bash -c</code> 执行，可以用 <code>source ~/.bashrc</code>、alias、管道、
            <code>&&</code> 等。<code>{"{task}"}</code> 是任务描述的占位符，会自动 shell-escape，不需要手动加引号。
          </p>
        </div>

        <div className="rounded-md border border-border bg-muted/40 p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            替换 <code>{"{task}"}</code> 后的完整命令预览
          </p>
          <p className="break-all font-mono text-xs">{preview}</p>
        </div>

        {saveError && (
          <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
            {saveError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={saving || !dirty}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : savedTick ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {savedTick ? "已保存" : saving ? "保存中..." : "保存"}
          </Button>
          <Button variant="outline" onClick={test} disabled={testing}>
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PlayCircle className="h-4 w-4" />
            )}
            {testing ? "测试中..." : "测试连通性"}
          </Button>
          <span className="text-xs text-muted-foreground">
            测试会向 agent 发送 <code>你是谁？</code>
          </span>
        </div>

        {testResult && <TestResultView r={testResult} />}
      </CardContent>
    </Card>
  );
}

function TestResultView({ r }: { r: AgentTestResult }) {
  return (
    <div
      className={`rounded-md border p-3 text-xs ${
        r.ok
          ? "border-emerald-200 bg-emerald-50"
          : "border-red-200 bg-red-50"
      }`}
    >
      <div className="mb-2 flex items-center gap-1.5 font-medium">
        {r.ok ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <XCircle className="h-3.5 w-3.5 text-red-600" />
        )}
        <span className={r.ok ? "text-emerald-800" : "text-red-800"}>
          {r.ok ? "连通性正常" : "连通失败"}
        </span>
        {r.exit_code !== undefined && r.exit_code !== null && (
          <span className="text-muted-foreground">exit={r.exit_code}</span>
        )}
      </div>
      {r.error && (
        <p className="text-red-900">
          <strong>错误：</strong>
          {r.error}
        </p>
      )}
      {r.hint && (
        <p className="mt-1 text-red-900">
          <strong>提示：</strong>
          {r.hint}
        </p>
      )}
      {r.command && (
        <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
          $ {r.command}
        </p>
      )}
      {r.output && (
        <div className="mt-2">
          <p className="mb-1 text-muted-foreground">Agent 响应：</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-white/60 p-2 font-mono text-xs">
            {r.output}
          </pre>
        </div>
      )}
      {r.raw_preview && !r.output && (
        <div className="mt-2">
          <p className="mb-1 text-muted-foreground">原始输出：</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-white/60 p-2 font-mono text-xs">
            {r.raw_preview}
          </pre>
        </div>
      )}
    </div>
  );
}
