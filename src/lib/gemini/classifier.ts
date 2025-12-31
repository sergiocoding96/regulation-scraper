/**
 * AI Classification Pipeline
 * Two-stage classification: Filter -> Extract
 */

import {
  getGeminiFlash,
  generateContent,
  isGeminiConfigured,
  type GenerationResult,
} from "./client";
import {
  buildFilterPrompt,
  buildExtractionPrompt,
  buildScoringPrompt,
  buildTitlePrefilterPrompt,
  buildTitleClassificationPrompt,
  type TitlePrefilterDocument,
  type TitleClassificationInput,
} from "./prompts";

/**
 * Filter Result - Stage 1 output
 */
export interface FilterResult {
  is_opportunity: boolean;
  confidence: number;
  reasoning: string;
  key_phrases: string[];
  product_hint?: string;
}

/**
 * Extraction Result - Stage 2 output
 */
export interface ExtractionResult {
  title: string;
  summary: string;
  deadline: {
    date: string | null;
    description: string;
  };
  product_requirements: {
    description: string;
    technical_specs: string[];
    certifications_needed: string[];
    standards_referenced: string[];
  };
  market_scope: {
    who_must_comply: string;
    geographic_scope: string;
    estimated_units: number | null;
    estimation_reasoning: string;
  };
  enforcement: {
    penalty_amount: string;
    penalty_type: string;
    enforcement_body: string;
  };
  import_considerations: {
    china_sourceable: boolean;
    certification_complexity: "low" | "medium" | "high";
    existing_products: boolean;
    notes: string;
  };
  alibaba_search_queries: string[];
}

/**
 * Scoring Result - Stage 3 output
 */
export interface ScoringResult {
  import_feasibility: {
    score: number;
    reasoning: string;
  };
  margin_potential: {
    score: number;
    reasoning: string;
  };
  competition: {
    score: number;
    reasoning: string;
  };
}

/**
 * Full Classification Result
 */
export interface ClassificationResult {
  // Filter stage
  isOpportunity: boolean;
  filterConfidence: number;
  filterReasoning: string;
  keyPhrases: string[];

  // Extraction stage (only if opportunity)
  extraction?: ExtractionResult;
  extractionConfidence?: number;

  // Scoring stage (only if opportunity)
  scoring?: ScoringResult;

  // Metadata
  processedAt: string;
  error?: string;

  // Token usage
  usage?: {
    filterTokens: number;
    extractionTokens: number;
    scoringTokens: number;
    totalTokens: number;
  };
}

/**
 * Classification thresholds
 */
export const THRESHOLDS = {
  // Minimum confidence to proceed with extraction
  OPPORTUNITY_THRESHOLD: 0.7,
  // Minimum confidence to flag for manual review
  REVIEW_THRESHOLD: 0.4,
};

/**
 * Stage 1: Filter document to check if it's a potential opportunity
 */
export async function filterDocument(
  content: string
): Promise<GenerationResult<FilterResult>> {
  if (!isGeminiConfigured()) {
    return {
      success: false,
      data: null,
      error: "Gemini API not configured",
    };
  }

  const model = getGeminiFlash();
  const prompt = buildFilterPrompt(content);

  return generateContent<FilterResult>(model, prompt);
}

/**
 * Stage 2: Extract detailed opportunity information
 */
export async function extractOpportunity(
  content: string
): Promise<GenerationResult<ExtractionResult>> {
  if (!isGeminiConfigured()) {
    return {
      success: false,
      data: null,
      error: "Gemini API not configured",
    };
  }

  const model = getGeminiFlash();
  const prompt = buildExtractionPrompt(content);

  return generateContent<ExtractionResult>(model, prompt);
}

/**
 * Stage 3: Score the opportunity for import feasibility
 */
export async function scoreOpportunity(
  extraction: ExtractionResult
): Promise<GenerationResult<ScoringResult>> {
  if (!isGeminiConfigured()) {
    return {
      success: false,
      data: null,
      error: "Gemini API not configured",
    };
  }

  const model = getGeminiFlash();
  const prompt = buildScoringPrompt(
    extraction.product_requirements.description,
    extraction.product_requirements.certifications_needed,
    extraction.market_scope.who_must_comply,
    extraction.product_requirements.technical_specs,
    extraction.market_scope.geographic_scope
  );

  return generateContent<ScoringResult>(model, prompt);
}

/**
 * Full classification pipeline
 * Runs all stages: Filter -> Extract (if opportunity) -> Score (if opportunity)
 */
