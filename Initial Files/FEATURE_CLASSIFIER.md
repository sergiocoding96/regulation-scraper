# FEATURE_CLASSIFIER.md - AI Classification System

## Overview

The AI Classifier processes scraped documents to identify and extract business opportunities from regulatory mandates.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                   AI CLASSIFIER SYSTEM                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              PROCESSING QUEUE                              │  │
│  │        (Unprocessed documents from scrapers)               │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              STAGE 1: OPPORTUNITY FILTER                   │  │
│  │                                                            │  │
│  │  Model: Gemini 1.5 Flash (fast, cheap)                    │  │
│  │  Task: Binary classification + confidence                  │  │
│  │  Output: is_opportunity (bool), confidence (0-1)          │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│              ┌─────────────┼─────────────────┐                  │
│              │             │                 │                   │
│              ▼             ▼                 ▼                   │
│        ┌─────────┐   ┌─────────┐      ┌─────────┐              │
│        │ Archive │   │ Manual  │      │ Extract │              │
│        │ (< 0.4) │   │ Review  │      │ (≥ 0.7) │              │
│        └─────────┘   │(0.4-0.7)│      └────┬────┘              │
│                      └─────────┘           │                    │
│                                            ▼                    │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              STAGE 2: OPPORTUNITY EXTRACTOR                │  │
│  │                                                            │  │
│  │  Model: Gemini 1.5 Pro (capable)                          │  │
│  │  Task: Structured data extraction                          │  │
│  │  Output: Deadline, specs, market size, search queries     │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              OPPORTUNITY STORAGE                           │  │
│  │              (Database + Notion sync)                      │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Sub-Features

### Feature 1: Opportunity Filter (`feature/classifier-filter`)

**Purpose:** Fast binary classification to identify potential product mandates.

#### Gemini Client

```python
# src/classifier/client.py

import google.generativeai as genai
from dataclasses import dataclass
from typing import Optional

@dataclass
class ClassificationResult:
    is_opportunity: bool
    confidence: float
    reasoning: str
    key_phrases: list[str]
    tokens_used: int
    cost_estimate: float

class GeminiClient:
    def __init__(self, api_key: str):
        genai.configure(api_key=api_key)
        self.flash_model = genai.GenerativeModel('gemini-1.5-flash')
        self.pro_model = genai.GenerativeModel('gemini-1.5-pro')
    
    async def classify(
        self, 
        content: str, 
        model: str = "flash"
    ) -> ClassificationResult:
        """Run classification on document content."""
        pass
```

#### Filter Prompt

```python
# src/classifier/prompts.py

FILTER_PROMPT = """
You are analyzing Spanish and EU regulations to identify business opportunities.

Analyze this regulation document and determine if it creates a PRODUCT MANDATE - 
meaning it requires people or businesses to purchase specific physical products 
or equipment.

## GOOD SIGNALS (likely opportunity):
- "obligatorio" + product/equipment mention
- "a partir de [date]" + requirement
- "homologación" / "certificación" requirements  
- "sustitución de" (replacing existing products)
- Specific technical standards (EN, ISO, UNE)
- Deadlines for compliance
- Penalties for non-compliance
- "todos los vehículos deberán"
- "equipamiento obligatorio"
- "requisitos técnicos"

## BAD SIGNALS (not an opportunity):
- Administrative/procedural changes only
- Tax regulations
- Reporting requirements without products
- Policy statements without mandates
- Amendments to existing text without new requirements
- Personnel appointments
- Budget allocations
- Organizational changes

## DOCUMENT TO ANALYZE:
---
{document_content}
---

## RESPONSE FORMAT:
Respond with valid JSON only, no markdown formatting:
{{
    "is_opportunity": true or false,
    "confidence": 0.0 to 1.0,
    "reasoning": "Brief 1-2 sentence explanation",
    "key_phrases": ["relevant quote 1", "relevant quote 2"]
}}
"""
```

#### Filter Implementation

```python
# src/classifier/filter.py

import json
from .client import GeminiClient, ClassificationResult
from .prompts import FILTER_PROMPT

class OpportunityFilter:
    def __init__(self, client: GeminiClient):
        self.client = client
        
    async def classify(self, content: str) -> ClassificationResult:
        """
        Classify a document as opportunity or not.
        
        Returns ClassificationResult with confidence score.
        """
        prompt = FILTER_PROMPT.format(document_content=content[:15000])  # Token limit
        
        response = await self.client.flash_model.generate_content_async(
            prompt,
            generation_config={
                "temperature": 0.1,  # Low for consistency
                "max_output_tokens": 500,
            }
        )
        
        # Parse JSON response
        result = self._parse_response(response.text)
        return result
    
    def _parse_response(self, text: str) -> ClassificationResult:
        """Parse JSON response from model."""
        # Handle markdown code blocks if present
        if "```json" in text:
            text = text.split("```json")[1].split("```")[0]
        elif "```" in text:
            text = text.split("```")[1].split("```")[0]
            
        data = json.loads(text.strip())
        return ClassificationResult(
            is_opportunity=data["is_opportunity"],
            confidence=data["confidence"],
            reasoning=data["reasoning"],
            key_phrases=data.get("key_phrases", []),
            tokens_used=0,  # Update from response metadata
            cost_estimate=0.0
        )
