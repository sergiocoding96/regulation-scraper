/**
 * Opportunities API Route
 * GET /api/opportunities - List opportunities
 * POST /api/opportunities - Create new opportunity
 */

import { NextRequest, NextResponse } from "next/server";
import {
  getOpportunities,
  insertOpportunity,
  getOpportunityStats,
} from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || undefined;
    const minScore = searchParams.get("minScore")
      ? parseFloat(searchParams.get("minScore")!)
      : undefined;
    const limit = searchParams.get("limit")
      ? parseInt(searchParams.get("limit")!)
      : 50;
    const includeStats = searchParams.get("stats") === "true";

    const opportunities = await getOpportunities({ status, minScore, limit });

    const response: {
      success: boolean;
      data: typeof opportunities;
      count: number;
      stats?: Awaited<ReturnType<typeof getOpportunityStats>>;
    } = {
      success: true,
      data: opportunities,
      count: opportunities.length,
    };

    if (includeStats) {
      response.stats = await getOpportunityStats();
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error("[API] Error fetching opportunities:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    if (!body.title) {
      return NextResponse.json(
        { success: false, error: "Title is required" },
        { status: 400 }
      );
    }

    const opportunity = await insertOpportunity(body);

    return NextResponse.json({
      success: true,
      data: opportunity,
    });
  } catch (error) {
    console.error("[API] Error creating opportunity:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
