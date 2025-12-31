# FEATURE_ALERT.md - Alert & Notification System

## Overview

The Alert System notifies you of new opportunities and keeps track of all discovered opportunities in a Notion dashboard.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     ALERT SYSTEM                                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              TRIGGER SOURCES                               │  │
│  │                                                            │  │
│  │  - New opportunity created (score ≥ threshold)            │  │
│  │  - Deadline approaching (6 months, 3 months, 1 month)     │  │
│  │  - Scraper failure (2+ consecutive)                       │  │
│  │  - Weekly summary (scheduled)                              │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│                            ▼                                     │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              NOTIFICATION ROUTER                           │  │
│  │                                                            │  │
│  │  Route by priority and type:                               │  │
│  │  - High priority → Email + Notion                          │  │
│  │  - Medium priority → Notion only                           │  │
│  │  - Low priority → Log only                                 │  │
│  └─────────────────────────┬─────────────────────────────────┘  │
│                            │                                     │
│              ┌─────────────┼─────────────────┐                  │
│              ▼             ▼                 ▼                   │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐         │
│  │   Notion    │  │    Email    │  │     Logs        │         │
│  │  Dashboard  │  │  (SendGrid) │  │   (Internal)    │         │
│  └─────────────┘  └─────────────┘  └─────────────────┘         │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Sub-Features

### Feature 1: Notion Integration (`feature/alert-notion`)

**Purpose:** Sync opportunities to Notion database for tracking and review.

#### Notion Database Schema

```python
# src/alerts/notion_schema.py

NOTION_DATABASE_SCHEMA = {
    "Name": {"title": {}},
    "Status": {
        "select": {
            "options": [
                {"name": "New", "color": "blue"},
                {"name": "Reviewing", "color": "yellow"},
                {"name": "Pursuing", "color": "green"},
                {"name": "Rejected", "color": "red"},
                {"name": "Completed", "color": "gray"},
            ]
        }
    },
    "Score": {"number": {"format": "number"}},
    "Deadline": {"date": {}},
    "Market Size": {"number": {"format": "number"}},
    "Lead Time (Months)": {"formula": {"expression": "dateBetween(prop(\"Deadline\"), now(), \"months\")"}},
    "Source": {"url": {}},
    "Product Description": {"rich_text": {}},
    "Certifications Needed": {"multi_select": {}},
    "Alibaba Queries": {"rich_text": {}},
    "Notes": {"rich_text": {}},
    "Created": {"created_time": {}},
    "Last Updated": {"last_edited_time": {}},
}
```

#### Notion Client

```python
# src/alerts/notion_client.py

from notion_client import AsyncClient
from dataclasses import dataclass
from typing import Optional
import os

@dataclass
class NotionConfig:
    api_key: str
    database_id: str

class NotionAlertClient:
    """Client for Notion API operations."""
    
    def __init__(self, config: NotionConfig):
        self.client = AsyncClient(auth=config.api_key)
        self.database_id = config.database_id
    
    async def create_opportunity_page(
        self, 
        opportunity: "Opportunity"
    ) -> str:
        """Create a new page in the opportunities database."""
        
        properties = {
            "Name": {"title": [{"text": {"content": opportunity.title}}]},
            "Status": {"select": {"name": "New"}},
            "Score": {"number": opportunity.total_score},
            "Product Description": {
                "rich_text": [{"text": {"content": opportunity.product_description[:2000]}}]
            },
        }
        
        # Add deadline if present
        if opportunity.deadline_date:
            properties["Deadline"] = {
                "date": {"start": opportunity.deadline_date.isoformat()}
            }
        
        # Add market size if present
        if opportunity.estimated_units:
            properties["Market Size"] = {"number": opportunity.estimated_units}
        
        # Add source URL
        if opportunity.source_url:
            properties["Source"] = {"url": opportunity.source_url}
        
        # Add certifications as multi-select
        if opportunity.certifications_needed:
            properties["Certifications Needed"] = {
                "multi_select": [
                    {"name": cert} for cert in opportunity.certifications_needed[:10]
                ]
            }
        
        # Add Alibaba queries
        if opportunity.alibaba_queries:
            queries_text = "\n".join(f"• {q}" for q in opportunity.alibaba_queries)
            properties["Alibaba Queries"] = {
                "rich_text": [{"text": {"content": queries_text[:2000]}}]
            }
        
        response = await self.client.pages.create(
            parent={"database_id": self.database_id},
            properties=properties
        )
        
        return response["id"]
    
    async def update_opportunity_status(
        self,
        page_id: str,
        status: str,
        notes: Optional[str] = None
    ):
        """Update the status of an opportunity."""
        
        properties = {
            "Status": {"select": {"name": status}}
        }
        
        if notes:
            properties["Notes"] = {
                "rich_text": [{"text": {"content": notes[:2000]}}]
            }
        
        await self.client.pages.update(
            page_id=page_id,
            properties=properties
        )
    
    async def get_opportunities_by_status(
        self, 
        status: str
    ) -> list[dict]:
        """Query opportunities by status."""
        
        response = await self.client.databases.query(
            database_id=self.database_id,
            filter={
                "property": "Status",
                "select": {"equals": status}
            },
            sorts=[{"property": "Score", "direction": "descending"}]
        )
        
        return response["results"]
    
    async def sync_all_opportunities(
        self,
        opportunities: list["Opportunity"]
    ) -> dict:
        """Sync multiple opportunities to Notion."""
        
        created = 0
        updated = 0
        errors = 0
        
        for opp in opportunities:
            try:
                # Check if already exists
                existing = await self._find_by_source_url(opp.source_url)
                
                if existing:
                    await self._update_existing(existing["id"], opp)
                    updated += 1
                else:
                    await self.create_opportunity_page(opp)
                    created += 1
            except Exception as e:
                errors += 1
                print(f"Error syncing {opp.title}: {e}")
        
        return {
            "created": created,
            "updated": updated,
            "errors": errors
        }
```

