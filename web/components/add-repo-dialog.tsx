"use client";
import { useState } from "react";
import { api, ApiError, Repo } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export function AddRepoDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdded: (repo: Repo) => void;
}) {
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const repo = await api.addRepo(path.trim(), name.trim() || undefined);
      onAdded(repo);
      onOpenChange(false);
      setPath("");
      setName("");
    } catch (e) {
      if (e instanceof ApiError) {
        setError(typeof e.detail === "string" ? e.detail : JSON.stringify(e.detail));
      } else {
        setError(String(e));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>添加代码仓库</DialogTitle>
        <DialogDescription>
          输入本地 git 仓库的绝对路径。仓库必须已 <code>git init</code>。
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground">
            路径 <span className="text-red-500">*</span>
          </label>
          <Input
            placeholder="/absolute/path/to/repo"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            className="font-mono"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">
            显示名（可选）
          </label>
          <Input
            placeholder="留空则使用目录名"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
            {error}
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
          取消
        </Button>
        <Button onClick={submit} disabled={busy || !path.trim()}>
          {busy ? "添加中..." : "添加"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
