# FEATURE_SCRAPER.md - Regulatory Scraper System

## Overview

The Regulatory Scraper is the data collection layer of the system. It monitors official EU and Spanish regulatory sources, extracts new documents, and stores them for classification.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     SCRAPER SYSTEM                               │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                    SCHEDULER                               │  │
│  │           (Cron-based, configurable intervals)             │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│            ┌───────────────┼───────────────┐                    │
│            ▼               ▼               ▼                    │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐     │
│  │ BOE Scraper │  │EUR-Lex Scraper│ │ Ministry Scrapers   │     │
│  │             │  │   (API)     │  │ (DGT, MITECO, etc.) │     │
│  └──────┬──────┘  └──────┬──────┘  └──────────┬──────────┘     │
│         │                │                     │                 │
│         └────────────────┼─────────────────────┘                │
│                          ▼                                       │
│              ┌───────────────────────┐                          │
│              │    Scrapfly Client    │                          │
│              │  (Anti-bot, Proxies)  │                          │
│              └───────────┬───────────┘                          │
│                          ▼                                       │
│              ┌───────────────────────┐                          │
│              │   Document Storage    │                          │
│              │  (SQLite + Dedup)     │                          │
│              └───────────────────────┘                          │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Sub-Features

### Feature 1: Core Infrastructure (`feature/scraper-core`)

**Purpose:** Provide shared base classes, utilities, and storage for all scrapers.

#### Components

```python
# src/scrapers/base.py

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date, datetime
from typing import Optional
import hashlib

@dataclass
class ScrapedDocument:
    """Represents a scraped regulatory document."""
    source: str
    source_url: str
    title: str
    content: str
    published_date: Optional[date]
    scraped_at: datetime
    
    @property
    def content_hash(self) -> str:
        """Generate hash for deduplication."""
        return hashlib.sha256(
            f"{self.source}:{self.source_url}:{self.content}".encode()
        ).hexdigest()


class BaseScraper(ABC):
    """Abstract base class for all regulatory scrapers."""
    
    def __init__(self, scrapfly_client, db_session):
        self.client = scrapfly_client
        self.db = db_session
        
    @property
    @abstractmethod
    def source_name(self) -> str:
        """Unique identifier for this source."""
        pass
    
    @abstractmethod
    async def get_recent_documents(
        self, 
        days_back: int = 30
    ) -> list[ScrapedDocument]:
        """Fetch documents from the last N days."""
        pass
    
    @abstractmethod
    async def get_document_content(
        self, 
        doc_id: str
    ) -> str:
        """Fetch full content of a specific document."""
        pass
    
    async def run(self, days_back: int = 30) -> dict:
        """Execute scraper and return run statistics."""
        # Implementation in base class
        pass
```

#### Database Schema
See `SPECS.md` Section 2 for full schema.

#### Configuration

```python
# src/config.py

from pydantic_settings import BaseSettings

class ScraperConfig(BaseSettings):
    scrapfly_api_key: str
    database_url: str = "sqlite:///./data/regulations.db"
    
    # Rate limiting
    max_requests_per_minute: int = 30
    request_timeout: int = 30
    
    # Retry settings
    max_retries: int = 3
    retry_backoff: float = 2.0
    
    class Config:
        env_file = ".env"
```

---

### Feature 2: BOE Scraper (`feature/scraper-boe`)

**Purpose:** Scrape Spain's official gazette (Boletín Oficial del Estado).

#### Target URLs

| Endpoint | URL Pattern | Purpose |
|----------|-------------|---------|
| Daily Index | `https://www.boe.es/boe/dias/{YYYY}/{MM}/{DD}/` | List day's documents |
| Document | `https://www.boe.es/diario_boe/txt.php?id=BOE-A-{YYYY}-{ID}` | Full text |
| RSS | `https://www.boe.es/rss/boe.php?s=1` | Real-time updates |
| Search | `https://www.boe.es/buscar/api.php` | Historical search |

#### Key Sections to Monitor

| Section | Code | Focus |
|---------|------|-------|
| Disposiciones generales | 1 | Laws, Royal Decrees |
| Autoridades y personal | 2 | Less relevant |
| Otras disposiciones | 3 | Ministerial orders |
| Administración de Justicia | 4 | Less relevant |
| Anuncios | 5 | Less relevant |

**Priority:** Section 1 and Section 3 only.

#### Implementation Notes

```python
# src/scrapers/boe.py

class BOEScraper(BaseScraper):
    source_name = "boe"
    BASE_URL = "https://www.boe.es"
    
    async def get_daily_index(self, target_date: date) -> list[dict]:
        """
        Fetch list of documents from a specific date.
        
        Returns list of dicts with:
        - boe_id: str (e.g., "BOE-A-2024-12345")
        - title: str
        - section: int
        - department: str
        """
        url = f"{self.BASE_URL}/boe/dias/{target_date:%Y/%m/%d}/"
        # Parse HTML, extract document listings
        pass
    
    async def get_document_content(self, boe_id: str) -> str:
        """
        Fetch full text of a BOE document.
        
        Note: Use txt.php endpoint for clean text.
        HTML endpoint has more formatting noise.
        """
        url = f"{self.BASE_URL}/diario_boe/txt.php?id={boe_id}"
        # Fetch and return cleaned text
        pass
```

