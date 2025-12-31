"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  Calendar,
  Target,
  MapPin,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import type { Opportunity } from "@/types/database";

type StatusFilter = "all" | "new" | "reviewing" | "pursuing" | "rejected" | "archived";
type SortOption = "score" | "deadline" | "created";

export function OpportunityList() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("score");

  const fetchOpportunities = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") {
        params.set("status", statusFilter);
      }
      params.set("limit", "100");

      const res = await fetch(`/api/opportunities?${params}`);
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
  }, [statusFilter]);

  useEffect(() => {
    fetchOpportunities();
  }, [fetchOpportunities]);

  // Sort opportunities
  const sortedOpportunities = [...opportunities].sort((a, b) => {
    switch (sortBy) {
      case "score":
        return (b.total_score || 0) - (a.total_score || 0);
      case "deadline":
        if (!a.deadline_date) return 1;
        if (!b.deadline_date) return -1;
        return new Date(a.deadline_date).getTime() - new Date(b.deadline_date).getTime();
      case "created":
        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return dateB - dateA;
      default:
        return 0;
    }
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-lg">
          All Opportunities
          {!loading && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              ({opportunities.length})
            </span>
          )}
        </CardTitle>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="new">New</SelectItem>
              <SelectItem value="reviewing">Reviewing</SelectItem>
              <SelectItem value="pursuing">Pursuing</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="score">Highest Score</SelectItem>
              <SelectItem value="deadline">Nearest Deadline</SelectItem>
              <SelectItem value="created">Most Recent</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" onClick={fetchOpportunities} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="text-sm text-destructive text-center py-12">{error}</div>
        ) : opportunities.length === 0 ? (
          <div className="text-sm text-muted-foreground text-center py-12">
            <p className="mb-4">No opportunities have been identified yet.</p>
            <p>
              Run the scrapers and AI classifier to discover regulatory mandates
              that create product demand.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sortedOpportunities.map((opp) => (
              <OpportunityCard key={opp.id} opportunity={opp} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OpportunityCard({ opportunity }: { opportunity: Opportunity }) {
  const scoreColor =
    (opportunity.total_score || 0) >= 7
      ? "bg-green-100 text-green-800"
      : (opportunity.total_score || 0) >= 5
      ? "bg-amber-100 text-amber-800"
      : "bg-gray-100 text-gray-800";

  const statusColor: Record<string, string> = {
    new: "bg-blue-100 text-blue-800",
    reviewing: "bg-purple-100 text-purple-800",
    pursuing: "bg-green-100 text-green-800",
    rejected: "bg-red-100 text-red-800",
    archived: "bg-gray-100 text-gray-800",
  };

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
      className="block p-4 rounded-lg border hover:bg-muted/50 transition-colors"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="font-semibold truncate">{opportunity.title}</h4>
            <Badge className={statusColor[opportunity.status || "new"]} variant="secondary">
              {opportunity.status || "new"}
            </Badge>
          </div>
          {opportunity.summary && (
            <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
              {opportunity.summary}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            {opportunity.deadline_date && (
              <span className="flex items-center gap-1">
                <Calendar className="h-4 w-4" />
                {formatDate(opportunity.deadline_date)}
              </span>
            )}
            {opportunity.market_size_estimate && (
              <span className="flex items-center gap-1">
                <Target className="h-4 w-4" />
                {opportunity.market_size_estimate.toLocaleString()} units
              </span>
            )}
            {opportunity.geographic_scope && (
              <span className="flex items-center gap-1">
                <MapPin className="h-4 w-4" />
                {opportunity.geographic_scope}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <Badge className={scoreColor} variant="secondary">
              Score: {(opportunity.total_score || 0).toFixed(1)}
            </Badge>
            {opportunity.filter_confidence && (
              <p className="text-xs text-muted-foreground mt-1">
                {(opportunity.filter_confidence * 100).toFixed(0)}% confidence
              </p>
            )}
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </div>
      </div>
    </Link>
  );
}
