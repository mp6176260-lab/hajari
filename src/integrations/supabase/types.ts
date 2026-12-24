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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      attendance: {
        Row: {
          contractor_id: string
          created_at: string
          daily_wage: number
          id: string
          location_id: string | null
          note: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at: string
          wage_amount: number | null
          work_date: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          contractor_id: string
          created_at?: string
          daily_wage?: number
          id?: string
          location_id?: string | null
          note?: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
          wage_amount?: never
          work_date: string
          worker_id: string
        }
        Update: {
          contractor_id?: string
          created_at?: string
          daily_wage?: number
          id?: string
          location_id?: string | null
          note?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
          wage_amount?: never
          work_date?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_location_id_contractor_id_fkey"
            columns: ["location_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id", "contractor_id"]
          },
          {
            foreignKeyName: "attendance_worker_id_contractor_id_fkey"
            columns: ["worker_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "worker_balances"
            referencedColumns: ["worker_id", "contractor_id"]
          },
          {
            foreignKeyName: "attendance_worker_id_contractor_id_fkey"
            columns: ["worker_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "contractor_id"]
          },
        ]
      }
      contractors: {
        Row: {
          business_name: string
          created_at: string
          full_name: string
          id: string
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          business_name: string
          created_at?: string
          full_name: string
          id: string
          phone?: string | null
        }
        Update: {
          business_name?: string
          created_at?: string
          full_name?: string
          id?: string
          phone?: string | null
        }
        Relationships: []
      }
      locations: {
        Row: {
          address: string | null
          contractor_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contractor_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          address?: string | null
          contractor_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          contractor_id: string
          created_at: string
          id: string
          note: string | null
          txn_date: string
          type: Database["public"]["Enums"]["transaction_type"]
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          contractor_id: string
          created_at?: string
          id?: string
          note?: string | null
          txn_date?: string
          type: Database["public"]["Enums"]["transaction_type"]
          worker_id: string
        }
        Update: {
          amount?: number
          contractor_id?: string
          created_at?: string
          id?: string
          note?: string | null
          txn_date?: string
          type?: Database["public"]["Enums"]["transaction_type"]
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_worker_id_contractor_id_fkey"
            columns: ["worker_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "worker_balances"
            referencedColumns: ["worker_id", "contractor_id"]
          },
          {
            foreignKeyName: "transactions_worker_id_contractor_id_fkey"
            columns: ["worker_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "contractor_id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      work_assignments: {
        Row: {
          contractor_id: string
          created_at: string
          end_date: string | null
          id: string
          location_id: string
          note: string | null
          start_date: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          contractor_id: string
          created_at?: string
          end_date?: string | null
          id?: string
          location_id: string
          note?: string | null
          start_date?: string
          worker_id: string
        }
        Update: {
          contractor_id?: string
          created_at?: string
          end_date?: string | null
          id?: string
          location_id?: string
          note?: string | null
          start_date?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_assignments_location_id_contractor_id_fkey"
            columns: ["location_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id", "contractor_id"]
          },
          {
            foreignKeyName: "work_assignments_worker_id_contractor_id_fkey"
            columns: ["worker_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "worker_balances"
            referencedColumns: ["worker_id", "contractor_id"]
          },
          {
            foreignKeyName: "work_assignments_worker_id_contractor_id_fkey"
            columns: ["worker_id", "contractor_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "contractor_id"]
          },
        ]
      }
      workers: {
        Row: {
          carried_balance: number
          contractor_id: string
          created_at: string
          daily_wage: number
          full_name: string
          id: string
          is_active: boolean
          joined_on: string
          opening_balance: number
          phone: string | null
          user_id: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          carried_balance?: number
          contractor_id: string
          created_at?: string
          daily_wage?: number
          full_name: string
          id?: string
          is_active?: boolean
          joined_on?: string
          opening_balance?: number
          phone?: string | null
          user_id?: string | null
          username: string
        }
        Update: {
          carried_balance?: number
          contractor_id?: string
          created_at?: string
          daily_wage?: number
          full_name?: string
          id?: string
          is_active?: boolean
          joined_on?: string
          opening_balance?: number
          phone?: string | null
          user_id?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "workers_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      worker_balances: {
        Row: {
          advance: number | null
          balance: number | null
          bonus: number | null
          carried_balance: number | null
          contractor_id: string | null
          deduction: number | null
          earned: number | null
          opening_balance: number | null
          payment: number | null
          worker_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workers_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      attendance_summary: {
        Args: { _from: string; _to: string }
        Returns: {
          absent_days: number
          earned: number
          half_days: number
          present_days: number
          worker_id: string
        }[]
      }
      cleanup_expired_records: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "contractor" | "worker"
      attendance_status: "PRESENT" | "ABSENT" | "HALF_DAY"
      transaction_type: "PAYMENT" | "ADVANCE" | "BONUS" | "DEDUCTION"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["contractor", "worker"],
      attendance_status: ["PRESENT", "ABSENT", "HALF_DAY"],
      transaction_type: ["PAYMENT", "ADVANCE", "BONUS", "DEDUCTION"],
    },
  },
} as const
