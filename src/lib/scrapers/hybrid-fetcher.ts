/**
 * Hybrid Fetcher - Smart two-tier fetching strategy
 *
 * Primary: Direct HTTP fetch (free, fast)
 * Fallback: Scrapfly (for blocked/JS-rendered sites)
 */

import { scrapflyFetch, isScrapflyConfigured, type ScrapflyOptions } from "./scrapfly-client";

export interface FetchResult {
  success: boolean;
  html: string;
  statusCode: number;
  url: string;
  method: "direct" | "scrapfly";
  error?: string;
}

// Patterns that indicate a blocked response
const BLOCK_PATTERNS = [
  "access denied",
  "access blocked",
  "captcha",
  "cloudflare",
  "challenge-platform",
  "please verify you are human",
  "rate limit",
  "too many requests",
  "bot detected",
  "automated access",
  "please enable javascript",
  "browser not supported",
];

// Domains known to require Scrapfly (maintained list)
const SCRAPFLY_REQUIRED_DOMAINS: Set<string> = new Set([
  // Add domains that consistently fail with direct fetch
]);

/**
 * Check if HTML response indicates blocking
 */
export function isBlockedResponse(html: string): boolean {
  const lowerHtml = html.toLowerCase();
  return BLOCK_PATTERNS.some((pattern) => lowerHtml.includes(pattern));
}

/**
 * Check if response is too small to be valid content
 */
function isSuspiciouslySmall(html: string): boolean {
  return html.length < 500; // Most valid pages have more than 500 chars
}

/**
 * Extract domain from URL
 */
function getDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname;
  } catch {
    return "";
  }
}

/**
 * Try direct HTTP fetch
 */
async function tryDirectFetch(
  url: string,
  timeout: number = 30000
): Promise<FetchResult> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
        Connection: "keep-alive",
        "Cache-Control": "no-cache",
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        success: false,
        html: "",
        statusCode: response.status,
        url: url,
        method: "direct",
        error: `HTTP ${response.status}: ${response.statusText}`,
      };
    }

    const html = await response.text();

    // Check for blocked response
    if (isBlockedResponse(html) || isSuspiciouslySmall(html)) {
      return {
        success: false,
        html: html,
        statusCode: response.status,
        url: url,
        method: "direct",
        error: "Blocked or empty response detected",
      };
    }

    return {
      success: true,
      html: html,
      statusCode: response.status,
      url: response.url, // May differ from original if redirected
      method: "direct",
    };
  } catch (error) {
    return {
      success: false,
      html: "",
      statusCode: 0,
      url: url,
      method: "direct",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Try Scrapfly fetch
 */
async function tryScrapflyFetch(
  url: string,
  options: ScrapflyOptions = {}
): Promise<FetchResult> {
  const result = await scrapflyFetch(url, options);

  return {
    success: result.success,
    html: result.html,
    statusCode: result.statusCode,
    url: result.url,
    method: "scrapfly",
    error: result.error,
  };
}

/**
 * Main hybrid fetch function
 *
 * Strategy:
 * 1. Check if domain is known to require Scrapfly
 * 2. If not, try direct fetch first
 * 3. If direct fails, fall back to Scrapfly
 */
export async function hybridFetch(
  url: string,
  options: {
    forceScrapfly?: boolean;
    renderJs?: boolean;
    timeout?: number;
    waitFor?: string;
  } = {}
): Promise<FetchResult> {
  const domain = getDomain(url);
  const requiresScrapfly =
    options.forceScrapfly || SCRAPFLY_REQUIRED_DOMAINS.has(domain);

  // If known to require Scrapfly, skip direct fetch
  if (requiresScrapfly && isScrapflyConfigured()) {
    console.log(`[HybridFetcher] Using Scrapfly for known difficult domain: ${domain}`);
    return tryScrapflyFetch(url, {
      renderJs: options.renderJs,
      timeout: options.timeout,
      waitFor: options.waitFor,
    });
  }

  // Try direct fetch first
  console.log(`[HybridFetcher] Trying direct fetch for: ${url}`);
  const directResult = await tryDirectFetch(url, options.timeout);

  if (directResult.success) {
    console.log(`[HybridFetcher] Direct fetch succeeded for: ${url}`);
    return directResult;
  }

  // Direct failed, try Scrapfly if configured
  if (isScrapflyConfigured()) {
    console.log(
      `[HybridFetcher] Direct fetch failed (${directResult.error}), trying Scrapfly for: ${url}`
    );
    const scrapflyResult = await tryScrapflyFetch(url, {
      renderJs: options.renderJs,
      timeout: options.timeout,
      waitFor: options.waitFor,
    });

    if (scrapflyResult.success) {
      // Add domain to known difficult domains for future requests
      SCRAPFLY_REQUIRED_DOMAINS.add(domain);
      console.log(`[HybridFetcher] Scrapfly succeeded, added ${domain} to difficult domains`);
    }

    return scrapflyResult;
  }

  // Scrapfly not configured, return direct fetch error
  console.log(
    `[HybridFetcher] Direct fetch failed and Scrapfly not configured for: ${url}`
  );
  return directResult;
}

/**
 * Fetch multiple URLs in parallel with rate limiting
 */
export async function hybridFetchBatch(
  urls: string[],
  options: {
    concurrency?: number;
    delayMs?: number;
    renderJs?: boolean;
    timeout?: number;
  } = {}
): Promise<Map<string, FetchResult>> {
  const { concurrency = 3, delayMs = 1000 } = options;
  const results = new Map<string, FetchResult>();

  // Process in batches
  for (let i = 0; i < urls.length; i += concurrency) {
    const batch = urls.slice(i, i + concurrency);

    const batchResults = await Promise.all(
      batch.map((url) =>
        hybridFetch(url, {
          renderJs: options.renderJs,
          timeout: options.timeout,
        })
      )
    );

    batch.forEach((url, index) => {
      results.set(url, batchResults[index]);
    });

    // Rate limiting delay between batches
    if (i + concurrency < urls.length) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return results;
}