```

#### Confidence Thresholds

```python
# src/classifier/thresholds.py

class ConfidenceThresholds:
    EXTRACT = 0.7      # Auto-proceed to extraction
    REVIEW = 0.4       # Flag for manual review
    ARCHIVE = 0.0      # Below REVIEW, archive without extraction
    
    @classmethod
    def get_action(cls, confidence: float) -> str:
        if confidence >= cls.EXTRACT:
            return "extract"
        elif confidence >= cls.REVIEW:
            return "review"
        else:
            return "archive"
```

---

### Feature 2: Opportunity Extractor (`feature/classifier-extractor`)

**Purpose:** Extract structured data from identified opportunities.

#### Extraction Prompt

```python
# src/classifier/prompts.py

EXTRACTION_PROMPT = """
Extract detailed information from this regulation that mandates product purchases.

## DOCUMENT:
---
{document_content}
---

## EXTRACTION TASK:
Extract all relevant information and respond with valid JSON:

{{
    "title": "Short descriptive title (max 100 chars)",
    "summary": "2-3 sentence summary of what is required",
    
    "deadline": {{
        "date": "YYYY-MM-DD or null if not specified",
        "is_firm": true/false (is this a hard deadline?),
        "description": "e.g., 'mandatory from this date', 'phase-in period ends'"
    }},
    
    "product_requirements": {{
        "description": "What product/equipment is required",
        "technical_specs": [
            "spec 1",
            "spec 2"
        ],
        "certifications_needed": ["CE", "specific homologations"],
        "standards_referenced": ["EN 12345", "ISO 9001", "UNE 12345"]
    }},
    
    "market_scope": {{
        "who_must_comply": "Description of affected population",
        "geographic_scope": "Spain / EU / specific regions",
        "estimated_units": number or null,
        "estimation_method": "How you estimated (e.g., 'registered vehicles in Spain')"
    }},
    
    "enforcement": {{
        "penalty_amount": "Euro amount or range, or null",
        "penalty_type": "fine / points / prohibition / other",
        "enforcement_body": "Who enforces (e.g., 'DGT', 'Local authorities')"
    }},
    
    "import_assessment": {{
        "likely_china_sourceable": true/false,
        "product_complexity": "low / medium / high",
        "certification_difficulty": "low / medium / high",
        "reasoning": "Brief explanation of import feasibility"
    }},
    
    "suggested_alibaba_queries": [
        "english search term 1",
        "english search term 2",
        "english search term 3"
    ],
    
    "suggested_1688_queries": [
        "chinese search term 1 (if you can translate)",
        "chinese search term 2"
    ],
    
    "risk_factors": [
        "Any concerns or risks identified"
    ],
    
    "additional_notes": "Any other relevant observations"
}}

## IMPORTANT:
- Be specific about product requirements
- Estimate market size conservatively
- Include all referenced standards
- If information is not in the document, use null
"""
```

#### Extraction Implementation

```python
# src/classifier/extractor.py

from dataclasses import dataclass
from typing import Optional
from datetime import date
import json

@dataclass
class ExtractedOpportunity:
    title: str
    summary: str
    deadline_date: Optional[date]
    deadline_is_firm: bool
    deadline_description: str
    product_description: str
    technical_specs: list[str]
    certifications_needed: list[str]
    standards_referenced: list[str]
    who_must_comply: str
    geographic_scope: str
    estimated_units: Optional[int]
    estimation_method: str
    penalty_amount: Optional[str]
    penalty_type: str
    enforcement_body: str
    china_sourceable: bool
    product_complexity: str
    certification_difficulty: str
    import_reasoning: str
    alibaba_queries: list[str]
    queries_1688: list[str]
    risk_factors: list[str]
    additional_notes: str
    raw_response: dict

