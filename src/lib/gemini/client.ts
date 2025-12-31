/**
 * Gemini AI Client - Google Generative AI Wrapper
 * Uses Gemini for document classification and opportunity extraction
 */

import { GoogleGenerativeAI, GenerativeModel } from "@google/generative-ai";

// Initialize Gemini client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

/**
 * Get Gemini Flash model for fast, cost-effective processing
 * Best for: High-volume classification, initial filtering
 */
export function getGeminiFlash(): GenerativeModel {
  return genAI.getGenerativeModel({
    model: "gemini-2.0-flash-exp",
    generationConfig: {
      temperature: 0.1,
      topP: 0.95,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
    },
  });
}

/**
 * Get Gemini Pro model for more complex reasoning
 * Best for: Detailed extraction, scoring explanations
 */
export function getGeminiPro(): GenerativeModel {
  return genAI.getGenerativeModel({
    model: "gemini-1.5-pro",
    generationConfig: {
      temperature: 0.2,
      topP: 0.95,
      maxOutputTokens: 16384,
      responseMimeType: "application/json",
    },
  });
}

/**
 * Check if Gemini API is configured
 */
export function isGeminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

/**
 * Generate content with error handling and token tracking
 */
export interface GenerationResult<T> {
  success: boolean;
  data: T | null;
  error?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export async function generateContent<T>(
  model: GenerativeModel,
  prompt: string
): Promise<GenerationResult<T>> {
  try {
    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();

    // Parse JSON response
    let data: T;
    try {
      data = JSON.parse(text);
    } catch {
      // Try to extract JSON from markdown code blocks
      const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        data = JSON.parse(jsonMatch[1]);
      } else {
        throw new Error("Response is not valid JSON");
      }
    }

    // Get token usage if available
    const usage = response.usageMetadata
      ? {
          promptTokens: response.usageMetadata.promptTokenCount || 0,
          completionTokens: response.usageMetadata.candidatesTokenCount || 0,
          totalTokens: response.usageMetadata.totalTokenCount || 0,
        }
      : undefined;

    return {
      success: true,
      data,
      usage,
    };
  } catch (error) {
    return {
      success: false,
      data: null,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Batch generate content with rate limiting
 */
export async function generateContentBatch<T>(
  model: GenerativeModel,
  prompts: string[],
  delayMs: number = 200
): Promise<GenerationResult<T>[]> {
  const results: GenerationResult<T>[] = [];

  for (const prompt of prompts) {
    const result = await generateContent<T>(model, prompt);
    results.push(result);

    // Rate limiting between requests
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return results;
}
