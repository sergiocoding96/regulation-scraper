# FEATURE_MATCHER.md - Supplier Matching System

## Overview

The Supplier Matcher generates search queries from opportunity data and helps identify potential Chinese suppliers on Alibaba, 1688, and other platforms.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                   SUPPLIER MATCHER SYSTEM                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              OPPORTUNITY DATA                              │  │
│  │        (Product specs, certifications, standards)          │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              QUERY GENERATOR                               │  │
│  │                                                            │  │
│  │  - English queries for Alibaba.com                        │  │
│  │  - Chinese queries for 1688.com                           │  │
│  │  - Synonym expansion                                       │  │
│  │  - Standard number inclusion                               │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              SEARCH URL GENERATOR                          │  │
│  │                                                            │  │
│  │  - Alibaba search URLs                                     │  │
│  │  - 1688 search URLs                                        │  │
│  │  - Made-in-China URLs                                      │  │
│  │  - Filter parameters (verified, CE, MOQ)                   │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              MANUAL RESULT INPUT                           │  │
│  │                                                            │  │
│  │  - User searches and inputs findings                       │  │
│  │  - Structured supplier data entry                          │  │
│  │  - Price/MOQ/certification capture                         │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              SUPPLIER DATABASE                             │  │
│  │                                                            │  │
│  │  - Matched suppliers per opportunity                       │  │
│  │  - Comparison views                                        │  │
│  │  - Contact/follow-up tracking                              │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Sub-Features

### Feature 1: Query Generator (`feature/matcher-query-generator`)

**Purpose:** Generate optimized search queries from opportunity data.

#### Query Generator Implementation

```python
# src/matcher/query_generator.py

from dataclasses import dataclass

@dataclass
class GeneratedQueries:
    opportunity_id: str
    alibaba_queries: list[str]
    alibaba_urls: list[str]
    queries_1688: list[str]
    urls_1688: list[str]
    made_in_china_queries: list[str]
    made_in_china_urls: list[str]

class QueryGenerator:
    """Generate search queries from opportunity data."""
    
    # Common product term translations
    TRANSLATIONS = {
        "safety equipment": "安全设备",
        "protective gear": "防护装备",
        "construction tool": "建筑工具",
        "vehicle accessory": "汽车配件",
        "emergency light": "应急灯",
        "beacon": "信号灯",
        "certification": "认证",
        "CE certified": "CE认证",
    }
    
    # Synonym expansions
    SYNONYMS = {
        "beacon": ["warning light", "emergency beacon", "signal light", "strobe"],
        "rebar tier": ["rebar tying tool", "rebar binding machine", "automatic rebar tier"],
        "safety vest": ["reflective vest", "high visibility vest", "hi-vis vest"],
    }
    
    def generate(self, opportunity) -> GeneratedQueries:
        """Generate all search queries for an opportunity."""
        
        # Start with AI-generated queries from extraction
        base_queries = opportunity.alibaba_queries or []
        
        # Expand with synonyms
        expanded = self._expand_synonyms(base_queries)
        
        # Add standard numbers if present
        if opportunity.standards_referenced:
            expanded.extend(self._queries_with_standards(
                base_queries, 
                opportunity.standards_referenced
            ))
        
        # Generate Chinese translations
        chinese_queries = self._translate_queries(expanded)
        
        # Generate URLs
        alibaba_urls = [self._alibaba_url(q) for q in expanded]
        urls_1688 = [self._1688_url(q) for q in chinese_queries]
        made_in_china_urls = [self._made_in_china_url(q) for q in expanded]
        
        return GeneratedQueries(
            opportunity_id=opportunity.id,
            alibaba_queries=expanded,
            alibaba_urls=alibaba_urls,
            queries_1688=chinese_queries,
            urls_1688=urls_1688,
            made_in_china_queries=expanded,
            made_in_china_urls=made_in_china_urls
        )
    
    def _expand_synonyms(self, queries: list[str]) -> list[str]:
        """Expand queries with synonyms."""
        expanded = list(queries)
        
        for query in queries:
            query_lower = query.lower()
            for term, synonyms in self.SYNONYMS.items():
                if term in query_lower:
                    for syn in synonyms:
                        expanded.append(query_lower.replace(term, syn))
        
        return list(set(expanded))  # Deduplicate
    
    def _queries_with_standards(
        self, 
        queries: list[str], 
        standards: list[str]
    ) -> list[str]:
        """Add standard numbers to queries."""
        with_standards = []
        for query in queries[:3]:  # Only top queries
            for standard in standards[:2]:  # Only first 2 standards
                with_standards.append(f"{query} {standard}")
        return with_standards
    
    def _translate_queries(self, queries: list[str]) -> list[str]:
        """Translate queries to Chinese for 1688."""
        translated = []
        for query in queries:
            # Simple word replacement (for demo)
            # In production, use translation API
            chinese = query
            for eng, chn in self.TRANSLATIONS.items():
                chinese = chinese.replace(eng, chn)
            translated.append(chinese)
        return translated
    
    def _alibaba_url(self, query: str) -> str:
        """Generate Alibaba search URL."""
        encoded = query.replace(" ", "+")
        return (
            f"https://www.alibaba.com/trade/search?"
            f"SearchText={encoded}"
            f"&selectedTab=product"
            f"&isCertificateSupplier=true"  # Verified suppliers
        )
    
    def _1688_url(self, query: str) -> str:
        """Generate 1688 search URL."""
        from urllib.parse import quote
        encoded = quote(query)
        return f"https://s.1688.com/selloffer/offer_search.htm?keywords={encoded}"
    
    def _made_in_china_url(self, query: str) -> str:
        """Generate Made-in-China search URL."""
        encoded = query.replace(" ", "-")
        return f"https://www.made-in-china.com/products-search/hot-china-products/{encoded}.html"
```

