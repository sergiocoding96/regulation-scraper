"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Play,
  History,
  CheckCircle,
  XCircle,
  Clock,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Calendar,
  Square,
  CheckSquare,
  Sparkles,
  Lightbulb,
} from "lucide-react";
import { format, eachDayOfInterval, parseISO, subDays } from "date-fns";

interface ScraperConfig {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  available: boolean;
}

interface ScraperRun {
  id: string;
  source: string;
  status: string;
  documentsFound: number | null; // Now represents total found (pre-classification)
  documentsNew: number | null; // Now represents opportunities inserted
  startedAt: string;
  completedAt: string | null;
  targetDate?: string | null;
}

interface RunProgress {
  currentDate: string;
  currentScraper: string;
  completed: number;
  total: number;
  results: Array<{
    date: string;
    scraper: string;
    found: number;
    classified: number;
    opportunitiesFound: number;
    inserted: number;
    status: "success" | "error";
  }>;
}

const SCRAPERS: ScraperConfig[] = [
  {
    id: "boe",
    name: "BOE",
    description: "Boletín Oficial del Estado - Spanish Official Gazette",
    endpoint: "/api/scrape/boe",
    available: true,
  },
  {
    id: "eurlex",
    name: "EUR-Lex",
    description: "European Union Law Database (SPARQL API)",
    endpoint: "/api/scrape/eurlex",
    available: true,
  },
  {
    id: "dgt",
    name: "DGT",
    description: "Dirección General de Tráfico - Vehicle mandates",
    endpoint: "",
    available: false,
  },
  {
    id: "miteco",
    name: "MITECO",
    description: "Ministerio para la Transición Ecológica",
    endpoint: "",
    available: false,
  },
  {
    id: "insst",
    name: "INSST",
    description: "Instituto Nacional de Seguridad y Salud en el Trabajo",
    endpoint: "",
    available: false,
  },
];

