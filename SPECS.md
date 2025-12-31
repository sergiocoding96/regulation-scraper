# SPECS.md - Technical Specifications

## 1. System Requirements

### 1.1 Runtime Environment
- **Python:** 3.11+
- **Node.js:** 18+ (for Playwright)
- **OS:** Linux (Ubuntu 22.04+ recommended)
- **Memory:** 4GB minimum, 8GB recommended
- **Storage:** 10GB for database and cached documents

### 1.2 External Services
| Service | Purpose | Rate Limits | Cost |
|---------|---------|-------------|------|
| Scrapfly | Anti-bot scraping | 25K requests/month (starter) | ~$50/mo |
| Gemini API | AI classification | 60 RPM, 1M tokens/day (free tier) | Free/$0.001 per 1K |
| Notion API | Dashboard/alerts | 3 requests/second | Free |
| SendGrid | Email alerts | 100 emails/day (free) | Free |

---

## 2. Database Schema

### 2.1 Core Tables

```sql
-- Raw documents scraped from sources
CREATE TABLE documents (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,              -- 'boe', 'eurlex', 'dgt', etc.
    source_url TEXT NOT NULL,
    title TEXT,
    content TEXT,
    published_date DATE,
    scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed BOOLEAN DEFAULT FALSE,
    hash TEXT UNIQUE                   -- Prevent duplicates
);

-- Classified opportunities
CREATE TABLE opportunities (
    id TEXT PRIMARY KEY,
    document_id TEXT REFERENCES documents(id),
    title TEXT NOT NULL,
    description TEXT,
    
    -- Extracted fields
    deadline_date DATE,
    product_description TEXT,
    technical_specs TEXT,              -- JSON
    certification_requirements TEXT,   -- JSON
    affected_population TEXT,
    market_size_estimate INTEGER,
    penalty_amount DECIMAL,
    
    -- Scoring
    lead_time_score INTEGER,
    market_size_score INTEGER,
    import_feasibility_score INTEGER,
    margin_potential_score INTEGER,
    competition_score INTEGER,
    total_score DECIMAL,
    
    -- Status
    status TEXT DEFAULT 'new',         -- new, reviewing, pursuing, rejected
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP
);

-- Supplier matches
CREATE TABLE supplier_matches (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT REFERENCES opportunities(id),
    supplier_name TEXT,
    platform TEXT,                     -- 'alibaba', '1688', 'made_in_china'
    product_url TEXT,
    price_range_min DECIMAL,
    price_range_max DECIMAL,
    moq INTEGER,
    has_ce_certification BOOLEAN,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Scraper run logs
CREATE TABLE scraper_runs (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    documents_found INTEGER,
    documents_new INTEGER,
    status TEXT,                       -- success, failed, partial
    error_message TEXT
);

-- Classification logs
CREATE TABLE classification_logs (
    id TEXT PRIMARY KEY,
    document_id TEXT REFERENCES documents(id),
    model_used TEXT,
    prompt_tokens INTEGER,
    completion_tokens INTEGER,
    is_opportunity BOOLEAN,
    confidence DECIMAL,
    raw_response TEXT,                 -- JSON
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 2.2 Indexes

```sql
CREATE INDEX idx_documents_source ON documents(source);
CREATE INDEX idx_documents_published ON documents(published_date);
CREATE INDEX idx_documents_processed ON documents(processed);
CREATE INDEX idx_opportunities_status ON opportunities(status);
CREATE INDEX idx_opportunities_score ON opportunities(total_score DESC);
CREATE INDEX idx_opportunities_deadline ON opportunities(deadline_date);
```

---

## 3. API Specifications

### 3.1 EUR-Lex SPARQL API

**Endpoint:** `https://publications.europa.eu/webapi/rdf/sparql`

**Query Template for Recent Regulations:**
```sparql
PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT DISTINCT ?work ?title ?date ?celex
WHERE {
    ?work cdm:work_date_document ?date .
    ?work cdm:resource_legal_id_celex ?celex .
    ?work cdm:work_created_by_agent <http://publications.europa.eu/resource/authority/corporate-body/COM> .
    
    OPTIONAL { ?work cdm:work_title ?title . FILTER(lang(?title) = "es") }
    
    FILTER(?date >= "2024-01-01"^^xsd:date)
    FILTER(CONTAINS(str(?celex), "R"))  # Regulations only
}
ORDER BY DESC(?date)
LIMIT 100
```

### 3.2 BOE Scraping Endpoints

| Section | URL Pattern | Update Frequency |
|---------|-------------|------------------|
| Daily Summary | `https://www.boe.es/boe/dias/{YYYY}/{MM}/{DD}/` | Daily |
| Disposiciones | `https://www.boe.es/diario_boe/txt.php?id=BOE-A-{YYYY}-{ID}` | Per document |
| RSS Feed | `https://www.boe.es/rss/boe.php?s=1` | Real-time |
| Search API | `https://www.boe.es/buscar/api.php` | On-demand |

### 3.3 Internal API (Future)

