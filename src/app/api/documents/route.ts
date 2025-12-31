/**
 * Documents API Route
 * GET /api/documents - List documents with stats
 */

import { NextRequest, NextResponse } from "next/server";
import { getRecentDocuments, getDocumentStats, deleteDocumentsBySource } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get("limit")
      ? parseInt(searchParams.get("limit")!)
      : 50;
    const includeStats = searchParams.get("stats") === "true";

    const documents = await getRecentDocuments(limit);

    const response: {
      success: boolean;
      data: typeof documents;
      count: number;
      stats?: Awaited<ReturnType<typeof getDocumentStats>>;
    } = {
      success: true,
      data: documents,
      count: documents.length,
    };

    if (includeStats) {
      response.stats = await getDocumentStats();
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error("[API] Error fetching documents:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = searchParams.get("source");

    if (!source) {
      return NextResponse.json(
        { success: false, error: "Source parameter is required" },
        { status: 400 }
      );
    }

    console.log(`[API] Deleting documents for source: ${source}`);
    const deleted = await deleteDocumentsBySource(source);

    return NextResponse.json({
      success: true,
      deleted,
      message: `Deleted ${deleted} documents from source "${source}"`,
    });
  } catch (error) {
    console.error("[API] Delete documents error:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
