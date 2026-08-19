"use client";
// Client-side i18n with localStorage persistence.
// Default locale is English. Chinese available for bilingual users.
//
// Usage:
//   const { t, locale, setLocale } = useT();
//   <p>{t("landing.subtitle")}</p>
//   t("chat.attach_count", { n: 3 })

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type Locale = "en" | "zh";

const LOCALE_KEY = "repo-assistant.locale";

const DICT: Record<Locale, Record<string, string>> = {
  en: {
    // ─── Landing page ─────────────────────────────────────────────
    "app.title": "Repo Assistant",
    "app.description": "Understand any local git repo — architecture map, module portraits, and an agent-driven chat.",
    "landing.eyebrow": "Repo Assistant",
    "landing.title": "Your repositories",
    "landing.subtitle": "Add a local git repo to track iterations and drive code agents.",
    "landing.agents_button": "Agent settings",
    "landing.add_button": "Add repo",
    "landing.loading": "Loading…",
    "landing.empty": "No repos yet. Click \"Add repo\" in the top right to get started.",
    "landing.last_synced": "Last synced:",
    "landing.never": "never",

    // ─── Repo detail ──────────────────────────────────────────────
    "repo.back": "Back to list",
    "repo.remove": "Remove",
    "repo.remove_confirm": "Remove repo \"{name}\"? (Local files will not be deleted.)",
    "repo.loading": "Loading…",
    "repo.tab_architecture": "Architecture",
    "repo.tab_sync": "Sync",
    "repo.timeline_title": "Sync timeline",
    "repo.timeline_empty": "No sync history yet",
    "repo.timeline_agent": "agent",
    "repo.timeline_manual": "manual",
    "repo.timeline_commits": "{n} commits",
    "repo.timeline_changed_files": "{n} files changed",
    "repo.drag_hint": "Drag to resize",
    "repo.status_clean": "clean",
    "repo.status_dirty": "dirty",
    "repo.last_updated": "Last updated {time}",
    "repo.update": "Update",
    "repo.updating": "Updating…",
    "repo.update_up_to_date": "Up to date",
    "repo.update_success": "Updated {commits} commits · {files} files",
    "repo.update_failed": "Update failed: {error}",

    // ─── Add repo dialog ──────────────────────────────────────────
    "add_repo.title": "Add repo",
    "add_repo.path_label": "Local path",
    "add_repo.path_placeholder": "/absolute/path/to/repo",
    "add_repo.name_label": "Display name (optional)",
    "add_repo.name_placeholder": "Defaults to directory name",
    "add_repo.cancel": "Cancel",
    "add_repo.submit": "Add",
    "add_repo.submitting": "Adding…",

    // ─── Agents settings page ─────────────────────────────────────
    "agents.eyebrow": "Agent Settings",
    "agents.title": "Code Agents",
    "agents.subtitle": "Configure the CLI commands that will drive analysis and chat.",
    "agents.back": "Back to repos",
    "agents.name": "Name",
    "agents.command": "Command",
    "agents.parser": "Parser",
    "agents.edit": "Edit",
    "agents.save": "Save",
    "agents.cancel": "Cancel",
    "agents.test": "Test",
    "agents.testing": "Testing…",
    "agents.test_ok": "OK",
    "agents.test_failed": "Failed",
    "agents.test_note": "Runs the CLI once with a trivial task to check that it works on this machine.",
    "agents.load_failed": "Failed to load agents",
    "agents.help_title": "How agent auth works",
    "agents.help_body":
      "Repo Assistant does NOT manage API keys. You install and log in to `claude`, `codex`, or `opencode` yourself; this tool simply spawns them as CLI subprocesses in your repo's working directory.",

    // ─── Sync panel ───────────────────────────────────────────────
    "sync.check_button": "Check for updates",
    "sync.checking": "Checking…",
    "sync.sync_button": "Sync & analyze",
    "sync.syncing": "Syncing…",
    "sync.up_to_date": "Up to date.",
    "sync.new_commits": "{n} new commit(s) available on {branch}",
    "sync.no_upstream": "No upstream tracking branch configured for this branch.",
    "sync.error": "Sync failed",

    // ─── Branch selector ──────────────────────────────────────────
    "branch.switch": "Switch branch",
    "branch.current": "Current",
    "branch.remote": "remote",
    "branch.checkout": "Check out",
    "branch.checking_out": "Checking out…",
    "branch.dirty_warning": "Working tree is dirty. Commit or stash before switching branches.",
    "branch.load_failed": "Failed to load branches",

    // ─── Architecture panel ───────────────────────────────────────
    "arch.start_button": "Analyze repo",
    "arch.starting": "Starting…",
    "arch.reanalyze": "Reanalyze",
    "arch.cancel": "Cancel",
    "arch.regenerate": "Regenerate this section",
    "arch.no_analysis": "No analysis yet. Click \"Analyze repo\" to have the agent scan the codebase.",
    "arch.status_running": "Analyzing…",
    "arch.status_failed": "Analysis failed",
    "arch.status_cancelled": "Analysis cancelled",
    "arch.watch_stream": "Watch stream",
    "arch.section_overview": "Overview",
    "arch.section_domains": "Service domains",
    "arch.section_concepts": "Key concepts",
    "arch.section_directories": "Directories",
    "arch.section_flows": "Data flows",
    "arch.section_favorites": "Pinned",
    "arch.deep_dive": "Deep dive",
    "arch.deep_diving": "Analyzing in depth…",
    "arch.ask_chat": "Ask about this",
    "arch.audience_hint": "Explanations tuned for non-engineering readers.",
    "arch.agent_label": "Agent",
    "arch.pick_agent": "Pick agent",

    // ─── Chat panel ───────────────────────────────────────────────
    "chat.title": "Chat",
    "chat.placeholder": "Ask anything about this repo…",
    "chat.send": "Send",
    "chat.sending": "Sending…",
    "chat.stop": "Stop",
    "chat.attach": "Attach image",
    "chat.attach_count": "{n} image(s) attached",
    "chat.attach_too_large": "Image \"{name}\" exceeds 10 MB",
    "chat.attach_bad_type": "\"{name}\" is not a supported image",
    "chat.empty": "Ask the agent about the codebase — it can read files, cite paths, and produce diagrams.",
    "chat.new_conversation": "New conversation",
    "chat.conversations": "Conversations",
    "chat.rename": "Rename",
    "chat.pin": "Pin",
    "chat.unpin": "Unpin",
    "chat.delete": "Delete",
    "chat.delete_confirm": "Delete conversation \"{title}\"?",
    "chat.untitled": "Untitled",
    "chat.load_failed": "Failed to load chat",
    "chat.collapse": "Collapse chat panel",
    "chat.expand": "Expand chat panel",
    "chat.you": "You",
    "chat.assistant": "Assistant",
    "chat.tool_call": "Tool call",
    "chat.copied": "Copied",
    "chat.copy": "Copy",
    "chat.save": "Save",
    "chat.save_flow": "Pin this diagram",
    "chat.save_msg": "Pin this reply",
    "chat.saved": "Pinned",
    "chat.edit_apply": "Apply edit",
    "chat.edit_applied": "Applied",
    "chat.edit_apply_failed": "Failed to apply edit",
    "chat.image_attached": "📎 {n} image(s) attached",

    // ─── Favorites ────────────────────────────────────────────────
    "fav.empty": "No pinned items yet. Save a flow diagram or reply from chat to see it here.",
    "fav.open": "Open",
    "fav.remove": "Remove",
    "fav.rename": "Rename",
    "fav.notes_placeholder": "Notes (optional)",
    "fav.close": "Close",

    // ─── Deep-dive section ────────────────────────────────────────
    "deep.title": "Deep dive",
    "deep.walkthrough": "Code walkthrough",
    "deep.gotchas": "Gotchas & pitfalls",
    "deep.re_run": "Regenerate deep dive",
    "deep.running": "Analyzing…",
    "deep.failed": "Deep dive failed",

    // ─── PNG export ───────────────────────────────────────────────
    "export.png": "Export PNG",
    "export.exporting": "Exporting…",
    "export.failed": "Export failed",
    "export.generated_by": "Generated by Repo Assistant",
    "export.all": "Export publishing package",
    "export.all_progress": "Generating {completed}/{total}…",
    "export.all_incomplete": "Complete all analysis sections before exporting",
    "export.all_failed": "ZIP export failed",

    // ─── Common ───────────────────────────────────────────────────
    "common.close": "Close",
    "common.copy": "Copy",
    "common.retry": "Retry",
    "common.error": "Error",
    "common.yes": "Yes",
    "common.no": "No",

    // ─── formatTime ───────────────────────────────────────────────
    "time.never": "never",
    "time.just_now": "just now",
    "time.min_ago": "{n} min ago",
    "time.hour_ago": "{n} h ago",
    "time.day_ago": "{n} d ago",

    // ─── Language switcher ────────────────────────────────────────
    "lang.label": "Language",
    "lang.en": "English",
    "lang.zh": "简体中文",
  },

  zh: {
    "app.title": "Repo Assistant",
    "app.description": "本地代码仓库跟进与分析工具",
    "landing.eyebrow": "Repo Assistant",
    "landing.title": "代码仓库",
    "landing.subtitle": "添加本地 git 仓库以跟进迭代、驱动 code agent",
    "landing.agents_button": "Agent 设置",
    "landing.add_button": "添加仓库",
    "landing.loading": "加载中...",
    "landing.empty": "还没有仓库。点击右上角\"添加仓库\"开始。",
    "landing.last_synced": "上次同步：",
    "landing.never": "从未",

    "repo.back": "返回列表",
    "repo.remove": "移除",
    "repo.remove_confirm": "确定移除仓库 \"{name}\"？（不会删除本地文件）",
    "repo.loading": "加载中...",
    "repo.tab_architecture": "架构",
    "repo.tab_sync": "同步",
    "repo.timeline_title": "同步时间线",
    "repo.timeline_empty": "尚无同步记录",
    "repo.timeline_agent": "agent",
    "repo.timeline_manual": "manual",
    "repo.timeline_commits": "{n} commits",
    "repo.timeline_changed_files": "{n} 个文件变更",
    "repo.drag_hint": "拖拽调整宽度",
    "repo.status_clean": "clean",
    "repo.status_dirty": "dirty",
    "repo.last_updated": "上次更新 {time}",
    "repo.update": "更新",
    "repo.updating": "更新中...",
    "repo.update_up_to_date": "已是最新",
    "repo.update_success": "已更新 {commits} 个 commit · {files} 个文件",
    "repo.update_failed": "更新失败：{error}",

    "add_repo.title": "添加仓库",
    "add_repo.path_label": "本地路径",
    "add_repo.path_placeholder": "/绝对路径/到/仓库",
    "add_repo.name_label": "显示名（可选）",
    "add_repo.name_placeholder": "默认使用目录名",
    "add_repo.cancel": "取消",
    "add_repo.submit": "添加",
    "add_repo.submitting": "添加中...",

    "agents.eyebrow": "Agent 设置",
    "agents.title": "代码 Agent",
    "agents.subtitle": "配置用于分析和对话的 CLI 命令。",
    "agents.back": "返回仓库列表",
    "agents.name": "名称",
    "agents.command": "命令",
    "agents.parser": "Parser",
    "agents.edit": "编辑",
    "agents.save": "保存",
    "agents.cancel": "取消",
    "agents.test": "测试",
    "agents.testing": "测试中...",
    "agents.test_ok": "OK",
    "agents.test_failed": "失败",
    "agents.test_note": "会用一个简单任务跑一次 CLI 以确认本机可用。",
    "agents.load_failed": "加载 agent 失败",
    "agents.help_title": "Agent 认证说明",
    "agents.help_body":
      "Repo Assistant **不管理任何 API 凭证**。你在本机自己装好 `claude` / `codex` / `opencode` 并登录；本工具只是在仓库工作目录里把它们作为子进程拉起来。",

    "sync.check_button": "检查更新",
    "sync.checking": "检查中...",
    "sync.sync_button": "同步并分析",
    "sync.syncing": "同步中...",
    "sync.up_to_date": "已是最新。",
    "sync.new_commits": "{branch} 上有 {n} 个新 commit",
    "sync.no_upstream": "当前分支未配置上游追踪。",
    "sync.error": "同步失败",

    "branch.switch": "切换分支",
    "branch.current": "当前",
    "branch.remote": "remote",
    "branch.checkout": "切换",
    "branch.checking_out": "切换中...",
    "branch.dirty_warning": "工作区不干净，请先 commit 或 stash 再切换分支。",
    "branch.load_failed": "加载分支失败",

    "arch.start_button": "分析仓库",
    "arch.starting": "启动中...",
    "arch.reanalyze": "重新分析",
    "arch.cancel": "取消",
    "arch.regenerate": "重新生成本节",
    "arch.no_analysis": "尚未分析。点击\"分析仓库\"让 agent 扫描代码。",
    "arch.status_running": "分析中...",
    "arch.status_failed": "分析失败",
    "arch.status_cancelled": "分析已取消",
    "arch.watch_stream": "查看流",
    "arch.section_overview": "总纲",
    "arch.section_domains": "服务领域",
    "arch.section_concepts": "关键概念",
    "arch.section_directories": "关键目录",
    "arch.section_flows": "数据流",
    "arch.section_favorites": "收藏",
    "arch.deep_dive": "深入了解",
    "arch.deep_diving": "深入分析中...",
    "arch.ask_chat": "问问这个",
    "arch.audience_hint": "解释针对非技术读者优化。",
    "arch.agent_label": "Agent",
    "arch.pick_agent": "选择 agent",

    "chat.title": "对话",
    "chat.placeholder": "问问这个仓库的任何问题...",
    "chat.send": "发送",
    "chat.sending": "发送中...",
    "chat.stop": "停止",
    "chat.attach": "附上图片",
    "chat.attach_count": "已附 {n} 张图",
    "chat.attach_too_large": "图片 \"{name}\" 超过 10 MB",
    "chat.attach_bad_type": "\"{name}\" 不是受支持的图片",
    "chat.empty": "向 agent 提问 —— 它会读文件、引用路径并绘制图表。",
    "chat.new_conversation": "新会话",
    "chat.conversations": "会话",
    "chat.rename": "重命名",
    "chat.pin": "置顶",
    "chat.unpin": "取消置顶",
    "chat.delete": "删除",
    "chat.delete_confirm": "确定删除会话 \"{title}\"？",
    "chat.untitled": "未命名",
    "chat.load_failed": "加载对话失败",
    "chat.collapse": "收起对话面板",
    "chat.expand": "展开对话面板",
    "chat.you": "用户",
    "chat.assistant": "助手",
    "chat.tool_call": "工具调用",
    "chat.copied": "已复制",
    "chat.copy": "复制",
    "chat.save": "收藏",
    "chat.save_flow": "收藏这张流程图",
    "chat.save_msg": "收藏这条回复",
    "chat.saved": "已收藏",
    "chat.edit_apply": "应用改动",
    "chat.edit_applied": "已应用",
    "chat.edit_apply_failed": "应用失败",
    "chat.image_attached": "📎 附图 {n} 张",

    "fav.empty": "尚无收藏。从聊天里保存流程图或回复即可看到。",
    "fav.open": "打开",
    "fav.remove": "移除",
    "fav.rename": "重命名",
    "fav.notes_placeholder": "备注（可选）",
    "fav.close": "关闭",

    "deep.title": "深度解读",
    "deep.walkthrough": "代码走读",
    "deep.gotchas": "易踩的坑",
    "deep.re_run": "重新生成解读",
    "deep.running": "分析中...",
    "deep.failed": "深度解读失败",

    "export.png": "导出 PNG",
    "export.exporting": "导出中…",
    "export.failed": "导出失败",
    "export.generated_by": "由 Repo Assistant 生成",
    "export.all": "导出传播包",
    "export.all_progress": "正在生成 {completed}/{total}…",
    "export.all_incomplete": "请先完成全部分析模块",
    "export.all_failed": "ZIP 导出失败",

    "common.close": "关闭",
    "common.copy": "复制",
    "common.retry": "重试",
    "common.error": "错误",
    "common.yes": "确认",
    "common.no": "取消",

    "time.never": "从未",
    "time.just_now": "刚刚",
    "time.min_ago": "{n} 分钟前",
    "time.hour_ago": "{n} 小时前",
    "time.day_ago": "{n} 天前",

    "lang.label": "语言",
    "lang.en": "English",
    "lang.zh": "简体中文",
  },
};