class OpportunityExtractor:
    def __init__(self, client: GeminiClient):
        self.client = client
        
    async def extract(self, content: str) -> ExtractedOpportunity:
        """
        Extract structured opportunity data from document.
        
        Uses Gemini Pro for better reasoning capability.
        """
        prompt = EXTRACTION_PROMPT.format(document_content=content[:30000])
        
        response = await self.client.pro_model.generate_content_async(
            prompt,
            generation_config={
                "temperature": 0.2,
                "max_output_tokens": 2000,
            }
        )
        
        return self._parse_response(response.text)
    
    def _parse_response(self, text: str) -> ExtractedOpportunity:
        """Parse JSON response into ExtractedOpportunity."""
        # Clean JSON from markdown if needed
        if "```json" in text:
            text = text.split("```json")[1].split("```")[0]
        
        data = json.loads(text.strip())
        
        # Parse deadline date
        deadline_date = None
        if data.get("deadline", {}).get("date"):
            try:
                deadline_date = date.fromisoformat(data["deadline"]["date"])
            except ValueError:
                pass
        
        return ExtractedOpportunity(
            title=data.get("title", ""),
            summary=data.get("summary", ""),
            deadline_date=deadline_date,
            deadline_is_firm=data.get("deadline", {}).get("is_firm", False),
            deadline_description=data.get("deadline", {}).get("description", ""),
            product_description=data.get("product_requirements", {}).get("description", ""),
            technical_specs=data.get("product_requirements", {}).get("technical_specs", []),
            certifications_needed=data.get("product_requirements", {}).get("certifications_needed", []),
            standards_referenced=data.get("product_requirements", {}).get("standards_referenced", []),
            who_must_comply=data.get("market_scope", {}).get("who_must_comply", ""),
            geographic_scope=data.get("market_scope", {}).get("geographic_scope", ""),
            estimated_units=data.get("market_scope", {}).get("estimated_units"),
            estimation_method=data.get("market_scope", {}).get("estimation_method", ""),
            penalty_amount=data.get("enforcement", {}).get("penalty_amount"),
            penalty_type=data.get("enforcement", {}).get("penalty_type", ""),
            enforcement_body=data.get("enforcement", {}).get("enforcement_body", ""),
            china_sourceable=data.get("import_assessment", {}).get("likely_china_sourceable", False),
            product_complexity=data.get("import_assessment", {}).get("product_complexity", "unknown"),
            certification_difficulty=data.get("import_assessment", {}).get("certification_difficulty", "unknown"),
            import_reasoning=data.get("import_assessment", {}).get("reasoning", ""),
            alibaba_queries=data.get("suggested_alibaba_queries", []),
            queries_1688=data.get("suggested_1688_queries", []),
            risk_factors=data.get("risk_factors", []),
            additional_notes=data.get("additional_notes", ""),
            raw_response=data
        )
```

---

### Feature 3: Classification Pipeline (`feature/classifier-pipeline`)

**Purpose:** Orchestrate the full classification workflow.

#### Pipeline Implementation

```python
# src/classifier/pipeline.py

from dataclasses import dataclass
from enum import Enum
from typing import Optional
import asyncio

from .filter import OpportunityFilter
from .extractor import OpportunityExtractor
from .thresholds import ConfidenceThresholds
from ..database.models import Document, Opportunity

class ProcessingStatus(Enum):
    ARCHIVED = "archived"
    NEEDS_REVIEW = "needs_review"
    EXTRACTED = "extracted"
    FAILED = "failed"

@dataclass
class PipelineResult:
    document_id: str
    status: ProcessingStatus
    confidence: Optional[float]
    opportunity_id: Optional[str]
    error: Optional[str]

class ClassificationPipeline:
    def __init__(
        self, 
        filter_: OpportunityFilter,
        extractor: OpportunityExtractor,
        db_session
    ):
        self.filter = filter_
        self.extractor = extractor
        self.db = db_session
        
    async def process_document(self, document: Document) -> PipelineResult:
        """
        Process a single document through the classification pipeline.
        """
        try:
            # Stage 1: Filter
            classification = await self.filter.classify(document.content)
            action = ConfidenceThresholds.get_action(classification.confidence)
            
            if action == "archive":
                await self._mark_processed(document.id, archived=True)
                return PipelineResult(
                    document_id=document.id,
                    status=ProcessingStatus.ARCHIVED,
                    confidence=classification.confidence,
                    opportunity_id=None,
                    error=None
                )
            
            if action == "review":
                await self._mark_for_review(document.id, classification)
                return PipelineResult(
                    document_id=document.id,
                    status=ProcessingStatus.NEEDS_REVIEW,
                    confidence=classification.confidence,
                    opportunity_id=None,
                    error=None
                )
            
            # Stage 2: Extract (action == "extract")
            extracted = await self.extractor.extract(document.content)
            opportunity_id = await self._store_opportunity(document, extracted)
            
            return PipelineResult(
                document_id=document.id,
                status=ProcessingStatus.EXTRACTED,
                confidence=classification.confidence,
                opportunity_id=opportunity_id,
                error=None
            )
            
        except Exception as e:
            return PipelineResult(
                document_id=document.id,
                status=ProcessingStatus.FAILED,
                confidence=None,
                opportunity_id=None,
                error=str(e)
            )
    
    async def process_queue(
        self, 
        batch_size: int = 10,
        max_concurrent: int = 3
    ) -> list[PipelineResult]:
        """
        Process all unprocessed documents in the queue.
        """
        documents = await self._get_unprocessed(batch_size)
        
        # Process with limited concurrency
        semaphore = asyncio.Semaphore(max_concurrent)
        
        async def process_with_limit(doc):
            async with semaphore:
                return await self.process_document(doc)
        
        tasks = [process_with_limit(doc) for doc in documents]
        results = await asyncio.gather(*tasks)
        
        return results
    
    async def reprocess_document(self, document_id: str) -> PipelineResult:
        """
        Reprocess a specific document (e.g., after prompt improvements).
        """
        document = await self._get_document(document_id)
        return await self.process_document(document)
