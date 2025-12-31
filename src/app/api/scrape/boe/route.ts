/**
 * BOE Scraper API Route
 * POST /api/scrape/boe
 * Triggers scraping of the Spanish Official Gazette with auto-classification
 */

import { NextRequest, NextResponse } from "next/server";
import { scrapeBOELastDays, scrapeBOEByDate } from "@/lib/scrapers";
import {
  insertOpportunities,
  createScraperRun,
  updateScraperRun,
} from "@/lib/supabase";

export const maxDuration = 60; // Vercel function timeout

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { days = 7, date, skipClassification = false } = body as {
      days?: number;
      date?: string;
      skipClassification?: boolean;
    };

    console.log(
      `[API] BOE scrape requested: days=${days}, date=${date}, skipClassification=${skipClassification}`
    );

    // Determine target date for tracking
    const targetDate = date || new Date().toISOString().split("T")[0];

    // Create scraper run record with target_date
    const run = await createScraperRun("boe", targetDate);

    let result;
    if (date) {
      // Scrape specific date
      result = await scrapeBOEByDate(new Date(date), skipClassification);
    } else {
      // Scrape last N days
      result = await scrapeBOELastDays(days, skipClassification);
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
    console.error("[API] BOE scrape error:", error);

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
    endpoint: "/api/scrape/boe",
    method: "POST",
    description: "Trigger BOE (Spanish Official Gazette) scraping with auto-classification",
    body: {
      days: "number (optional, default: 7) - Number of past days to scrape",
      date: "string (optional) - Specific date to scrape (YYYY-MM-DD format)",
      skipClassification:
        "boolean (optional, default: false) - Skip AI classification (returns empty results)",
    },
    notes: [
      "Uses 2-pass approach: AI classifies titles first, only fetches content for opportunities",
      "Opportunities are stored directly in the opportunities table",
      "Non-opportunities are discarded without fetching full content",
      "Typically reduces documents to fetch by 80-90%",
    ],
  });
}
