"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Play, RefreshCw } from "lucide-react";

interface ScraperRun {
  id: string;
  source: string;
  status: string;
  documentsFound: number | null;
  documentsNew: number | null;
  startedAt: string;
  completedAt: string | null;
}

const SOURCES = [
  { id: "boe", name: "BOE", description: "Spanish Official Gazette" },
  { id: "eurlex", name: "EUR-Lex", description: "EU Legislation" },
];

export function ScraperStatus() {
  const [recentRuns, setRecentRuns] = useState<ScraperRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState<string | null>(null);

  useEffect(() => {
    fetchStatus();
  }, []);

  async function fetchStatus() {
    try {
      const res = await fetch("/api/stats");
      const data = await res.json();
      if (data.success) {
        setRecentRuns(data.data.recentRuns || []);
      }
    } catch (err) {
      console.error("Failed to fetch scraper status:", err);
    } finally {
      setLoading(false);
    }
  }

  async function runScraper(source: string) {
    setRunning(source);
    try {
      const res = await fetch(`/api/scrape/${source}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 7 }),
      });
      const data = await res.json();
      if (data.success) {
        // Refresh status after scrape
        await fetchStatus();
      }
    } catch (err) {
      console.error(`Failed to run ${source} scraper:`, err);
    } finally {
      setRunning(null);
    }
  }

  // Get most recent run for each source
  const getSourceStatus = (sourceId: string) => {
    const run = recentRuns.find(
      (r) => r.source.toLowerCase() === sourceId.toLowerCase()
    );
    return run;
  };

  const statusColors: Record<string, string> = {
    running: "bg-blue-100 text-blue-800",
    success: "bg-green-100 text-green-800",
    failed: "bg-red-100 text-red-800",
    partial: "bg-amber-100 text-amber-800",
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return "Never";
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-lg">Scraper Status</CardTitle>
        <Button variant="ghost" size="sm" onClick={fetchStatus} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-3">
            {SOURCES.map((source) => {
              const run = getSourceStatus(source.id);
              const isRunning = running === source.id;

              return (
                <div
                  key={source.id}
                  className="flex items-center justify-between py-3 border-b last:border-0"
                >
                  <div>
                    <span className="font-medium">{source.name}</span>
                    <p className="text-xs text-muted-foreground">
                      {source.description}
                    </p>
                    {run && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Found: {run.documentsFound || 0} | New:{" "}
                        {run.documentsNew || 0}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right mr-2">
                      <span className="text-xs text-muted-foreground block">
                        {formatTime(run?.completedAt || run?.startedAt || null)}
                      </span>
                      {run && (
                        <Badge
                          className={statusColors[run.status] || "bg-gray-100 text-gray-800"}
                          variant="secondary"
                        >
                          {run.status}
                        </Badge>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => runScraper(source.id)}
                      disabled={isRunning || running !== null}
                    >
                      {isRunning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
