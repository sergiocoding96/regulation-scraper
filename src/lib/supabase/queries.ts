/**
 * Database Query Functions
 * CRUD operations for documents, opportunities, and related tables
 */

import { createServerClient } from "./client";
import type {
  Document,
  DocumentInsert,
  Opportunity,
  OpportunityInsert,
  ScraperRun,
  ClassificationLog,
  Json,
} from "@/types/database";

/**
 * Get server-side Supabase client
 */
function getClient() {
  return createServerClient();
}

// ============================================================================
// DOCUMENTS (LEGACY - Scrapers now use opportunities directly)
// These functions are kept for backward compatibility and data access
// New workflow: Scrapers classify titles → insert directly to opportunities
// ============================================================================

/**
 * @deprecated Scrapers now use insertOpportunities() instead.
 * Insert documents, skipping duplicates based on source_url
 */
export async function insertDocuments(
  documents: DocumentInsert[]
): Promise<{ inserted: number; duplicates: number; errors: string[] }> {
  const client = getClient();
  let inserted = 0;
  let duplicates = 0;
  const errors: string[] = [];

  for (const doc of documents) {
    const { error } = await client.from("documents").insert(doc);

    if (error) {
      if (error.code === "23505") {
        // Unique violation - duplicate
        duplicates++;
      } else {
        errors.push(`${doc.source_url}: ${error.message}`);
      }
    } else {
      inserted++;
    }
  }

  return { inserted, duplicates, errors };
}

/**
 * Get unprocessed documents
 */