#### Notion Sync Service

```python
# src/alerts/notion_sync.py

import asyncio
from datetime import datetime

class NotionSyncService:
    """Service for keeping Notion in sync with local database."""
    
    def __init__(self, notion_client: NotionAlertClient, db_session):
        self.notion = notion_client
        self.db = db_session
    
    async def sync_new_opportunities(self):
        """Sync opportunities that haven't been pushed to Notion yet."""
        
        unsynced = await self.db.get_unsynced_opportunities()
        
        for opp in unsynced:
            try:
                page_id = await self.notion.create_opportunity_page(opp)
                await self.db.mark_synced(opp.id, notion_page_id=page_id)
            except Exception as e:
                print(f"Failed to sync {opp.id}: {e}")
    
    async def sync_status_changes(self):
        """Pull status changes from Notion back to local DB."""
        
        # Get all opportunities from Notion
        for status in ["Reviewing", "Pursuing", "Rejected"]:
            pages = await self.notion.get_opportunities_by_status(status)
            
            for page in pages:
                # Update local DB if status changed
                notion_id = page["id"]
                local_opp = await self.db.get_by_notion_id(notion_id)
                
                if local_opp and local_opp.status != status.lower():
                    await self.db.update_status(local_opp.id, status.lower())
```

---

### Feature 2: Email Notifications (`feature/alert-email`)

**Purpose:** Send email alerts for high-priority events.

#### Email Templates

