/**
 * Scraped Dates API Route
 * GET /api/scraped-dates - Get scraped dates for calendar heatmap
 */

import { NextRequest, NextResponse } from "next/server";
import { getScrapedDatesBySource, getAllScrapedDatesSummary } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = searchParams.get("source");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    if (source) {
      // Get dates for a specific source
      const dates = await getScrapedDatesBySource(
        source,
        startDate || undefined,
        endDate || undefined
      );

      return NextResponse.json({
        success: true,
        source,
        dates,
      });
    } else {
      // Get summary for all sources
      const summary = await getAllScrapedDatesSummary();

      return NextResponse.json({
        success: true,
        summary,
      });
    }
  } catch (error) {
    console.error("[API] Scraped dates error:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
