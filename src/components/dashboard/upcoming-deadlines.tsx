"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Calendar, AlertTriangle } from "lucide-react";
import type { Opportunity } from "@/types/database";

export function UpcomingDeadlines() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchOpportunities() {
      try {
        const res = await fetch("/api/opportunities?limit=50");
        const data = await res.json();
        if (data.success) {
          // Filter to only opportunities with deadlines in the future
          const now = new Date();
          const withDeadlines = (data.data as Opportunity[])
            .filter((opp) => {
              if (!opp.deadline_date) return false;
              const deadline = new Date(opp.deadline_date);
              return deadline > now;
            })
            .sort((a, b) => {
              const dateA = new Date(a.deadline_date!);
              const dateB = new Date(b.deadline_date!);
              return dateA.getTime() - dateB.getTime();
            })
            .slice(0, 5);
          setOpportunities(withDeadlines);
        } else {
          setError(data.error || "Failed to load opportunities");
        }
      } catch (err) {
        setError("Failed to connect to API");
      } finally {
        setLoading(false);
      }
    }
    fetchOpportunities();
  }, []);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Upcoming Deadlines</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="text-sm text-destructive text-center py-8">{error}</div>
        ) : opportunities.length === 0 ? (
          <div className="text-sm text-muted-foreground text-center py-8">
            No opportunities with upcoming deadlines found yet.
          </div>
        ) : (
          <div className="space-y-1">
            {opportunities.map((opp) => (
              <DeadlineRow key={opp.id} opportunity={opp} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DeadlineRow({ opportunity }: { opportunity: Opportunity }) {
  const deadline = new Date(opportunity.deadline_date!);
  const now = new Date();
  const daysUntil = Math.ceil(
    (deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
  );

  const urgencyColor =
    daysUntil <= 30
      ? "text-red-600 bg-red-50"
      : daysUntil <= 90
      ? "text-amber-600 bg-amber-50"
      : "text-green-600 bg-green-50";

  const formatDate = (date: Date) => {
    return date.toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  return (
    <Link
      href={`/opportunities/${opportunity.id}`}
      className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors"
    >
      <div className={`p-2 rounded-lg ${urgencyColor}`}>
        {daysUntil <= 30 ? (
          <AlertTriangle className="h-4 w-4" />
        ) : (
          <Calendar className="h-4 w-4" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <h4 className="font-medium text-sm truncate">{opportunity.title}</h4>
        <p className="text-xs text-muted-foreground">
          {opportunity.geographic_scope || "Spain"}
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-medium">{formatDate(deadline)}</p>
        <Badge variant="outline" className={urgencyColor.replace("bg-", "border-")}>
          {daysUntil} days
        </Badge>
      </div>
    </Link>
  );
}