interface LocaleCtx {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<LocaleCtx | null>(null);

function interpolate(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    k in vars ? String(vars[k]) : `{${k}}`
  );
}

/** Peek at localStorage without triggering a re-render race during SSR. */
function readStoredLocale(): Locale {
  if (typeof window === "undefined") return "en";
  const raw = window.localStorage.getItem(LOCALE_KEY);
  return raw === "zh" || raw === "en" ? raw : "en";
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  // Start with English on the server + first client paint so hydration
  // matches; then swap to the stored value in an effect.
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    setLocaleState(readStoredLocale());
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
      const title = DICT[locale]["app.title"];
      const desc = DICT[locale]["app.description"];
      if (title) document.title = title;
      const meta = document.querySelector('meta[name="description"]');
      if (meta && desc) meta.setAttribute("content", desc);
    }
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LOCALE_KEY, l);
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const table = DICT[locale] || DICT.en;
      const val = table[key] ?? DICT.en[key] ?? key;
      return interpolate(val, vars);
    },
    [locale]
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useT() {
  const ctx = useContext(Ctx);
  if (!ctx) {
    // Fallback for components rendered outside the provider (e.g. tests).
    const t = (k: string, vars?: Record<string, string | number>) =>
      interpolate(DICT.en[k] ?? k, vars);
    return { locale: "en" as Locale, setLocale: () => {}, t };
  }
  return ctx;
}

/** Non-hook helper for callers that need the current locale synchronously
 *  from module scope (e.g. formatTime in utils). Reads localStorage on
 *  every call — cheap and always fresh. */
export function currentLocale(): Locale {
  return readStoredLocale();
}
