"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  FileSearch,
  TrendingUp,
  Clock,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface StatsData {
  documents: {
    total: number;
    unprocessed: number;
  };
  opportunities: {
    total: number;
    byStatus: Record<string, number>;
    avgScore: number;
    upcomingDeadlines: number;
  };
}

export function StatsCards() {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch("/api/stats");
        const data = await res.json();
        if (data.success) {
          setStats(data.data);
        } else {
          setError(data.error || "Failed to load stats");
        }
      } catch (err) {
        setError("Failed to connect to API");
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-center h-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="col-span-full">
          <CardContent className="pt-6 text-center text-destructive">
            {error}
          </CardContent>
        </Card>
      </div>
    );
  }

  const highScoreCount = stats?.opportunities.byStatus?.["new"] || 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatsCard
        title="Total Opportunities"
        value={stats?.opportunities.total.toString() || "0"}
        description={`Avg score: ${stats?.opportunities.avgScore.toFixed(1) || "0"}`}
        icon={TrendingUp}
      />
      <StatsCard
        title="Upcoming Deadlines"
        value={stats?.opportunities.upcomingDeadlines.toString() || "0"}
        description="Within 3 months"
        icon={AlertCircle}
        highlight={stats?.opportunities.upcomingDeadlines ? stats.opportunities.upcomingDeadlines > 0 : false}
      />
      <StatsCard
        title="Documents Scraped"
        value={stats?.documents.total.toString() || "0"}
        description="From all sources"
        icon={FileSearch}
      />
      <StatsCard
        title="Pending Classification"
        value={stats?.documents.unprocessed.toString() || "0"}
        description="Awaiting AI processing"
        icon={Clock}
        highlight={stats?.documents.unprocessed ? stats.documents.unprocessed > 0 : false}
      />
    </div>
  );
}

function StatsCard({
  title,
  value,
  description,
  icon: Icon,
  highlight = false,
}: {
  title: string;
  value: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight?: boolean;
}) {
  return (
    <Card className={highlight ? "border-amber-500/50" : ""}>
      <CardContent className="pt-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className={`text-2xl font-bold ${highlight ? "text-amber-600" : ""}`}>
              {value}
            </p>
            <p className="text-xs text-muted-foreground mt-1">{description}</p>
          </div>
          <Icon className={`h-8 w-8 ${highlight ? "text-amber-500/50" : "text-muted-foreground/50"}`} />
        </div>
      </CardContent>
    </Card>
  );
}
