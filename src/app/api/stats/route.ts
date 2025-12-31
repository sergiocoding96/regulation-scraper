/**
 * Stats API Route
 * GET /api/stats - Get dashboard statistics
 */

import { NextResponse } from "next/server";
import {
  getDocumentStats,
  getOpportunityStats,
  getRecentScraperRuns,
} from "@/lib/supabase";

export async function GET() {
  try {
    const [documentStats, opportunityStats, recentRuns] = await Promise.all([
      getDocumentStats(),
      getOpportunityStats(),
      getRecentScraperRuns(5),
    ]);

    // Calculate totals
    const totalDocuments = documentStats.reduce((sum, s) => sum + s.count, 0);
    const unprocessedDocuments = documentStats.reduce(
      (sum, s) => sum + s.unprocessed,
      0
    );

    return NextResponse.json({
      success: true,
      data: {
        documents: {
          total: totalDocuments,
          unprocessed: unprocessedDocuments,
          bySource: documentStats,
        },
        opportunities: opportunityStats,
        recentRuns: recentRuns.map((run) => ({
          id: run.id,
          source: run.source,
          status: run.status,
          documentsFound: run.documents_found, // Total docs/titles found
          documentsNew: run.documents_new, // Opportunities inserted (after AI classification)
          startedAt: run.started_at,
          completedAt: run.completed_at,
          targetDate: run.target_date,
        })),
      },
    });
  } catch (error) {
    console.error("[API] Error fetching stats:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
