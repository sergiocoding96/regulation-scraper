/**
 * Source configuration for regulatory scrapers
 * Each source has its own configuration with selectors and settings
 */

export interface SourceConfig {
  id: string;
  name: string;
  baseUrl: string;
  listUrl?: string;
  selectors: {
    documentList: string;
    title: string;
    date: string;
    link: string;
    content?: string;
    section?: string;
    department?: string;
  };
  requiresScrapfly: boolean;
  renderJs?: boolean;
  dateFormat?: string;
  language: "es" | "en" | "multi";
}

// BOE - Boletin Oficial del Estado (Spanish Official Gazette)
export const BOE_CONFIG: SourceConfig = {
  id: "boe",
  name: "BOE - Boletín Oficial del Estado",
  baseUrl: "https://www.boe.es",
  listUrl: "https://www.boe.es/boe/dias/{year}/{month}/{day}/",
  selectors: {
    documentList: ".sumario li",
    title: ".dispo a",
    date: ".fecha",
    link: ".dispo a",
    section: ".seccion",
    department: ".departamento",
    content: "#textoxslt",
  },
  requiresScrapfly: false, // Try direct first
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// EUR-Lex - EU Law Database (uses SPARQL API, not scraping)
export const EURLEX_CONFIG: SourceConfig = {
  id: "eurlex",
  name: "EUR-Lex - EU Law",
  baseUrl: "https://eur-lex.europa.eu",
  selectors: {
    documentList: "", // Uses SPARQL API
    title: "",
    date: "",
    link: "",
  },
  requiresScrapfly: false, // Uses API
  language: "multi",
};

// DGT - Direccion General de Trafico (Traffic Authority)
export const DGT_CONFIG: SourceConfig = {
  id: "dgt",
  name: "DGT - Dirección General de Tráfico",
  baseUrl: "https://www.dgt.es",
  listUrl: "https://www.dgt.es/nuestros-servicios/normativa-y-legislacion/",
  selectors: {
    documentList: ".listado-normativa li",
    title: "a",
    date: ".fecha",
    link: "a",
    content: ".contenido-principal",
  },
  requiresScrapfly: false,
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// MITECO - Ministerio para la Transicion Ecologica
export const MITECO_CONFIG: SourceConfig = {
  id: "miteco",
  name: "MITECO - Ministerio para la Transición Ecológica",
  baseUrl: "https://www.miteco.gob.es",
  listUrl: "https://www.miteco.gob.es/es/normativa.html",
  selectors: {
    documentList: ".listado-normativa li",
    title: "a",
    date: ".fecha",
    link: "a",
    content: ".contenido",
  },
  requiresScrapfly: false,
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// INSST - Instituto Nacional de Seguridad y Salud en el Trabajo
export const INSST_CONFIG: SourceConfig = {
  id: "insst",
  name: "INSST - Instituto Nacional de Seguridad y Salud en el Trabajo",
  baseUrl: "https://www.insst.es",
  listUrl: "https://www.insst.es/normativa",
  selectors: {
    documentList: ".listado article",
    title: "h3 a",
    date: ".fecha",
    link: "h3 a",
    content: ".contenido",
  },
  requiresScrapfly: false,
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// CTE - Codigo Tecnico de la Edificacion
export const CTE_CONFIG: SourceConfig = {
  id: "cte",
  name: "CTE - Código Técnico de la Edificación",
  baseUrl: "https://www.codigotecnico.org",
  listUrl: "https://www.codigotecnico.org/DocumentosCTE/DocumentosCTE.html",
  selectors: {
    documentList: ".documentos-list li",
    title: "a",
    date: ".fecha-actualizacion",
    link: "a",
    content: ".contenido",
  },
  requiresScrapfly: false,
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// AESAN - Agencia Espanola de Seguridad Alimentaria
export const AESAN_CONFIG: SourceConfig = {
  id: "aesan",
  name: "AESAN - Agencia Española de Seguridad Alimentaria",
  baseUrl: "https://www.aesan.gob.es",
  listUrl: "https://www.aesan.gob.es/AECOSAN/web/seguridad_alimentaria/seccion/legislacion.htm",
  selectors: {
    documentList: ".listado li",
    title: "a",
    date: ".fecha",
    link: "a",
    content: ".contenido",
  },
  requiresScrapfly: false,
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// IDAE - Instituto para la Diversificacion y Ahorro de la Energia
export const IDAE_CONFIG: SourceConfig = {
  id: "idae",
  name: "IDAE - Instituto para la Diversificación y Ahorro de la Energía",
  baseUrl: "https://www.idae.es",
  listUrl: "https://www.idae.es/normativa",
  selectors: {
    documentList: ".views-row",
    title: "h3 a",
    date: ".field-fecha",
    link: "h3 a",
    content: ".field-body",
  },
  requiresScrapfly: false,
  dateFormat: "DD/MM/YYYY",
  language: "es",
};

// All source configs indexed by ID
export const SOURCE_CONFIGS: Record<string, SourceConfig> = {
  boe: BOE_CONFIG,
  eurlex: EURLEX_CONFIG,
  dgt: DGT_CONFIG,
  miteco: MITECO_CONFIG,
  insst: INSST_CONFIG,
  cte: CTE_CONFIG,
  aesan: AESAN_CONFIG,
  idae: IDAE_CONFIG,
};

// Get all active sources (excluding EUR-Lex which uses API)
export const SCRAPING_SOURCES = Object.values(SOURCE_CONFIGS).filter(
  (config) => config.id !== "eurlex"
);

// Priority sources for daily scraping
export const PRIORITY_SOURCES = ["boe", "dgt", "miteco"];
