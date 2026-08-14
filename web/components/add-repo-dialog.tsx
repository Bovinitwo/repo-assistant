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
import { useT } from "@/lib/i18n";

export function AddRepoDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdded: (repo: Repo) => void;
}) {
  const { t, locale } = useT();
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

  const description =
    locale === "zh" ? (
      <>输入本地 git 仓库的绝对路径。仓库必须已 <code>git init</code>。</>
    ) : (
      <>Enter the absolute path to a local git repository. It must already be <code>git init</code>-ed.</>
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>{t("add_repo.title")}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground">
            {t("add_repo.path_label")} <span className="text-red-500">*</span>
          </label>
          <Input
            placeholder={t("add_repo.path_placeholder")}
            value={path}
            onChange={(e) => setPath(e.target.value)}
            className="font-mono"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">
            {t("add_repo.name_label")}
          </label>
          <Input
            placeholder={t("add_repo.name_placeholder")}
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
          {t("add_repo.cancel")}
        </Button>
        <Button onClick={submit} disabled={busy || !path.trim()}>
          {busy ? t("add_repo.submitting") : t("add_repo.submit")}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