#### Anti-Bot Considerations

- BOE is government site, relatively permissive
- Implement 1-second delay between requests
- Use Spanish IP via Scrapfly
- Cache responses for 24 hours

---

### Feature 3: EUR-Lex Scraper (`feature/scraper-eurlex`)

**Purpose:** Access EU regulations via official SPARQL API.

#### API Endpoint

**SPARQL Endpoint:** `https://publications.europa.eu/webapi/rdf/sparql`

#### Key Queries

**Query 1: Recent Regulations**
```sparql
PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT DISTINCT ?work ?title ?date ?celex
WHERE {
    ?work a cdm:regulation .
    ?work cdm:work_date_document ?date .
    ?work cdm:resource_legal_id_celex ?celex .
    
    OPTIONAL { 
        ?work cdm:work_title ?title . 
        FILTER(lang(?title) = "es") 
    }
    
    FILTER(?date >= "{start_date}"^^xsd:date)
}
ORDER BY DESC(?date)
LIMIT 200
```

**Query 2: Regulations with Implementation Deadlines**
```sparql
PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT DISTINCT ?work ?title ?date ?deadline ?celex
WHERE {
    ?work a cdm:regulation .
    ?work cdm:work_date_document ?date .
    ?work cdm:resource_legal_id_celex ?celex .
    ?work cdm:regulation_date_entry_into_force ?deadline .
    
    FILTER(?deadline >= "{today}"^^xsd:date)
    FILTER(?deadline <= "{future_date}"^^xsd:date)
}
ORDER BY ?deadline
LIMIT 100
```

#### CELEX Document Fetching

```python
# src/scrapers/eurlex.py

class EURLexScraper(BaseScraper):
    source_name = "eurlex"
    SPARQL_ENDPOINT = "https://publications.europa.eu/webapi/rdf/sparql"
    
    def build_query(self, template: str, **params) -> str:
        """Build SPARQL query from template."""
        return template.format(**params)
    
    async def execute_query(self, query: str) -> list[dict]:
        """Execute SPARQL query and return results."""
        # POST to endpoint with query
        # Parse JSON response
        pass
    
    async def get_document_content(self, celex_id: str) -> str:
        """
        Fetch full text via CELEX identifier.
        
        URL pattern: https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:{celex_id}
        """
        pass
```

#### Rate Limits

- EUR-Lex API is generous but undocumented
- Implement 2-second delay between queries
- Maximum 100 results per query
- Use pagination for large result sets

---

### Feature 4: Sector Ministry Scrapers (`feature/scraper-ministries`)

**Purpose:** Scrape sector-specific regulatory bodies.

#### Ministry Configuration

```python
# src/scrapers/ministries/config.py

MINISTRY_CONFIGS = {
    "dgt": {
        "name": "Dirección General de Tráfico",
        "base_url": "https://www.dgt.es",
        "sections": [
            "/normativa/",
            "/notas-de-prensa/",
        ],
        "priority": "high",
        "focus": ["vehicle", "road", "safety", "homologation"]
    },
    "miteco": {
        "name": "Ministerio Transición Ecológica",
        "base_url": "https://www.miteco.gob.es",
        "sections": [
            "/es/normativa/",
        ],
        "priority": "medium",
        "focus": ["environmental", "emissions", "packaging"]
    },
    "insst": {
        "name": "Instituto Nacional Seguridad Salud Trabajo",
        "base_url": "https://www.insst.es",
        "sections": [
            "/legislacion/",
        ],
        "priority": "high",
        "focus": ["safety", "equipment", "PPE", "workplace"]
    },
    "aesan": {
        "name": "Agencia Española Seguridad Alimentaria",
        "base_url": "https://www.aesan.gob.es",
        "sections": [
            "/normativa/",
        ],
        "priority": "medium",
        "focus": ["food", "labeling", "packaging"]
    },
    "idae": {
        "name": "Instituto Diversificación Ahorro Energía",
        "base_url": "https://www.idae.es",
        "sections": [
            "/normativa/",
        ],
        "priority": "medium",
        "focus": ["energy", "efficiency", "solar", "buildings"]
    },
    "cte": {
        "name": "Código Técnico de la Edificación",
        "base_url": "https://www.codigotecnico.org",
        "sections": [
            "/DocumentosCTE/",
        ],
        "priority": "high",
        "focus": ["construction", "building", "materials"]
    }
}
```

#### Generic Ministry Scraper

