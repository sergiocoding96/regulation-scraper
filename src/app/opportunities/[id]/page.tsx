"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/layout";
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
  ArrowLeft,
  Calendar,
  Target,
  MapPin,
  ExternalLink,
  Search,
} from "lucide-react";
import type { Opportunity } from "@/types/database";

export default function OpportunityDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [opportunity, setOpportunity] = useState<Opportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    async function fetchOpportunity() {
      try {
        const res = await fetch(`/api/opportunities/${id}`);
        const data = await res.json();
        if (data.success) {
          setOpportunity(data.data);
        } else {
          setError(data.error || "Failed to load opportunity");
        }
      } catch (err) {
        setError("Failed to connect to API");
      } finally {
        setLoading(false);
      }
    }
    fetchOpportunity();
  }, [id]);

  async function updateStatus(newStatus: string) {
    if (!opportunity) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/opportunities/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setOpportunity({ ...opportunity, status: newStatus });
      }
    } catch (err) {
      console.error("Failed to update status:", err);
    } finally {
      setUpdating(false);
    }
  }

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "Not specified";
    return new Date(dateStr).toLocaleDateString("es-ES", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !opportunity) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <p className="text-destructive">{error || "Opportunity not found"}</p>
        <Button variant="outline" onClick={() => router.push("/opportunities")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Opportunities
        </Button>
      </div>
    );
  }

  const scoreColor =
    (opportunity.total_score || 0) >= 7
      ? "bg-green-100 text-green-800"
      : (opportunity.total_score || 0) >= 5
      ? "bg-amber-100 text-amber-800"
      : "bg-gray-100 text-gray-800";

  return (
    <div className="flex flex-col h-full">
      <Header
        title={opportunity.title || "Opportunity Details"}
        description={opportunity.summary || undefined}
        actions={
          <div className="flex items-center gap-2">
            <Select
              value={opportunity.status || "new"}
              onValueChange={updateStatus}
              disabled={updating}
            >
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="reviewing">Reviewing</SelectItem>
                <SelectItem value="pursuing">Pursuing</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
              </SelectContent>
            </Select>
            <Link href="/opportunities">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
            </Link>
          </div>
        }
      />
      <div className="flex-1 p-6 overflow-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Overview */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Overview</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Deadline</p>
                      <p className="font-medium">{formatDate(opportunity.deadline_date)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Target className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Market Size</p>
                      <p className="font-medium">
                        {opportunity.market_size_estimate
                          ? `${opportunity.market_size_estimate.toLocaleString()} units`
                          : "Not estimated"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Geographic Scope</p>
                      <p className="font-medium">{opportunity.geographic_scope || "Spain"}</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Product Requirements */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Product Requirements</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {opportunity.product_description && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1">
                      Description
                    </h4>
                    <p>{opportunity.product_description}</p>
                  </div>
                )}
                {opportunity.technical_specs && Array.isArray(opportunity.technical_specs) && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-2">
                      Technical Specifications
                    </h4>
                    <ul className="list-disc list-inside space-y-1">
                      {(opportunity.technical_specs as string[]).map((spec, i) => (
                        <li key={i} className="text-sm">{spec}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {opportunity.certification_requirements && Array.isArray(opportunity.certification_requirements) && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-2">
                      Certification Requirements
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {(opportunity.certification_requirements as string[]).map((cert, i) => (
                        <Badge key={i} variant="outline">{cert}</Badge>
                      ))}
                    </div>
                  </div>
                )}
                {opportunity.affected_population && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1">
                      Affected Population
                    </h4>
                    <p>{opportunity.affected_population}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Score Explanation */}
            {opportunity.score_explanation && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">AI Analysis</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{opportunity.score_explanation}</p>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Score Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Opportunity Score</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center mb-4">
                  <Badge className={`${scoreColor} text-2xl px-4 py-2`}>
                    {(opportunity.total_score || 0).toFixed(1)}
                  </Badge>
                  <p className="text-xs text-muted-foreground mt-2">out of 10</p>
                </div>
                <div className="space-y-3">
                  <ScoreRow label="Lead Time" score={opportunity.lead_time_score} />
                  <ScoreRow label="Market Size" score={opportunity.market_size_score} />
                  <ScoreRow label="Import Feasibility" score={opportunity.import_feasibility_score} />
                  <ScoreRow label="Margin Potential" score={opportunity.margin_potential_score} />
                  <ScoreRow label="Competition" score={opportunity.competition_score} />
                </div>
                <div className="mt-4 pt-4 border-t">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">AI Confidence</span>
                    <span className="font-medium">
                      {opportunity.filter_confidence
                        ? `${(opportunity.filter_confidence * 100).toFixed(0)}%`
                        : "N/A"}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Alibaba Search Queries */}
            {opportunity.alibaba_queries && Array.isArray(opportunity.alibaba_queries) && opportunity.alibaba_queries.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Search className="h-4 w-4" />
                    Suggested Searches
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {(opportunity.alibaba_queries as string[]).map((query, i) => (
                      <a
                        key={i}
                        href={`https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(query)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-2 rounded-lg border hover:bg-muted/50 transition-colors text-sm"
                      >
                        <span className="truncate">{query}</span>
                        <ExternalLink className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                      </a>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ScoreRow({ label, score }: { label: string; score: number | null }) {
  const value = score ?? 0;
  const percentage = (value / 10) * 100;

  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{value.toFixed(1)}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div
          className="h-full bg-primary rounded-full transition-all"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
