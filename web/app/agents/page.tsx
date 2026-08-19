"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, AgentInfo, AgentTestResult, ApiError, displayError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useT } from "@/lib/i18n";
import { ArrowLeft, Save, PlayCircle, CheckCircle2, XCircle, Loader2 } from "lucide-react";

export default function AgentsPage() {
  const { t, locale } = useT();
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

  async function setDefault(agentId: string) {
    await api.setDefaultAgent(agentId);
    await refresh();
  }

  const subtitle =
    locale === "zh" ? (
      <>
        配置 code agent 的命令行。<strong>本工具不管理任何 API 凭证</strong> ——
        请确保 CLI 已在本机安装并可直接运行（认证由 CLI 自己负责）。
      </>
    ) : (
      <>
        Configure the shell command for each code agent.{" "}
        <strong>Repo Assistant does not manage API credentials</strong> — install
        the CLIs yourself and make sure they're logged in (auth is the CLI's
        responsibility).
      </>
    );

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> {t("agents.back")}
        </Link>
        <LanguageSwitcher variant="compact" />
      </div>

      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          Repo Assistant
        </p>
        <h1 className="mt-1 text-3xl font-bold">
          {locale === "zh" ? "Agent 配置" : "Agent settings"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </header>

      {loading ? (
        <p className="text-sm text-muted-foreground">{t("landing.loading")}</p>
      ) : (
        <div className="space-y-4">
          {agents.map((a) => (
            <AgentCard
              key={a.id}
              agent={a}
              onSaved={refresh}
              onSetDefault={setDefault}
            />
          ))}
        </div>
      )}
    </main>
  );
}

function AgentCard({
  agent,
  onSaved,
  onSetDefault,
}: {
  agent: AgentInfo;
  onSaved: () => void;
  onSetDefault: (agentId: string) => Promise<void>;
}) {
  const { locale } = useT();
  const [command, setCommand] = useState(agent.command);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);
  const [settingDefault, setSettingDefault] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AgentTestResult | null>(null);

  const taskPlaceholder = locale === "zh" ? "'<你的任务>'" : "'<your task>'";
  const preview = command.replaceAll("{task}", taskPlaceholder);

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
      const probe =
        locale === "zh"
          ? "你是谁？请用一句话简短回答。"
          : "Who are you? Answer in one short sentence.";
      const r = await api.testAgent(agent.id, probe);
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

  async function setDefault() {
    setSettingDefault(true);
    setSaveError(null);
    try {
      await onSetDefault(agent.id);
    } catch (e) {
      setSaveError(displayError(e));
    } finally {
      setSettingDefault(false);
    }
  }

  const commandLabel = locale === "zh" ? "Shell 命令" : "Shell command";
  const commandHelp =
    locale === "zh" ? (
      <>
        整条命令通过 <code>/bin/bash -c</code> 执行，可以用{" "}
        <code>source ~/.bashrc</code>、alias、管道、
        <code>&&</code> 等。<code>{"{task}"}</code> 是任务描述的占位符，会自动
        shell-escape，不需要手动加引号。
      </>
    ) : (
      <>
        The whole command runs through <code>/bin/bash -c</code> so pipes,
        aliases, and <code>source ~/.bashrc</code> all work.{" "}
        <code>{"{task}"}</code> is the task placeholder — it's shell-escaped
        automatically, so don't quote it yourself.
      </>
    );
  const previewLabel =
    locale === "zh" ? (
      <>
        替换 <code>{"{task}"}</code> 后的完整命令预览
      </>
    ) : (
      <>
        Preview after substituting <code>{"{task}"}</code>
      </>
    );
  const savedLabel = locale === "zh" ? "已保存" : "Saved";
  const savingLabel = locale === "zh" ? "保存中..." : "Saving…";
  const saveLabel = locale === "zh" ? "保存" : "Save";
  const testingLabel = locale === "zh" ? "测试中..." : "Testing…";
  const testLabel = locale === "zh" ? "测试连通性" : "Test connection";
  const testNote =
    locale === "zh" ? (
      <>
        测试会向 agent 发送 <code>你是谁？</code>
      </>
    ) : (
      <>
        Test sends the agent a <code>who are you?</code> probe.
      </>
    );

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
          {agent.is_default ? (
            <Badge variant="success">
              {locale === "zh" ? "当前默认" : "Current default"}
            </Badge>
          ) : (
            <Button variant="outline" onClick={setDefault} disabled={settingDefault}>
              {settingDefault && <Loader2 className="h-4 w-4 animate-spin" />}
              {locale === "zh" ? "设为默认" : "Set as default"}
            </Button>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {commandLabel} <span className="text-red-500">*</span>
          </label>
          <Textarea
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            rows={3}
            className="font-mono text-xs"
            placeholder="claude -p {task} --output-format stream-json --verbose"
          />
          <p className="mt-1 text-xs text-muted-foreground">{commandHelp}</p>
        </div>

        <div className="rounded-md border border-border bg-muted/40 p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            {previewLabel}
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
            {savedTick ? savedLabel : saving ? savingLabel : saveLabel}
          </Button>
          <Button variant="outline" onClick={test} disabled={testing}>
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PlayCircle className="h-4 w-4" />
            )}
            {testing ? testingLabel : testLabel}
          </Button>
          <span className="text-xs text-muted-foreground">{testNote}</span>
        </div>

        {testResult && <TestResultView r={testResult} />}
      </CardContent>
    </Card>
  );
}

function TestResultView({ r }: { r: AgentTestResult }) {
  const { locale } = useT();
  const okLabel = locale === "zh" ? "连通性正常" : "Connection OK";
  const failLabel = locale === "zh" ? "连通失败" : "Connection failed";
  const errorLbl = locale === "zh" ? "错误：" : "Error: ";
  const hintLbl = locale === "zh" ? "提示：" : "Hint: ";
  const respLbl = locale === "zh" ? "Agent 响应：" : "Agent response:";
  const rawLbl = locale === "zh" ? "原始输出：" : "Raw output:";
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
          {r.ok ? okLabel : failLabel}
        </span>
        {r.exit_code !== undefined && r.exit_code !== null && (
          <span className="text-muted-foreground">exit={r.exit_code}</span>
        )}
      </div>
      {r.error && (
        <p className="text-red-900">
          <strong>{errorLbl}</strong>
          {r.error}
        </p>
      )}
      {r.hint && (
        <p className="mt-1 text-red-900">
          <strong>{hintLbl}</strong>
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
          <p className="mb-1 text-muted-foreground">{respLbl}</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-white/60 p-2 font-mono text-xs">
            {r.output}
          </pre>
        </div>
      )}
      {r.raw_preview && !r.output && (
        <div className="mt-2">
          <p className="mb-1 text-muted-foreground">{rawLbl}</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-white/60 p-2 font-mono text-xs">
            {r.raw_preview}
          </pre>
        </div>
      )}
    </div>
  );
}
