export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          first_name: string | null
          id: string
          last_name: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          first_name?: string | null
          id: string
          last_name?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      space_invites: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string | null
          space_id: string
          token: string
        }
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string | null
          space_id: string
          token: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string | null
          space_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_invites_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_item_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          item_id: string
          space_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          item_id: string
          space_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          item_id?: string
          space_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_item_comments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "space_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_item_comments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_items: {
        Row: {
          added_by: string | null
          category: string | null
          checked: boolean
          created_at: string
          id: string
          name: string
          position: number
          price: number | null
          quantity: number
          space_id: string
          unit: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          added_by?: string | null
          category?: string | null
          checked?: boolean
          created_at?: string
          id?: string
          name: string
          position?: number
          price?: number | null
          quantity?: number
          space_id: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          added_by?: string | null
          category?: string | null
          checked?: boolean
          created_at?: string
          id?: string
          name?: string
          position?: number
          price?: number | null
          quantity?: number
          space_id?: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_items_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_recipe_generations: {
        Row: { created_at: string; created_by: string | null; generation_reference: string; item_ids: string[]; space_id: string }
        Insert: { created_at?: string; created_by?: string | null; generation_reference: string; item_ids?: string[]; space_id: string }
        Update: { created_at?: string; created_by?: string | null; generation_reference?: string; item_ids?: string[]; space_id?: string }
        Relationships: [
          { foreignKeyName: "space_recipe_generations_space_id_fkey"; columns: ["space_id"]; isOneToOne: false; referencedRelation: "spaces"; referencedColumns: ["id"] }
        ]
      }
      space_recipe_item_origins: {
        Row: { ingredient_id_snapshot: string; item_id: string; recipe_id: string | null; recipe_id_snapshot: string; recipe_ingredient_id: string | null; recipe_ingredient_id_snapshot: string; recipe_title: string; required_quantity: number | null; sort_order: number; unit: string }
        Insert: { ingredient_id_snapshot: string; item_id: string; recipe_id?: string | null; recipe_id_snapshot: string; recipe_ingredient_id?: string | null; recipe_ingredient_id_snapshot: string; recipe_title: string; required_quantity?: number | null; sort_order: number; unit: string }
        Update: { ingredient_id_snapshot?: string; item_id?: string; recipe_id?: string | null; recipe_id_snapshot?: string; recipe_ingredient_id?: string | null; recipe_ingredient_id_snapshot?: string; recipe_title?: string; required_quantity?: number | null; sort_order?: number; unit?: string }
        Relationships: [
          { foreignKeyName: "space_recipe_item_origins_item_id_fkey"; columns: ["item_id"]; isOneToOne: false; referencedRelation: "space_items"; referencedColumns: ["id"] },
          { foreignKeyName: "space_recipe_item_origins_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] },
          { foreignKeyName: "space_recipe_item_origins_recipe_ingredient_id_fkey"; columns: ["recipe_ingredient_id"]; isOneToOne: false; referencedRelation: "recipe_ingredients"; referencedColumns: ["id"] }
        ]
      }
      space_members: {
        Row: {
          display_name: string | null
          joined_at: string
          role: Database["public"]["Enums"]["space_role"]
          space_id: string
          user_id: string
        }
        Insert: {
          display_name?: string | null
          joined_at?: string
          role?: Database["public"]["Enums"]["space_role"]
          space_id: string
          user_id: string
        }
        Update: {
          display_name?: string | null
          joined_at?: string
          role?: Database["public"]["Enums"]["space_role"]
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_members_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_messages: {
        Row: {
          content: string
          created_at: string
          deleted: boolean
          edited: boolean
          id: string
          space_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          deleted?: boolean
          edited?: boolean
          id?: string
          space_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          deleted?: boolean
          edited?: boolean
          id?: string
          space_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_messages_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_presence: {
        Row: {
          in_market: boolean
          space_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          in_market?: boolean
          space_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          in_market?: boolean
          space_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_presence_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      spaces: {
        Row: {
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      cuisines: {
        Row: { active: boolean; country_code: string | null; id: string; name: string; slug: string }
        Insert: { active?: boolean; country_code?: string | null; id?: string; name: string; slug: string }
        Update: { active?: boolean; country_code?: string | null; id?: string; name?: string; slug?: string }
        Relationships: []
      }
      recipe_categories: {
        Row: { active: boolean; description: string | null; id: string; image_url: string | null; name: string; slug: string }
        Insert: { active?: boolean; description?: string | null; id?: string; image_url?: string | null; name: string; slug: string }
        Update: { active?: boolean; description?: string | null; id?: string; image_url?: string | null; name?: string; slug?: string }
        Relationships: []
      }
      measurement_units: {
        Row: { base_unit_code: string | null; code: string; conversion_factor: number | null; id: string; measurement_type: string; name: string }
        Insert: { base_unit_code?: string | null; code: string; conversion_factor?: number | null; id?: string; measurement_type: string; name: string }
        Update: { base_unit_code?: string | null; code?: string; conversion_factor?: number | null; id?: string; measurement_type?: string; name?: string }
        Relationships: []
      }
      ingredients: {
        Row: { active: boolean; canonical_name: string; category: string | null; created_at: string; default_unit_id: string | null; id: string; normalized_name: string }
        Insert: { active?: boolean; canonical_name: string; category?: string | null; created_at?: string; default_unit_id?: string | null; id?: string; normalized_name: string }
        Update: { active?: boolean; canonical_name?: string; category?: string | null; created_at?: string; default_unit_id?: string | null; id?: string; normalized_name?: string }
        Relationships: [
          { foreignKeyName: "ingredients_default_unit_id_fkey"; columns: ["default_unit_id"]; isOneToOne: false; referencedRelation: "measurement_units"; referencedColumns: ["id"] }
        ]
      }
      ingredient_aliases: {
        Row: { alias: string; id: string; ingredient_id: string; language: string; normalized_alias: string }
        Insert: { alias: string; id?: string; ingredient_id: string; language?: string; normalized_alias: string }
        Update: { alias?: string; id?: string; ingredient_id?: string; language?: string; normalized_alias?: string }
        Relationships: [
          { foreignKeyName: "ingredient_aliases_ingredient_id_fkey"; columns: ["ingredient_id"]; isOneToOne: false; referencedRelation: "ingredients"; referencedColumns: ["id"] }
        ]
      }
      recipe_sources: {
        Row: { attribution: string | null; id: string; imported_at: string | null; license_type: string; name: string; permanent_storage_allowed: boolean; source_url: string | null }
        Insert: { attribution?: string | null; id?: string; imported_at?: string | null; license_type: string; name: string; permanent_storage_allowed?: boolean; source_url?: string | null }
        Update: { attribution?: string | null; id?: string; imported_at?: string | null; license_type?: string; name?: string; permanent_storage_allowed?: boolean; source_url?: string | null }
        Relationships: []
      }
      recipes: {
        Row: { cooking_time: number | null; created_at: string; created_by: string | null; cuisine_id: string | null; description: string | null; difficulty: string; edit_token: string; estimated_total_minutes: number | null; id: string; image_url: string | null; language: string; original_servings: number; preparation_time: number | null; slug: string; source_id: string | null; status: string; time_note: string | null; tips: string | null; title: string; total_time: number | null; updated_at: string; verification_status: string }
        Insert: { cooking_time?: number | null; created_at?: string; created_by?: string | null; cuisine_id?: string | null; description?: string | null; difficulty: string; edit_token?: string; estimated_total_minutes?: number | null; id?: string; image_url?: string | null; language?: string; original_servings: number; preparation_time?: number | null; slug: string; source_id?: string | null; status?: string; time_note?: string | null; tips?: string | null; title: string; updated_at?: string; verification_status?: string }
        Update: { cooking_time?: number | null; created_at?: string; created_by?: string | null; cuisine_id?: string | null; description?: string | null; difficulty?: string; edit_token?: string; estimated_total_minutes?: number | null; id?: string; image_url?: string | null; language?: string; original_servings?: number; preparation_time?: number | null; slug?: string; source_id?: string | null; status?: string; time_note?: string | null; tips?: string | null; title?: string; updated_at?: string; verification_status?: string }
        Relationships: [
          { foreignKeyName: "recipes_cuisine_id_fkey"; columns: ["cuisine_id"]; isOneToOne: false; referencedRelation: "cuisines"; referencedColumns: ["id"] },
          { foreignKeyName: "recipes_source_id_fkey"; columns: ["source_id"]; isOneToOne: false; referencedRelation: "recipe_sources"; referencedColumns: ["id"] }
        ]
      }
      recipe_category_links: {
        Row: { category_id: string; recipe_id: string }
        Insert: { category_id: string; recipe_id: string }
        Update: { category_id?: string; recipe_id?: string }
        Relationships: [
          { foreignKeyName: "recipe_category_links_category_id_fkey"; columns: ["category_id"]; isOneToOne: false; referencedRelation: "recipe_categories"; referencedColumns: ["id"] },
          { foreignKeyName: "recipe_category_links_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] }
        ]
      }
      recipe_references: {
        Row: { created_at: string; id: string; locator: string | null; note: string | null; recipe_id: string; sort_order: number; source_id: string }
        Insert: { created_at?: string; id?: string; locator?: string | null; note?: string | null; recipe_id: string; sort_order: number; source_id: string }
        Update: { created_at?: string; id?: string; locator?: string | null; note?: string | null; recipe_id?: string; sort_order?: number; source_id?: string }
        Relationships: [
          { foreignKeyName: "recipe_references_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] },
          { foreignKeyName: "recipe_references_source_id_fkey"; columns: ["source_id"]; isOneToOne: false; referencedRelation: "recipe_sources"; referencedColumns: ["id"] }
        ]
      }
      recipe_ingredients: {
        Row: { id: string; ingredient_id: string; optional: boolean; original_description: string | null; preparation_note: string | null; purchase_default: boolean | null; quantity: number | null; recipe_id: string; requires_quantity_confirmation: boolean | null; scaling_rule: string; sort_order: number; unit_id: string }
        Insert: { id?: string; ingredient_id: string; optional?: boolean; original_description?: string | null; preparation_note?: string | null; purchase_default?: boolean | null; quantity?: number | null; recipe_id: string; requires_quantity_confirmation?: boolean | null; scaling_rule?: string; sort_order?: number; unit_id: string }
        Update: { id?: string; ingredient_id?: string; optional?: boolean; original_description?: string | null; preparation_note?: string | null; purchase_default?: boolean | null; quantity?: number | null; recipe_id?: string; requires_quantity_confirmation?: boolean | null; scaling_rule?: string; sort_order?: number; unit_id?: string }
        Relationships: [
          { foreignKeyName: "recipe_ingredients_ingredient_id_fkey"; columns: ["ingredient_id"]; isOneToOne: false; referencedRelation: "ingredients"; referencedColumns: ["id"] },
          { foreignKeyName: "recipe_ingredients_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] },
          { foreignKeyName: "recipe_ingredients_unit_id_fkey"; columns: ["unit_id"]; isOneToOne: false; referencedRelation: "measurement_units"; referencedColumns: ["id"] }
        ]
      }
      recipe_steps: {
        Row: { duration: number | null; id: string; image_url: string | null; instruction: string; recipe_id: string; step_number: number }
        Insert: { duration?: number | null; id?: string; image_url?: string | null; instruction: string; recipe_id: string; step_number: number }
        Update: { duration?: number | null; id?: string; image_url?: string | null; instruction?: string; recipe_id?: string; step_number?: number }
        Relationships: [
          { foreignKeyName: "recipe_steps_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] }
        ]
      }
      recipe_favorites: {
        Row: { created_at: string; recipe_id: string; user_id: string }
        Insert: { created_at?: string; recipe_id: string; user_id?: string }
        Update: { created_at?: string; recipe_id?: string; user_id?: string }
        Relationships: [
          { foreignKeyName: "recipe_favorites_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] }
        ]
      }
      recipe_views: {
        Row: { id: string; recipe_id: string; user_id: string; viewed_at: string }
        Insert: { id?: string; recipe_id: string; user_id?: string; viewed_at?: string }
        Update: { id?: string; recipe_id?: string; user_id?: string; viewed_at?: string }
        Relationships: [
          { foreignKeyName: "recipe_views_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] }
        ]
      }
      recipe_import_runs: {
        Row: { created_at: string; dry_run: boolean; error_count: number; file_hash: string | null; file_name: string; id: string; imported_by: string | null; imported_recipes: number; report: Json; skipped_recipes: number; total_recipes: number }
        Insert: { created_at?: string; dry_run?: boolean; error_count?: number; file_hash?: string | null; file_name: string; id?: string; imported_by?: string | null; imported_recipes?: number; report?: Json; skipped_recipes?: number; total_recipes?: number }
        Update: { created_at?: string; dry_run?: boolean; error_count?: number; file_hash?: string | null; file_name?: string; id?: string; imported_by?: string | null; imported_recipes?: number; report?: Json; skipped_recipes?: number; total_recipes?: number }
        Relationships: []
      }
      recipe_catalog_batches: {
        Row: { catalog: Json; catalog_name: string; run_id: string }
        Insert: { catalog: Json; catalog_name: string; run_id: string }
        Update: { catalog?: Json; catalog_name?: string; run_id?: string }
        Relationships: [{ foreignKeyName: "recipe_catalog_batches_run_id_fkey"; columns: ["run_id"]; isOneToOne: true; referencedRelation: "recipe_import_runs"; referencedColumns: ["id"] }]
      }
      recipe_catalog_batch_items: {
        Row: { disposition: string; external_id: string; recipe_id: string | null; run_id: string; skip_reason: string | null }
        Insert: { disposition: string; external_id: string; recipe_id?: string | null; run_id: string; skip_reason?: string | null }
        Update: { disposition?: string; external_id?: string; recipe_id?: string | null; run_id?: string; skip_reason?: string | null }
        Relationships: [
          { foreignKeyName: "recipe_catalog_batch_items_run_id_fkey"; columns: ["run_id"]; isOneToOne: false; referencedRelation: "recipe_catalog_batches"; referencedColumns: ["run_id"] },
          { foreignKeyName: "recipe_catalog_batch_items_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] }
        ]
      }
      recipe_catalog_reviews: {
        Row: { created_at: string; decision: string; id: string; items: Json; reviewed_by: string | null; run_id: string }
        Insert: { created_at?: string; decision: string; id?: string; items: Json; reviewed_by?: string | null; run_id: string }
        Update: { created_at?: string; decision?: string; id?: string; items?: Json; reviewed_by?: string | null; run_id?: string }
        Relationships: [{ foreignKeyName: "recipe_catalog_reviews_run_id_fkey"; columns: ["run_id"]; isOneToOne: false; referencedRelation: "recipe_catalog_batches"; referencedColumns: ["run_id"] }]
      }
      recipe_review_events: {
        Row: { action: string; actor_id: string | null; created_at: string; id: string; new_status: string; new_verification_status: string; previous_status: string; previous_verification_status: string; recipe_id: string | null }
        Insert: { action: string; actor_id?: string | null; created_at?: string; id?: string; new_status: string; new_verification_status: string; previous_status: string; previous_verification_status: string; recipe_id?: string | null }
        Update: { action?: string; actor_id?: string | null; created_at?: string; id?: string; new_status?: string; new_verification_status?: string; previous_status?: string; previous_verification_status?: string; recipe_id?: string | null }
        Relationships: [{ foreignKeyName: "recipe_review_events_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] }]
      }
      product_packages: {
        Row: { id: string; ingredient_id: string; is_default: boolean; package_name: string; package_quantity: number; sell_type: string; unit_id: string }
        Insert: { id?: string; ingredient_id: string; is_default?: boolean; package_name: string; package_quantity: number; sell_type: string; unit_id: string }
        Update: { id?: string; ingredient_id?: string; is_default?: boolean; package_name?: string; package_quantity?: number; sell_type?: string; unit_id?: string }
        Relationships: [
          { foreignKeyName: "product_packages_ingredient_id_fkey"; columns: ["ingredient_id"]; isOneToOne: false; referencedRelation: "ingredients"; referencedColumns: ["id"] },
          { foreignKeyName: "product_packages_unit_id_fkey"; columns: ["unit_id"]; isOneToOne: false; referencedRelation: "measurement_units"; referencedColumns: ["id"] }
        ]
      }
      private_snapshot_archives: {
        Row: { archived_at: string; operation_id: string; payload_base64: string; user_id: string }
        Insert: { archived_at?: string; operation_id: string; payload_base64: string; user_id: string }
        Update: { archived_at?: string; operation_id?: string; payload_base64?: string; user_id?: string }
        Relationships: []
      }
      private_snapshot_archive_usage: {
        Row: { user_id: string; snapshot_count: number; encoded_bytes: number; generation: number }
        Insert: { user_id: string; snapshot_count?: number; encoded_bytes?: number; generation?: number }
        Update: { user_id?: string; snapshot_count?: number; encoded_bytes?: number; generation?: number }
        Relationships: []
      }
      user_shopping_preferences: {
        Row: { available_ingredients: Json; created_at: string; default_budget: number | null; default_days: number; experience: string; excluded_ingredients: string[]; meals: string[]; max_minutes: number | null; people: number; styles: string[]; updated_at: string; user_id: string }
        Insert: { available_ingredients?: Json; created_at?: string; default_budget?: number | null; default_days?: number; experience?: string; excluded_ingredients?: string[]; meals?: string[]; max_minutes?: number | null; people?: number; styles?: string[]; updated_at?: string; user_id: string }
        Update: { available_ingredients?: Json; created_at?: string; default_budget?: number | null; default_days?: number; experience?: string; excluded_ingredients?: string[]; meals?: string[]; max_minutes?: number | null; people?: number; styles?: string[]; updated_at?: string; user_id?: string }
        Relationships: []
      }
      meal_plans: {
        Row: { created_at: string; id: string; profile_snapshot: Json; status: string; title: string; updated_at: string; user_id: string }
        Insert: { created_at?: string; id?: string; profile_snapshot?: Json; status?: string; title: string; updated_at?: string; user_id?: string }
        Update: { created_at?: string; id?: string; profile_snapshot?: Json; status?: string; title?: string; updated_at?: string; user_id?: string }
        Relationships: []
      }
      meal_plan_items: {
        Row: { created_at: string; day_number: number; fixed: boolean; id: string; meal_type: string; plan_id: string; recipe_id: string; reused_from_item_id: string | null; servings: number; updated_at: string }
        Insert: { created_at?: string; day_number: number; fixed?: boolean; id?: string; meal_type: string; plan_id: string; recipe_id: string; reused_from_item_id?: string | null; servings: number; updated_at?: string }
        Update: { created_at?: string; day_number?: number; fixed?: boolean; id?: string; meal_type?: string; plan_id?: string; recipe_id?: string; reused_from_item_id?: string | null; servings?: number; updated_at?: string }
        Relationships: [
          { foreignKeyName: "meal_plan_items_plan_id_fkey"; columns: ["plan_id"]; isOneToOne: false; referencedRelation: "meal_plans"; referencedColumns: ["id"] },
          { foreignKeyName: "meal_plan_items_recipe_id_fkey"; columns: ["recipe_id"]; isOneToOne: false; referencedRelation: "recipes"; referencedColumns: ["id"] },
          { foreignKeyName: "meal_plan_items_reused_from_item_id_fkey"; columns: ["reused_from_item_id"]; isOneToOne: false; referencedRelation: "meal_plan_items"; referencedColumns: ["id"] }
        ]
      }
      pantry_items: {
        Row: { acquired_at: string | null; category: string | null; created_at: string; expires_at: string | null; id: string; name: string; observations: string | null; quantity: number | null; storage_location: string | null; unit: string | null; updated_at: string; user_id: string }
        Insert: { acquired_at?: string | null; category?: string | null; created_at?: string; expires_at?: string | null; id?: string; name: string; observations?: string | null; quantity?: number | null; storage_location?: string | null; unit?: string | null; updated_at?: string; user_id?: string }
        Update: { acquired_at?: string | null; category?: string | null; created_at?: string; expires_at?: string | null; id?: string; name?: string; observations?: string | null; quantity?: number | null; storage_location?: string | null; unit?: string | null; updated_at?: string; user_id?: string }
        Relationships: []
      }
      user_data: {
        Row: {
          budget: number
          current_market: string | null
          frequency: Json
          history: Json
          items: Json
          lang: string
          markets: Json
          price_history: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          budget?: number
          current_market?: string | null
          frequency?: Json
          history?: Json
          items?: Json
          lang?: string
          markets?: Json
          price_history?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          budget?: number
          current_market?: string | null
          frequency?: Json
          history?: Json
          items?: Json
          lang?: string
          markets?: Json
          price_history?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_space_invite: { Args: { _token: string }; Returns: string }
      add_recipe_items_to_space: { Args: { p_space_id: string; p_generation_reference: string; p_items: Json }; Returns: Json }
      admin_import_recipe_batch: { Args: { p_catalog: Json; p_file_name: string; p_file_hash: string }; Returns: Json }
      admin_transition_recipe: { Args: { p_action: string; p_expected_edit_token: string; p_recipe_id: string }; Returns: Json }
      admin_review_recipe_batch: { Args: { p_run_id: string; p_decision: string; p_items: Json }; Returns: Json }
      archive_private_snapshot: {
        Args: { _expected_user_id: string; _expected_generation: number; _operation_id: string; _payload_base64: string }
        Returns: { receipt_operation_id: string; archived_at: string }[]
      }
      delete_private_snapshot: { Args: { _expected_user_id: string; _expected_generation: number; _operation_id: string; _expected_payload_base64: string }; Returns: boolean }
      save_recipe_draft: {
        Args: { _recipe_id: string | null; _recipe: Json; _ingredients: Json; _steps: Json }
        Returns: { id: string; slug: string }[]
      }
      save_recipe_draft_v2: {
        Args: { _recipe_id: string | null; _expected_token: string | null; _recipe: Json; _ingredients: Json; _steps: Json }
        Returns: { id: string; slug: string; edit_token: string }[]
      }
      save_recipe_draft_v3: {
        Args: { _recipe_id: string | null; _expected_token: string | null; _recipe: Json; _ingredients: Json; _steps: Json }
        Returns: { id: string; slug: string; edit_token: string }[]
      }
      save_recipe_draft_v4: {
        Args: { _recipe_id: string | null; _expected_token: string | null; _recipe: Json; _ingredients: Json; _steps: Json }
        Returns: { id: string; slug: string; edit_token: string }[]
      }
      search_recipes: {
        Args: { search_term?: string; category_slug?: string | null; cuisine_slug?: string | null; page_size?: number; page_offset?: number; discovery_mode?: string; difficulty_filter?: string | null; max_minutes?: number | null; min_servings?: number | null }
        Returns: Json[]
      }
      get_recipe_detail: { Args: { recipe_slug: string }; Returns: Json }
      is_space_member: {
        Args: { _space: string; _user: string }
        Returns: boolean
      }
      is_space_owner: {
        Args: { _space: string; _user: string }
        Returns: boolean
      }
      peek_space_invite: {
        Args: { _token: string }
        Returns: {
          expired: boolean
          space_icon: string
          space_id: string
          space_name: string
        }[]
      }
    }
    Enums: {
      space_role: "owner" | "admin" | "member"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      space_role: ["owner", "admin", "member"],
    },
  },
} as const