```

#### CLI Commands

```bash
# Process all unprocessed documents
python -m src.classifier.cli process-queue

# Process with custom batch size
python -m src.classifier.cli process-queue --batch-size 50

# Reprocess specific document
python -m src.classifier.cli reprocess --document-id abc123

# View processing statistics
python -m src.classifier.cli stats

# View documents needing manual review
python -m src.classifier.cli review-queue
```

---

## Testing Strategy

### Filter Tests

```python
# tests/test_classifier/test_filter.py

import pytest
from src.classifier.filter import OpportunityFilter

class TestOpportunityFilter:
    
    @pytest.mark.parametrize("content,expected", [
        # Clear opportunity - V16 baliza type
        (
            "A partir del 1 de enero de 2026 será obligatorio...",
            True
        ),
        # Administrative change - not opportunity
        (
            "Se modifica el artículo 5 del Real Decreto...",
            False
        ),
        # Equipment mandate
        (
            "Todos los vehículos deberán estar equipados con...",
            True
        ),
    ])
    async def test_classification_accuracy(
        self, 
        filter_instance, 
        content, 
        expected
    ):
        result = await filter_instance.classify(content)
        assert result.is_opportunity == expected
```

### Extractor Tests

```python
# tests/test_classifier/test_extractor.py

import pytest
from src.classifier.extractor import OpportunityExtractor

class TestOpportunityExtractor:
    
    async def test_extracts_deadline(self, extractor_instance):
        content = load_fixture("regulation_with_deadline.txt")
        result = await extractor_instance.extract(content)
        
        assert result.deadline_date is not None
        assert result.deadline_date.year == 2026
    
    async def test_extracts_market_size(self, extractor_instance):
        content = load_fixture("vehicle_regulation.txt")
        result = await extractor_instance.extract(content)
        
        assert result.estimated_units is not None
        assert result.estimated_units > 0
```

### Golden Test Cases

Create fixtures from real regulations with known correct extractions:

```
tests/fixtures/
├── golden/
│   ├── v16_baliza/
│   │   ├── input.txt
│   │   └── expected_output.json
│   ├── construction_safety/
│   │   ├── input.txt
│   │   └── expected_output.json
│   └── food_labeling/
│       ├── input.txt
│       └── expected_output.json
```

---

## Cost Management

### Token Estimation

```python
def estimate_tokens(text: str) -> int:
    """Rough token estimate (Spanish text)."""
    # Average ~4 characters per token for Spanish
    return len(text) // 4

def estimate_cost(
    input_tokens: int, 
    output_tokens: int,
    model: str
) -> float:
    """Estimate API cost in USD."""
    rates = {
        "flash": {"input": 0.075 / 1_000_000, "output": 0.30 / 1_000_000},
        "pro": {"input": 1.25 / 1_000_000, "output": 5.00 / 1_000_000},
    }
    rate = rates[model]
    return (input_tokens * rate["input"]) + (output_tokens * rate["output"])
```

### Daily Budget Limits

```python
# src/classifier/budget.py

class BudgetManager:
    def __init__(self, daily_limit_usd: float = 5.0):
        self.daily_limit = daily_limit_usd
        
    async def can_process(self, estimated_cost: float) -> bool:
        """Check if we're within daily budget."""
        spent_today = await self._get_daily_spend()
        return (spent_today + estimated_cost) <= self.daily_limit
    
    async def record_spend(self, cost: float):
        """Record API spend."""
        pass
```

---

## Error Handling

```python
# src/classifier/exceptions.py

class ClassifierError(Exception):
    """Base exception for classifier errors."""
    pass

class APIError(ClassifierError):
    """Gemini API error."""
    pass

class ParseError(ClassifierError):
    """Failed to parse model response."""
    pass

class BudgetExceededError(ClassifierError):
    """Daily budget limit reached."""
    pass

class ContentTooLongError(ClassifierError):
    """Document exceeds token limit."""
    pass
```