export async function classifyDocument(content: string): Promise<ClassificationResult> {
  const result: ClassificationResult = {
    isOpportunity: false,
    filterConfidence: 0,
    filterReasoning: "",
    keyPhrases: [],
    processedAt: new Date().toISOString(),
    usage: {
      filterTokens: 0,
      extractionTokens: 0,
      scoringTokens: 0,
      totalTokens: 0,
    },
  };

  // Stage 1: Filter
  console.log("[Classifier] Running filter stage...");
  const filterResult = await filterDocument(content);

  if (!filterResult.success || !filterResult.data) {
    result.error = filterResult.error || "Filter stage failed";
    return result;
  }

  result.filterConfidence = filterResult.data.confidence;
  result.filterReasoning = filterResult.data.reasoning;
  result.keyPhrases = filterResult.data.key_phrases;
  result.usage!.filterTokens = filterResult.usage?.totalTokens || 0;

  // Check if it's an opportunity
  if (
    !filterResult.data.is_opportunity ||
    filterResult.data.confidence < THRESHOLDS.OPPORTUNITY_THRESHOLD
  ) {
    console.log(
      `[Classifier] Not an opportunity (confidence: ${filterResult.data.confidence})`
    );
    return result;
  }

  result.isOpportunity = true;
  console.log(
    `[Classifier] Opportunity detected (confidence: ${filterResult.data.confidence})`
  );

  // Stage 2: Extract
  console.log("[Classifier] Running extraction stage...");
  const extractResult = await extractOpportunity(content);

  if (!extractResult.success || !extractResult.data) {
    result.error = extractResult.error || "Extraction stage failed";
    return result;
  }

  result.extraction = extractResult.data;
  result.extractionConfidence = 0.8; // Default confidence for successful extraction
  result.usage!.extractionTokens = extractResult.usage?.totalTokens || 0;

  // Stage 3: Score
  console.log("[Classifier] Running scoring stage...");
  const scoreResult = await scoreOpportunity(extractResult.data);

  if (scoreResult.success && scoreResult.data) {
    result.scoring = scoreResult.data;
    result.usage!.scoringTokens = scoreResult.usage?.totalTokens || 0;
  }

  // Calculate total tokens
  result.usage!.totalTokens =
    result.usage!.filterTokens +
    result.usage!.extractionTokens +
    result.usage!.scoringTokens;

  console.log(`[Classifier] Classification complete. Total tokens: ${result.usage!.totalTokens}`);

  return result;
}

/**
 * Batch classify multiple documents
 */
