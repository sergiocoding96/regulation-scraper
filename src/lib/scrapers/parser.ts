/**
 * HTML Parser utilities using Cheerio
 * Provides clean extraction of content from regulatory documents
 */

import * as cheerio from "cheerio";
import type { Element, AnyNode } from "domhandler";
import { createHash } from "crypto";

export type CheerioAPI = cheerio.CheerioAPI;
export type CheerioElement = Element;

/**
 * Load HTML into Cheerio parser
 */
export function loadHtml(html: string): CheerioAPI {
  return cheerio.load(html);
}

/**
 * Extract clean text from an element, removing extra whitespace
 */
export function extractText($: CheerioAPI, selector: string): string {
  const element = $(selector).first();
  if (!element.length) return "";

  return element
    .text()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extract text from element, preserving paragraphs
 */
export function extractTextWithParagraphs($: CheerioAPI, selector: string): string {
  const element = $(selector).first();
  if (!element.length) return "";

  // Replace <br> and </p> with newlines before extracting text
  element.find("br").replaceWith("\n");
  element.find("p").each((_, p) => {
    $(p).append("\n");
  });

  return element
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n\n");
}

/**
 * Extract href from a link element
 */
export function extractHref($: CheerioAPI, selector: string, baseUrl?: string): string | null {
  const element = $(selector).first();
  if (!element.length) return null;

  const href = element.attr("href");
  if (!href) return null;

  // Handle relative URLs
  if (baseUrl && !href.startsWith("http")) {
    try {
      return new URL(href, baseUrl).toString();
    } catch {
      return href;
    }
  }

  return href;
}

/**
 * Extract all matching elements as an array
 */
export function extractAll(
  $: CheerioAPI,
  selector: string,
  extractor: (el: Element, index: number) => Record<string, unknown> | null
): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];

  $(selector).each((index, element) => {
    const extracted = extractor(element as Element, index);
    if (extracted) {
      results.push(extracted);
    }
  });

  return results;
}

/**
 * Parse date string to Date object
 * Handles common Spanish/EU date formats
 */
export function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;

  const cleaned = dateStr.trim();

  // Try common formats
  const formats = [
    // DD/MM/YYYY
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
    // DD-MM-YYYY
    /^(\d{1,2})-(\d{1,2})-(\d{4})$/,
    // YYYY-MM-DD (ISO)
    /^(\d{4})-(\d{2})-(\d{2})$/,
    // "1 de enero de 2024" (Spanish)
    /^(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})$/i,
  ];

  const spanishMonths: Record<string, number> = {
    enero: 0,
    febrero: 1,
    marzo: 2,
    abril: 3,
    mayo: 4,
    junio: 5,
    julio: 6,
    agosto: 7,
    septiembre: 8,
    octubre: 9,
    noviembre: 10,
    diciembre: 11,
  };

  // DD/MM/YYYY or DD-MM-YYYY
  let match = cleaned.match(formats[0]) || cleaned.match(formats[1]);
  if (match) {
    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const year = parseInt(match[3], 10);
    return new Date(year, month, day);
  }

  // YYYY-MM-DD
  match = cleaned.match(formats[2]);
  if (match) {
    return new Date(cleaned);
  }

  // Spanish format "1 de enero de 2024"
  match = cleaned.match(formats[3]);
  if (match) {
    const day = parseInt(match[1], 10);
    const monthName = match[2].toLowerCase();
    const year = parseInt(match[3], 10);

    if (monthName in spanishMonths) {
      return new Date(year, spanishMonths[monthName], day);
    }
  }

  // Try native Date parsing as fallback
  const parsed = new Date(cleaned);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }

  return null;
}

/**
 * Generate a content hash for deduplication
 */
export function generateContentHash(content: string): string {
  // Normalize content before hashing
  const normalized = content
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  return createHash("sha256").update(normalized).digest("hex").substring(0, 32);
}

/**
 * Clean HTML content, removing scripts, styles, and navigation
 */
export function cleanHtml($: CheerioAPI): void {
  // Remove unwanted elements
  $("script, style, nav, header, footer, aside, .sidebar, .menu, .navigation").remove();
  $("[role='navigation'], [role='banner'], [role='contentinfo']").remove();

  // Remove comments
  $("*")
    .contents()
    .filter(function () {
      return this.type === "comment";
    })
    .remove();
}

/**
 * Extract meta information from the page
 */
export function extractMeta($: CheerioAPI): Record<string, string> {
  const meta: Record<string, string> = {};

  // Title
  meta.title = $("title").text().trim() || $('meta[property="og:title"]').attr("content") || "";

  // Description
  meta.description =
    $('meta[name="description"]').attr("content") ||
    $('meta[property="og:description"]').attr("content") ||
    "";

  // Published date
  meta.publishedDate =
    $('meta[property="article:published_time"]').attr("content") ||
    $('meta[name="date"]').attr("content") ||
    $('meta[name="DC.date"]').attr("content") ||
    "";

  // Language
  meta.language = $("html").attr("lang") || $('meta[name="language"]').attr("content") || "";

  return meta;
}

/**
 * Extract document structure for BOE-style pages
 */
export interface BOEDocument {
  boeId: string;
  title: string;
  section: string;
  department: string;
  url: string;
  publishedDate: Date | null;
}

export function parseBOEDocument($: CheerioAPI, element: Element, baseUrl: string): BOEDocument | null {
  const $el = $(element);

  const title = $el.find(".dispo a, h4 a, .titulo a").first().text().trim();
  const href = $el.find(".dispo a, h4 a, .titulo a").first().attr("href");

  if (!title || !href) return null;

  // Extract BOE ID from URL (e.g., BOE-A-2024-12345)
  const boeIdMatch = href.match(/id=(BOE-[A-Z]-\d{4}-\d+)/i);
  const boeId = boeIdMatch ? boeIdMatch[1] : "";

  const section = $el.closest(".seccion").find("h3").first().text().trim() || "";
  const department = $el.find(".departamento").text().trim() || "";
  const dateStr = $el.find(".fecha").text().trim() || "";

  return {
    boeId,
    title,
    section,
    department,
    url: new URL(href, baseUrl).toString(),
    publishedDate: parseDate(dateStr),
  };
}
