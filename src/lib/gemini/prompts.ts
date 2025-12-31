/**
 * AI Prompts for Regulation Classification
 * Structured prompts for Gemini to identify product mandates
 */

/**
 * Stage 1: Filter Prompt
 * Quick classification to determine if a document is a potential opportunity
 */
export const FILTER_PROMPT = `You are analyzing Spanish and EU regulations to identify business opportunities.

Analyze this regulatory document and determine if it creates a PRODUCT MANDATE - requiring people or businesses to purchase specific physical products or equipment.

GOOD SIGNALS (likely opportunity):
- "obligatorio" + product/equipment mention
- "a partir de [date]" + requirement
- "homologación" / "certificación" requirements
- Specific technical standards (EN, ISO, UNE)
- Deadlines for compliance
- Penalties for non-compliance
- New safety requirements for vehicles, buildings, workplaces
- Energy efficiency mandates requiring equipment upgrades
- Environmental compliance requiring new devices/equipment

BAD SIGNALS (not opportunity):
- Administrative/procedural changes only
- Tax regulations without product requirements
- Reporting requirements without physical products
- Policy statements without mandates
- Personnel/staffing regulations
- Subsidy/grant announcements
- Pure informational content

Document:
---
{content}
---

Respond with JSON:
{
  "is_opportunity": boolean,
  "confidence": number (0.0-1.0),
  "reasoning": "brief explanation of why this is or is not an opportunity",
  "key_phrases": ["relevant quotes from the document that indicate product mandate"],
  "product_hint": "if opportunity, brief description of what product might be required"
}`;

/**
 * Stage 2: Extraction Prompt
 * Detailed extraction of opportunity information
 */
export const EXTRACTION_PROMPT = `Extract detailed information from this Spanish/EU regulation that mandates product purchases.

Document:
---
{content}
---

Extract all relevant information and respond with JSON:
{
  "title": "Short descriptive title for this opportunity",
  "summary": "2-3 sentence summary explaining what is required and why",

  "deadline": {
    "date": "YYYY-MM-DD format or null if no specific date",
    "description": "Phase-in period details, deadlines for different groups, etc."
  },

  "product_requirements": {
    "description": "What product or equipment is required",
    "technical_specs": ["List of technical specifications mentioned"],
    "certifications_needed": ["CE marking", "homologación", "specific certifications"],
    "standards_referenced": ["EN/ISO/UNE standard numbers"]
  },

  "market_scope": {
    "who_must_comply": "Description of affected population (all vehicles, new buildings, specific industries, etc.)",
    "geographic_scope": "Spain only, EU-wide, specific regions",
    "estimated_units": number or null,
    "estimation_reasoning": "How the unit estimate was derived"
  },

  "enforcement": {
    "penalty_amount": "Euro amount or range, or 'not specified'",
    "penalty_type": "fine, points, prohibition, license suspension, etc.",
    "enforcement_body": "Who enforces (DGT, INSST, local authorities, etc.)"
  },

  "import_considerations": {
    "china_sourceable": boolean (true if likely can be sourced from China),
    "certification_complexity": "low/medium/high",
    "existing_products": boolean (true if similar products already exist),
    "notes": "Any notes about import feasibility, existing suppliers, etc."
  },

  "alibaba_search_queries": ["query1", "query2", "query3"] (3-5 search queries in English for Alibaba/1688)
}`;

/**
 * Stage 3: Scoring Enhancement Prompt
 * AI-assisted scoring for subjective factors
 */
export const SCORING_PROMPT = `Evaluate this business opportunity for import feasibility, margin potential, and competition level.

Opportunity Details:
- Product: {product}
- Certifications needed: {certifications}
- Market: {market}
- Technical specs: {specs}
- Geographic scope: {scope}

Score each factor from 1-10 and provide reasoning:

{
  "import_feasibility": {
    "score": number (1-10),
    "reasoning": "Explanation considering: China manufacturing capability, certification complexity, shipping logistics, existing supply chains"
  },
  "margin_potential": {
    "score": number (1-10),
    "reasoning": "Explanation considering: Product complexity, competition, perceived value, certification costs"
  },
  "competition": {
    "score": number (1-10, where 10 = low competition),
    "reasoning": "Explanation of existing market players, entry barriers, first-mover advantage potential"
  }
}`;

/**
 * Stage 0: Title Pre-Filter Prompt
 * Quick batch filtering based on document titles before fetching full content
 * This saves ~90% of scraping time by filtering out irrelevant documents early
 */
