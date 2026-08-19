// API client for the backend.
// All requests hit /api/* which Next.js rewrites to the FastAPI server.

// Backend base URL. Uses env override if provided, otherwise assumes local dev
// on port 16767. Regular JSON requests still go through Next.js rewrites at /api/*,
// but SSE MUST bypass the rewrite proxy (which buffers streaming responses).
const BACKEND_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_BACKEND_URL) ||
  "http://localhost:16767";

/** Read the persisted UI locale from localStorage so backend calls can pass
 *  it as a parameter. Falls back to 'en' when running on the server or
 *  when no preference has been saved. Kept as a plain function (not a hook)
 *  so it can be called from anywhere in the api module. */
function currentLocale(): "en" | "zh" {
  if (typeof window === "undefined") return "en";
  const raw = window.localStorage.getItem("repo-assistant.locale");
  return raw === "zh" ? "zh" : "en";
}

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    ...init,
  });
  if (!res.ok) {
    // A response body can only be read once — read as text first, then try
    // to interpret as JSON. Avoids "body stream already read" errors.
    const text = await res.text();
    let detail: unknown = text;
    if (text) {
      try {
        const parsed = JSON.parse(text);
        detail =
          parsed && typeof parsed === "object" && "detail" in parsed
            ? (parsed as { detail: unknown }).detail
            : parsed;
      } catch {
        // leave detail as the raw text
      }
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(
      typeof detail === "string"
        ? detail
        : detail && typeof detail === "object"
        ? JSON.stringify(detail)
        : String(detail)
    );
  }
}

/** Convert any thrown value into a user-friendly string. */
export function displayError(e: unknown): string {
  if (e instanceof ApiError) {
    const d = e.detail;
    if (typeof d === "string") return d;
    if (d && typeof d === "object") {
      const obj = d as Record<string, unknown>;
      const msg = typeof obj.error === "string" ? obj.error : "";
      const hint = typeof obj.hint === "string" ? obj.hint : "";
      if (msg || hint) return [msg, hint].filter(Boolean).join(" — ");
      return JSON.stringify(d);
    }
    return `HTTP ${e.status}`;
  }
  if (e instanceof Error) return e.message;
  return String(e);
}

export interface Repo {
  id: string;
  name: string;
  path: string;
  default_branch: string;
  last_synced_at: string | null;
  last_synced_sha: string | null;
  created_at: string;
}

export interface RepoSummary extends Repo {
  head_sha: string | null;
  current_branch: string | null;
  is_clean: boolean | null;
}

export interface AgentInfo {
  id: string;
  display_name: string;
  command: string;
  parser: string;
  is_default: boolean;
}

export interface AgentTestResult {
  ok: boolean;
  exit_code?: number;
  output?: string;
  error?: string;
  hint?: string;
  raw_preview?: string | null;
  command?: string;
}

export interface CommitInfo {
  sha: string;
  short_sha: string;
  author: string;
  message: string;
  timestamp: string;
}

export interface CheckUpdates {
  base_sha: string;
  remote_ref: string;
  remote_sha: string;
  new_commits: number;
  commits: CommitInfo[];
}

export interface SyncOut {
  from_sha: string | null;
  to_sha: string;
  changed_files: string[];
  commit_count: number;
  synced_at: string;
}

export interface AgentSession {
  id: string;
  repo_id: string;
  agent_id: string;
  task: string;
  status: "running" | "succeeded" | "failed" | "cancelled" | "discarded";
  base_sha: string;
  final_sha: string | null;
  exit_code: number | null;
  started_at: string;
  ended_at: string | null;
}

export type ChatSegment =
  | { kind: "text"; text: string }
  | { kind: "tool"; tool: string; input?: any };

export interface DeepDiveDetail {
  deep_purpose?: string;
  code_walkthrough?: { file: string; snippet: string; commentary: string }[];
  gotchas?: string[];
}

export interface DeepDive {
  id: string;
  repo_id: string;
  branch: string;
  kind: "domain" | "concept" | "directory" | "flow" | "file" | string;
  ref: string;
  agent_id: string;
  agent_session_id: string | null;
  status: "running" | "succeeded" | "failed" | string;
  detail: DeepDiveDetail | null;
  error: string | null;
  started_at: string;
  ended_at: string | null;
}

