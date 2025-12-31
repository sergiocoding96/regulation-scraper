# FEATURE_SCORER.md - Opportunity Scoring System

## Overview

The Opportunity Scorer evaluates and ranks identified opportunities based on multiple factors to help prioritize which ones to pursue.

---

## Scoring Model

### Factor Weights

| Factor | Weight | Rationale |
|--------|--------|-----------|
| **Lead Time** | 25% | More time = better preparation, less competition |
| **Market Size** | 25% | Larger market = more revenue potential |
| **Import Feasibility** | 20% | Easier import = lower risk, faster execution |
| **Margin Potential** | 15% | Higher margins = better profitability |
| **Competition** | 15% | Less competition = easier market entry |

### Score Range

All individual scores: **1-10**  
Total weighted score: **1.0-10.0**

---

## Sub-Features

### Feature 1: Scoring Algorithm (`feature/scorer-algorithm`)

#### Lead Time Score

```python
# src/scorer/factors/lead_time.py

from datetime import date, timedelta

def calculate_lead_time_score(deadline: date | None) -> int:
    """
    Score based on time until compliance deadline.
    
    More time = higher score (more opportunity to prepare)
    """
    if deadline is None:
        return 5  # Unknown - neutral score
    
    today = date.today()
    days_until = (deadline - today).days
    months_until = days_until / 30
    
    if months_until > 24:
        return 10  # Excellent - 2+ years
    elif months_until > 18:
        return 9
    elif months_until > 12:
        return 8   # Good - 1-2 years
    elif months_until > 9:
        return 7
    elif months_until > 6:
        return 5   # Tight - 6-12 months
    elif months_until > 3:
        return 3   # Very tight
    elif months_until > 1:
        return 2   # Critical
    elif months_until > 0:
        return 1   # Almost too late
    else:
        return 0   # Deadline passed
```

#### Market Size Score

```python
# src/scorer/factors/market_size.py

def calculate_market_size_score(estimated_units: int | None) -> int:
    """
    Score based on estimated market size.
    
    Larger market = higher score
    """
    if estimated_units is None:
        return 3  # Unknown - conservative
    
    if estimated_units >= 10_000_000:
        return 10  # Massive (all EU vehicles)
    elif estimated_units >= 1_000_000:
        return 9   # Very large (all Spanish vehicles)
    elif estimated_units >= 500_000:
        return 8
    elif estimated_units >= 100_000:
        return 7   # Large
    elif estimated_units >= 50_000:
        return 6
    elif estimated_units >= 10_000:
        return 5   # Medium
    elif estimated_units >= 5_000:
        return 4
    elif estimated_units >= 1_000:
        return 3   # Small
    elif estimated_units >= 100:
        return 2   # Very small
    else:
        return 1   # Niche
```

#### Import Feasibility Score

```python
# src/scorer/factors/import_feasibility.py

def calculate_import_feasibility_score(
    china_sourceable: bool,
    certification_difficulty: str,
    product_complexity: str
) -> int:
    """
    Score based on ease of importing from China.
    
    Easier import = higher score
    """
    if not china_sourceable:
        return 1  # Not viable
    
    base_score = 6
    
    cert_adjustments = {
        "none": 3,
        "low": 2,
        "medium": 0,
        "high": -2,
    }
    
    complexity_adjustments = {
        "low": 2,
        "medium": 0,
        "high": -2,
    }
    
    cert_adj = cert_adjustments.get(certification_difficulty.lower(), 0)
    comp_adj = complexity_adjustments.get(product_complexity.lower(), 0)
    
    final_score = base_score + cert_adj + comp_adj
    return max(1, min(10, final_score))
```

#### Margin Potential Score

