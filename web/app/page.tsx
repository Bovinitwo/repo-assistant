"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, Repo } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AddRepoDialog } from "@/components/add-repo-dialog";
import { LanguageSwitcher } from "@/components/language-switcher";
import { formatTime } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { FolderGit2, Plus, Settings } from "lucide-react";

export default function HomePage() {
  const { t } = useT();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  async function refresh() {
    try {
      setRepos(await api.listRepos());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-4 flex justify-end">
        <LanguageSwitcher />
      </div>
      <header className="mb-8 flex items-end justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            {t("landing.eyebrow")}
          </p>
          <h1 className="mt-1 text-3xl font-bold">{t("landing.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("landing.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/agents">
            <Button variant="outline">
              <Settings className="h-4 w-4" /> {t("landing.agents_button")}
            </Button>
          </Link>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" /> {t("landing.add_button")}
          </Button>
        </div>
      </header>

      {loading ? (
        <p className="text-sm text-muted-foreground">{t("landing.loading")}</p>
      ) : repos.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <FolderGit2 className="mb-4 h-10 w-10 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">
              {t("landing.empty")}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {repos.map((r) => (
            <Link key={r.id} href={`/repos/${r.id}`}>
              <Card className="cursor-pointer transition-shadow hover:shadow-md">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{r.name}</h3>
                    <Badge variant="outline">{r.default_branch}</Badge>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                    {r.path}
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {t("landing.last_synced")} {formatTime(r.last_synced_at)}
                    {r.last_synced_sha && (
                      <span className="ml-2 font-mono">
                        ({r.last_synced_sha.slice(0, 8)})
                      </span>
                    )}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <AddRepoDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onAdded={() => refresh()}
      />
    </main>
  );
}
