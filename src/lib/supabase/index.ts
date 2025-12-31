/**
 * Supabase Module - Public Exports
 */

export { supabase, createServerClient } from "./client";

export {
  // Documents
  insertDocuments,
  getUnprocessedDocuments,
  markDocumentProcessed,
  getDocumentStats,
  getRecentDocuments,
  deleteDocumentsBySource,
  resetDocumentsProcessedFlag,
  // Opportunities
  insertOpportunity,
  insertOpportunities,
  getOpportunities,
  getOpportunityById,
  updateOpportunityStatus,
  getOpportunityStats,
  // Scraper Runs
  createScraperRun,
  updateScraperRun,
  getRecentScraperRuns,
  getScrapedDatesBySource,
  getAllScrapedDatesSummary,
  // Classification Logs
  createClassificationLog,
} from "./queries";
