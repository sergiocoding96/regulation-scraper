# TODO.md - Regulation Arbitrage Detector

## Status Legend
- [ ] Not started
- [~] In progress
- [x] Completed

---

## Completed Work

### Streamlined Scraper Implementation (Dec 2024)

A major refactoring was completed to simplify the scraper workflow:

**Old Workflow:**
```
Scraper → documents table → Manual classify → opportunities table
```

**New Workflow:**
```
Scraper → Gemini classifies TITLES → If opportunity → opportunities table
                                  → If not → DISCARD
```

#### Phase 1: EUR-Lex Date Range Fix [x]
- [x] Updated SPARQL query to use date ranges instead of exact dates
- [x] Added `scrapeEURLexByDateRange(fromDate, toDate, limit)` function
- [x] Updated API route to accept `fromDate` and `toDate` parameters
- [x] EUR-Lex now queries date ranges (EU doesn't publish daily)

#### Phase 2: Title-Only Classification [x]
- [x] Created `classifyTitlesBatch()` function in `src/lib/gemini/classifier.ts`
- [x] Added `TITLE_CLASSIFICATION_PROMPT` for product mandate detection
- [x] Implemented batch processing (multiple titles per Gemini call)
- [x] Returns: `{ id, isOpportunity, confidence, productHint }`

#### Phase 3: BOE Scraper Integration [x]
- [x] BOE scraper now auto-classifies titles during scraping
- [x] Only fetches full content for opportunities (80-90% savings)
- [x] Inserts directly to `opportunities` table
- [x] Returns classification stats: found, classified, opportunitiesFound

#### Phase 4: EUR-Lex Scraper Integration [x]
- [x] EUR-Lex scraper now auto-classifies titles during scraping
- [x] Runs once for full date range (not day-by-day)
- [x] Inserts directly to `opportunities` table
- [x] Returns same classification stats as BOE

#### Phase 5: Scraper Panel UI [x]
- [x] Updated labels: "documents" → "opportunities"
- [x] Added classification breakdown display
- [x] EUR-Lex runs once for date range (not in loop)
- [x] Shows discarded count in completion summary

#### Phase 6: Database Cleanup [x]
- [x] Marked documents functions as deprecated in `queries.ts`
- [x] Added comments clarifying new workflow
- [x] Legacy functions kept for backward compatibility

#### Phase 7: Documentation [x]
- [x] Updated TODO.md (this file)
- [x] Updated CLAUDE.md with new architecture

---

## Current Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── scrape/
│   │   │   ├── boe/route.ts      # BOE scraper endpoint
│   │   │   └── eurlex/route.ts   # EUR-Lex scraper endpoint
│   │   ├── stats/route.ts        # Dashboard statistics
│   │   ├── opportunities/route.ts # Opportunities CRUD
│   │   ├── documents/route.ts    # Legacy documents API
│   │   └── classify/route.ts     # Legacy classification API
│   └── page.tsx                  # Dashboard
├── components/
│   └── scrapers/
│       └── scraper-panel.tsx     # Scraper control UI
├── lib/
│   ├── scrapers/
│   │   ├── boe-scraper.ts        # BOE scraper with auto-classify
│   │   └── eurlex-scraper.ts     # EUR-Lex scraper with auto-classify
│   ├── gemini/
│   │   ├── classifier.ts         # Title classification functions
│   │   └── prompts.ts            # AI prompts
│   └── supabase/
│       ├── client.ts             # Supabase client setup
│       └── queries.ts            # Database operations
└── types/
    └── database.ts               # TypeScript types for Supabase
```

---

## Active Development Tasks

### High Priority

- [ ] Add additional regulatory sources (DGT, MITECO, INSST)
- [ ] Implement opportunity detail page with full content view
- [ ] Add opportunity status management (new → reviewing → actioned → archived)
- [ ] Create opportunity scoring algorithm based on rubric

### Medium Priority

- [ ] Add scraper scheduling (cron jobs or Vercel cron)
- [ ] Implement duplicate detection improvements (fuzzy title matching)
- [ ] Add export functionality (CSV, PDF reports)
- [ ] Create supplier query generator for Alibaba/1688

### Low Priority

- [ ] Add email notifications for high-score opportunities
- [ ] Integrate with Notion for dashboard sync
- [ ] Add multi-language support for EUR-Lex (currently Spanish priority)
- [ ] Implement historical backfill for missed dates

---

## Future Improvements

### Classification Enhancements
- [ ] Add feedback loop to improve classification accuracy
- [ ] Implement confidence threshold tuning per source
- [ ] Add manual override capability in UI
- [ ] Track classification accuracy metrics

### UI/UX Improvements
- [ ] Add calendar heatmap for scraped dates
- [ ] Implement opportunity comparison view
- [ ] Add filtering by date range, source, score
- [ ] Create mobile-responsive design

### Performance Optimizations
- [ ] Implement request caching for repeated scrapes
- [ ] Add parallel scraping with rate limiting
- [ ] Optimize Supabase queries with indexes
- [ ] Add pagination for large result sets

---

## Technical Debt

- [ ] Remove legacy `documents` table usage after migration period
- [ ] Clean up deprecated functions in `queries.ts`
- [ ] Add comprehensive error handling to scrapers
- [ ] Implement proper logging system
- [ ] Add unit tests for classifier and scrapers

---

## Environment Variables Required

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Gemini AI
GEMINI_API_KEY=your_gemini_api_key
```

---

## Quick Commands

```bash
# Development
npm run dev                    # Start dev server

# Production
npm run build                  # Build for production
npm start                      # Start production server

# Scraping (via API)
# POST /api/scrape/boe         # Scrape BOE
# POST /api/scrape/eurlex      # Scrape EUR-Lex

# Example: Scrape EUR-Lex for date range
curl -X POST http://localhost:3000/api/scrape/eurlex \
  -H "Content-Type: application/json" \
  -d '{"fromDate": "2024-12-01", "toDate": "2024-12-28"}'
```

---

## Notes

- BOE publishes daily - use day-by-day scraping
- EUR-Lex publishes irregularly - use date range queries
- Classification threshold: 0.6 confidence for opportunities
- Rate limiting: 500ms between content fetches
- Gemini batch size: up to 20 titles per classification call