#### Query Optimization

```python
# src/matcher/query_optimizer.py

class QueryOptimizer:
    """Optimize queries for better search results."""
    
    # Words to remove (too generic)
    STOPWORDS = {"product", "item", "thing", "equipment", "device"}
    
    # Certification terms that help filtering
    CERT_TERMS = {"CE", "ISO", "certified", "approved", "homologated"}
    
    def optimize(self, query: str) -> str:
        """Optimize a single query."""
        words = query.lower().split()
        
        # Remove stopwords
        words = [w for w in words if w not in self.STOPWORDS]
        
        # Ensure core product term is first
        # (Alibaba weights first words more heavily)
        
        return " ".join(words)
    
    def generate_variations(self, query: str) -> list[str]:
        """Generate query variations for broader coverage."""
        variations = [query]
        
        # Add "wholesale" variant
        variations.append(f"{query} wholesale")
        
        # Add "factory" variant
        variations.append(f"{query} factory direct")
        
        # Add certification variant
        variations.append(f"{query} CE certified")
        
        return variations
```

---

### Feature 2: Alibaba Integration (`feature/matcher-alibaba`)

**Purpose:** Provide tools for semi-automated Alibaba research.

#### Supplier Data Model

```python
# src/matcher/models.py

from dataclasses import dataclass
from datetime import datetime
from typing import Optional

@dataclass
class SupplierMatch:
    id: str
    opportunity_id: str
    
    # Supplier info
    supplier_name: str
    supplier_url: str
    platform: str  # alibaba, 1688, made_in_china
    
    # Product info
    product_name: str
    product_url: str
    
    # Pricing
    price_min: Optional[float]
    price_max: Optional[float]
    price_currency: str = "USD"
    moq: Optional[int]
    
    # Certifications
    has_ce: bool = False
    certifications: list[str] = None
    
    # Supplier quality indicators
    years_in_business: Optional[int]
    verified_supplier: bool = False
    trade_assurance: bool = False
    gold_supplier: bool = False
    
    # Assessment
    notes: str = ""
    rating: Optional[int] = None  # 1-5 stars
    contacted: bool = False
    sample_ordered: bool = False
    
    # Metadata
    found_at: datetime = None
    updated_at: datetime = None
```

#### Manual Input Interface

```python
# src/matcher/input_handler.py

from dataclasses import asdict
import json

class SupplierInputHandler:
    """Handle manual supplier data input."""
    
    def __init__(self, db_session):
        self.db = db_session
    
    async def add_supplier(
        self,
        opportunity_id: str,
        supplier_data: dict
    ) -> SupplierMatch:
        """Add a manually found supplier."""
        
        supplier = SupplierMatch(
            id=generate_uuid(),
            opportunity_id=opportunity_id,
            supplier_name=supplier_data["supplier_name"],
            supplier_url=supplier_data["supplier_url"],
            platform=supplier_data.get("platform", "alibaba"),
            product_name=supplier_data["product_name"],
            product_url=supplier_data["product_url"],
            price_min=supplier_data.get("price_min"),
            price_max=supplier_data.get("price_max"),
            moq=supplier_data.get("moq"),
            has_ce=supplier_data.get("has_ce", False),
            certifications=supplier_data.get("certifications", []),
            verified_supplier=supplier_data.get("verified_supplier", False),
            trade_assurance=supplier_data.get("trade_assurance", False),
            notes=supplier_data.get("notes", ""),
            found_at=datetime.utcnow()
        )
        
        await self.db.save(supplier)
        return supplier
    
    async def bulk_import(
        self,
        opportunity_id: str,
        suppliers_json: str
    ) -> list[SupplierMatch]:
        """Import multiple suppliers from JSON."""
        data = json.loads(suppliers_json)
        suppliers = []
        
        for item in data:
            supplier = await self.add_supplier(opportunity_id, item)
            suppliers.append(supplier)
        
        return suppliers
```

#### Comparison View