export const TITLE_PREFILTER_PROMPT = `You are a regulatory analyst identifying potential PRODUCT MANDATE opportunities from a list of Spanish/EU regulation titles.

A "product mandate" is a regulation that REQUIRES people or businesses to buy specific physical products or equipment. Examples:
- V16 emergency beacon requirement for vehicles
- Fire extinguisher requirements for buildings
- Safety equipment mandates for workplaces
- Energy efficiency device requirements

For each document in the list below, determine if it's LIKELY to contain a product mandate worth investigating.

LIKELY RELEVANT (mark as relevant=true):
- Real Decreto, Orden, Reglamento with product/equipment mentions
- Technical standards (normas técnicas, homologación)
- Safety requirements (seguridad, protección, emergencia)
- Vehicle/transport equipment (vehículos, ITV, señalización)
- Building/construction requirements (edificación, CTE)
- Environmental compliance requiring devices
- Workplace safety equipment (EPI, prevención)

NOT RELEVANT (mark as relevant=false):
- Personnel appointments (nombramiento, cese, designación)
- Subsidies and grants (subvención, ayuda, convocatoria)
- Job openings (oposiciones, concurso, empleo público)
- Territorial/administrative boundaries
- Tax law without product requirements
- Pure procedural/administrative changes
- Error corrections (corrección de errores)
- Award announcements (premio, galardón)

Documents to analyze:
---
{documents}
---

Respond with a JSON array, one entry per document:
[
  {
    "id": "document_id",
    "relevant": boolean,
    "reason": "brief 5-10 word explanation"
  }
]

Be inclusive rather than exclusive - if unsure, mark as relevant=true so we fetch and analyze the full content.`;

/**
 * Title-Only Classification Prompt
 * Decisive classification based on title alone - determines if document is a product mandate opportunity
 * More selective than pre-filter, used to skip content fetch entirely for non-opportunities
 */
export const TITLE_CLASSIFICATION_PROMPT = `Analyze these regulation titles and identify which ones mandate purchasing specific products.

OPPORTUNITY INDICATORS (respond isOpportunity: true):
- Mandatory equipment requirements (safety devices, emissions equipment, sensors)
- Certification requirements that need physical products to comply
- Deadlines for compliance that require purchasing items
- Keywords: "obligatorio", "requisito", "mandatory", "required", "shall be equipped"
- Technical standards requiring specific equipment (EN, ISO, UNE)
- Vehicle equipment mandates (V16, ITV requirements, safety devices)
- Building/construction equipment requirements
- Workplace safety equipment (EPI, fire safety, emergency equipment)

NON-OPPORTUNITY INDICATORS (respond isOpportunity: false):
- Administrative procedures, forms, registrations
- Organizational changes, appointments, personnel matters
- Fee schedules, penalties without product requirements
- Amendments without new product requirements
- Subsidies, grants, aid programs (convocatorias, ayudas, subvenciones)
- Job postings, competitions (oposiciones, empleo público)
- Pure procedural or administrative changes
- Error corrections (corrección de errores)
- Award announcements, recognitions

For each title, respond in JSON array:
[
  {
    "id": "document_id",
    "isOpportunity": true/false,
    "confidence": 0.0-1.0,
    "productHint": "brief product description if opportunity, null if not"
  }
]

Be SELECTIVE - only mark isOpportunity: true if the title clearly suggests a product mandate.
If uncertain, lean toward isOpportunity: false with lower confidence (e.g., 0.3-0.5).

Titles to analyze:
{titles}`;

/**
 * Build title classification prompt with document list
 */
export interface TitleClassificationInput {
  id: string;
  title: string;
}

export function buildTitleClassificationPrompt(documents: TitleClassificationInput[]): string {
  const titleList = documents
    .map((doc) => `[${doc.id}] ${doc.title}`)
    .join("\n");

  return TITLE_CLASSIFICATION_PROMPT.replace("{titles}", titleList);
}

/**
 * Helper to build prompts with content
 */
export function buildFilterPrompt(content: string): string {
  // Truncate very long content to avoid token limits
  const maxLength = 15000;
  const truncatedContent =
    content.length > maxLength
      ? content.substring(0, maxLength) + "\n\n[Content truncated...]"
      : content;

  return FILTER_PROMPT.replace("{content}", truncatedContent);
}

export function buildExtractionPrompt(content: string): string {
  const maxLength = 20000;
  const truncatedContent =
    content.length > maxLength
      ? content.substring(0, maxLength) + "\n\n[Content truncated...]"
      : content;

  return EXTRACTION_PROMPT.replace("{content}", truncatedContent);
}

export function buildScoringPrompt(
  product: string,
  certifications: string[],
  market: string,
  specs: string[],
  scope: string
): string {
  return SCORING_PROMPT.replace("{product}", product)
    .replace("{certifications}", certifications.join(", ") || "None specified")
    .replace("{market}", market)
    .replace("{specs}", specs.join(", ") || "None specified")
    .replace("{scope}", scope);
}

/**
 * Build title pre-filter prompt with document list
 */
export interface TitlePrefilterDocument {
  id: string;
  title: string;
  section?: string;
  department?: string;
}

export function buildTitlePrefilterPrompt(documents: TitlePrefilterDocument[]): string {
  // Format documents as a numbered list for clarity
  const documentList = documents
    .map((doc, index) => {
      let entry = `[${doc.id}] ${doc.title}`;
      if (doc.section) entry += ` | Section: ${doc.section}`;
      if (doc.department) entry += ` | Dept: ${doc.department}`;
      return entry;
    })
    .join("\n");

  return TITLE_PREFILTER_PROMPT.replace("{documents}", documentList);
}
