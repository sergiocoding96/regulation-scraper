"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowRight, Calendar, Target } from "lucide-react";
import type { Opportunity } from "@/types/database";

export function TopOpportunities() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchOpportunities() {
      try {
        const res = await fetch("/api/opportunities?limit=5&minScore=0");
        const data = await res.json();
        if (data.success) {
          setOpportunities(data.data);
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
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-lg">Top Opportunities</CardTitle>
        <Link href="/opportunities">
          <Button variant="ghost" size="sm">
            View all
            <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        </Link>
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
            No opportunities yet. Run scrapers to discover regulatory mandates.
          </div>
        ) : (
          <div className="space-y-3">
            {opportunities.map((opp) => (
              <OpportunityRow key={opp.id} opportunity={opp} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OpportunityRow({ opportunity }: { opportunity: Opportunity }) {
  const scoreColor =
    (opportunity.total_score || 0) >= 7
      ? "bg-green-100 text-green-800"
      : (opportunity.total_score || 0) >= 5
      ? "bg-amber-100 text-amber-800"
      : "bg-gray-100 text-gray-800";

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return null;
    return new Date(dateStr).toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  return (
    <Link
      href={`/opportunities/${opportunity.id}`}
      className="block p-3 rounded-lg hover:bg-muted/50 transition-colors border"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h4 className="font-medium text-sm truncate">{opportunity.title}</h4>
          {opportunity.summary && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
              {opportunity.summary}
            </p>
          )}
          <div className="flex items-center gap-3 mt-2">
            {opportunity.deadline_date && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Calendar className="h-3 w-3" />
                {formatDate(opportunity.deadline_date)}
              </span>
            )}
            {opportunity.market_size_estimate && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Target className="h-3 w-3" />
                {opportunity.market_size_estimate.toLocaleString()} units
              </span>
            )}
          </div>
        </div>
        <Badge className={scoreColor} variant="secondary">
          {(opportunity.total_score || 0).toFixed(1)}
        </Badge>
      </div>
    </Link>
  );
}