export interface FlowFavorite {
  id: string;
  repo_id: string;
  branch: string;
  kind: "flow" | "message";
  name: string;
  flow: DataFlow | null;
  content_md: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredChatMessage {
  id: string;
  role: "user" | "assistant";
  kind: "chat" | "analysis" | string;
  conversation_id: string | null;
  content?: string;              // user role
  session_id?: string;            // assistant role
  session_status?: string | null; // assistant role
  segments?: ChatSegment[];       // assistant role
  last_seq?: number;              // assistant role — max event seq already in segments
  created_at: string;
}

export interface Conversation {
  id: string;
  repo_id: string;
  title: string | null;
  pinned: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** One operation inside an <EDIT> block proposed by the chat agent. */
export interface EditOp {
  op: "add" | "remove" | "update";
  /** Sub-list within the section (e.g. "concepts", "domains", "edges").
   *  Omitted for flat-object sections like `overview`. */
  list?: string;
  /** For remove/update: which item to target — matches all key/value pairs. */
  match?: Record<string, unknown>;
  /** For add: the new item shape. */
  item?: Record<string, unknown>;
  /** For update: partial field replacement. */
  fields?: Record<string, unknown>;
}

export interface EditProposal {
  section: "overview" | "domains" | "concepts" | "directories" | "flows" | string;
  explanation: string;
  ops: EditOp[];
}

export interface DomainNode {
  id: string;
  name: string;
  purpose: string;
  layer: string;
  paths: string[];
  key_files: string[];
  analogy?: string;
  entry_point?: string;
  if_removed?: string;
}

export interface DomainEdge {
  from: string;
  to: string;
  kind: string;
  reason: string;
}

export interface Concept {
  name: string;
  zh_name?: string;
  kind: "Entity" | "Interface" | "ValueObject" | "Enum" | "Service" | string;
  file: string;
  line?: number;
  purpose: string;
  fields?: string[];
  relations?: { to: string; kind: string }[];
  why_key?: string;
  analogy?: string;
  without_it?: string;
  vs?: string;
  code_snippet?: string;
}

export interface DirectoryFile {
  name: string;
  summary: string;
}

export interface DirectoryNode {
  path: string;
  name: string;
  role: string;
  purpose: string;
  // Legacy (kept for backward compat with old analyses)
  key_files?: string[];
  description?: string; // legacy, superseded by problem_solved + mental_model
  // Phase 1 rich fields (may be absent on older analyses)
  upstream?: string[];
  downstream?: string[];
  typical_edits?: string[];
  files?: DirectoryFile[];
  // Story-oriented fields (idea 2)
  problem_solved?: string;
  mental_model?: string;
}

export type FlowNodeKind = "input" | "process" | "storage" | "output";

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  label: string;
  detail?: string;
  decides?: string;
}

export interface FlowEdge {
  from: string;
  to: string;
  data: string;
}

export interface DataFlow {
  id: string;
  name: string;
  purpose: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface RepoOverview {
  pitch?: string;
  core_narrative?: string;
  mental_model?: string[];
  reading_order?: string[];
  one_gotcha?: string[];
}

export interface RepoAnalysis {
  id: string;
  repo_id: string;
  analyzed_sha: string | null;
  analyzed_branch: string | null;
  agent_id: string;
  agent_session_id: string | null;
  status: "pending" | "running" | "succeeded" | "failed";
  overview: RepoOverview | null;
  domains: { domains: DomainNode[]; edges: DomainEdge[] } | null;
  concepts: { concepts: Concept[] } | null;
  directories: { directories: DirectoryNode[] } | null;
  flows: { flows: DataFlow[] } | null;
  error: string | null;
  started_at: string;
  ended_at: string | null;
}

export const api = {
  listRepos: () => req<Repo[]>("GET", "/api/repos"),
  addRepo: (path: string, name?: string) =>
    req<Repo>("POST", "/api/repos", { path, name }),
  getRepo: (id: string) => req<RepoSummary>("GET", `/api/repos/${id}`),
  deleteRepo: (id: string) => req<void>("DELETE", `/api/repos/${id}`),
  repoStatus: (id: string) =>
    req<{ head_sha: string; current_branch: string; is_clean: boolean; dirty: any }>(
      "GET",
      `/api/repos/${id}/status`
    ),
  repoCommits: (id: string, limit = 20) =>
    req<{ commits: CommitInfo[] }>("GET", `/api/repos/${id}/commits?limit=${limit}`),
  repoBranches: (id: string) =>
    req<{
      branches: {
        name: string;
        is_current: boolean;
        is_remote: boolean;
        upstream: string | null;
      }[];
    }>("GET", `/api/repos/${id}/branches`),
  repoCheckout: (id: string, branch: string) =>
    req<{ current_branch: string; head_sha: string }>(
      "POST",
      `/api/repos/${id}/checkout`,
      { branch }
    ),
  checkUpdates: (id: string) =>
    req<CheckUpdates>("GET", `/api/repos/${id}/check-updates`),
  sync: (id: string) => req<SyncOut>("POST", `/api/repos/${id}/sync`),
  syncHistory: (id: string) =>
    req<{ items: any[] }>("GET", `/api/repos/${id}/sync-history`),

  listAgents: () => req<AgentInfo[]>("GET", "/api/agents"),
  updateAgent: (id: string, command: string) =>
    req<AgentInfo>("PUT", `/api/agents/${id}`, { command }),
  setDefaultAgent: (agent_id: string) =>
    req<AgentInfo>("PUT", "/api/agents/default", { agent_id }),
  testAgent: (id: string, task?: string) =>
    req<AgentTestResult>("POST", `/api/agents/${id}/test`, task ? { task } : {}),
  startSession: (repoId: string, agent_id: string, task: string) =>
    req<AgentSession>("POST", `/api/repos/${repoId}/agent-sessions`, {
      agent_id,
      task,
    }),
  getSession: (sid: string) => req<AgentSession>("GET", `/api/agent-sessions/${sid}`),
  cancelSession: (sid: string) =>
    req<void>("DELETE", `/api/agent-sessions/${sid}`),
  acceptSession: (sid: string, commit_message: string) =>
    req<{ status: string; final_sha: string; changed_files: string[] }>(
      "POST",
      `/api/agent-sessions/${sid}/accept`,
      { commit_message }
    ),
  discardSession: (sid: string) =>
    req<{ status: string }>("POST", `/api/agent-sessions/${sid}/discard`),
  listSessions: (repoId: string) =>
    req<AgentSession[]>("GET", `/api/repos/${repoId}/agent-sessions`),
  repoAgentDiff: (repoId: string, base_sha?: string) => {
    const q = base_sha ? `?base_sha=${encodeURIComponent(base_sha)}` : "";
    return req<{ base_sha: string; diff: string }>(
      "GET",
      `/api/repos/${repoId}/agent-diff${q}`
    );
  },

  streamUrl: (sid: string, sinceSeq?: number) =>
    `${BACKEND_URL}/api/agent-sessions/${sid}/stream${
      sinceSeq ? `?since_seq=${sinceSeq}` : ""
    }`,

  startAnalysis: (
    repoId: string,
    agent_id: string,
    sections?: string[],
    audience_level?: string
  ) =>
    req<RepoAnalysis>("POST", `/api/repos/${repoId}/analyze`, {
      agent_id,
      sections,
      audience_level,
      locale: currentLocale(),
    }),
  latestAnalysis: (repoId: string, branch?: string) =>
    req<RepoAnalysis | null>(
      "GET",
      `/api/repos/${repoId}/analysis/latest${
        branch ? `?branch=${encodeURIComponent(branch)}` : ""
      }`
    ),
  getAnalysis: (id: string) => req<RepoAnalysis>("GET", `/api/analyses/${id}`),
  cancelAnalysis: (id: string) =>
    req<RepoAnalysis>("POST", `/api/analyses/${id}/cancel`),
  patchAnalysisSection: (
    repoId: string,
    body: { branch: string; section: string; ops: EditOp[] }
  ) =>
    req<RepoAnalysis>(
      "PATCH",
      `/api/repos/${repoId}/analysis/section`,
      body
    ),

  chatTurn: async (
    repoId: string,
    agent_id: string,
    message: string,
    history: { role: "user" | "assistant"; content: string }[],
    files?: File[],
    audience_level?: string,
    conversation_id?: string
  ): Promise<{ session_id: string }> => {
    // Chat now uses multipart form-data so users can attach images (pasted or
    // dropped). Text-only turns simply have no `files` entries.
    const fd = new FormData();
    fd.append("agent_id", agent_id);
    fd.append("message", message);
    fd.append("history", JSON.stringify(history));
    if (audience_level) fd.append("audience_level", audience_level);
    if (conversation_id) fd.append("conversation_id", conversation_id);
    fd.append("locale", currentLocale());
    (files || []).forEach((f) => fd.append("files", f));

    const res = await fetch(`/api/repos/${repoId}/chat`, {
      method: "POST",
      body: fd,
    });
    if (!res.ok) {
      const text = await res.text();
      let detail: unknown = text;
      try {
        const parsed = JSON.parse(text);
        detail =
          parsed && typeof parsed === "object" && "detail" in parsed
            ? (parsed as { detail: unknown }).detail
            : parsed;
      } catch {
        /* keep as text */
      }
      throw new ApiError(res.status, detail);
    }
    return (await res.json()) as { session_id: string };
  },

  getChatMessages: (repoId: string, conversationId?: string) =>
    req<{ messages: StoredChatMessage[] }>(
      "GET",
      `/api/repos/${repoId}/chat/messages${
        conversationId
          ? `?conversation_id=${encodeURIComponent(conversationId)}`
          : ""
      }`
    ),

  clearChatMessages: (repoId: string, conversationId?: string) =>
    req<void>(
      "DELETE",
      `/api/repos/${repoId}/chat/messages${
        conversationId
          ? `?conversation_id=${encodeURIComponent(conversationId)}`
          : ""
      }`
    ),

  listConversations: (repoId: string) =>
    req<Conversation[]>("GET", `/api/repos/${repoId}/conversations`),
  createConversation: (repoId: string) =>
    req<Conversation>("POST", `/api/repos/${repoId}/conversations`),
  updateConversation: (
    repoId: string,
    cid: string,
    body: { title?: string | null; pinned?: boolean }
  ) =>
    req<Conversation>(
      "PATCH",
      `/api/repos/${repoId}/conversations/${cid}`,
      body
    ),
  deleteConversation: (repoId: string, cid: string) =>
    req<void>("DELETE", `/api/repos/${repoId}/conversations/${cid}`),

  listFavorites: (repoId: string, branch?: string) =>
    req<FlowFavorite[]>(
      "GET",
      `/api/repos/${repoId}/favorites${
        branch ? `?branch=${encodeURIComponent(branch)}` : ""
      }`
    ),
  createFavorite: (
    repoId: string,
    body: {
      branch: string;
      name: string;
      kind?: "flow" | "message";
      flow?: DataFlow;
      content_md?: string;
      notes?: string;
    }
  ) => req<FlowFavorite>("POST", `/api/repos/${repoId}/favorites`, body),
  updateFavorite: (
    repoId: string,
    fid: string,
    body: { name?: string; notes?: string }
  ) => req<FlowFavorite>("PATCH", `/api/repos/${repoId}/favorites/${fid}`, body),
  deleteFavorite: (repoId: string, fid: string) =>
    req<void>("DELETE", `/api/repos/${repoId}/favorites/${fid}`),

  getDeepDive: (
    repoId: string,
    branch: string,
    kind: string,
    ref: string
  ) =>
    req<DeepDive | null>(
      "GET",
      `/api/repos/${repoId}/deep-dive?branch=${encodeURIComponent(
        branch
      )}&kind=${encodeURIComponent(kind)}&ref=${encodeURIComponent(ref)}`
    ),
  startDeepDive: (
    repoId: string,
    body: {
      agent_id: string;
      branch: string;
      kind: string;
      ref: string;
      context?: string;
      audience_level?: string;
    }
  ) =>
    req<DeepDive>("POST", `/api/repos/${repoId}/deep-dive`, {
      ...body,
      locale: currentLocale(),
    }),
  getDeepDiveById: (id: string) =>
    req<DeepDive>("GET", `/api/deep-dive/${id}`),
};