```python
# src/scorer/factors/margin.py

def calculate_margin_potential_score(
    estimated_china_cost: float | None,
    estimated_spain_price: float | None,
    logistics_percentage: float = 0.15
) -> int:
    """
    Score based on estimated profit margin.
    
    Higher margin = higher score
    """
    if estimated_china_cost is None or estimated_spain_price is None:
        return 5  # Unknown
    
    landed_cost = estimated_china_cost * (1 + logistics_percentage)
    
    if landed_cost <= 0:
        return 1
    
    gross_profit = estimated_spain_price - landed_cost
    margin_percentage = (gross_profit / estimated_spain_price) * 100
    
    if margin_percentage >= 70:
        return 10
    elif margin_percentage >= 60:
        return 9
    elif margin_percentage >= 50:
        return 8
    elif margin_percentage >= 40:
        return 7
    elif margin_percentage >= 30:
        return 6
    elif margin_percentage >= 20:
        return 5
    elif margin_percentage >= 15:
        return 4
    elif margin_percentage >= 10:
        return 3
    else:
        return 2
```

#### Competition Score

```python
# src/scorer/factors/competition.py

def calculate_competition_score(
    competition_level: str,
    established_brands: list[str] | None = None
) -> int:
    """
    Score based on competitive landscape.
    
    Less competition = higher score
    """
    base_scores = {
        "none": 10,
        "low": 7,
        "medium": 4,
        "high": 2,
    }
    
    base_score = base_scores.get(competition_level.lower(), 5)
    
    if established_brands:
        major_brands = ["max", "makita", "bosch", "dewalt", "hilti"]
        has_major = any(b.lower() in major_brands for b in established_brands)
        if has_major:
            base_score -= 2
    
    return max(1, min(10, base_score))
```

#### Total Score Calculator

```python
# src/scorer/calculator.py

from dataclasses import dataclass

@dataclass
class ScoreBreakdown:
    lead_time: int
    market_size: int
    import_feasibility: int
    margin_potential: int
    competition: int
    total: float
    explanation: str

class OpportunityScorer:
    """Calculate weighted scores for opportunities."""
    
    WEIGHTS = {
        "lead_time": 0.25,
        "market_size": 0.25,
        "import_feasibility": 0.20,
        "margin_potential": 0.15,
        "competition": 0.15,
    }
    
    def calculate(self, opportunity) -> ScoreBreakdown:
        """Calculate all factor scores and weighted total."""
        
        lead_time = calculate_lead_time_score(opportunity.deadline_date)
        market_size = calculate_market_size_score(opportunity.estimated_units)
        import_feasibility = calculate_import_feasibility_score(
            opportunity.china_sourceable,
            opportunity.certification_difficulty,
            opportunity.product_complexity
        )
        margin_potential = calculate_margin_potential_score(
            opportunity.estimated_china_cost,
            opportunity.estimated_spain_price
        )
        competition = calculate_competition_score(
            opportunity.competition_level,
            opportunity.established_brands
        )
        
        total = (
            lead_time * self.WEIGHTS["lead_time"] +
            market_size * self.WEIGHTS["market_size"] +
            import_feasibility * self.WEIGHTS["import_feasibility"] +
            margin_potential * self.WEIGHTS["margin_potential"] +
            competition * self.WEIGHTS["competition"]
        )
        
        explanation = self._generate_explanation(
            lead_time, market_size, import_feasibility,
            margin_potential, competition
        )
        
        return ScoreBreakdown(
            lead_time=lead_time,
            market_size=market_size,
            import_feasibility=import_feasibility,
            margin_potential=margin_potential,
            competition=competition,
            total=round(total, 2),
            explanation=explanation
        )
    
    def _generate_explanation(self, lead, market, import_f, margin, comp) -> str:
        """Generate human-readable score explanation."""
        strengths = []
        weaknesses = []
        
        scores = [
            (lead, "lead time", 7, 3),
            (market, "market size", 7, 3),
            (import_f, "import feasibility", 7, 3),
            (margin, "margin potential", 7, 3),
            (comp, "competition", 7, 3),
        ]
        
        for score, name, high_thresh, low_thresh in scores:
            if score >= high_thresh:
                strengths.append(f"{name} ({score}/10)")
            elif score <= low_thresh:
                weaknesses.append(f"{name} ({score}/10)")
        
        parts = []
        if strengths:
            parts.append("Strengths: " + ", ".join(strengths))
        if weaknesses:
            parts.append("Weaknesses: " + ", ".join(weaknesses))
        
        return " | ".join(parts) if parts else "Balanced opportunity"
```