export function ScraperPanel() {
  const [recentRuns, setRecentRuns] = useState<ScraperRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<RunProgress | null>(null);

  // Date range state
  const today = format(new Date(), "yyyy-MM-dd");
  const weekAgo = format(subDays(new Date(), 7), "yyyy-MM-dd");
  const [fromDate, setFromDate] = useState(weekAgo);
  const [toDate, setToDate] = useState(today);

  // Selected scrapers state
  const [selectedScrapers, setSelectedScrapers] = useState<Set<string>>(
    new Set(SCRAPERS.filter((s) => s.available).map((s) => s.id))
  );

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/stats");
      const data = await res.json();
      if (data.success) {
        setRecentRuns(data.data.recentRuns || []);
      }
    } catch (err) {
      console.error("Failed to fetch scraper history:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const toggleScraper = (scraperId: string) => {
    setSelectedScrapers((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(scraperId)) {
        newSet.delete(scraperId);
      } else {
        newSet.add(scraperId);
      }
      return newSet;
    });
  };

  const selectAllScrapers = () => {
    setSelectedScrapers(new Set(SCRAPERS.filter((s) => s.available).map((s) => s.id)));
  };

  const deselectAllScrapers = () => {
    setSelectedScrapers(new Set());
  };

  async function runSelectedScrapers() {
    if (selectedScrapers.size === 0) return;

    setRunning(true);

    // Generate list of dates to scrape (for day-by-day scrapers like BOE)
    const dates = eachDayOfInterval({
      start: parseISO(fromDate),
      end: parseISO(toDate),
    }).map((d) => format(d, "yyyy-MM-dd"));

    const scrapers = SCRAPERS.filter(
      (s) => s.available && selectedScrapers.has(s.id)
    );

    // Scrapers that use date ranges (run once for entire period)
    const dateRangeScrapers = ["eurlex"];

    // Calculate total operations:
    // - Day-by-day scrapers: dates.length operations each
    // - Date range scrapers: 1 operation each
    const dayByDayScrapers = scrapers.filter((s) => !dateRangeScrapers.includes(s.id));
    const rangeScrapers = scrapers.filter((s) => dateRangeScrapers.includes(s.id));
    const totalOperations = (dates.length * dayByDayScrapers.length) + rangeScrapers.length;

    setProgress({
      currentDate: dates[0],
      currentScraper: scrapers[0].name,
      completed: 0,
      total: totalOperations,
      results: [],
    });

    const results: RunProgress["results"] = [];

    // First: Run date-range scrapers (like EUR-Lex) once for the entire period
    for (const scraper of rangeScrapers) {
      setProgress((prev) => ({
        ...prev!,
        currentDate: `${fromDate} → ${toDate}`,
        currentScraper: scraper.name,
      }));

      try {
        const res = await fetch(scraper.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fromDate, toDate }),
        });
        const data = await res.json();

        results.push({
          date: `${fromDate} → ${toDate}`,
          scraper: scraper.name,
          found: data.stats?.found || 0,
          classified: data.stats?.classified || 0,
          opportunitiesFound: data.stats?.opportunitiesFound || 0,
          inserted: data.stats?.inserted || 0,
          status: data.success ? "success" : "error",
        });
      } catch (err) {
        console.error(`Failed to run ${scraper.name} for date range:`, err);
        results.push({
          date: `${fromDate} → ${toDate}`,
          scraper: scraper.name,
          found: 0,
          classified: 0,
          opportunitiesFound: 0,
          inserted: 0,
          status: "error",
        });
      }

      setProgress((prev) => ({
        ...prev!,
        completed: prev!.completed + 1,
        results: [...results],
      }));
    }

    // Second: Run day-by-day scrapers (like BOE) for each date
    for (const date of dates) {
      for (const scraper of dayByDayScrapers) {
        setProgress((prev) => ({
          ...prev!,
          currentDate: date,
          currentScraper: scraper.name,
        }));

        try {
          const res = await fetch(scraper.endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ date }),
          });
          const data = await res.json();

          results.push({
            date,
            scraper: scraper.name,
            found: data.stats?.found || 0,
            classified: data.stats?.classified || 0,
            opportunitiesFound: data.stats?.opportunitiesFound || 0,
            inserted: data.stats?.inserted || 0,
            status: data.success ? "success" : "error",
          });
        } catch (err) {
          console.error(`Failed to run ${scraper.name} for ${date}:`, err);
          results.push({
            date,
            scraper: scraper.name,
            found: 0,
            classified: 0,
            opportunitiesFound: 0,
            inserted: 0,
            status: "error",
          });
        }

        setProgress((prev) => ({
          ...prev!,
          completed: prev!.completed + 1,
          results: [...results],
        }));
      }
    }

    // Refresh history after completion
    await fetchHistory();
    setRunning(false);
  }

  // Get most recent run for each source
  const getLastRun = (source: string): ScraperRun | undefined => {
    return recentRuns.find((r) => r.source.toLowerCase() === source.toLowerCase());
  };

  const availableScrapers = SCRAPERS.filter((s) => s.available);
  const allSelected = availableScrapers.every((s) => selectedScrapers.has(s.id));
  const noneSelected = selectedScrapers.size === 0;

  return (
    <div className="space-y-6">
      {/* Run Configuration Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Run Scrapers
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Date Range */}
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-2">
              <Label htmlFor="from-date">From Date</Label>
              <Input
                id="from-date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                max={toDate}
                disabled={running}
                className="w-[160px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="to-date">To Date</Label>
              <Input
                id="to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                min={fromDate}
                max={today}
                disabled={running}
                className="w-[160px]"
              />
            </div>
            <div className="text-sm text-muted-foreground pb-2">
              {(() => {
                const days =
                  eachDayOfInterval({
                    start: parseISO(fromDate),
                    end: parseISO(toDate),
                  }).length;
                return `${days} day${days !== 1 ? "s" : ""} selected`;
              })()}
            </div>
          </div>

          {/* Scraper Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Select Scrapers</Label>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={selectAllScrapers}
                  disabled={running || allSelected}
                  className="h-7 text-xs"
                >
                  <CheckSquare className="h-3 w-3 mr-1" />
                  All
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={deselectAllScrapers}
                  disabled={running || noneSelected}
                  className="h-7 text-xs"
                >
                  <Square className="h-3 w-3 mr-1" />
                  None
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {SCRAPERS.map((scraper) => {
                const lastRun = getLastRun(scraper.id);
                const isSelected = selectedScrapers.has(scraper.id);

                return (
                  <div
                    key={scraper.id}
                    className={`flex items-start space-x-3 rounded-lg border p-3 transition-colors ${
                      !scraper.available
                        ? "opacity-50 cursor-not-allowed bg-muted/30"
                        : isSelected
                        ? "border-primary bg-primary/5"
                        : "hover:bg-muted/50"
                    }`}
                  >
                    <Checkbox
                      id={`scraper-${scraper.id}`}
                      checked={isSelected}
                      onCheckedChange={() => toggleScraper(scraper.id)}
                      disabled={!scraper.available || running}
                    />
                    <div className="flex-1 min-w-0">
                      <label
                        htmlFor={`scraper-${scraper.id}`}
                        className={`text-sm font-medium cursor-pointer ${
                          !scraper.available ? "cursor-not-allowed" : ""
                        }`}
                      >
                        {scraper.name}
                      </label>
                      {!scraper.available && (
                        <p className="text-xs text-muted-foreground">Coming soon</p>
                      )}
                      {scraper.available && lastRun && (
                        <p className="text-xs text-muted-foreground truncate">
                          Last: {lastRun.documentsNew || 0} opps
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Progress */}
          {progress && running && (
            <div className="rounded-lg border p-4 space-y-3 bg-muted/30">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-sm font-medium">
                    Running {progress.currentScraper} for {progress.currentDate}
                  </span>
                </div>
                <span className="text-sm text-muted-foreground">
                  {progress.completed} / {progress.total}
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all"
                  style={{
                    width: `${(progress.completed / progress.total) * 100}%`,
                  }}
                />
              </div>
              {progress.results.length > 0 && (
                <div className="text-xs text-muted-foreground space-x-2">
                  <span>Found: {progress.results.reduce((sum, r) => sum + r.found, 0)}</span>
                  <span>→</span>
                  <span className="text-amber-600">Classified: {progress.results.reduce((sum, r) => sum + r.classified, 0)}</span>
                  <span>→</span>
                  <span className="text-green-600">Opportunities: {progress.results.reduce((sum, r) => sum + r.opportunitiesFound, 0)}</span>
                  <span>|</span>
                  <span>Inserted: {progress.results.reduce((sum, r) => sum + r.inserted, 0)}</span>
                </div>
              )}
            </div>
          )}

          {/* Summary after completion */}
          {progress && !running && progress.results.length > 0 && (
            <div className="rounded-lg border p-4 space-y-3 bg-green-50 dark:bg-green-950/20">
              <div className="flex items-center gap-2 text-green-700 dark:text-green-400">
                <Lightbulb className="h-4 w-4" />
                <span className="text-sm font-medium">Scrape completed with AI classification</span>
              </div>
              <div className="text-sm space-y-1">
                <div>
                  <span className="font-medium">
                    {progress.results.reduce((sum, r) => sum + r.found, 0)}
                  </span>{" "}
                  documents found →{" "}
                  <span className="font-medium text-amber-600">
                    {progress.results.reduce((sum, r) => sum + r.classified, 0)}
                  </span>{" "}
                  classified →{" "}
                  <span className="font-medium text-green-600">
                    {progress.results.reduce((sum, r) => sum + r.opportunitiesFound, 0)}
                  </span>{" "}
                  opportunities identified
                </div>
                <div className="text-muted-foreground">
                  <span className="font-medium">
                    {progress.results.reduce((sum, r) => sum + r.inserted, 0)}
                  </span>{" "}
                  new opportunities inserted,{" "}
                  <span className="font-medium">
                    {progress.results.reduce((sum, r) => sum + r.found, 0) -
                     progress.results.reduce((sum, r) => sum + r.opportunitiesFound, 0)}
                  </span>{" "}
                  discarded as non-opportunities
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setProgress(null)}
                className="h-7 text-xs"
              >
                Dismiss
              </Button>
            </div>
          )}

          {/* Run Button */}
          <div className="flex justify-end">
            <Button
              onClick={runSelectedScrapers}
              disabled={running || selectedScrapers.size === 0}
              size="lg"
            >
              {running ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Play className="h-4 w-4 mr-2" />
              )}
              Run Selected ({selectedScrapers.size} scraper
              {selectedScrapers.size !== 1 ? "s" : ""})
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Scraper Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {SCRAPERS.map((scraper) => {
          const lastRun = getLastRun(scraper.id);
          return (
            <ScraperStatusCard
              key={scraper.id}
              scraper={scraper}
              lastRun={lastRun}
              isRunning={running && progress?.currentScraper === scraper.name}
            />
          );
        })}
      </div>

      {/* Run History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg flex items-center gap-2">
            <History className="h-5 w-5" />
            Run History
          </CardTitle>
          <Button variant="ghost" size="icon" onClick={fetchHistory} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : recentRuns.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-8">
              No scraper runs recorded yet. Select scrapers and date range above to start.
            </div>
          ) : (
            <div className="space-y-2">
              {recentRuns.map((run) => (
                <RunHistoryRow key={run.id} run={run} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ScraperStatusCard({
  scraper,
  lastRun,
  isRunning,
}: {
  scraper: ScraperConfig;
  lastRun: ScraperRun | undefined;
  isRunning: boolean;
}) {
  const getStatusConfig = () => {
    if (!scraper.available) {
      return { icon: AlertTriangle, color: "bg-gray-100 text-gray-500", label: "Coming Soon" };
    }
    if (isRunning) {
      return { icon: Loader2, color: "bg-blue-100 text-blue-800", label: "Running" };
    }
    if (lastRun) {
      const status = lastRun.status;
      if (status === "success") {
        return { icon: CheckCircle, color: "bg-green-100 text-green-800", label: "Success" };
      }
      if (status === "failed") {
        return { icon: XCircle, color: "bg-red-100 text-red-800", label: "Failed" };
      }
      if (status === "partial") {
        return { icon: AlertTriangle, color: "bg-amber-100 text-amber-800", label: "Partial" };
      }
    }
    return { icon: Clock, color: "bg-gray-100 text-gray-800", label: "Idle" };
  };

  const config = getStatusConfig();
  const StatusIcon = config.icon;

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return "Never run";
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
    <Card className={!scraper.available ? "opacity-60" : ""}>
      <CardContent className="pt-6">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-semibold">{scraper.name}</h3>
            <p className="text-xs text-muted-foreground mt-1">{scraper.description}</p>
          </div>
          <Badge className={config.color} variant="secondary">
            {isRunning ? (
              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            ) : (
              <StatusIcon className="h-3 w-3 mr-1" />
            )}
            {config.label}
          </Badge>
        </div>

        {lastRun && (
          <div className="text-xs text-muted-foreground mb-3">
            Found: {lastRun.documentsFound || 0} | Opportunities: {lastRun.documentsNew || 0}
          </div>
        )}

        <div className="flex items-center justify-between mt-4 pt-4 border-t">
          <div className="text-xs text-muted-foreground">
            {formatTime(lastRun?.completedAt || lastRun?.startedAt || null)}
          </div>
          {lastRun?.targetDate && (
            <Badge variant="outline" className="text-xs">
              {lastRun.targetDate}
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function RunHistoryRow({ run }: { run: ScraperRun }) {
  const statusColors: Record<string, string> = {
    running: "bg-blue-100 text-blue-800",
    success: "bg-green-100 text-green-800",
    failed: "bg-red-100 text-red-800",
    partial: "bg-amber-100 text-amber-800",
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleString("es-ES", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="flex items-center justify-between p-3 rounded-lg border">
      <div className="flex items-center gap-3">
        <Badge variant="outline">{run.source}</Badge>
        {run.targetDate && (
          <span className="text-sm font-medium">{run.targetDate}</span>
        )}
        <span className="text-sm text-muted-foreground">{formatTime(run.startedAt)}</span>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground">
          Found: {run.documentsFound || 0} | Opps: {run.documentsNew || 0}
        </span>
        <Badge className={statusColors[run.status] || "bg-gray-100 text-gray-800"} variant="secondary">
          {run.status}
        </Badge>
      </div>
    </div>
  );
}
