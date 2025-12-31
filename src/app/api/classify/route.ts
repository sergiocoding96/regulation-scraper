/**
 * Classification API Route
 * POST /api/classify
 * Runs AI classification on unprocessed documents
 */

import { NextRequest, NextResponse } from "next/server";
import {
  classifyDocument,
  isGeminiConfigured,
  type ClassificationResult,
} from "@/lib/gemini";
import {
  getUnprocessedDocuments,
  markDocumentProcessed,
  insertOpportunity,
  createClassificationLog,
} from "@/lib/supabase";
import type { OpportunityInsert, Json } from "@/types/database";

export const maxDuration = 60; // Vercel function timeout

/**
 * Calculate deterministic scores based on extracted data
 */
function calculateScores(extraction: ClassificationResult["extraction"]) {
  if (!extraction) return null;

  // Lead time score (based on deadline)
  let leadTimeScore = 5; // Default
  if (extraction.deadline.date) {
    const deadline = new Date(extraction.deadline.date);
    const now = new Date();
    const monthsUntil = Math.floor(
      (deadline.getTime() - now.getTime()) / (30 * 24 * 60 * 60 * 1000)
    );

    if (monthsUntil > 24) leadTimeScore = 10;
    else if (monthsUntil > 18) leadTimeScore = 9;
    else if (monthsUntil > 12) leadTimeScore = 8;
    else if (monthsUntil > 9) leadTimeScore = 7;
    else if (monthsUntil > 6) leadTimeScore = 5;
    else if (monthsUntil > 3) leadTimeScore = 3;
    else if (monthsUntil > 0) leadTimeScore = 1;
    else leadTimeScore = 0;
  }

  // Market size score
  let marketSizeScore = 3; // Default
  const units = extraction.market_scope.estimated_units;
  if (units) {
    if (units >= 10_000_000) marketSizeScore = 10;
    else if (units >= 1_000_000) marketSizeScore = 9;
    else if (units >= 500_000) marketSizeScore = 8;
    else if (units >= 100_000) marketSizeScore = 7;
    else if (units >= 50_000) marketSizeScore = 6;
    else if (units >= 10_000) marketSizeScore = 5;
    else if (units >= 1_000) marketSizeScore = 3;
    else marketSizeScore = 1;
  }

  return { leadTimeScore, marketSizeScore };
}

/**
 * Convert classification result to opportunity insert
 */
function toOpportunityInsert(
  documentId: string,
  result: ClassificationResult
): OpportunityInsert | null {
  if (!result.isOpportunity || !result.extraction) return null;

  const extraction = result.extraction;
  const scoring = result.scoring;
  const deterministicScores = calculateScores(extraction);

  // Calculate total score using weights
  const weights = {
    leadTime: 0.25,
    marketSize: 0.25,
    importFeasibility: 0.2,
    marginPotential: 0.15,
    competition: 0.15,
  };

  const leadTimeScore = deterministicScores?.leadTimeScore || 5;
  const marketSizeScore = deterministicScores?.marketSizeScore || 3;
  const importFeasibilityScore = scoring?.import_feasibility.score || 5;
  const marginPotentialScore = scoring?.margin_potential.score || 5;
  const competitionScore = scoring?.competition.score || 5;

  const totalScore =
    leadTimeScore * weights.leadTime +
    marketSizeScore * weights.marketSize +
    importFeasibilityScore * weights.importFeasibility +
    marginPotentialScore * weights.marginPotential +
    competitionScore * weights.competition;

  return {
    document_id: documentId,
    title: extraction.title,
    summary: extraction.summary,
    deadline_date: extraction.deadline.date,
    product_description: extraction.product_requirements.description,
    technical_specs: extraction.product_requirements.technical_specs,
    certification_requirements: extraction.product_requirements.certifications_needed,
    affected_population: extraction.market_scope.who_must_comply,
    market_size_estimate: extraction.market_scope.estimated_units,
    geographic_scope: extraction.market_scope.geographic_scope,
    lead_time_score: leadTimeScore,
    market_size_score: marketSizeScore,
    import_feasibility_score: importFeasibilityScore,
    margin_potential_score: marginPotentialScore,
    competition_score: competitionScore,
    total_score: totalScore,
    score_explanation: scoring
      ? `Import: ${scoring.import_feasibility.reasoning}. Margin: ${scoring.margin_potential.reasoning}. Competition: ${scoring.competition.reasoning}`
      : null,
    filter_confidence: result.filterConfidence,
    extraction_confidence: result.extractionConfidence,
    alibaba_queries: extraction.alibaba_search_queries,
    status: "new",
  };
}

export async function POST(request: NextRequest) {
  try {
    // Check if Gemini is configured
    if (!isGeminiConfigured()) {
      return NextResponse.json(
        { success: false, error: "Gemini API not configured" },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { limit = 10 } = body as { limit?: number };

    console.log(`[API] Classification requested: limit=${limit}`);

    // Get unprocessed documents
    const documents = await getUnprocessedDocuments(limit);

    if (documents.length === 0) {
      return NextResponse.json({
        success: true,
        message: "No unprocessed documents found",
        stats: { processed: 0, opportunities: 0 },
      });
    }

    console.log(`[API] Found ${documents.length} unprocessed documents`);

    const stats = {
      processed: 0,
      opportunities: 0,
      errors: 0,
    };

    const results: Array<{
      documentId: string;
      title: string;
      isOpportunity: boolean;
      confidence: number;
      opportunityId?: string;
    }> = [];

    // Process each document
    for (const doc of documents) {
      if (!doc.content) {
        await markDocumentProcessed(doc.id);
        stats.processed++;
        continue;
      }

      try {
        console.log(`[API] Classifying document: ${doc.id}`);

        const classificationResult = await classifyDocument(doc.content);

        // Log classification
        await createClassificationLog({
          documentId: doc.id,
          modelUsed: "gemini-2.0-flash-exp",
          promptTokens: classificationResult.usage?.filterTokens || 0,
          completionTokens:
            (classificationResult.usage?.extractionTokens || 0) +
            (classificationResult.usage?.scoringTokens || 0),
          isOpportunity: classificationResult.isOpportunity,
          confidence: classificationResult.filterConfidence,
          rawResponse: JSON.parse(JSON.stringify(classificationResult)) as Json,
        });

        // Create opportunity if classified as one
        let opportunityId: string | undefined;
        if (classificationResult.isOpportunity) {
          const opportunityData = toOpportunityInsert(doc.id, classificationResult);
          if (opportunityData) {
            const opportunity = await insertOpportunity(opportunityData);
            opportunityId = opportunity.id;
            stats.opportunities++;
          }
        }

        // Mark document as processed
        await markDocumentProcessed(doc.id);
        stats.processed++;

        results.push({
          documentId: doc.id,
          title: doc.title || "Untitled",
          isOpportunity: classificationResult.isOpportunity,
          confidence: classificationResult.filterConfidence,
          opportunityId,
        });

        // Rate limiting between classifications
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (error) {
        console.error(`[API] Error classifying document ${doc.id}:`, error);
        stats.errors++;
      }
    }

    return NextResponse.json({
      success: true,
      stats,
      results,
    });
  } catch (error) {
    console.error("[API] Classification error:", error);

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
    endpoint: "/api/classify",
    method: "POST",
    description:
      "Run AI classification on unprocessed documents to identify opportunities",
    body: {
      limit: "number (optional, default: 10) - Maximum documents to process",
    },
    notes: [
      "Requires GEMINI_API_KEY environment variable",
      "Processes documents that have content but are not yet processed",
      "Creates opportunities for documents classified as product mandates",
    ],
  });
}
