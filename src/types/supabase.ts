// If change any database tables:
// Change supabase delete-user-account function

// If change any urls:
// Change allowed CORS origin in delete-user-account function
// Change Resend email, change supabase integration email SMTP


export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]


export type GoalType = 'spending' | 'emergency_fund' | 'savings';

export type Category = {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  assigned: number | null;
  goal: number | null;
  goal_type: GoalType;
  group: string | null;
  timeframe: {
    type: 'monthly' | 'yearly' | 'once';
    start_date?: string;
    end_date?: string;
  } | null;
  is_archived: boolean;
  archived_at: string | null;
}

export type Group = {
  id: string;
  created_at: string;
  user_id: string;
  name: string;
}


export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          operationName?: string
          query?: string
          variables?: Json
          extensions?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean | null
          is_default: boolean
          name: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          is_default?: boolean
          name: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          is_default?: boolean
          name?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          scope?: 'read' | 'read_write'
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          scope?: 'read' | 'read_write'
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          scope?: 'read' | 'read_write'
          user_id?: string
        }
        Relationships: []
      }
      assignments: {
        Row: {
          assigned: number | null
          category_id: string
          created_at: string
          id: string
          month: string
          rollover: number
          user_id: string
        }
        Insert: {
          assigned?: number | null
          category_id: string
          created_at?: string
          id?: string
          month: string
          rollover?: number
          user_id?: string
        }
        Update: {
          assigned?: number | null
          category_id?: string
          created_at?: string
          id?: string
          month?: string
          rollover?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          archived_at: string | null
          created_at: string
          goal: number | null
          goal_type: GoalType
          group: string
          id: string
          is_archived: boolean
          name: string
          rollover_enabled: boolean
          timeframe: Json
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          goal?: number | null
          goal_type?: GoalType
          group: string
          id?: string
          is_archived?: boolean
          name: string
          rollover_enabled?: boolean
          timeframe: Json
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          goal?: number | null
          goal_type?: GoalType
          group?: string
          id?: string
          is_archived?: boolean
          name?: string
          rollover_enabled?: boolean
          timeframe?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_group_fkey"
            columns: ["group"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          created_at: string
          id: string
          text: string | null
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          text?: string | null
          type: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          text?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      groups: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      import_mappings: {
        Row: {
          id: string
          user_id: string
          match_type: 'vendor' | 'category'
          match_value: string
          match_normalized: string
          category_id: string | null
          group_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          match_type: 'vendor' | 'category'
          match_value: string
          match_normalized: string
          category_id?: string | null
          group_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          match_type?: 'vendor' | 'category'
          match_value?: string
          match_normalized?: string
          category_id?: string | null
          group_id?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_mappings_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_mappings_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          }
        ]
      }
      information: {
        Row: {
          created_at: string
          month: string
          reminder: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          month: string
          reminder?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          month?: string
          reminder?: string | null
          user_id?: string
        }
        Relationships: []
      }
      recurring_transactions: {
        Row: {
          account_id: string | null
          amount: number
          auto_post: boolean
          category_id: string | null
          created_at: string
          description: string | null
          end_date: string | null
          frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly' | 'once'
          id: string
          is_active: boolean
          last_posted_date: string | null
          next_date: string
          type: 'payment' | 'income'
          user_id: string
          vendor: string
        }
        Insert: {
          account_id?: string | null
          amount: number
          auto_post?: boolean
          category_id?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly' | 'once'
          id?: string
          is_active?: boolean
          last_posted_date?: string | null
          next_date: string
          type?: 'payment' | 'income'
          user_id: string
          vendor: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          auto_post?: boolean
          category_id?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          frequency?: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly' | 'once'
          id?: string
          is_active?: boolean
          last_posted_date?: string | null
          next_date?: string
          type?: 'payment' | 'income'
          user_id?: string
          vendor?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          currency: string | null
          id: string
          landing: string | null
          import_count: number
          export_count: number
          is_onboarded: boolean
        }
        Insert: {
          currency?: string | null
          id?: string
          landing?: string | null
          import_count?: number
          export_count?: number
          is_onboarded?: boolean
        }
        Update: {
          currency?: string | null
          id?: string
          landing?: string | null
          import_count?: number
          export_count?: number
          is_onboarded?: boolean
        }
        Relationships: []
      }
      transactions: {
        Row: {
          account_id: string | null
          amount: number
          category_id: string
          created_at: string
          date: string
          description: string | null
          id: string
          needs_review?: boolean
          recurring_id?: string | null
          source?: 'manual' | 'csv' | 'api' | 'mcp' | 'recurring' | 'shortcut' | string
          split_group_id?: string | null
          type: string
          user_id: string
          vendor: string
          vendor_id?: string | null
        }
        Insert: {
          account_id?: string | null
          amount: number
          category_id?: string
          created_at?: string
          date: string
          description?: string | null
          id?: string
          needs_review?: boolean
          recurring_id?: string | null
          source?: 'manual' | 'csv' | 'api' | 'mcp' | 'recurring' | 'shortcut' | string
          split_group_id?: string | null
          type?: string
          user_id?: string
          vendor: string
          vendor_id?: string | null
        }
        Update: {
          account_id?: string | null
          amount?: number
          category_id?: string
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          needs_review?: boolean
          recurring_id?: string | null
          source?: 'manual' | 'csv' | 'api' | 'mcp' | 'recurring' | 'shortcut' | string
          split_group_id?: string | null
          type?: string
          user_id?: string
          vendor?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_vendor_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      bank_reconciliations: {
        Row: {
          id: string
          user_id: string
          account_id: string
          reconciled_at: string
          bank_balance: number
          cashcat_balance: number
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          account_id: string
          reconciled_at?: string
          bank_balance: number
          cashcat_balance: number
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          account_id?: string
          reconciled_at?: string
          bank_balance?: number
          cashcat_balance?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_reconciliations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      transfers: {
        Row: {
          id: string
          user_id: string
          from_account_id: string
          to_account_id: string
          amount: number
          date: string
          description: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          from_account_id: string
          to_account_id: string
          amount: number
          date: string
          description?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          from_account_id?: string
          to_account_id?: string
          amount?: number
          date?: string
          description?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfers_from_account_id_fkey"
            columns: ["from_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_to_account_id_fkey"
            columns: ["to_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      review_transactions: {
        Args: { p_current: string; p_ids: string[]; p_category: string | null }
        Returns: string[]
      }
      delete_user: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      increment_usage_count: {
        Args: {
          p_user_id: string
          p_field: 'import_count' | 'export_count'
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
  | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
  ? keyof (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
    Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
  : never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
    Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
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
  | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
  ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
  : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
  | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
  ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
  : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
  | { schema: keyof Database },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof Database
  }
  ? keyof Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
  : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
  | keyof DefaultSchema["CompositeTypes"]
  | { schema: keyof Database },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof Database
  }
  ? keyof Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
  : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof Database }
  ? Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

export type RecurringTransaction = Database['public']['Tables']['recurring_transactions']['Row'];
export type RecurringFrequency = RecurringTransaction['frequency'];
export type BankReconciliation = Database['public']['Tables']['bank_reconciliations']['Row'];
export type Transfer = Database['public']['Tables']['transfers']['Row'];
export type TransferWithAccounts = Transfer & {
  from_account: {
    id: string;
    name: string;
    type: string;
  } | null;
  to_account: {
    id: string;
    name: string;
    type: string;
  } | null;
};