export async function getUnprocessedDocuments(
  limit: number = 50
): Promise<Document[]> {
  const client = getClient();

  const { data, error } = await client
    .from("documents")
    .select("*")
    .eq("processed", false)
    .not("content", "is", null)
    .order("scraped_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

/**
 * Mark document as processed
 */
export async function markDocumentProcessed(
  documentId: string
): Promise<void> {
  const client = getClient();

  const { error } = await client
    .from("documents")
    .update({ processed: true })
    .eq("id", documentId);

  if (error) throw error;
}

/**
 * Get document count by source
 */
export async function getDocumentStats(): Promise<
  Array<{ source: string; count: number; unprocessed: number }>
> {
  const client = getClient();

  // Get total counts
  const { data: totalData, error: totalError } = await client
    .from("documents")
    .select("source");

  if (totalError) throw totalError;

  // Get unprocessed counts
  const { data: unprocessedData, error: unprocessedError } = await client
    .from("documents")
    .select("source")
    .eq("processed", false);

  if (unprocessedError) throw unprocessedError;

  // Aggregate counts
  const stats = new Map<string, { count: number; unprocessed: number }>();

  for (const doc of totalData || []) {
    const current = stats.get(doc.source) || { count: 0, unprocessed: 0 };
    current.count++;
    stats.set(doc.source, current);
  }

  for (const doc of unprocessedData || []) {
    const current = stats.get(doc.source) || { count: 0, unprocessed: 0 };
    current.unprocessed++;
    stats.set(doc.source, current);
  }

  return Array.from(stats.entries()).map(([source, counts]) => ({
    source,
    ...counts,
  }));
}

/**
 * Get recent documents
 */
export async function getRecentDocuments(limit: number = 10): Promise<Document[]> {
  const client = getClient();

  const { data, error } = await client
    .from("documents")
    .select("*")
    .order("scraped_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

/**
 * Delete documents by source (and related classification logs)
 */
export async function deleteDocumentsBySource(source: string): Promise<number> {
  const client = getClient();

  // First, get document IDs
  const { data: docs, error: fetchError } = await client
    .from("documents")
    .select("id")
    .eq("source", source);

  if (fetchError) throw fetchError;
  if (!docs || docs.length === 0) return 0;

  const docIds = docs.map(d => d.id);

  // Delete related classification logs first
  await client
    .from("classification_logs")
    .delete()
    .in("document_id", docIds);

  // Now delete documents
  const { data, error } = await client
    .from("documents")
    .delete()
    .eq("source", source)
    .select("id");

  if (error) throw error;
  return data?.length || 0;
}

/**
 * Reset processed flag for all documents of a source
 */
export async function resetDocumentsProcessedFlag(source: string): Promise<number> {
  const client = getClient();

  const { data, error } = await client
    .from("documents")
    .update({ processed: false })
    .eq("source", source)
    .select("id");

  if (error) throw error;
  return data?.length || 0;
}

// ============================================================================
// OPPORTUNITIES
// ============================================================================

/**
 * Insert a new opportunity
 */
export async function insertOpportunity(
  opportunity: OpportunityInsert
): Promise<Opportunity> {
  const client = getClient();

  const { data, error } = await client
    .from("opportunities")
    .insert(opportunity)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Insert multiple opportunities, skipping duplicates based on title
 * Used by scrapers that auto-classify during scraping
 */
export async function insertOpportunities(
  opportunities: OpportunityInsert[]
): Promise<{ inserted: number; duplicates: number; errors: string[] }> {
  const client = getClient();
  let inserted = 0;
  let duplicates = 0;
  const errors: string[] = [];

  for (const opp of opportunities) {
    // Check for existing opportunity with same title (case-insensitive)
    const { data: existing } = await client
      .from("opportunities")
      .select("id")
      .ilike("title", opp.title)
      .limit(1);

    if (existing && existing.length > 0) {
      duplicates++;
      continue;
    }

    const { error } = await client.from("opportunities").insert(opp);

    if (error) {
      if (error.code === "23505") {
        // Unique violation - duplicate
        duplicates++;
      } else {
        errors.push(`${opp.title.substring(0, 50)}...: ${error.message}`);
      }
    } else {
      inserted++;
    }
  }

  return { inserted, duplicates, errors };
}

/**
 * Get opportunities with optional filtering
 */
export async function getOpportunities(options?: {
  status?: string;
  minScore?: number;
  limit?: number;
}): Promise<Opportunity[]> {
  const client = getClient();

  let query = client.from("opportunities").select("*");

  if (options?.status) {
    query = query.eq("status", options.status);
  }

  if (options?.minScore) {
    query = query.gte("total_score", options.minScore);
  }

  query = query.order("total_score", { ascending: false });

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/**
 * Get opportunity by ID
 */
export async function getOpportunityById(id: string): Promise<Opportunity | null> {
  const client = getClient();

  const { data, error } = await client
    .from("opportunities")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null; // Not found
    throw error;
  }
  return data;
}

/**
 * Update opportunity status
 */
export async function updateOpportunityStatus(
  id: string,
  status: string
): Promise<void> {
  const client = getClient();

  const { error } = await client
    .from("opportunities")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw error;
}

/**
 * Get opportunity statistics
 */
export async function getOpportunityStats(): Promise<{
  total: number;
  byStatus: Record<string, number>;
  avgScore: number;
  upcomingDeadlines: number;
}> {
  const client = getClient();

  const { data, error } = await client.from("opportunities").select("*");

  if (error) throw error;

  const opportunities = data || [];
  const byStatus: Record<string, number> = {};

  let scoreSum = 0;
  let scoreCount = 0;
  let upcomingDeadlines = 0;
  const now = new Date();
  const threeMonthsLater = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  for (const opp of opportunities) {
    // Count by status
    const status = opp.status || "new";
    byStatus[status] = (byStatus[status] || 0) + 1;

    // Calculate average score
    if (opp.total_score) {
      scoreSum += opp.total_score;
      scoreCount++;
    }

    // Count upcoming deadlines (within 3 months)
    if (opp.deadline_date) {
      const deadline = new Date(opp.deadline_date);
      if (deadline > now && deadline < threeMonthsLater) {
        upcomingDeadlines++;
      }
    }
  }

  return {
    total: opportunities.length,
    byStatus,
    avgScore: scoreCount > 0 ? scoreSum / scoreCount : 0,
    upcomingDeadlines,
  };
}

// ============================================================================
// SCRAPER RUNS
// ============================================================================

/**
 * Create a new scraper run record
 */
export async function createScraperRun(source: string, targetDate?: string): Promise<ScraperRun> {
  const client = getClient();

  const { data, error } = await client
    .from("scraper_runs")
    .insert({
      source,
      started_at: new Date().toISOString(),
      status: "running",
      target_date: targetDate || null,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Update scraper run with results
 */
export async function updateScraperRun(
  id: string,
  result: {
    status: "success" | "failed" | "partial";
    documentsFound: number;
    documentsNew: number;
    errorMessage?: string;
  }
): Promise<void> {
  const client = getClient();

  const { error } = await client
    .from("scraper_runs")
    .update({
      completed_at: new Date().toISOString(),
      status: result.status,
      documents_found: result.documentsFound,
      documents_new: result.documentsNew,
      error_message: result.errorMessage,
    })
    .eq("id", id);

  if (error) throw error;
}

/**
 * Get recent scraper runs
 */
export async function getRecentScraperRuns(limit: number = 10): Promise<ScraperRun[]> {
  const client = getClient();

  const { data, error } = await client
    .from("scraper_runs")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

/**
 * Get scraped dates by source for calendar heatmap
 * Returns dates that were successfully scraped
 */
export async function getScrapedDatesBySource(
  source: string,
  startDate?: string,
  endDate?: string
): Promise<Array<{ date: string; count: number; status: string }>> {
  const client = getClient();

  let query = client
    .from("scraper_runs")
    .select("target_date, status, documents_new")
    .eq("source", source)
    .not("target_date", "is", null);

  if (startDate) {
    query = query.gte("target_date", startDate);
  }
  if (endDate) {
    query = query.lte("target_date", endDate);
  }

  const { data, error } = await query.order("target_date", { ascending: true });

  if (error) throw error;

  // Aggregate by date (there might be multiple runs per date)
  const dateMap = new Map<string, { count: number; status: string }>();

  for (const run of data || []) {
    if (!run.target_date) continue;

    const existing = dateMap.get(run.target_date);
    if (existing) {
      existing.count += run.documents_new || 0;
      // Keep most recent status, prefer success over failed
      if (run.status === "success") existing.status = "success";
    } else {
      dateMap.set(run.target_date, {
        count: run.documents_new || 0,
        status: run.status || "unknown",
      });
    }
  }

  return Array.from(dateMap.entries()).map(([date, info]) => ({
    date,
    count: info.count,
    status: info.status,
  }));
}

/**
 * Get all scraped dates summary for all sources
 */
export async function getAllScrapedDatesSummary(): Promise<
  Record<string, { dates: string[]; earliest: string | null; latest: string | null }>
> {
  const client = getClient();

  const { data, error } = await client
    .from("scraper_runs")
    .select("source, target_date, status")
    .not("target_date", "is", null)
    .eq("status", "success");

  if (error) throw error;

  const summary: Record<string, { dates: Set<string>; earliest: string | null; latest: string | null }> = {};

  for (const run of data || []) {
    if (!run.target_date) continue;

    if (!summary[run.source]) {
      summary[run.source] = { dates: new Set(), earliest: null, latest: null };
    }

    summary[run.source].dates.add(run.target_date);

    if (!summary[run.source].earliest || run.target_date < summary[run.source].earliest!) {
      summary[run.source].earliest = run.target_date;
    }
    if (!summary[run.source].latest || run.target_date > summary[run.source].latest!) {
      summary[run.source].latest = run.target_date;
    }
  }

  // Convert Sets to arrays
  const result: Record<string, { dates: string[]; earliest: string | null; latest: string | null }> = {};
  for (const [source, info] of Object.entries(summary)) {
    result[source] = {
      dates: Array.from(info.dates).sort(),
      earliest: info.earliest,
      latest: info.latest,
    };
  }

  return result;
}

// ============================================================================
// CLASSIFICATION LOGS
// ============================================================================

/**
 * Create classification log entry
 */
export async function createClassificationLog(log: {
  documentId: string;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
  isOpportunity: boolean;
  confidence: number;
  rawResponse: Json;
}): Promise<void> {
  const client = getClient();

  const { error } = await client.from("classification_logs").insert({
    document_id: log.documentId,
    model_used: log.modelUsed,
    prompt_tokens: log.promptTokens,
    completion_tokens: log.completionTokens,
    is_opportunity: log.isOpportunity,
    confidence: log.confidence,
    raw_response: log.rawResponse,
  });

  if (error) throw error;
}
