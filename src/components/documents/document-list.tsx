"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  FileText,
  Search,
  Brain,
  RefreshCw,
  ExternalLink,
  CheckCircle,
  Clock,
} from "lucide-react";
import type { Document } from "@/types/database";

type SourceFilter = "all" | "boe" | "eurlex" | string;
type ProcessedFilter = "all" | "processed" | "unprocessed";

export function DocumentList() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [processedFilter, setProcessedFilter] = useState<ProcessedFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [stats, setStats] = useState<{ source: string; count: number; unprocessed: number }[]>([]);

  useEffect(() => {
    fetchDocuments();
  }, []);

  async function fetchDocuments() {
    setLoading(true);
    try {
      const res = await fetch("/api/documents?stats=true&limit=200");
      const data = await res.json();
      if (data.success) {
        setDocuments(data.data);
        if (data.stats) {
          setStats(data.stats);
        }
      } else {
        setError(data.error || "Failed to load documents");
      }
    } catch (err) {
      setError("Failed to connect to API");
    } finally {
      setLoading(false);
    }
  }

  async function runClassification() {
    setClassifying(true);
    try {
      const res = await fetch("/api/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 10 }),
      });
      const data = await res.json();
      if (data.success) {
        // Refresh documents after classification
        await fetchDocuments();
      }
    } catch (err) {
      console.error("Failed to run classification:", err);
    } finally {
      setClassifying(false);
    }
  }

  // Filter documents
  const filteredDocuments = documents.filter((doc) => {
    // Source filter
    if (sourceFilter !== "all" && doc.source.toLowerCase() !== sourceFilter.toLowerCase()) {
      return false;
    }
    // Processed filter
    if (processedFilter === "processed" && !doc.processed) return false;
    if (processedFilter === "unprocessed" && doc.processed) return false;
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (
        doc.title?.toLowerCase().includes(query) ||
        doc.source.toLowerCase().includes(query) ||
        doc.source_url.toLowerCase().includes(query)
      );
    }
    return true;
  });

  const unprocessedCount = documents.filter((d) => !d.processed).length;
  const sources = [...new Set(stats.map((s) => s.source))];

  return (
    <div className="space-y-6">
      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search documents by title or source..."
            className="pl-10"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v as SourceFilter)}>
            <SelectTrigger className="w-[130px]">
              <SelectValue placeholder="Source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Sources</SelectItem>
              {sources.map((source) => (
                <SelectItem key={source} value={source.toLowerCase()}>
                  {source}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={processedFilter} onValueChange={(v) => setProcessedFilter(v as ProcessedFilter)}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="processed">Processed</SelectItem>
              <SelectItem value="unprocessed">Unprocessed</SelectItem>
            </SelectContent>
          </Select>
          <Button
            onClick={runClassification}
            disabled={classifying || unprocessedCount === 0}
          >
            {classifying ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Brain className="h-4 w-4 mr-2" />
            )}
            Classify ({unprocessedCount})
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      {stats.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <Card key={stat.source}>
              <CardContent className="pt-4">
                <p className="text-sm font-medium">{stat.source}</p>
                <p className="text-2xl font-bold">{stat.count}</p>
                <p className="text-xs text-muted-foreground">
                  {stat.unprocessed} unprocessed
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Documents List */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Documents
            {!loading && (
              <span className="text-sm font-normal text-muted-foreground">
                ({filteredDocuments.length})
              </span>
            )}
          </CardTitle>
          <Button variant="ghost" size="icon" onClick={fetchDocuments} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="text-sm text-destructive text-center py-12">{error}</div>
          ) : filteredDocuments.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-12">
              <p className="mb-4">No documents found.</p>
              {documents.length === 0 && (
                <p>
                  Go to the{" "}
                  <a href="/scrapers" className="text-primary hover:underline">
                    Scrapers
                  </a>{" "}
                  page to collect regulatory documents from official sources.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredDocuments.map((doc) => (
                <DocumentRow key={doc.id} document={doc} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DocumentRow({ document }: { document: Document }) {
  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  return (
    <div className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 transition-colors">
      <div className="flex-1 min-w-0 pr-4">
        <div className="flex items-center gap-2 mb-1">
          <h4 className="font-medium text-sm truncate">{document.title || "Untitled"}</h4>
          {document.processed ? (
            <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
          ) : (
            <Clock className="h-4 w-4 text-amber-600 flex-shrink-0" />
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <Badge variant="outline">{document.source}</Badge>
          <span>{formatDate(document.published_date || document.scraped_at)}</span>
        </div>
      </div>
      <a
        href={document.source_url}
        target="_blank"
        rel="noopener noreferrer"
        className="p-2 hover:bg-muted rounded-md transition-colors"
      >
        <ExternalLink className="h-4 w-4 text-muted-foreground" />
      </a>
    </div>
  );
}