export async function classifyDocuments(
  documents: Array<{ id: string; content: string }>,
  delayMs: number = 500
): Promise<Map<string, ClassificationResult>> {
  const results = new Map<string, ClassificationResult>();

  for (const doc of documents) {
    console.log(`[Classifier] Processing document: ${doc.id}`);

    const result = await classifyDocument(doc.content);
    results.set(doc.id, result);

    // Rate limiting
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

/**
 * Title Pre-Filter Result
 */
export interface TitlePrefilterResult {
  id: string;
  relevant: boolean;
  reason: string;
}

/**
 * Stage 0: Pre-filter documents by title before fetching full content
 * This is a cost-saving optimization that filters out ~80-90% of irrelevant documents
 * based on their titles alone, without needing to fetch and analyze full content.
 *
 * @param documents - Array of documents with id, title, and optional metadata
 * @param batchSize - Number of documents to process in each API call (default: 50)
 * @returns Map of document ID to relevance result
 */
export async function prefilterByTitle(
  documents: TitlePrefilterDocument[],
  batchSize: number = 50
): Promise<Map<string, TitlePrefilterResult>> {
  const results = new Map<string, TitlePrefilterResult>();

  if (!isGeminiConfigured()) {
    console.warn("[Prefilter] Gemini not configured, marking all as relevant");
    // If AI not available, mark all as relevant to be safe
    for (const doc of documents) {
      results.set(doc.id, {
        id: doc.id,
        relevant: true,
        reason: "AI not configured - defaulting to relevant",
      });
    }
    return results;
  }

  const model = getGeminiFlash();

  // Process in batches
  for (let i = 0; i < documents.length; i += batchSize) {
    const batch = documents.slice(i, i + batchSize);
    console.log(
      `[Prefilter] Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(documents.length / batchSize)} (${batch.length} documents)`
    );

    const prompt = buildTitlePrefilterPrompt(batch);
    const response = await generateContent<TitlePrefilterResult[]>(model, prompt);

    if (response.success && response.data) {
      for (const item of response.data) {
        results.set(item.id, item);
      }
      console.log(
        `[Prefilter] Batch complete. Relevant: ${response.data.filter((d) => d.relevant).length}/${batch.length}`
      );
    } else {
      // If AI fails for a batch, mark all as relevant to be safe
      console.warn(`[Prefilter] Batch failed: ${response.error}, marking all as relevant`);
      for (const doc of batch) {
        results.set(doc.id, {
          id: doc.id,
          relevant: true,
          reason: "AI error - defaulting to relevant",
        });
      }
    }

    // Small delay between batches
    if (i + batchSize < documents.length) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  // Log summary
  const relevantCount = Array.from(results.values()).filter((r) => r.relevant).length;
  console.log(
    `[Prefilter] Complete. ${relevantCount}/${documents.length} documents marked as relevant (${((relevantCount / documents.length) * 100).toFixed(1)}%)`
  );

  return results;
}

// Re-export types for convenience
export type { TitlePrefilterDocument, TitleClassificationInput };

/**
 * Title Classification Result - output from title-only classification
 */
export interface TitleClassificationResult {
  id: string;
  isOpportunity: boolean;
  confidence: number;
  productHint: string | null;
}

/**
 * Classification thresholds for title-only classification
 */
export const TITLE_CLASSIFICATION_THRESHOLDS = {
  // Minimum confidence to consider as opportunity (skip content fetch for lower)
  OPPORTUNITY_THRESHOLD: 0.6,
};

/**
 * Classify documents by title only - used to decide which documents to fetch full content for
 * This is more selective than prefilterByTitle - it's designed to actually classify
 * opportunities vs non-opportunities, not just filter out obviously irrelevant documents.
 *
 * @param documents - Array of documents with id and title
 * @param batchSize - Number of titles to process in each API call (default: 30)
 * @returns Array of classification results with isOpportunity, confidence, and productHint
 */
export async function classifyTitlesBatch(
  documents: TitleClassificationInput[],
  batchSize: number = 30
): Promise<TitleClassificationResult[]> {
  const results: TitleClassificationResult[] = [];

  if (!isGeminiConfigured()) {
    console.warn("[TitleClassifier] Gemini not configured, cannot classify");
    // Return empty results - caller should handle this case
    return documents.map((doc) => ({
      id: doc.id,
      isOpportunity: false,
      confidence: 0,
      productHint: null,
    }));
  }

  const model = getGeminiFlash();
  let totalOpportunities = 0;

  // Process in batches
  for (let i = 0; i < documents.length; i += batchSize) {
    const batch = documents.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(documents.length / batchSize);

    console.log(
      `[TitleClassifier] Processing batch ${batchNum}/${totalBatches} (${batch.length} titles)`
    );

    const prompt = buildTitleClassificationPrompt(batch);

    // Retry logic for API calls
    let attempts = 0;
    const maxAttempts = 3;
    let success = false;

    while (attempts < maxAttempts && !success) {
      attempts++;
      try {
        const response = await generateContent<TitleClassificationResult[]>(model, prompt);

        if (response.success && response.data && Array.isArray(response.data)) {
          // Validate and add results
          for (const item of response.data) {
            // Find matching document
            const matchingDoc = batch.find((d) => d.id === item.id);
            if (matchingDoc) {
              results.push({
                id: item.id,
                isOpportunity: Boolean(item.isOpportunity),
                confidence: typeof item.confidence === "number" ? item.confidence : 0,
                productHint: item.productHint || null,
              });

              if (item.isOpportunity && item.confidence >= TITLE_CLASSIFICATION_THRESHOLDS.OPPORTUNITY_THRESHOLD) {
                totalOpportunities++;
              }
            }
          }
          success = true;

          // Log batch results
          const batchOpportunities = response.data.filter(
            (d) => d.isOpportunity && d.confidence >= TITLE_CLASSIFICATION_THRESHOLDS.OPPORTUNITY_THRESHOLD
          ).length;
          console.log(
            `[TitleClassifier] Batch ${batchNum} complete: ${batchOpportunities}/${batch.length} classified as opportunities`
          );
        } else {
          throw new Error(response.error || "Invalid response from Gemini");
        }
      } catch (error) {
        console.warn(
          `[TitleClassifier] Batch ${batchNum} attempt ${attempts} failed:`,
          error instanceof Error ? error.message : "Unknown error"
        );

        if (attempts >= maxAttempts) {
          // After all retries failed, mark batch as non-opportunities (conservative approach)
          console.error(`[TitleClassifier] Batch ${batchNum} failed after ${maxAttempts} attempts, marking as non-opportunities`);
          for (const doc of batch) {
            results.push({
              id: doc.id,
              isOpportunity: false,
              confidence: 0,
              productHint: null,
            });
          }
        } else {
          // Wait before retry
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempts));
        }
      }
    }

    // Rate limiting between batches
    if (i + batchSize < documents.length) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  // Log summary
  console.log(
    `[TitleClassifier] Classification complete: ${totalOpportunities}/${documents.length} opportunities identified (${((totalOpportunities / documents.length) * 100).toFixed(1)}%)`
  );

  return results;
}

/**
 * Get only the opportunities from title classification results
 * Filters by confidence threshold
 */
export function getOpportunitiesFromTitleClassification(
  results: TitleClassificationResult[],
  minConfidence: number = TITLE_CLASSIFICATION_THRESHOLDS.OPPORTUNITY_THRESHOLD
): TitleClassificationResult[] {
  return results.filter((r) => r.isOpportunity && r.confidence >= minConfidence);
}
