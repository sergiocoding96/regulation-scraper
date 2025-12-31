export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      classification_logs: {
        Row: {
          completion_tokens: number | null
          confidence: number | null
          created_at: string | null
          document_id: string | null
          id: string
          is_opportunity: boolean | null
          model_used: string | null
          prompt_tokens: number | null
          raw_response: Json | null
        }
        Insert: {
          completion_tokens?: number | null
          confidence?: number | null
          created_at?: string | null
          document_id?: string | null
          id?: string
          is_opportunity?: boolean | null
          model_used?: string | null
          prompt_tokens?: number | null
          raw_response?: Json | null
        }
        Update: {
          completion_tokens?: number | null
          confidence?: number | null
          created_at?: string | null
          document_id?: string | null
          id?: string
          is_opportunity?: boolean | null
          model_used?: string | null
          prompt_tokens?: number | null
          raw_response?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "classification_logs_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          content: string | null
          content_hash: string | null
          created_at: string | null
          id: string
          processed: boolean | null
          published_date: string | null
          scraped_at: string | null
          source: string
          source_url: string
          title: string | null
        }
        Insert: {
          content?: string | null
          content_hash?: string | null
          created_at?: string | null
          id?: string
          processed?: boolean | null
          published_date?: string | null
          scraped_at?: string | null
          source: string
          source_url: string
          title?: string | null
        }
        Update: {
          content?: string | null
          content_hash?: string | null
          created_at?: string | null
          id?: string
          processed?: boolean | null
          published_date?: string | null
          scraped_at?: string | null
          source?: string
          source_url?: string
          title?: string | null
        }
        Relationships: []
      }
      opportunities: {
        Row: {
          affected_population: string | null
          alibaba_queries: Json | null
          certification_requirements: Json | null
          competition_score: number | null
          created_at: string | null
          deadline_date: string | null
          document_id: string | null
          extraction_confidence: number | null
          filter_confidence: number | null
          geographic_scope: string | null
          id: string
          import_feasibility_score: number | null
          lead_time_score: number | null
          margin_potential_score: number | null
          market_size_estimate: number | null
          market_size_score: number | null
          product_description: string | null
          score_explanation: string | null
          status: string | null
          summary: string | null
          technical_specs: Json | null
          title: string
          total_score: number | null
          updated_at: string | null
        }
        Insert: {
          affected_population?: string | null
          alibaba_queries?: Json | null
          certification_requirements?: Json | null
          competition_score?: number | null
          created_at?: string | null
          deadline_date?: string | null
          document_id?: string | null
          extraction_confidence?: number | null
          filter_confidence?: number | null
          geographic_scope?: string | null
          id?: string
          import_feasibility_score?: number | null
          lead_time_score?: number | null
          margin_potential_score?: number | null
          market_size_estimate?: number | null
          market_size_score?: number | null
          product_description?: string | null
          score_explanation?: string | null
          status?: string | null
          summary?: string | null
          technical_specs?: Json | null
          title: string
          total_score?: number | null
          updated_at?: string | null
        }
        Update: {
          affected_population?: string | null
          alibaba_queries?: Json | null
          certification_requirements?: Json | null
          competition_score?: number | null
          created_at?: string | null
          deadline_date?: string | null
          document_id?: string | null
          extraction_confidence?: number | null
          filter_confidence?: number | null
          geographic_scope?: string | null
          id?: string
          import_feasibility_score?: number | null
          lead_time_score?: number | null
          margin_potential_score?: number | null
          market_size_estimate?: number | null
          market_size_score?: number | null
          product_description?: string | null
          score_explanation?: string | null
          status?: string | null
          summary?: string | null
          technical_specs?: Json | null
          title?: string
          total_score?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "opportunities_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      scraper_runs: {
        Row: {
          completed_at: string | null
          created_at: string | null
          documents_found: number | null
          documents_new: number | null
          error_message: string | null
          id: string
          source: string
          started_at: string | null
          status: string | null
          target_date: string | null
        }
        Insert: {
          completed_at?: string | null
          created_at?: string | null
          documents_found?: number | null
          documents_new?: number | null
          error_message?: string | null
          id?: string
          source: string
          started_at?: string | null
          status?: string | null
          target_date?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string | null
          documents_found?: number | null
          documents_new?: number | null
          error_message?: string | null
          id?: string
          source?: string
          started_at?: string | null
          status?: string | null
          target_date?: string | null
        }
        Relationships: []
      }
      supplier_matches: {
        Row: {
          created_at: string | null
          has_ce_cert: boolean | null
          id: string
          moq: number | null
          notes: string | null
          opportunity_id: string | null
          platform: string | null
          price_range_max: number | null
          price_range_min: number | null
          product_url: string | null
          supplier_name: string | null
        }
        Insert: {
          created_at?: string | null
          has_ce_cert?: boolean | null
          id?: string
          moq?: number | null
          notes?: string | null
          opportunity_id?: string | null
          platform?: string | null
          price_range_max?: number | null
          price_range_min?: number | null
          product_url?: string | null
          supplier_name?: string | null
        }
        Update: {
          created_at?: string | null
          has_ce_cert?: boolean | null
          id?: string
          moq?: number | null
          notes?: string | null
          opportunity_id?: string | null
          platform?: string | null
          price_range_max?: number | null
          price_range_min?: number | null
          product_url?: string | null
          supplier_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_matches_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// Convenience type aliases
export type Document = Database["public"]["Tables"]["documents"]["Row"]
export type DocumentInsert = Database["public"]["Tables"]["documents"]["Insert"]
export type Opportunity = Database["public"]["Tables"]["opportunities"]["Row"]
export type OpportunityInsert = Database["public"]["Tables"]["opportunities"]["Insert"]
export type SupplierMatch = Database["public"]["Tables"]["supplier_matches"]["Row"]
export type ScraperRun = Database["public"]["Tables"]["scraper_runs"]["Row"]
export type ClassificationLog = Database["public"]["Tables"]["classification_logs"]["Row"]

// Status type for opportunities
export type OpportunityStatus = "new" | "reviewing" | "pursuing" | "rejected" | "archived"

// Scraper run status
export type ScraperRunStatus = "running" | "success" | "failed" | "partial"
