/**
 * Scraper Infrastructure - Public Exports
 *
 * This module provides a hybrid fetching strategy that tries direct HTTP
 * requests first and falls back to Scrapfly for difficult sites.
 */

// Hybrid Fetcher - Main fetching logic
export {
  hybridFetch,
  hybridFetchBatch,
  isBlockedResponse,
  type FetchResult,
} from "./hybrid-fetcher";

// Scrapfly Client - Fallback scraping service
export {
  scrapflyFetch,
  isScrapflyConfigured,
  type ScrapflyOptions,
  type ScrapflyResponse,
} from "./scrapfly-client";

// Parser Utilities - HTML parsing with Cheerio
export {
  loadHtml,
  extractText,
  extractTextWithParagraphs,
  extractHref,
  extractAll,
  extractMeta,
  parseDate,
  generateContentHash,
  cleanHtml,
  parseBOEDocument,
  type CheerioAPI,
  type CheerioElement,
  type BOEDocument,
} from "./parser";

// Source Configurations
export {
  SOURCE_CONFIGS,
  SCRAPING_SOURCES,
  PRIORITY_SOURCES,
  BOE_CONFIG,
  EURLEX_CONFIG,
  DGT_CONFIG,
  MITECO_CONFIG,
  INSST_CONFIG,
  CTE_CONFIG,
  AESAN_CONFIG,
  IDAE_CONFIG,
  type SourceConfig,
} from "./sources-config";

// BOE Scraper - Spanish Official Gazette
export {
  scrapeBOEByDate,
  scrapeBOEDateRange,
  scrapeBOELastDays,
  type BOEListItem,
  type BOEScrapeResult,
} from "./boe-scraper";

// EUR-Lex Scraper - European Union Law Database
export {
  scrapeEURLexRecent,
  scrapeEURLexBySubject,
  scrapeEURLexByDate,
  scrapeEURLexByDateRange,
  PRODUCT_MANDATE_SUBJECTS,
  type EURLexDocument,
  type EURLexScrapeResult,
} from "./eurlex-scraper";