```yaml
openapi: 3.0.0
info:
  title: Regulation Arbitrage Detector API
  version: 1.0.0

paths:
  /opportunities:
    get:
      summary: List opportunities
      parameters:
        - name: status
          in: query
          schema:
            type: string
            enum: [new, reviewing, pursuing, rejected]
        - name: min_score
          in: query
          schema:
            type: number
        - name: limit
          in: query
          schema:
            type: integer
            default: 20
      responses:
        '200':
          description: List of opportunities
          
  /opportunities/{id}:
    get:
      summary: Get opportunity details
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Opportunity details with supplier matches
          
  /scraper/run:
    post:
      summary: Trigger scraper run
      requestBody:
        content:
          application/json:
            schema:
              type: object
              properties:
                sources:
                  type: array
                  items:
                    type: string
      responses:
        '202':
          description: Scraper job queued
```

---

## 4. AI Classification Specifications

### 4.1 Stage 1: Opportunity Filter

**Model:** Gemini 1.5 Flash (fast, cheap)  
**Purpose:** Binary classification - is this document a product mandate?

**Prompt Template:**
```
You are analyzing Spanish and EU regulations to identify business opportunities.

Analyze this regulation document and determine if it creates a PRODUCT MANDATE - meaning it requires people or businesses to purchase specific physical products or equipment.

GOOD SIGNALS (likely opportunity):
- "obligatorio" + product/equipment mention
- "a partir de [date]" + requirement
- "homologación" / "certificación" requirements  
- "sustitución de" (replacing existing products)
- Specific technical standards (EN, ISO, UNE)
- Deadlines for compliance
- Penalties for non-compliance

BAD SIGNALS (not an opportunity):
- Administrative/procedural changes only
- Tax regulations
- Reporting requirements without products
- Policy statements without mandates
- Amendments to existing text without new requirements

Document:
---
{document_content}
---

Respond with JSON only:
{
    "is_opportunity": true/false,
    "confidence": 0.0-1.0,
    "reasoning": "brief explanation",
    "key_phrases": ["relevant quotes from document"]
}
```

### 4.2 Stage 2: Opportunity Extraction

**Model:** Gemini 1.5 Pro (more capable)  
**Purpose:** Extract structured data from identified opportunities

**Prompt Template:**
```
Extract detailed information from this regulation that mandates product purchases.

Document:
---
{document_content}
---

Extract and respond with JSON:
{
    "title": "Short descriptive title for this opportunity",
    "summary": "2-3 sentence summary of what is required",
    
    "deadline": {
        "date": "YYYY-MM-DD or null if not specified",
        "description": "e.g., 'mandatory from this date', 'phase-in period'"
    },
    
    "product_requirements": {
        "description": "What product/equipment is required",
        "technical_specs": ["list of technical requirements"],
        "certifications_needed": ["CE", "specific homologations", etc],
        "standards_referenced": ["EN/ISO/UNE numbers"]
    },
    
    "market_scope": {
        "who_must_comply": "Description of affected population",
        "geographic_scope": "Spain / EU / specific regions",
        "estimated_units": "Number estimate if possible, null otherwise",
        "estimation_reasoning": "How you estimated the number"
    },
    
    "enforcement": {
        "penalty_amount": "Euro amount or range",
        "penalty_type": "fine / points / prohibition / etc",
        "enforcement_body": "Who enforces"
    },
    
    "import_considerations": {
        "china_sourceable": true/false,
        "certification_complexity": "low/medium/high",
        "notes": "Any relevant notes for importing"
    },
    
    "alibaba_search_queries": [
        "suggested search term 1",
        "suggested search term 2",
        "suggested search term 3"
    ]
}
```

### 4.3 Classification Thresholds

| Stage | Threshold | Action |
|-------|-----------|--------|
| Filter confidence ≥ 0.7 | Proceed to extraction | Auto-process |
| Filter confidence 0.4-0.7 | Flag for review | Manual check |
| Filter confidence < 0.4 | Archive | Skip extraction |

---

## 5. Scraper Specifications

### 5.1 BOE Scraper

```python
# Pseudocode structure
class BOEScraper:
    BASE_URL = "https://www.boe.es"
    
    def get_daily_summary(self, date: date) -> list[Document]:
        """Fetch all documents from a specific date"""
        
    def get_document_content(self, boe_id: str) -> str:
        """Fetch full text of a specific BOE document"""
        
    def search_recent(self, 
                      keywords: list[str],
                      section: str = "1",  # 1=Disposiciones generales
                      days_back: int = 30) -> list[Document]:
        """Search BOE for recent relevant documents"""
        
    # Key sections to monitor:
    # Section 1: Disposiciones generales (laws, royal decrees)
    # Section 3: Otras disposiciones (ministerial orders)
```

### 5.2 EUR-Lex Scraper

```python
class EURLexScraper:
    SPARQL_ENDPOINT = "https://publications.europa.eu/webapi/rdf/sparql"
    
    def query_recent_regulations(self, 
                                  days_back: int = 30,
                                  language: str = "es") -> list[Document]:
        """Query for recent EU regulations"""
        
    def query_upcoming_deadlines(self,
                                  months_ahead: int = 24) -> list[Document]:
        """Find regulations with implementation deadlines"""
        
    def get_document_content(self, celex_id: str) -> str:
        """Fetch full text via CELEX identifier"""
```

