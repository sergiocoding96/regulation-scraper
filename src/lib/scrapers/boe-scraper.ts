/**
 * BOE Scraper - Boletín Oficial del Estado
 * Scrapes the Spanish Official Gazette for regulatory documents
 *
 * Uses a 2-pass approach for efficiency:
 * 1. Fetch index and extract titles
 * 2. AI pre-filter to identify relevant documents
 * 3. Only fetch full content for relevant documents
 */

import { hybridFetch } from "./hybrid-fetcher";
import {
  loadHtml,
  extractText,
  extractTextWithParagraphs,
  parseDate,
  generateContentHash,
  cleanHtml,
} from "./parser";
import { BOE_CONFIG } from "./sources-config";
import {
  classifyTitlesBatch,
  getOpportunitiesFromTitleClassification,
  TITLE_CLASSIFICATION_THRESHOLDS,
  type TitleClassificationInput,
  type TitleClassificationResult,
} from "@/lib/gemini";
import type { OpportunityInsert } from "@/types/database";

export interface BOEListItem {
  boeId: string;
  title: string;
  section: string;
  department: string;
  url: string;
  pdfUrl?: string;
}

export interface BOEScrapeResult {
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
 * Build BOE daily index URL for a specific date
 */
function buildBOEIndexUrl(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `https://www.boe.es/boe/dias/${year}/${month}/${day}/`;
}

/**
 * Build BOE document URL from BOE ID
 */
function buildBOEDocumentUrl(boeId: string): string {
  return `https://www.boe.es/diario_boe/txt.php?id=${boeId}`;
}

/**
 * Parse BOE daily index page to extract document list
 *
 * BOE HTML structure (as of 2024):
 * - Documents are in plain <li> elements with no classes/IDs
 * - Each <li> contains a <p> with the title
 * - Nested <ul> contains links to PDF and "Otros formatos" (txt)
 * - BOE ID is in the href: /boe/dias/.../pdfs/BOE-A-2024-12345.pdf
 */
function parseBOEIndex(html: string, date: Date): BOEListItem[] {
  const $ = loadHtml(html);
  const items: BOEListItem[] = [];
  const seenIds = new Set<string>();

  // Track current section and department as we traverse
  let currentSection = "";
  let currentDepartment = "";

  // Find all links that contain BOE IDs
  $('a[href*="BOE-"]').each((_, linkEl) => {
    const $link = $(linkEl);
    const href = $link.attr("href") || "";

    // Extract BOE ID from href (e.g., BOE-A-2024-26599)
    const boeMatch = href.match(/(BOE-[A-Z]-\d{4}-\d+)/i);
    if (!boeMatch) return;

    const boeId = boeMatch[1];

    // Skip if we've already seen this document (PDF and txt links point to same doc)
    if (seenIds.has(boeId)) return;
    seenIds.add(boeId);

    // Find the outer <li class="dispo"> that contains the document
    // Structure: <li class="dispo"><p>Title</p><div class="enlacesDoc"><ul>...</ul></div></li>
    const $docLi = $link.closest("li.dispo");
    if (!$docLi.length) return;

    // Extract title from <p> which is a direct child of the outer <li>
    const $titleP = $docLi.children("p").first();
    let title = "";

    if ($titleP.length) {
      title = $titleP.text().trim();
    }

    // Fallback: get text from <li> excluding nested elements
    if (!title) {
      title = $docLi.clone().children("div, ul").remove().end().text().trim();
    }

    // Skip if no meaningful title
    if (!title || title.length < 10) return;

    // Try to find section by looking for parent h3/h4 headers
    const $prevH3 = $docLi.prevAll("h3").first();
    const $prevH4 = $docLi.prevAll("h4").first();

    if ($prevH3.length) {
      currentSection = $prevH3.text().trim();
    }
    if ($prevH4.length) {
      currentDepartment = $prevH4.text().trim();
    }

    // Also check parent elements for section headers
    $docLi.parents().each((_, parent) => {
      const $parent = $(parent);
      const $h3 = $parent.find("> h3").first();
      const $h4 = $parent.find("> h4").first();
      if ($h3.length && !currentSection) {
        currentSection = $h3.text().trim();
      }
      if ($h4.length && !currentDepartment) {
        currentDepartment = $h4.text().trim();
      }
    });

    items.push({
      boeId,
      title,
      section: currentSection,
      department: currentDepartment,
      url: buildBOEDocumentUrl(boeId),
      pdfUrl: `https://www.boe.es/boe/dias/${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}/pdfs/${boeId}.pdf`,
    });
  });

  return items;
}

/**
 * Parsed BOE document data for opportunity creation
 */
interface ParsedBOEDocument {
  title: string;
  content: string | null;
  publishedDate: string | null;
  sourceUrl: string;
}

/**
 * Parse individual BOE document page to extract content
 */
function parseBOEDocument(html: string, item: BOEListItem): ParsedBOEDocument {
  const $ = loadHtml(html);

  // Clean the HTML first
  cleanHtml($);

  // Extract the main content
  const contentSelectors = [
    "#textoxslt",
    ".documento-texto",
    ".texto",
    "#texto",
    "article",
    "main",
  ];

  let content = "";
  for (const selector of contentSelectors) {
    content = extractTextWithParagraphs($, selector);
    if (content.length > 100) break;
  }

  // Extract published date from the document
  let publishedDate: string | null = null;
  const dateText = extractText($, ".fecha-publicacion, .metadatos .fecha, time");
  if (dateText) {
    const parsed = parseDate(dateText);
    if (parsed) {
      publishedDate = parsed.toISOString().split("T")[0];
    }
  }

  // If no date found in document, try to extract from BOE ID (BOE-A-2024-12345)
  if (!publishedDate) {
    const yearMatch = item.boeId.match(/BOE-[A-Z]-(\d{4})/);
    if (yearMatch) {
      // We'll use the current date as approximation
      publishedDate = new Date().toISOString().split("T")[0];
    }
  }

  return {
    title: item.title,
    content: content || null,
    publishedDate,
    sourceUrl: item.url,
  };
}

/**
 * Scrape BOE documents for a specific date
 * Uses 2-pass approach: AI classifies titles, then fetches content only for opportunities
 *
 * @param date - Date to scrape
 * @param skipClassification - If true, skip AI classification (returns empty - use for testing only)
 */
export async function scrapeBOEByDate(
  date: Date,
  skipClassification: boolean = false
): Promise<BOEScrapeResult> {
  const result: BOEScrapeResult = {
    success: false,
    opportunities: [],
    errors: [],
    stats: { found: 0, classified: 0, opportunitiesFound: 0, scraped: 0, failed: 0 },
    classificationDetails: [],
  };

  try {
    // Step 1: Fetch the daily index
    const indexUrl = buildBOEIndexUrl(date);
    console.log(`[BOE] Fetching index for ${date.toISOString().split("T")[0]}: ${indexUrl}`);

    const indexResult = await hybridFetch(indexUrl);

    if (!indexResult.success) {
      result.errors.push(`Failed to fetch BOE index: ${indexResult.error}`);
      return result;
    }

    // Step 2: Parse the index to get document list (titles only)
    const items = parseBOEIndex(indexResult.html, date);
    result.stats.found = items.length;
    console.log(`[BOE] Found ${items.length} documents in index`);

    if (items.length === 0) {
      result.success = true;
      return result;
    }

    // Step 3: AI Classification on titles
    if (skipClassification) {
      console.log(`[BOE] Skipping classification - returning empty results`);
      result.success = true;
      return result;
    }

    console.log(`[BOE] Running AI classification on ${items.length} titles...`);

    // Prepare documents for classification
    const docsForClassification: TitleClassificationInput[] = items.map((item) => ({
      id: item.boeId,
      title: item.title,
    }));

    // Run AI classification
    const classificationResults = await classifyTitlesBatch(docsForClassification);
    result.classificationDetails = classificationResults;
    result.stats.classified = classificationResults.length;

    // Get only opportunities above threshold
    const opportunities = getOpportunitiesFromTitleClassification(classificationResults);
    result.stats.opportunitiesFound = opportunities.length;

    console.log(
      `[BOE] Classification complete: ${opportunities.length}/${items.length} classified as opportunities`
    );

    if (opportunities.length === 0) {
      console.log(`[BOE] No opportunities found after classification`);
      result.success = true;
      return result;
    }

    // Create map for quick lookup of classification results
    const classificationMap = new Map<string, TitleClassificationResult>();
    for (const opp of opportunities) {
      classificationMap.set(opp.id, opp);
    }

    // Get the items that are opportunities
    const opportunityItems = items.filter((item) => classificationMap.has(item.boeId));

    // Step 4: Fetch content only for opportunities (with rate limiting)
    console.log(`[BOE] Fetching content for ${opportunityItems.length} opportunities...`);

    for (const item of opportunityItems) {
      try {
        console.log(`[BOE] Fetching opportunity: ${item.boeId}`);

        const docResult = await hybridFetch(item.url);

        if (!docResult.success) {
          result.errors.push(`Failed to fetch ${item.boeId}: ${docResult.error}`);
          result.stats.failed++;
          continue;
        }

        // Parse document content
        const docData = parseBOEDocument(docResult.html, item);
        const classification = classificationMap.get(item.boeId);

        // Create opportunity insert object
        const opportunity: OpportunityInsert = {
          title: docData.title || item.title,
          status: "new",
          summary: docData.content?.substring(0, 500) || null, // First 500 chars as summary
          product_description: classification?.productHint || null,
          filter_confidence: classification?.confidence || 0,
          geographic_scope: "Spain", // BOE is Spanish law
          // Note: document_id will be null since we're not storing in documents table
        };

        result.opportunities.push(opportunity);
        result.stats.scraped++;

        // Rate limiting: wait between requests
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        result.errors.push(
          `Error processing ${item.boeId}: ${error instanceof Error ? error.message : "Unknown error"}`
        );
        result.stats.failed++;
      }
    }

    result.success = true;
  } catch (error) {
    result.errors.push(
      `BOE scraper error: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }

  return result;
}

/**
 * Scrape BOE documents for a date range
 */
export async function scrapeBOEDateRange(
  startDate: Date,
  endDate: Date,
  skipClassification: boolean = false
): Promise<BOEScrapeResult> {
  const allResults: BOEScrapeResult = {
    success: true,
    opportunities: [],
    errors: [],
    stats: { found: 0, classified: 0, opportunitiesFound: 0, scraped: 0, failed: 0 },
    classificationDetails: [],
  };

  const currentDate = new Date(startDate);

  while (currentDate <= endDate) {
    // Skip weekends (BOE doesn't publish on weekends)
    const dayOfWeek = currentDate.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      const dayResult = await scrapeBOEByDate(new Date(currentDate), skipClassification);

      allResults.opportunities.push(...dayResult.opportunities);
      allResults.errors.push(...dayResult.errors);
      allResults.stats.found += dayResult.stats.found;
      allResults.stats.classified += dayResult.stats.classified;
      allResults.stats.opportunitiesFound += dayResult.stats.opportunitiesFound;
      allResults.stats.scraped += dayResult.stats.scraped;
      allResults.stats.failed += dayResult.stats.failed;

      if (dayResult.classificationDetails) {
        allResults.classificationDetails?.push(...dayResult.classificationDetails);
      }

      if (!dayResult.success) {
        allResults.success = false;
      }

      // Rate limiting between days
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    currentDate.setDate(currentDate.getDate() + 1);
  }

  return allResults;
}

/**
 * Scrape BOE for the last N days
 */
export async function scrapeBOELastDays(
  days: number = 7,
  skipClassification: boolean = false
): Promise<BOEScrapeResult> {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  return scrapeBOEDateRange(startDate, endDate, skipClassification);
}