```python
# src/matcher/comparison.py

from dataclasses import dataclass

@dataclass
class SupplierComparison:
    opportunity_id: str
    opportunity_title: str
    suppliers: list[SupplierMatch]
    comparison_table: str  # Formatted table

class SupplierComparator:
    """Compare suppliers for an opportunity."""
    
    def __init__(self, db_session):
        self.db = db_session
    
    async def get_comparison(
        self, 
        opportunity_id: str
    ) -> SupplierComparison:
        """Generate supplier comparison for an opportunity."""
        
        suppliers = await self.db.get_suppliers(opportunity_id)
        opportunity = await self.db.get_opportunity(opportunity_id)
        
        table = self._format_comparison_table(suppliers)
        
        return SupplierComparison(
            opportunity_id=opportunity_id,
            opportunity_title=opportunity.title,
            suppliers=suppliers,
            comparison_table=table
        )
    
    def _format_comparison_table(
        self, 
        suppliers: list[SupplierMatch]
    ) -> str:
        """Format suppliers as comparison table."""
        
        if not suppliers:
            return "No suppliers found yet."
        
        headers = [
            "Supplier", "Price Range", "MOQ", 
            "CE", "Verified", "Rating", "Notes"
        ]
        
        rows = []
        for s in suppliers:
            price = f"${s.price_min or '?'} - ${s.price_max or '?'}"
            rows.append([
                s.supplier_name[:20],
                price,
                str(s.moq or "?"),
                "✓" if s.has_ce else "✗",
                "✓" if s.verified_supplier else "✗",
                "★" * (s.rating or 0),
                s.notes[:30] if s.notes else ""
            ])
        
        # Format as markdown table
        lines = ["| " + " | ".join(headers) + " |"]
        lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
        for row in rows:
            lines.append("| " + " | ".join(row) + " |")
        
        return "\n".join(lines)
    
    def get_recommendation(
        self, 
        suppliers: list[SupplierMatch]
    ) -> Optional[SupplierMatch]:
        """Get recommended supplier based on criteria."""
        
        if not suppliers:
            return None
        
        # Score each supplier
        def score_supplier(s: SupplierMatch) -> float:
            score = 0
            
            # Prefer verified suppliers
            if s.verified_supplier:
                score += 3
            if s.trade_assurance:
                score += 2
            
            # Prefer CE certified
            if s.has_ce:
                score += 3
            
            # Prefer lower MOQ
            if s.moq and s.moq <= 100:
                score += 2
            elif s.moq and s.moq <= 500:
                score += 1
            
            # User rating
            if s.rating:
                score += s.rating
            
            return score
        
        scored = [(score_supplier(s), s) for s in suppliers]
        scored.sort(key=lambda x: x[0], reverse=True)
        
        return scored[0][1] if scored else None
```

---

## CLI Commands

```bash
# Generate queries for an opportunity
python -m src.matcher.cli generate-queries --opportunity-id abc123

# Add a supplier manually
python -m src.matcher.cli add-supplier --opportunity-id abc123 \
    --name "Supplier Co" \
    --url "https://alibaba.com/..." \
    --price-min 50 \
    --price-max 100 \
    --moq 100

# Import suppliers from JSON file
python -m src.matcher.cli import --opportunity-id abc123 --file suppliers.json

# View supplier comparison
python -m src.matcher.cli compare --opportunity-id abc123

# Get recommended supplier
python -m src.matcher.cli recommend --opportunity-id abc123

# Export all queries to file
python -m src.matcher.cli export-queries --output queries.md
```

---

## Testing Strategy

```python
# tests/test_matcher/test_query_generator.py

import pytest
from src.matcher.query_generator import QueryGenerator

class TestQueryGenerator:
    
    def test_generates_alibaba_queries(self, sample_opportunity):
        generator = QueryGenerator()
        result = generator.generate(sample_opportunity)
        
        assert len(result.alibaba_queries) > 0
        assert len(result.alibaba_urls) > 0
    
    def test_expands_synonyms(self):
        generator = QueryGenerator()
        queries = ["rebar tier"]
        expanded = generator._expand_synonyms(queries)
        
        assert "rebar tying tool" in expanded
        assert len(expanded) > len(queries)
    
    def test_generates_valid_alibaba_url(self):
        generator = QueryGenerator()
        url = generator._alibaba_url("rebar tying tool")
        
        assert "alibaba.com" in url
        assert "rebar+tying+tool" in url
```

---

## Output Examples

### Generated Queries Report

```markdown
# Supplier Search Queries

## Opportunity: V16 Emergency Beacon (Spain 2026)

### Alibaba.com Queries
1. V16 emergency beacon
2. vehicle warning light CE certified
3. automotive strobe light
4. car emergency signal light
5. V16 beacon factory direct

### Alibaba URLs
- [V16 emergency beacon](https://alibaba.com/trade/search?SearchText=V16+emergency+beacon)
- [vehicle warning light CE](https://alibaba.com/trade/search?SearchText=vehicle+warning+light+CE)

### 1688.com Queries (Chinese)
1. V16应急灯
2. 汽车警示灯 CE认证
3. 车载信号灯

### Search Tips
- Look for "Trade Assurance" suppliers
- Verify CE certification documents
- Check MOQ flexibility
- Request samples before bulk order
```