### 5.3 Sector Ministry Scrapers

Each ministry scraper follows common interface:

```python
class BaseMinistryScraper(ABC):
    @abstractmethod
    def get_recent_publications(self, days_back: int) -> list[Document]:
        pass
    
    @abstractmethod  
    def get_document_content(self, doc_id: str) -> str:
        pass

class DGTScraper(BaseMinistryScraper):
    """Dirección General de Tráfico"""
    BASE_URL = "https://www.dgt.es"
    SECTIONS = ["normativa", "notas-de-prensa", "campanas"]
    
class MITECOScraper(BaseMinistryScraper):
    """Ministerio para la Transición Ecológica"""
    BASE_URL = "https://www.miteco.gob.es"
    
class INSSTScraper(BaseMinistryScraper):
    """Instituto Nacional de Seguridad y Salud en el Trabajo"""
    BASE_URL = "https://www.insst.es"
```

### 5.4 Scrapfly Configuration

```python
SCRAPFLY_CONFIG = {
    "asp": True,              # Anti-scraping protection bypass
    "render_js": True,        # JavaScript rendering
    "country": "ES",          # Spanish IP
    "retry": True,            # Auto-retry on failure
    "cache": True,            # Cache responses
    "cache_ttl": 86400,       # 24 hour cache
}
```

---

## 6. Scoring Algorithm

### 6.1 Lead Time Score

```python
def calculate_lead_time_score(deadline: date) -> int:
    months_until = (deadline - date.today()).days / 30
    
    if months_until > 24:
        return 10  # Excellent - plenty of time
    elif months_until > 12:
        return 8   # Good
    elif months_until > 6:
        return 5   # Tight but doable
    elif months_until > 3:
        return 3   # Very tight
    else:
        return 1   # Probably too late
```

### 6.2 Market Size Score

```python
def calculate_market_size_score(units: int) -> int:
    if units >= 1_000_000:
        return 10
    elif units >= 100_000:
        return 8
    elif units >= 10_000:
        return 5
    elif units >= 1_000:
        return 3
    else:
        return 1
```

### 6.3 Import Feasibility Score

```python
def calculate_import_feasibility_score(
    requires_certification: bool,
    certification_type: str,
    china_has_suppliers: bool
) -> int:
    if not china_has_suppliers:
        return 1
    
    if not requires_certification:
        return 10
    
    # Certification complexity
    easy_certs = ["CE", "RoHS"]
    medium_certs = ["specific_homologation"]
    hard_certs = ["country_specific_testing"]
    
    if certification_type in easy_certs:
        return 8
    elif certification_type in medium_certs:
        return 5
    else:
        return 3
```

### 6.4 Total Score Calculation

```python
def calculate_total_score(opportunity: Opportunity) -> float:
    weights = {
        "lead_time": 0.25,
        "market_size": 0.25,
        "import_feasibility": 0.20,
        "margin_potential": 0.15,
        "competition": 0.15
    }
    
    total = (
        opportunity.lead_time_score * weights["lead_time"] +
        opportunity.market_size_score * weights["market_size"] +
        opportunity.import_feasibility_score * weights["import_feasibility"] +
        opportunity.margin_potential_score * weights["margin_potential"] +
        opportunity.competition_score * weights["competition"]
    )
    
    return round(total, 2)
```

---

## 7. Notification Specifications

### 7.1 Notion Database Schema

**Opportunities Database Properties:**

| Property | Type | Description |
|----------|------|-------------|
| Name | Title | Opportunity title |
| Status | Select | New / Reviewing / Pursuing / Rejected |
| Score | Number | Total opportunity score |
| Deadline | Date | Compliance deadline |
| Market Size | Number | Estimated units |
| Lead Time | Formula | Months until deadline |
| Source | URL | Link to original document |
| Alibaba Queries | Multi-select | Suggested search terms |
| Notes | Rich text | Analysis notes |
| Created | Created time | Auto |
| Last Updated | Last edited time | Auto |

### 7.2 Alert Triggers

| Trigger | Channel | Condition |
|---------|---------|-----------|
| High-score opportunity | Email + Notion | Score ≥ 7.0 |
| Deadline approaching | Email | 6 months until deadline |
| New opportunity | Notion only | Any new classified opportunity |
| Scraper failure | Email | Any scraper fails 2x consecutively |

---

## 8. Performance Requirements

| Metric | Target | Measurement |
|--------|--------|-------------|
| Scraper latency | < 5s per document | Average response time |
| Classification latency | < 10s per document | Gemini API time |
| Daily processing capacity | 500+ documents | Full pipeline |
| Alert delivery | < 5 minutes | From classification to notification |
| Uptime | 99% | Scraper availability |

---

## 9. Security Considerations

- **API Keys:** Stored in environment variables, never committed
- **Database:** Local SQLite for development, encrypted PostgreSQL for production
- **Scraping:** Respect robots.txt, implement rate limiting
- **Data Retention:** Raw documents purged after 90 days, summaries retained
