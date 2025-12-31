/**
 * Gemini AI Module - Public Exports
 */

// Client
export {
  getGeminiFlash,
  getGeminiPro,
  isGeminiConfigured,
  generateContent,
  generateContentBatch,
  type GenerationResult,
} from "./client";

// Prompts
export {
  FILTER_PROMPT,
  EXTRACTION_PROMPT,
  SCORING_PROMPT,
  TITLE_PREFILTER_PROMPT,
  TITLE_CLASSIFICATION_PROMPT,
  buildFilterPrompt,
  buildExtractionPrompt,
  buildScoringPrompt,
  buildTitlePrefilterPrompt,
  buildTitleClassificationPrompt,
  type TitlePrefilterDocument,
  type TitleClassificationInput,
} from "./prompts";

// Classifier
export {
  filterDocument,
  extractOpportunity,
  scoreOpportunity,
  classifyDocument,
  classifyDocuments,
  prefilterByTitle,
  classifyTitlesBatch,
  getOpportunitiesFromTitleClassification,
  THRESHOLDS,
  TITLE_CLASSIFICATION_THRESHOLDS,
  type FilterResult,
  type ExtractionResult,
  type ScoringResult,
  type ClassificationResult,
  type TitlePrefilterResult,
  type TitleClassificationResult,
} from "./classifier";
