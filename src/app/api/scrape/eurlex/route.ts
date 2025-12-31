/**
 * EUR-Lex Scraper API Route
 * POST /api/scrape/eurlex
 * Triggers scraping of the European Union Law Database with auto-classification
 */

import { NextRequest, NextResponse } from "next/server";
import {
  scrapeEURLexRecent,
  scrapeEURLexBySubject,
  scrapeEURLexByDate,
  scrapeEURLexByDateRange,
  PRODUCT_MANDATE_SUBJECTS,
} from "@/lib/scrapers";
import {
  insertOpportunities,
  createScraperRun,
  updateScraperRun,
} from "@/lib/supabase";

export const maxDuration = 60; // Vercel function timeout

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      days = 30,
      date,
      fromDate,
      toDate,
      limit = 100,
      subjects,
      useProductMandateSubjects = false,
      skipClassification = false,
    } = body as {
      days?: number;
      date?: string;
      fromDate?: string;
      toDate?: string;
      limit?: number;
      subjects?: string[];
      useProductMandateSubjects?: boolean;
      skipClassification?: boolean;
    };

    console.log(
      `[API] EUR-Lex scrape requested: days=${days}, fromDate=${fromDate}, toDate=${toDate}, limit=${limit}, skipClassification=${skipClassification}`
    );

    // Target date for tracking
    const targetDate = toDate || date || new Date().toISOString().split("T")[0];

    // Create scraper run record with target_date
    const run = await createScraperRun("eurlex", targetDate);

    let result;
    if (fromDate && toDate) {
      // Scrape date range (preferred method)
      result = await scrapeEURLexByDateRange(new Date(fromDate), new Date(toDate), limit, skipClassification);
    } else if (date) {
      // Scrape specific date (deprecated, uses date range internally)
      result = await scrapeEURLexByDate(new Date(date), limit, skipClassification);
    } else if (subjects && subjects.length > 0) {
      // Search by specific subjects
      result = await scrapeEURLexBySubject(subjects, days, limit, skipClassification);
    } else if (useProductMandateSubjects) {
      // Use predefined product mandate subjects
      result = await scrapeEURLexBySubject(PRODUCT_MANDATE_SUBJECTS, days, limit, skipClassification);
    } else {
      // Scrape all recent regulations
      result = await scrapeEURLexRecent(days, limit, skipClassification);
    }

    // Insert opportunities into database (not documents)
    const dbResult = await insertOpportunities(result.opportunities);

    // Update scraper run with results
    await updateScraperRun(run.id, {
      status: result.success ? "success" : "partial",
      documentsFound: result.stats.found,
      documentsNew: dbResult.inserted, // Now refers to opportunities
      errorMessage: result.errors.length > 0 ? result.errors.join("; ") : undefined,
    });

    return NextResponse.json({
      success: true,
      runId: run.id,
      stats: {
        found: result.stats.found,
        classified: result.stats.classified,
        opportunitiesFound: result.stats.opportunitiesFound,
        scraped: result.stats.scraped,
        failed: result.stats.failed,
        inserted: dbResult.inserted,
        duplicates: dbResult.duplicates,
      },
      classificationDetails: result.classificationDetails,
      errors: [...result.errors, ...dbResult.errors],
    });
  } catch (error) {
    console.error("[API] EUR-Lex scrape error:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: "/api/scrape/eurlex",
    method: "POST",
    description: "Trigger EUR-Lex (EU Law Database) scraping with auto-classification",
    body: {
      fromDate: "string (optional) - Start date for range query (YYYY-MM-DD format)",
      toDate: "string (optional) - End date for range query (YYYY-MM-DD format)",
      days: "number (optional, default: 30) - Number of past days to search (if no dates provided)",
      date: "string (optional, deprecated) - Specific date to scrape (YYYY-MM-DD format)",
      limit: "number (optional, default: 100) - Maximum documents to fetch",
      subjects: "string[] (optional) - Subject keywords to filter by",
      useProductMandateSubjects:
        "boolean (optional) - Use predefined product mandate subjects",
      skipClassification:
        "boolean (optional, default: false) - Skip AI classification (returns empty results)",
    },
    notes: [
      "Uses 2-pass approach: AI classifies titles first, only fetches content for opportunities",
      "Opportunities are stored directly in the opportunities table",
      "Non-opportunities are discarded without fetching full content",
      "Typically reduces documents to fetch by 80-90%",
      "RECOMMENDED: Use fromDate + toDate for date range queries",
      "EU regulations are not published daily - use date ranges for best results",
    ],
    predefinedSubjects: PRODUCT_MANDATE_SUBJECTS,
  });
}
