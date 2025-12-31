/**
 * EUR-Lex Scraper - European Union Law Database
 * Uses the official SPARQL API to query EU regulations
 *
 * Uses a 2-pass approach for efficiency:
 * 1. SPARQL query to get document metadata (titles)
 * 2. AI pre-filter to identify relevant documents
 * 3. Only fetch full content for relevant documents
 */

import { hybridFetch } from "./hybrid-fetcher";
import {
  loadHtml,
  extractTextWithParagraphs,
  generateContentHash,
  cleanHtml,
} from "./parser";
import {
  classifyTitlesBatch,
  getOpportunitiesFromTitleClassification,
  TITLE_CLASSIFICATION_THRESHOLDS,
  type TitleClassificationInput,
  type TitleClassificationResult,
} from "@/lib/gemini";
import type { OpportunityInsert } from "@/types/database";

const SPARQL_ENDPOINT = "https://publications.europa.eu/webapi/rdf/sparql";

export interface EURLexDocument {
  celex: string;
  title: string;
  date: string;
  type: string;
  url: string;
}

export interface EURLexScrapeResult {
  success: boolean;
  opportunities: OpportunityInsert[];
  errors: string[];
  stats: {
    found: number;
    classified: number;
    opportunitiesFound: number;
    scraped: number;
    failed: number;
  };
  /** Details about classification results for each document */
  classificationDetails?: TitleClassificationResult[];
}

/**
 * Build SPARQL query for recent regulations
 */
function buildRecentRegulationsQuery(
  startDate: string,
  endDate?: string,
  limit: number = 100
): string {
  const dateFilter = endDate
    ? `FILTER(?date >= "${startDate}"^^xsd:date && ?date <= "${endDate}"^^xsd:date)`
    : `FILTER(?date >= "${startDate}"^^xsd:date)`;

  return `
PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT DISTINCT ?work ?title ?date ?celex ?type
WHERE {
  {
    ?work a cdm:regulation .
    BIND("Regulation" AS ?type)
  } UNION {
    ?work a cdm:directive .
    BIND("Directive" AS ?type)
  } UNION {
    ?work a cdm:decision .
    BIND("Decision" AS ?type)
  }

  ?work cdm:work_date_document ?date .
  ?work cdm:resource_legal_id_celex ?celex .

  OPTIONAL {
    ?work cdm:work_title ?title .
    FILTER(lang(?title) = "es" || lang(?title) = "en")
  }

  ${dateFilter}
}
ORDER BY DESC(?date)
LIMIT ${limit}
  `.trim();
}

/**
 * Build SPARQL query for regulations by subject
 */
function buildSubjectQuery(
  subjects: string[],
  startDate: string,
  limit: number = 50
): string {
  const subjectFilters = subjects
    .map((s) => `CONTAINS(LCASE(STR(?title)), "${s.toLowerCase()}")`)
    .join(" || ");

  return `
PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT DISTINCT ?work ?title ?date ?celex ?type
WHERE {
  {
    ?work a cdm:regulation .
    BIND("Regulation" AS ?type)
  } UNION {
    ?work a cdm:directive .
    BIND("Directive" AS ?type)
  }

  ?work cdm:work_date_document ?date .
  ?work cdm:resource_legal_id_celex ?celex .
  ?work cdm:work_title ?title .

  FILTER(lang(?title) = "es" || lang(?title) = "en")
  FILTER(${subjectFilters})
  FILTER(?date >= "${startDate}"^^xsd:date)
}
ORDER BY DESC(?date)
LIMIT ${limit}
  `.trim();
}

/**
 * Execute SPARQL query against EUR-Lex endpoint
 */
