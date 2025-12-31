/**
 * Scrapfly API client for fallback scraping
 * Only used when direct fetch fails (anti-bot, JS rendering needed)
 */

export interface ScrapflyOptions {
  renderJs?: boolean;
  waitFor?: string;
  timeout?: number;
  country?: string;
  proxy?: "residential" | "datacenter";
}

export interface ScrapflyResponse {
  success: boolean;
  html: string;
  statusCode: number;
  url: string;
  error?: string;
}

const SCRAPFLY_API_URL = "https://api.scrapfly.io/scrape";

/**
 * Fetch a URL using Scrapfly API
 * Handles anti-bot bypass and JavaScript rendering
 */
export async function scrapflyFetch(
  url: string,
  options: ScrapflyOptions = {}
): Promise<ScrapflyResponse> {
  const apiKey = process.env.SCRAPFLY_API_KEY;

  if (!apiKey) {
    throw new Error("SCRAPFLY_API_KEY is not set");
  }

  const params = new URLSearchParams({
    key: apiKey,
    url: url,
    // Anti-bot bypass settings
    asp: "true", // Anti-scraping protection bypass
    // Rendering settings
    render_js: options.renderJs ? "true" : "false",
    // Timeout
    timeout: String(options.timeout || 60000),
    // Country for geo-targeting (Spain by default for Spanish sites)
    country: options.country || "es",
  });

  // Add wait_for selector if specified (for JS-rendered content)
  if (options.waitFor) {
    params.append("wait_for_selector", options.waitFor);
  }

  // Add proxy type if specified
  if (options.proxy) {
    params.append("proxy_pool", options.proxy);
  }

  try {
    const response = await fetch(`${SCRAPFLY_API_URL}?${params.toString()}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      return {
        success: false,
        html: "",
        statusCode: response.status,
        url: url,
        error: `Scrapfly API error: ${response.status} - ${errorText}`,
      };
    }

    const data = await response.json();

    // Scrapfly returns result in a specific format
    if (data.result && data.result.content) {
      return {
        success: true,
        html: data.result.content,
        statusCode: data.result.status_code || 200,
        url: data.result.url || url,
      };
    }

    return {
      success: false,
      html: "",
      statusCode: 0,
      url: url,
      error: "Invalid Scrapfly response format",
    };
  } catch (error) {
    return {
      success: false,
      html: "",
      statusCode: 0,
      url: url,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Check if Scrapfly API key is configured
 */
export function isScrapflyConfigured(): boolean {
  return !!process.env.SCRAPFLY_API_KEY;
}
