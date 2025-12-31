# CLAUDE.md - Regulation Arbitrage Detector

## Project Overview

**Name:** Regulation Arbitrage Detector
**Purpose:** Automated system to identify regulation-driven business opportunities by monitoring EU/Spanish regulatory sources and matching mandated products with Chinese suppliers.

**Core Value Proposition:** Find "forced demand" opportunities like Spain's V16 baliza mandate (25M vehicles must buy by Jan 2026) before markets saturate.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     REGULATION ARBITRAGE DETECTOR                        │
│                       (Next.js 15 + Supabase)                           │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                    1. REGULATORY SCRAPER                          │   │
│  │  Sources: BOE (daily), EUR-Lex (date ranges)                      │   │
│  │  Tech: fetch + cheerio + EUR-Lex SPARQL API                       │   │
│  └────────────────────────────┬─────────────────────────────────────┘   │
│                               ▼                                          │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                    2. TITLE CLASSIFIER (Gemini)                   │   │
│  │  Batch classify titles → Filter for product mandates             │   │
│  │  Only fetch content for opportunities (80-90% savings)            │   │
│  └────────────────────────────┬─────────────────────────────────────┘   │
│                               ▼                                          │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                    3. OPPORTUNITIES TABLE                         │   │
│  │  Store only relevant regulations with full content                │   │
│  │  Fields: title, summary, product_description, confidence          │   │
│  └────────────────────────────┬─────────────────────────────────────┘   │
│                               ▼                                          │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                    4. DASHBOARD (Next.js)                         │   │
│  │  View opportunities, run scrapers, track progress                 │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### Simplified Workflow

```
Scraper → Gemini classifies TITLES → If opportunity → opportunities table
                                   → If not → DISCARD (no storage)
```

This approach:
- Reduces content fetching by 80-90% (only fetch for opportunities)
- Saves Gemini API costs (titles vs full documents)
- Eliminates the need for a separate documents table

---

## Technical Stack

| Component | Technology | Purpose |
|-----------|------------|---------|
| **Framework** | Next.js 15 (App Router) | Full-stack React framework |
| **Language** | TypeScript | Type-safe development |
| **Database** | Supabase (PostgreSQL) | Cloud database with real-time |
| **AI** | Google Gemini API | Title classification |
| **Scraping** | fetch + cheerio | HTML parsing |
| **EU Data** | EUR-Lex SPARQL API | Official EU regulation access |
| **Styling** | Tailwind CSS + shadcn/ui | UI components |

---

## Key Files Reference

| File | Purpose |
|------|---------|
| `src/lib/scrapers/boe-scraper.ts` | BOE scraper with auto-classification |
| `src/lib/scrapers/eurlex-scraper.ts` | EUR-Lex scraper with auto-classification |
| `src/lib/gemini/classifier.ts` | Title classification functions |
| `src/lib/gemini/prompts.ts` | AI prompts for classification |
| `src/lib/supabase/queries.ts` | Database operations |
| `src/components/scrapers/scraper-panel.tsx` | Scraper control UI |
| `src/app/api/scrape/boe/route.ts` | BOE scraper API endpoint |
| `src/app/api/scrape/eurlex/route.ts` | EUR-Lex scraper API endpoint |

---

## Database Schema

### opportunities (Primary table)

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| title | text | Regulation title |
| summary | text | AI-generated summary |
| product_description | text | Product mandate details |
| source_url | text | Original document URL |
| source | text | "boe" or "eurlex" |
| status | text | new, reviewing, actioned, archived |
| total_score | int | Opportunity score (0-100) |
| filter_confidence | float | Classification confidence (0-1) |
| deadline_date | date | Compliance deadline |
| created_at | timestamp | When scraped |

### scraper_runs (Tracking)

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| source | text | Scraper name |
| target_date | date | Date being scraped |
| status | text | running, success, failed |
| documents_found | int | Titles found |
| documents_new | int | Opportunities inserted |

---

## Regulatory Sources

### Currently Implemented

| Source | URL | Method | Frequency |
|--------|-----|--------|-----------|
| **BOE** | boe.es | Day-by-day scraping | Daily |
| **EUR-Lex** | eur-lex.europa.eu | SPARQL date range | As needed |

### Planned Sources

| Sector | Source | URL | Focus |
|--------|--------|-----|-------|
| Transport | DGT | dgt.es | Vehicle mandates |
| Environment | MITECO | miteco.gob.es | Environmental compliance |
| Workplace | INSST | insst.es | Safety equipment |
| Construction | CTE | codigotecnico.org | Building codes |

---

## Classification Logic

### Title Classification Prompt

The system uses Gemini to classify regulation titles in batches:

**Opportunity Indicators (isOpportunity: true):**
- Mandatory equipment requirements
- Certification requirements needing physical products
- Compliance deadlines requiring purchases
- Keywords: "obligatorio", "requisito", "mandatory", "shall be equipped"

**Non-Opportunity Indicators (isOpportunity: false):**
- Administrative procedures, forms, registrations
- Organizational changes, appointments
- Fee schedules, penalties
- Amendments without new product requirements

### Confidence Threshold

- Default: 0.6 (60%)
- Titles with confidence >= threshold are fetched and stored
- Lower confidence titles are discarded

---

## API Endpoints

### POST /api/scrape/boe

Scrape Spanish Official Gazette.

```json
{
  "days": 7,              // Past days to scrape
  "date": "2024-12-28",   // OR specific date
  "skipClassification": false
}
```

### POST /api/scrape/eurlex

Scrape EU law database.

```json
{
  "fromDate": "2024-12-01",  // Start date
  "toDate": "2024-12-28",    // End date
  "limit": 100,              // Max results
  "skipClassification": false
}
```

### GET /api/stats

Get dashboard statistics.

---

## Environment Variables

```bash
# Required - Supabase
NEXT_PUBLIC_SUPABASE_URL=your_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Required - Gemini AI
GEMINI_API_KEY=your_gemini_api_key
```

---

## Quick Commands

```bash
# Development
npm run dev                 # Start dev server (localhost:3000)
npm run build               # Production build
npm run lint                # ESLint check

# Type checking
npx tsc --noEmit            # Check TypeScript types
```

---

## Opportunity Scoring Rubric

| Factor | Weight | Scoring Criteria |
|--------|--------|------------------|
| **Lead Time** | 25% | >24mo: 10, 12-24mo: 8, 6-12mo: 5, <6mo: 2 |
| **Market Size** | 25% | >1M units: 10, 100K-1M: 8, 10K-100K: 5, <10K: 2 |
| **Import Feasibility** | 20% | No cert needed: 10, CE exists: 7, Custom cert: 3 |
| **Margin Potential** | 15% | >50%: 10, 30-50%: 7, 15-30%: 5, <15%: 2 |
| **Competition** | 15% | None: 10, Low: 7, Medium: 4, High: 1 |

---

## Development Notes

1. **BOE vs EUR-Lex behavior:**
   - BOE publishes daily → scrape day-by-day in UI loop
   - EUR-Lex publishes irregularly → single date range query

2. **Rate limiting:**
   - 500ms delay between content fetches
   - Gemini batches up to 20 titles per call

3. **Legacy code:**
   - `documents` table and related functions are deprecated
   - Kept for backward compatibility during transition
   - New scrapers write directly to `opportunities`

4. **Error handling:**
   - Scrapers continue on individual failures
   - Errors collected and returned in response
   - Scraper runs tracked in `scraper_runs` table

---

## Contact / Owner

**Project Owner:** Sergio Palacio
**Business Context:** Import arbitrage opportunities from regulation-driven demand
**Target Markets:** Spain, EU (future expansion)