```python
# src/alerts/email_templates.py

HIGH_SCORE_OPPORTUNITY_TEMPLATE = """
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; }
        .header { background: #2563eb; color: white; padding: 20px; }
        .content { padding: 20px; }
        .score { font-size: 48px; font-weight: bold; color: #16a34a; }
        .detail { margin: 10px 0; }
        .label { font-weight: bold; color: #64748b; }
        .cta { background: #2563eb; color: white; padding: 12px 24px; 
               text-decoration: none; border-radius: 6px; display: inline-block; }
    </style>
</head>
<body>
    <div class="header">
        <h1>🎯 New High-Score Opportunity Detected</h1>
    </div>
    <div class="content">
        <h2>{title}</h2>
        
        <div class="score">{score}/10</div>
        
        <div class="detail">
            <span class="label">Deadline:</span> {deadline}
        </div>
        <div class="detail">
            <span class="label">Market Size:</span> {market_size} units
        </div>
        <div class="detail">
            <span class="label">Product:</span> {product_description}
        </div>
        
        <h3>Score Breakdown</h3>
        <ul>
            <li>Lead Time: {lead_time_score}/10</li>
            <li>Market Size: {market_size_score}/10</li>
            <li>Import Feasibility: {import_score}/10</li>
            <li>Margin Potential: {margin_score}/10</li>
            <li>Competition: {competition_score}/10</li>
        </ul>
        
        <h3>Suggested Alibaba Searches</h3>
        <ul>
            {alibaba_queries}
        </ul>
        
        <p>
            <a href="{notion_url}" class="cta">View in Notion</a>
            <a href="{source_url}" class="cta">View Original Document</a>
        </p>
    </div>
</body>
</html>
"""

DEADLINE_APPROACHING_TEMPLATE = """
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; }
        .warning { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; }
    </style>
</head>
<body>
    <div class="warning">
        <h2>⚠️ Deadline Approaching: {title}</h2>
        <p><strong>{days_remaining} days remaining</strong> until compliance deadline.</p>
        <p>Deadline: {deadline}</p>
        <p>Current Status: {status}</p>
    </div>
    <p><a href="{notion_url}">View in Notion</a></p>
</body>
</html>
"""

WEEKLY_SUMMARY_TEMPLATE = """
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; }
        table { border-collapse: collapse; width: 100%; }
        th, td { border: 1px solid #e2e8f0; padding: 12px; text-align: left; }
        th { background: #f1f5f9; }
    </style>
</head>
<body>
    <h1>📊 Weekly Opportunity Report</h1>
    <p>Week of {week_start} to {week_end}</p>
    
    <h2>Summary</h2>
    <ul>
        <li>New opportunities: {new_count}</li>
        <li>High-score opportunities (≥7): {high_score_count}</li>
    </ul>
    
    <h2>Top 5 Opportunities</h2>
    <table>
        <tr>
            <th>Title</th>
            <th>Score</th>
            <th>Deadline</th>
            <th>Market Size</th>
        </tr>
        {opportunity_rows}
    </table>
    
    <h2>Upcoming Deadlines</h2>
    {deadline_list}
    
    <p><a href="{notion_dashboard_url}">View Full Dashboard</a></p>
</body>
</html>
"""

SCRAPER_FAILURE_TEMPLATE = """
<!DOCTYPE html>
<html>
<body>
    <h2>🚨 Scraper Failure Alert</h2>
    <p>The <strong>{scraper_name}</strong> scraper has failed {failure_count} consecutive times.</p>
    
    <h3>Error Details</h3>
    <pre>{error_message}</pre>
    
    <p>Last successful run: {last_success}</p>
    
    <p>Please investigate and resolve the issue.</p>
</body>
</html>
"""
```

#### Email Client

```python
# src/alerts/email_client.py

from sendgrid import SendGridAPIClient
from sendgrid.helpers.mail import Mail, Email, To, Content
from dataclasses import dataclass

@dataclass
class EmailConfig:
    api_key: str
    from_email: str
    to_email: str

class EmailAlertClient:
    """Client for sending email alerts via SendGrid."""
    
    def __init__(self, config: EmailConfig):
        self.client = SendGridAPIClient(config.api_key)
        self.from_email = config.from_email
        self.to_email = config.to_email
    
    async def send_high_score_alert(
        self, 
        opportunity: "Opportunity",
        score_breakdown: "ScoreBreakdown"
    ):
        """Send alert for high-score opportunity."""
        
        alibaba_items = "\n".join(
            f"<li>{q}</li>" for q in (opportunity.alibaba_queries or [])[:5]
        )
        
        html_content = HIGH_SCORE_OPPORTUNITY_TEMPLATE.format(
            title=opportunity.title,
            score=score_breakdown.total,
            deadline=opportunity.deadline_date or "TBD",
            market_size=opportunity.estimated_units or "Unknown",
            product_description=opportunity.product_description[:200],
            lead_time_score=score_breakdown.lead_time,
            market_size_score=score_breakdown.market_size,
            import_score=score_breakdown.import_feasibility,
            margin_score=score_breakdown.margin_potential,
            competition_score=score_breakdown.competition,
            alibaba_queries=alibaba_items,
            notion_url=f"https://notion.so/{opportunity.notion_page_id}",
            source_url=opportunity.source_url or "#"
        )
        
        await self._send_email(
            subject=f"🎯 High-Score Opportunity: {opportunity.title} ({score_breakdown.total}/10)",
            html_content=html_content
        )
    
    async def send_deadline_alert(
        self,
        opportunity: "Opportunity",
        days_remaining: int
    ):
        """Send alert for approaching deadline."""
        
        html_content = DEADLINE_APPROACHING_TEMPLATE.format(
            title=opportunity.title,
            days_remaining=days_remaining,
            deadline=opportunity.deadline_date,
            status=opportunity.status,
            notion_url=f"https://notion.so/{opportunity.notion_page_id}"
        )
        
        await self._send_email(
            subject=f"⚠️ Deadline in {days_remaining} days: {opportunity.title}",
            html_content=html_content
        )
    
    async def send_weekly_summary(self, summary: "WeeklySummary"):
        """Send weekly summary email."""
        
        rows = "\n".join(
            f"<tr><td>{o.title}</td><td>{o.score}</td><td>{o.deadline}</td><td>{o.estimated_units}</td></tr>"
            for o in summary.top_opportunities
        )
        
        deadlines = "\n".join(
            f"<li>{o.deadline}: {o.title}</li>"
            for o in summary.upcoming_deadlines
        )
        
        html_content = WEEKLY_SUMMARY_TEMPLATE.format(
            week_start=summary.week_start,
            week_end=summary.week_end,
            new_count=summary.new_opportunities,
            high_score_count=summary.high_score_count,
            opportunity_rows=rows,
            deadline_list=f"<ul>{deadlines}</ul>",
            notion_dashboard_url="https://notion.so/your-dashboard"
        )
        
        await self._send_email(
            subject=f"📊 Weekly Opportunity Report: {summary.week_start}",
            html_content=html_content
        )
    
    async def send_scraper_failure(
        self,
        scraper_name: str,
        error_message: str,
        failure_count: int,
        last_success: str
    ):
        """Send alert for scraper failure."""
        
        html_content = SCRAPER_FAILURE_TEMPLATE.format(
            scraper_name=scraper_name,
            failure_count=failure_count,
            error_message=error_message,
            last_success=last_success
        )
        
        await self._send_email(
            subject=f"🚨 Scraper Failure: {scraper_name}",
            html_content=html_content
        )
    
    async def _send_email(self, subject: str, html_content: str):
        """Send an email via SendGrid."""
        
        message = Mail(
            from_email=self.from_email,
            to_emails=self.to_email,
            subject=subject,
            html_content=html_content
        )
        
        try:
            response = self.client.send(message)
            return response.status_code == 202
        except Exception as e:
            print(f"Email send failed: {e}")
            return False
```