---

### Feature 2: Ranking and Reporting (`feature/scorer-ranking`)

#### Opportunity Ranker

```python
# src/scorer/ranker.py

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Optional

@dataclass
class RankedOpportunity:
    opportunity_id: str
    title: str
    score: float
    score_breakdown: ScoreBreakdown
    deadline: Optional[date]
    estimated_units: Optional[int]
    status: str

class OpportunityRanker:
    """Rank and filter opportunities."""
    
    def __init__(self, db_session, scorer: OpportunityScorer):
        self.db = db_session
        self.scorer = scorer
    
    async def get_top_opportunities(
        self,
        limit: int = 10,
        min_score: float = 5.0,
        status_filter: list[str] | None = None
    ) -> list[RankedOpportunity]:
        """Get top-ranked opportunities."""
        opportunities = await self._fetch_opportunities(
            min_score=min_score,
            status_filter=status_filter
        )
        
        ranked = []
        for opp in opportunities:
            breakdown = self.scorer.calculate(opp)
            ranked.append(RankedOpportunity(
                opportunity_id=opp.id,
                title=opp.title,
                score=breakdown.total,
                score_breakdown=breakdown,
                deadline=opp.deadline_date,
                estimated_units=opp.estimated_units,
                status=opp.status
            ))
        
        ranked.sort(key=lambda x: x.score, reverse=True)
        return ranked[:limit]
```

#### Report Generator

```python
# src/scorer/reports.py

from dataclasses import dataclass
from datetime import date, timedelta

@dataclass
class WeeklySummary:
    week_start: date
    week_end: date
    new_opportunities: int
    high_score_count: int
    top_opportunities: list[RankedOpportunity]
    upcoming_deadlines: list[RankedOpportunity]

class ReportGenerator:
    """Generate opportunity reports."""
    
    def __init__(self, ranker: OpportunityRanker):
        self.ranker = ranker
    
    async def generate_weekly_summary(self) -> WeeklySummary:
        """Generate weekly summary report."""
        today = date.today()
        week_start = today - timedelta(days=today.weekday())
        week_end = week_start + timedelta(days=6)
        
        top_opps = await self.ranker.get_top_opportunities(limit=5)
        
        return WeeklySummary(
            week_start=week_start,
            week_end=week_end,
            new_opportunities=0,  # Calculate from DB
            high_score_count=len([o for o in top_opps if o.score >= 7]),
            top_opportunities=top_opps,
            upcoming_deadlines=[]
        )
    
    def format_report_text(self, summary: WeeklySummary) -> str:
        """Format summary as text."""
        lines = [
            "# Weekly Opportunity Report",
            f"**Week:** {summary.week_start} to {summary.week_end}",
            "",
            "## Top Opportunities",
        ]
        
        for i, opp in enumerate(summary.top_opportunities, 1):
            lines.append(f"{i}. **{opp.title}** (Score: {opp.score})")
        
        return "\n".join(lines)
```

---

## Testing Strategy

```python
# tests/test_scorer/test_factors.py

import pytest
from datetime import date, timedelta
from src.scorer.factors.lead_time import calculate_lead_time_score

class TestLeadTimeScore:
    
    def test_far_deadline_scores_high(self):
        future = date.today() + timedelta(days=900)
        score = calculate_lead_time_score(future)
        assert score == 10
    
    def test_past_deadline_scores_zero(self):
        past = date.today() - timedelta(days=30)
        score = calculate_lead_time_score(past)
        assert score == 0
```

---

## CLI Commands

```bash
# Score a specific opportunity
python -m src.scorer.cli score --opportunity-id abc123

# Generate weekly report
python -m src.scorer.cli weekly-report

# Get top opportunities
python -m src.scorer.cli top --limit 10 --min-score 6.0

# Export rankings
python -m src.scorer.cli export --format csv --output rankings.csv
```