```python
# src/scrapers/ministries/base.py

class MinistryScraper(BaseScraper):
    """Generic scraper for ministry websites."""
    
    def __init__(self, config: dict, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.config = config
        
    @property
    def source_name(self) -> str:
        return self.config["name"].lower().replace(" ", "_")
    
    async def get_recent_documents(self, days_back: int = 30):
        documents = []
        for section in self.config["sections"]:
            url = f"{self.config['base_url']}{section}"
            # Scrape section, filter by date
            docs = await self._scrape_section(url, days_back)
            documents.extend(docs)
        return documents
```

#### Scrapfly Configuration per Ministry

Some ministries have anti-bot protection:

```python
SCRAPFLY_CONFIGS = {
    "dgt": {"asp": True, "render_js": True},
    "miteco": {"asp": False, "render_js": False},
    "insst": {"asp": False, "render_js": True},
    # etc.
}
```

---

### Feature 5: Scheduler (`feature/scraper-scheduler`)

**Purpose:** Orchestrate automated scraper runs.

#### Schedule Configuration

```python
# src/scrapers/scheduler.py

from dataclasses import dataclass
from enum import Enum

class Frequency(Enum):
    HOURLY = "hourly"
    DAILY = "daily"
    WEEKLY = "weekly"

@dataclass
class ScraperSchedule:
    scraper: str
    frequency: Frequency
    time: str  # HH:MM for daily, day+HH:MM for weekly
    enabled: bool = True

DEFAULT_SCHEDULES = [
    ScraperSchedule("boe", Frequency.DAILY, "08:00"),
    ScraperSchedule("eurlex", Frequency.DAILY, "09:00"),
    ScraperSchedule("dgt", Frequency.DAILY, "10:00"),
    ScraperSchedule("miteco", Frequency.WEEKLY, "Mon-10:00"),
    ScraperSchedule("insst", Frequency.WEEKLY, "Tue-10:00"),
    ScraperSchedule("aesan", Frequency.WEEKLY, "Wed-10:00"),
    ScraperSchedule("idae", Frequency.WEEKLY, "Thu-10:00"),
    ScraperSchedule("cte", Frequency.WEEKLY, "Fri-10:00"),
]
```

#### CLI Commands

```bash
# Run all scrapers now
python -m src.scrapers.cli run-all

# Run specific scraper
python -m src.scrapers.cli run --source boe

# Run with custom date range
python -m src.scrapers.cli run --source eurlex --days-back 90

# Check scraper status
python -m src.scrapers.cli status

# View recent runs
python -m src.scrapers.cli history --limit 20
```

---

## Testing Strategy

### Unit Tests

```python
# tests/test_scrapers/test_boe.py

import pytest
from unittest.mock import AsyncMock, patch
from src.scrapers.boe import BOEScraper

@pytest.fixture
def mock_scrapfly():
    return AsyncMock()

@pytest.fixture
def boe_scraper(mock_scrapfly, db_session):
    return BOEScraper(mock_scrapfly, db_session)

class TestBOEScraper:
    async def test_parse_daily_index(self, boe_scraper):
        """Test parsing of daily index HTML."""
        html = load_fixture("boe_daily_index.html")
        docs = boe_scraper._parse_daily_index(html)
        assert len(docs) > 0
        assert all(d["boe_id"].startswith("BOE-") for d in docs)
    
    async def test_filter_relevant_sections(self, boe_scraper):
        """Test that only sections 1 and 3 are kept."""
        docs = [
            {"section": 1, "title": "Real Decreto"},
            {"section": 2, "title": "Nombramientos"},
            {"section": 3, "title": "Orden ministerial"},
        ]
        filtered = boe_scraper._filter_relevant(docs)
        assert len(filtered) == 2
```

### Integration Tests

```python
# tests/test_scrapers/test_integration.py

import pytest

@pytest.mark.integration
@pytest.mark.slow
class TestScraperIntegration:
    async def test_boe_live_fetch(self, real_scrapfly_client):
        """Test actual BOE fetch (rate limited)."""
        scraper = BOEScraper(real_scrapfly_client, db_session)
        docs = await scraper.get_recent_documents(days_back=1)
        assert isinstance(docs, list)
```

---

## Error Handling

```python
# src/scrapers/exceptions.py

class ScraperError(Exception):
    """Base exception for scraper errors."""
    pass

class RateLimitError(ScraperError):
    """Raised when rate limit is hit."""
    pass

class ParseError(ScraperError):
    """Raised when document parsing fails."""
    pass

class SourceUnavailableError(ScraperError):
    """Raised when source is down or blocking."""
    pass
```

---

## Monitoring

### Metrics to Track

| Metric | Description |
|--------|-------------|
| `scraper_runs_total` | Total scraper executions |
| `scraper_documents_found` | Documents found per run |
| `scraper_documents_new` | New (non-duplicate) documents |
| `scraper_errors_total` | Errors by type |
| `scraper_latency_seconds` | Time per scraper run |

### Health Checks

```python
async def check_scraper_health() -> dict:
    """Return health status of all scrapers."""
    return {
        "boe": await check_boe_accessible(),
        "eurlex": await check_eurlex_api(),
        "ministries": await check_ministries_accessible(),
        "database": await check_database_connection(),
    }
```