---

## Alert Triggers

```python
# src/alerts/triggers.py

from dataclasses import dataclass
from enum import Enum

class AlertPriority(Enum):
    HIGH = "high"      # Email + Notion
    MEDIUM = "medium"  # Notion only
    LOW = "low"        # Log only

@dataclass
class AlertTrigger:
    name: str
    priority: AlertPriority
    condition: str  # Human-readable

ALERT_TRIGGERS = [
    AlertTrigger(
        name="high_score_opportunity",
        priority=AlertPriority.HIGH,
        condition="New opportunity with score >= 7.0"
    ),
    AlertTrigger(
        name="deadline_6_months",
        priority=AlertPriority.MEDIUM,
        condition="Opportunity deadline in 6 months"
    ),
    AlertTrigger(
        name="deadline_3_months",
        priority=AlertPriority.HIGH,
        condition="Opportunity deadline in 3 months"
    ),
    AlertTrigger(
        name="deadline_1_month",
        priority=AlertPriority.HIGH,
        condition="Opportunity deadline in 1 month"
    ),
    AlertTrigger(
        name="scraper_failure",
        priority=AlertPriority.HIGH,
        condition="Scraper fails 2+ consecutive times"
    ),
    AlertTrigger(
        name="weekly_summary",
        priority=AlertPriority.MEDIUM,
        condition="Every Monday at 9:00 AM"
    ),
]
```

---

## CLI Commands

```bash
# Sync to Notion
python -m src.alerts.cli sync-notion

# Send test email
python -m src.alerts.cli test-email

# Trigger weekly summary
python -m src.alerts.cli weekly-summary

# Check deadline alerts
python -m src.alerts.cli check-deadlines

# View alert history
python -m src.alerts.cli history --limit 20
```

---

## Testing Strategy

```python
# tests/test_alerts/test_notion.py

import pytest
from unittest.mock import AsyncMock, patch

class TestNotionClient:
    
    async def test_creates_opportunity_page(self, notion_client, sample_opportunity):
        with patch.object(notion_client.client.pages, 'create') as mock_create:
            mock_create.return_value = {"id": "test-page-id"}
            
            page_id = await notion_client.create_opportunity_page(sample_opportunity)
            
            assert page_id == "test-page-id"
            mock_create.assert_called_once()

# tests/test_alerts/test_email.py

class TestEmailClient:
    
    async def test_sends_high_score_alert(self, email_client, sample_opportunity):
        with patch.object(email_client.client, 'send') as mock_send:
            mock_send.return_value.status_code = 202
            
            await email_client.send_high_score_alert(
                sample_opportunity,
                sample_score_breakdown
            )
            
            mock_send.assert_called_once()
```