async function executeSparqlQuery(query: string): Promise<EURLexDocument[]> {
  const params = new URLSearchParams({
    query: query,
    format: "application/sparql-results+json",
  });

  const response = await fetch(`${SPARQL_ENDPOINT}?${params.toString()}`, {
    method: "GET",
    headers: {
      Accept: "application/sparql-results+json",
      "User-Agent": "RegulationArbitrageDetector/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`SPARQL query failed: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const documents: EURLexDocument[] = [];

  for (const binding of data.results?.bindings || []) {
    const celex = binding.celex?.value || "";
    const title = binding.title?.value || "";
    const date = binding.date?.value || "";
    const type = binding.type?.value || "Unknown";

    if (celex) {
      documents.push({
        celex,
        title: title || `${type} ${celex}`,
        date,
        type,
        url: `https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:${celex}`,
      });
    }
  }

  return documents;
}

/**
 * Parsed EUR-Lex document data for opportunity creation
 */
interface ParsedEURLexDocument {
  title: string;
  content: string | null;
  publishedDate: string | null;
  sourceUrl: string;
}

/**
 * Fetch full content of an EUR-Lex document
 */
async function fetchEURLexContent(doc: EURLexDocument): Promise<ParsedEURLexDocument> {
  // Try to fetch the HTML version
  const htmlUrl = `https://eur-lex.europa.eu/legal-content/ES/TXT/HTML/?uri=CELEX:${doc.celex}`;

  const result = await hybridFetch(htmlUrl, { timeout: 30000 });

  if (!result.success) {
    // Return with just metadata if content fetch fails
    return {
      title: doc.title,
      content: null,
      publishedDate: doc.date ? doc.date.split("T")[0] : null,
      sourceUrl: doc.url,
    };
  }

  const $ = loadHtml(result.html);
  cleanHtml($);

  // Extract main content from EUR-Lex page
  const contentSelectors = [
    "#TexteOnly",
    ".eli-main-title + div",
    "#document1",
    ".texte",
    "article",
    "main",
  ];

  let content = "";
  for (const selector of contentSelectors) {
    content = extractTextWithParagraphs($, selector);
    if (content.length > 200) break;
  }

  // If still no content, try getting all text
  if (content.length < 200) {
    content = extractTextWithParagraphs($, "body");
  }

  return {
    title: doc.title,
    content: content || null,
    publishedDate: doc.date ? doc.date.split("T")[0] : null,
    sourceUrl: doc.url,
  };
}

/**
 * Scrape EUR-Lex for recent regulations
 * Uses 2-pass approach: AI classifies titles, then fetches content only for opportunities
 *
 * @param days - Number of days to look back
 * @param limit - Maximum documents to fetch from SPARQL
 * @param skipClassification - If true, skip AI classification (returns empty - use for testing only)
 */
export async function scrapeEURLexRecent(
  days: number = 30,
  limit: number = 100,
  skipClassification: boolean = false
): Promise<EURLexScrapeResult> {
  const result: EURLexScrapeResult = {
    success: false,
    opportunities: [],
    errors: [],
    stats: { found: 0, classified: 0, opportunitiesFound: 0, scraped: 0, failed: 0 },
    classificationDetails: [],
  };

  try {
    // Calculate start date
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const startDateStr = startDate.toISOString().split("T")[0];

    console.log(`[EUR-Lex] Querying regulations since ${startDateStr}`);

    // Step 1: Execute SPARQL query to get document metadata (titles only)
    const query = buildRecentRegulationsQuery(startDateStr, undefined, limit);
    const eurLexDocs = await executeSparqlQuery(query);

    result.stats.found = eurLexDocs.length;
    console.log(`[EUR-Lex] Found ${eurLexDocs.length} documents`);

    if (eurLexDocs.length === 0) {
      result.success = true;
      return result;
    }

    // Step 2: AI Classification on titles
    if (skipClassification) {
      console.log(`[EUR-Lex] Skipping classification - returning empty results`);
      result.success = true;
      return result;
    }

    console.log(`[EUR-Lex] Running AI classification on ${eurLexDocs.length} titles...`);

    // Prepare documents for classification
    const docsForClassification: TitleClassificationInput[] = eurLexDocs.map((doc) => ({
      id: doc.celex,
      title: doc.title,
    }));

    // Run AI classification
    const classificationResults = await classifyTitlesBatch(docsForClassification);
    result.classificationDetails = classificationResults;
    result.stats.classified = classificationResults.length;

    // Get only opportunities above threshold
    const opportunities = getOpportunitiesFromTitleClassification(classificationResults);
    result.stats.opportunitiesFound = opportunities.length;

    console.log(
      `[EUR-Lex] Classification complete: ${opportunities.length}/${eurLexDocs.length} classified as opportunities`
    );

    if (opportunities.length === 0) {
      console.log(`[EUR-Lex] No opportunities found after classification`);
      result.success = true;
      return result;
    }

    // Create map for quick lookup of classification results
    const classificationMap = new Map<string, TitleClassificationResult>();
    for (const opp of opportunities) {
      classificationMap.set(opp.id, opp);
    }

    // Get the docs that are opportunities
    const opportunityDocs = eurLexDocs.filter((doc) => classificationMap.has(doc.celex));

    // Step 3: Fetch content only for opportunities (with rate limiting)
    console.log(`[EUR-Lex] Fetching content for ${opportunityDocs.length} opportunities...`);

    for (const doc of opportunityDocs) {
      try {
        console.log(`[EUR-Lex] Fetching opportunity: ${doc.celex}`);

        const docData = await fetchEURLexContent(doc);
        const classification = classificationMap.get(doc.celex);

        // Create opportunity insert object
        const opportunity: OpportunityInsert = {
          title: docData.title || doc.title,
          status: "new",
          summary: docData.content?.substring(0, 500) || null, // First 500 chars as summary
          product_description: classification?.productHint || null,
          filter_confidence: classification?.confidence || 0,
          geographic_scope: "European Union", // EUR-Lex is EU law
        };

        result.opportunities.push(opportunity);
        result.stats.scraped++;

        // Rate limiting
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        result.errors.push(
          `Error fetching ${doc.celex}: ${error instanceof Error ? error.message : "Unknown error"}`
        );
        result.stats.failed++;
      }
    }

    result.success = true;
  } catch (error) {
    result.errors.push(
      `EUR-Lex scraper error: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }

  return result;
}

/**
 * Scrape EUR-Lex for regulations matching specific subjects
 * Useful subjects: "vehículo", "seguridad", "emisiones", "energía", "construcción"
 * Uses 2-pass approach with AI classification
 *
 * @param subjects - Subject keywords to filter by
 * @param days - Number of days to look back
 * @param limit - Maximum documents to fetch
 * @param skipClassification - If true, skip AI classification (returns empty)
 */
export async function scrapeEURLexBySubject(
  subjects: string[],
  days: number = 90,
  limit: number = 50,
  skipClassification: boolean = false
): Promise<EURLexScrapeResult> {
  const result: EURLexScrapeResult = {
    success: false,
    opportunities: [],
    errors: [],
    stats: { found: 0, classified: 0, opportunitiesFound: 0, scraped: 0, failed: 0 },
    classificationDetails: [],
  };

  try {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const startDateStr = startDate.toISOString().split("T")[0];

    console.log(`[EUR-Lex] Searching for subjects: ${subjects.join(", ")}`);

    const query = buildSubjectQuery(subjects, startDateStr, limit);
    const eurLexDocs = await executeSparqlQuery(query);

    result.stats.found = eurLexDocs.length;
    console.log(`[EUR-Lex] Found ${eurLexDocs.length} matching documents`);

    if (eurLexDocs.length === 0) {
      result.success = true;
      return result;
    }

    // AI Classification
    if (skipClassification) {
      console.log(`[EUR-Lex] Skipping classification - returning empty results`);
      result.success = true;
      return result;
    }

    console.log(`[EUR-Lex] Running AI classification on ${eurLexDocs.length} titles...`);

    const docsForClassification: TitleClassificationInput[] = eurLexDocs.map((doc) => ({
      id: doc.celex,
      title: doc.title,
    }));

    const classificationResults = await classifyTitlesBatch(docsForClassification);
    result.classificationDetails = classificationResults;
    result.stats.classified = classificationResults.length;

    const opportunities = getOpportunitiesFromTitleClassification(classificationResults);
    result.stats.opportunitiesFound = opportunities.length;

    console.log(
      `[EUR-Lex] Classification complete: ${opportunities.length}/${eurLexDocs.length} classified as opportunities`
    );

    if (opportunities.length === 0) {
      result.success = true;
      return result;
    }

    const classificationMap = new Map<string, TitleClassificationResult>();
    for (const opp of opportunities) {
      classificationMap.set(opp.id, opp);
    }

    const opportunityDocs = eurLexDocs.filter((doc) => classificationMap.has(doc.celex));

    // Fetch content only for opportunities
    for (const doc of opportunityDocs) {
      try {
        console.log(`[EUR-Lex] Fetching ${doc.celex}`);

        const docData = await fetchEURLexContent(doc);
        const classification = classificationMap.get(doc.celex);

        const opportunity: OpportunityInsert = {
          title: docData.title || doc.title,
          status: "new",
          summary: docData.content?.substring(0, 500) || null,
          product_description: classification?.productHint || null,
          filter_confidence: classification?.confidence || 0,
          geographic_scope: "European Union",
        };

        result.opportunities.push(opportunity);
        result.stats.scraped++;

        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        result.errors.push(
          `Error fetching ${doc.celex}: ${error instanceof Error ? error.message : "Unknown error"}`
        );
        result.stats.failed++;
      }
    }

    result.success = true;
  } catch (error) {
    result.errors.push(
      `EUR-Lex subject search error: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }

  return result;
}

/**
 * Scrape EUR-Lex for regulations within a date range
 * This is the preferred method as EU doesn't publish regulations daily
 * Uses 2-pass approach with AI classification
 *
 * @param fromDate - Start date of range
 * @param toDate - End date of range
 * @param limit - Maximum documents to fetch
 * @param skipClassification - If true, skip AI classification (returns empty)
 */
export async function scrapeEURLexByDateRange(
  fromDate: Date,
  toDate: Date,
  limit: number = 100,
  skipClassification: boolean = false
): Promise<EURLexScrapeResult> {
  const result: EURLexScrapeResult = {
    success: false,
    opportunities: [],
    errors: [],
    stats: { found: 0, classified: 0, opportunitiesFound: 0, scraped: 0, failed: 0 },
    classificationDetails: [],
  };

  try {
    const fromDateStr = fromDate.toISOString().split("T")[0];
    const toDateStr = toDate.toISOString().split("T")[0];

    console.log(`[EUR-Lex] Querying regulations from ${fromDateStr} to ${toDateStr}`);

    // Step 1: Execute SPARQL query for date range (titles only)
    const query = buildRecentRegulationsQuery(fromDateStr, toDateStr, limit);
    const eurLexDocs = await executeSparqlQuery(query);

    result.stats.found = eurLexDocs.length;
    console.log(`[EUR-Lex] Found ${eurLexDocs.length} documents in range ${fromDateStr} to ${toDateStr}`);

    if (eurLexDocs.length === 0) {
      result.success = true;
      return result;
    }

    // Step 2: AI Classification
    if (skipClassification) {
      console.log(`[EUR-Lex] Skipping classification - returning empty results`);
      result.success = true;
      return result;
    }

    console.log(`[EUR-Lex] Running AI classification on ${eurLexDocs.length} titles...`);

    const docsForClassification: TitleClassificationInput[] = eurLexDocs.map((doc) => ({
      id: doc.celex,
      title: doc.title,
    }));

    const classificationResults = await classifyTitlesBatch(docsForClassification);
    result.classificationDetails = classificationResults;
    result.stats.classified = classificationResults.length;

    const opportunities = getOpportunitiesFromTitleClassification(classificationResults);
    result.stats.opportunitiesFound = opportunities.length;

    console.log(
      `[EUR-Lex] Classification complete: ${opportunities.length}/${eurLexDocs.length} classified as opportunities`
    );

    if (opportunities.length === 0) {
      result.success = true;
      return result;
    }

    const classificationMap = new Map<string, TitleClassificationResult>();
    for (const opp of opportunities) {
      classificationMap.set(opp.id, opp);
    }

    const opportunityDocs = eurLexDocs.filter((doc) => classificationMap.has(doc.celex));

    // Step 3: Fetch content only for opportunities
    console.log(`[EUR-Lex] Fetching content for ${opportunityDocs.length} opportunities...`);

    for (const doc of opportunityDocs) {
      try {
        console.log(`[EUR-Lex] Fetching content for ${doc.celex}`);

        const docData = await fetchEURLexContent(doc);
        const classification = classificationMap.get(doc.celex);

        const opportunity: OpportunityInsert = {
          title: docData.title || doc.title,
          status: "new",
          summary: docData.content?.substring(0, 500) || null,
          product_description: classification?.productHint || null,
          filter_confidence: classification?.confidence || 0,
          geographic_scope: "European Union",
        };

        result.opportunities.push(opportunity);
        result.stats.scraped++;

        // Rate limiting
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        result.errors.push(
          `Error fetching ${doc.celex}: ${error instanceof Error ? error.message : "Unknown error"}`
        );
        result.stats.failed++;
      }
    }

    result.success = true;
  } catch (error) {
    result.errors.push(
      `EUR-Lex scraper error: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }

  return result;
}

/**
 * Scrape EUR-Lex for regulations on a specific date
 * @deprecated Use scrapeEURLexByDateRange instead for better results
 */
export async function scrapeEURLexByDate(
  date: Date,
  limit: number = 100,
  skipClassification: boolean = false
): Promise<EURLexScrapeResult> {
  // Single date queries now use date range with same start/end
  return scrapeEURLexByDateRange(date, date, limit, skipClassification);
}

// Predefined subject searches for product mandates
export const PRODUCT_MANDATE_SUBJECTS = [
  "vehículo",
  "vehicle",
  "seguridad",
  "safety",
  "emisiones",
  "emissions",
  "energía",
  "energy",
  "construcción",
  "construction",
  "etiquetado",
  "labeling",
  "homologación",
  "type-approval",
  "certificación",
  "certification",
];
