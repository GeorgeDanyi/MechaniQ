export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type WorkOrderStatus =
  | "received"
  | "diagnosis"
  | "waiting_parts"
  | "waiting_customer"
  | "in_progress"
  | "done"
  | "delivered"
  | "odlozeno"
  | "pozastaveno"
  | "zruseno";
export type ApprovalStatus = "not_required" | "pending_approval" | "approved" | "rejected";

export type WorkOrderItemType = "labor" | "part";
export type WorkOrderNoteType = "internal" | "customer" | "status_change";
export type AppointmentType = "intake" | "diagnosis" | "pickup" | "blocked" | "other";
export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue";
export type InvoicePaymentMethod = "cash" | "card" | "transfer";
export type SmsLogStatus = "sent" | "failed" | "pending";
export type SmsTemplateTrigger =
  | "order_received"
  | "order_diagnosis"
  | "order_waiting_parts"
  | "order_in_progress"
  | "order_done"
  | "order_delivered"
  | "appointment_reminder"
  | "feedback_request"
  | "custom";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          business_name: string | null;
          phone: string | null;
          plan: string;
          service_address: string | null;
          service_website: string | null;
          service_logo_data_url: string | null;
          plan_renewal_date: string | null;
          google_review_url?: string | null;
          autopilot_stk_enabled?: boolean | null;
          autopilot_oil_enabled?: boolean | null;
          autopilot_appointment_enabled?: boolean | null;
          autopilot_review_enabled?: boolean | null;
          autopilot_channel?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_price_id?: string | null;
          subscription_status?: string | null;
          billing_interval?: string | null;
          trial_ends_at?: string | null;
          sms_credits?: number | null;
          terms_accepted_at?: string | null;
          onboarding_dismissed?: boolean | null;
          default_hourly_rate?: number | null;
          booking_slug?: string | null;
          booking_enabled?: boolean | null;
          booking_intro?: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          business_name?: string | null;
          phone?: string | null;
          plan?: string;
          service_address?: string | null;
          service_website?: string | null;
          service_logo_data_url?: string | null;
          plan_renewal_date?: string | null;
          google_review_url?: string | null;
          autopilot_stk_enabled?: boolean | null;
          autopilot_oil_enabled?: boolean | null;
          autopilot_appointment_enabled?: boolean | null;
          autopilot_review_enabled?: boolean | null;
          autopilot_channel?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_price_id?: string | null;
          subscription_status?: string | null;
          billing_interval?: string | null;
          trial_ends_at?: string | null;
          sms_credits?: number | null;
          terms_accepted_at?: string | null;
          onboarding_dismissed?: boolean | null;
          default_hourly_rate?: number | null;
          booking_slug?: string | null;
          booking_enabled?: boolean | null;
          booking_intro?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          business_name?: string | null;
          phone?: string | null;
          plan?: string;
          service_address?: string | null;
          service_website?: string | null;
          service_logo_data_url?: string | null;
          plan_renewal_date?: string | null;
          google_review_url?: string | null;
          autopilot_stk_enabled?: boolean | null;
          autopilot_oil_enabled?: boolean | null;
          autopilot_appointment_enabled?: boolean | null;
          autopilot_review_enabled?: boolean | null;
          autopilot_channel?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          stripe_price_id?: string | null;
          subscription_status?: string | null;
          billing_interval?: string | null;
          trial_ends_at?: string | null;
          sms_credits?: number | null;
          terms_accepted_at?: string | null;
          onboarding_dismissed?: boolean | null;
          default_hourly_rate?: number | null;
          booking_slug?: string | null;
          booking_enabled?: boolean | null;
          booking_intro?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          id: string;
          user_id: string;
          first_name: string;
          last_name: string;
          full_name: string | null;
          customer_type: string;
          ico: string | null;
          dic?: string | null;
          phone: string | null;
          email: string | null;
          address: string | null;
          notes: string | null;
          marketing_opt_out?: boolean;
          opt_out_token?: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          first_name: string;
          last_name: string;
          full_name: string | null;
          customer_type?: string;
          ico?: string | null;
          dic?: string | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          notes?: string | null;
          marketing_opt_out?: boolean;
          opt_out_token?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          first_name?: string;
          last_name?: string;
          full_name?: string | null;
          customer_type?: string;
          ico?: string | null;
          dic?: string | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          notes?: string | null;
          marketing_opt_out?: boolean;
          opt_out_token?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      vehicles: {
        Row: {
          id: string;
          customer_id: string;
          user_id: string;
          license_plate: string;
          make: string | null;
          model: string | null;
          year: number | null;
          vin: string | null;
          mileage: number | null;
          mileage_updated_at: string | null;
          stk_due_date: string | null;
          oil_change_km: number | null;
          oil_change_date: string | null;
          tyre_change_month: number | null;
          current_tyre_type: string | null;
          fuel_type?: string | null;
          engine_volume?: number | null;
          engine_power_kw?: number | null;
          color?: string | null;
          orv_number?: string | null;
          rsv_synced_at?: string | null;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          user_id: string;
          license_plate: string;
          make?: string | null;
          model?: string | null;
          year?: number | null;
          vin?: string | null;
          mileage?: number | null;
          mileage_updated_at?: string | null;
          stk_due_date?: string | null;
          oil_change_km?: number | null;
          oil_change_date?: string | null;
          tyre_change_month?: number | null;
          current_tyre_type?: string | null;
          fuel_type?: string | null;
          engine_volume?: number | null;
          engine_power_kw?: number | null;
          color?: string | null;
          orv_number?: string | null;
          rsv_synced_at?: string | null;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          user_id?: string;
          license_plate?: string;
          make?: string | null;
          model?: string | null;
          year?: number | null;
          vin?: string | null;
          mileage?: number | null;
          mileage_updated_at?: string | null;
          stk_due_date?: string | null;
          oil_change_km?: number | null;
          oil_change_date?: string | null;
          tyre_change_month?: number | null;
          current_tyre_type?: string | null;
          fuel_type?: string | null;
          engine_volume?: number | null;
          engine_power_kw?: number | null;
          color?: string | null;
          orv_number?: string | null;
          rsv_synced_at?: string | null;
          notes?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vehicles_customer_id_fkey";
            columns: ["customer_id"];
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vehicles_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      work_orders: {
        Row: {
          id: string;
          user_id: string;
          customer_id: string;
          vehicle_id: string;
          order_number: string | null;
          title: string;
          description: string | null;
          status: WorkOrderStatus;
          approval_status: ApprovalStatus;
          assigned_to: string | null;
          estimated_completion: string | null;
          total_price: number | null;
          notes: string | null;
          pause_reason: string | null;
          pause_note: string | null;
          invoice_pending: boolean | null;
          scheduled_date: string | null;
          pickup_scheduled_at: string | null;
          postponed_at: string | null;
          intake_damage_markers?: Json | null;
          intake_fuel_level?: number | null;
          intake_mileage?: number | null;
          customer_signature_data_url?: string | null;
          customer_signed_at?: string | null;
          public_token?: string | null;
          public_token_expires_at?: string | null;
          approval_requested_at?: string | null;
          approval_responded_at?: string | null;
          approval_customer_note?: string | null;
          approval_approved_item_ids?: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          customer_id: string;
          vehicle_id: string;
          order_number?: string | null;
          title: string;
          description?: string | null;
          status?: WorkOrderStatus;
          approval_status?: ApprovalStatus;
          assigned_to?: string | null;
          estimated_completion?: string | null;
          total_price?: number | null;
          notes?: string | null;
          pause_reason?: string | null;
          pause_note?: string | null;
          invoice_pending?: boolean | null;
          scheduled_date?: string | null;
          pickup_scheduled_at?: string | null;
          postponed_at?: string | null;
          intake_damage_markers?: Json | null;
          intake_fuel_level?: number | null;
          intake_mileage?: number | null;
          customer_signature_data_url?: string | null;
          customer_signed_at?: string | null;
          public_token?: string | null;
          public_token_expires_at?: string | null;
          approval_requested_at?: string | null;
          approval_responded_at?: string | null;
          approval_customer_note?: string | null;
          approval_approved_item_ids?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          customer_id?: string;
          vehicle_id?: string;
          order_number?: string | null;
          title?: string;
          description?: string | null;
          status?: WorkOrderStatus;
          approval_status?: ApprovalStatus;
          assigned_to?: string | null;
          estimated_completion?: string | null;
          total_price?: number | null;
          notes?: string | null;
          pause_reason?: string | null;
          pause_note?: string | null;
          invoice_pending?: boolean | null;
          scheduled_date?: string | null;
          pickup_scheduled_at?: string | null;
          postponed_at?: string | null;
          intake_damage_markers?: Json | null;
          intake_fuel_level?: number | null;
          intake_mileage?: number | null;
          customer_signature_data_url?: string | null;
          customer_signed_at?: string | null;
          public_token?: string | null;
          public_token_expires_at?: string | null;
          approval_requested_at?: string | null;
          approval_responded_at?: string | null;
          approval_customer_note?: string | null;
          approval_approved_item_ids?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "work_orders_customer_id_fkey";
            columns: ["customer_id"];
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_orders_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_orders_vehicle_id_fkey";
            columns: ["vehicle_id"];
            referencedRelation: "vehicles";
            referencedColumns: ["id"];
          },
        ];
      };
      work_order_items: {
        Row: {
          id: string;
          work_order_id: string;
          item_type: WorkOrderItemType;
          name: string;
          quantity: number;
          unit_price: number | null;
          total_price: number | null;
          inventory_item_id?: string | null;
          cost_price?: number | null;
        };
        Insert: {
          id?: string;
          work_order_id: string;
          item_type: WorkOrderItemType;
          name: string;
          quantity?: number;
          unit_price?: number | null;
          total_price?: number | null;
          inventory_item_id?: string | null;
          cost_price?: number | null;
        };
        Update: {
          id?: string;
          work_order_id?: string;
          item_type?: WorkOrderItemType;
          name?: string;
          quantity?: number;
          unit_price?: number | null;
          total_price?: number | null;
          inventory_item_id?: string | null;
          cost_price?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "work_order_items_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      work_order_status_logs: {
        Row: {
          id: string;
          work_order_id: string;
          user_id: string;
          from_status: WorkOrderStatus | null;
          to_status: WorkOrderStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          work_order_id: string;
          user_id: string;
          from_status?: WorkOrderStatus | null;
          to_status: WorkOrderStatus;
          created_at?: string;
        };
        Update: {
          id?: string;
          work_order_id?: string;
          user_id?: string;
          from_status?: WorkOrderStatus | null;
          to_status?: WorkOrderStatus;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "work_order_status_logs_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_order_status_logs_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      work_order_notes: {
        Row: {
          id: string;
          work_order_id: string;
          user_id: string;
          content: string;
          note_type: WorkOrderNoteType;
          created_at: string;
        };
        Insert: {
          id?: string;
          work_order_id: string;
          user_id: string;
          content: string;
          note_type?: WorkOrderNoteType;
          created_at?: string;
        };
        Update: {
          id?: string;
          work_order_id?: string;
          user_id?: string;
          content?: string;
          note_type?: WorkOrderNoteType;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "work_order_notes_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_order_notes_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      work_order_note_reads: {
        Row: {
          work_order_id: string;
          user_id: string;
          last_read_at: string;
        };
        Insert: {
          work_order_id: string;
          user_id: string;
          last_read_at?: string;
        };
        Update: {
          work_order_id?: string;
          user_id?: string;
          last_read_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "work_order_note_reads_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_order_note_reads_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      work_order_photos: {
        Row: {
          id: string;
          work_order_id: string;
          storage_path: string;
          filename: string;
          description: string | null;
          taken_at: string;
          photo_type: "before" | "during" | "after";
        };
        Insert: {
          id?: string;
          work_order_id: string;
          storage_path: string;
          filename: string;
          description?: string | null;
          taken_at?: string;
          photo_type: "before" | "during" | "after";
        };
        Update: {
          id?: string;
          work_order_id?: string;
          storage_path?: string;
          filename?: string;
          description?: string | null;
          taken_at?: string;
          photo_type?: "before" | "during" | "after";
        };
        Relationships: [
          {
            foreignKeyName: "work_order_photos_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          id: string;
          user_id: string;
          work_order_id: string | null;
          customer_id: string;
          invoice_number: string;
          issue_date: string;
          tax_point_date?: string | null;
          due_date: string;
          status: InvoiceStatus;
          subtotal: number;
          tax_rate: number;
          tax_amount: number;
          total: number;
          notes: string | null;
          payment_method: InvoicePaymentMethod | null;
          paid_at: string | null;
          customer_dic?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          work_order_id?: string | null;
          customer_id: string;
          invoice_number?: string;
          issue_date?: string;
          tax_point_date?: string | null;
          due_date: string;
          status?: InvoiceStatus;
          subtotal?: number;
          tax_rate?: number;
          tax_amount?: number;
          total?: number;
          notes?: string | null;
          payment_method?: InvoicePaymentMethod | null;
          paid_at?: string | null;
          customer_dic?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          work_order_id?: string | null;
          customer_id?: string;
          invoice_number?: string;
          issue_date?: string;
          tax_point_date?: string | null;
          due_date?: string;
          status?: InvoiceStatus;
          subtotal?: number;
          tax_rate?: number;
          tax_amount?: number;
          total?: number;
          notes?: string | null;
          payment_method?: InvoicePaymentMethod | null;
          paid_at?: string | null;
          customer_dic?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_customer_id_fkey";
            columns: ["customer_id"];
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_items: {
        Row: {
          id: string;
          invoice_id: string;
          description: string;
          quantity: number;
          unit_price: number;
          total_price: number;
          sort_order?: number;
        };
        Insert: {
          id?: string;
          invoice_id: string;
          description: string;
          quantity?: number;
          unit_price?: number;
          total_price?: number;
          sort_order?: number;
        };
        Update: {
          id?: string;
          invoice_id?: string;
          description?: string;
          quantity?: number;
          unit_price?: number;
          total_price?: number;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey";
            columns: ["invoice_id"];
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      business_settings: {
        Row: {
          id: string;
          user_id: string;
          company_name: string | null;
          address: string | null;
          ico: string | null;
          dic: string | null;
          is_vat_payer: boolean;
          default_vat_rate?: number;
          default_due_days: number;
          bank_account: string | null;
          invoice_footer: string | null;
          logo_data_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          company_name?: string | null;
          address?: string | null;
          ico?: string | null;
          dic?: string | null;
          is_vat_payer?: boolean;
          default_vat_rate?: number;
          default_due_days?: number;
          bank_account?: string | null;
          invoice_footer?: string | null;
          logo_data_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          company_name?: string | null;
          address?: string | null;
          ico?: string | null;
          dic?: string | null;
          is_vat_payer?: boolean;
          default_vat_rate?: number;
          default_due_days?: number;
          bank_account?: string | null;
          invoice_footer?: string | null;
          logo_data_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_settings_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sms_log: {
        Row: {
          id: string;
          user_id: string;
          work_order_id: string | null;
          customer_id: string | null;
          phone: string;
          message: string;
          status: SmsLogStatus;
          provider_message_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          work_order_id?: string | null;
          customer_id?: string | null;
          phone: string;
          message: string;
          status: SmsLogStatus;
          provider_message_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          work_order_id?: string | null;
          customer_id?: string | null;
          phone?: string;
          message?: string;
          status?: SmsLogStatus;
          provider_message_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sms_log_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sms_log_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sms_log_customer_id_fkey";
            columns: ["customer_id"];
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      sms_templates: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          trigger: SmsTemplateTrigger;
          message: string;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          trigger: SmsTemplateTrigger;
          message: string;
          is_active?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          trigger?: SmsTemplateTrigger;
          message?: string;
          is_active?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "sms_templates_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      mechanics: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mechanics_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      working_hours: {
        Row: {
          id: string;
          user_id: string;
          weekday: number;
          is_closed: boolean;
          opens_at: string | null;
          closes_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          weekday: number;
          is_closed?: boolean;
          opens_at?: string | null;
          closes_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          weekday?: number;
          is_closed?: boolean;
          opens_at?: string | null;
          closes_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "working_hours_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      price_list_items: {
        Row: {
          id: string;
          user_id: string;
          item_type: WorkOrderItemType;
          name: string;
          default_price: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          item_type: WorkOrderItemType;
          name: string;
          default_price?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          item_type?: WorkOrderItemType;
          name?: string;
          default_price?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "price_list_items_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      appointments: {
        Row: {
          id: string;
          user_id: string;
          customer_id: string | null;
          vehicle_id: string | null;
          work_order_id: string | null;
          appointment_type: AppointmentType;
          title: string;
          start_time: string;
          end_time: string;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          customer_id?: string | null;
          vehicle_id?: string | null;
          work_order_id?: string | null;
          appointment_type?: AppointmentType;
          title: string;
          start_time: string;
          end_time: string;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          customer_id?: string | null;
          vehicle_id?: string | null;
          work_order_id?: string | null;
          appointment_type?: AppointmentType;
          title?: string;
          start_time?: string;
          end_time?: string;
          notes?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_customer_id_fkey";
            columns: ["customer_id"];
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_vehicle_id_fkey";
            columns: ["vehicle_id"];
            referencedRelation: "vehicles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_work_order_id_fkey";
            columns: ["work_order_id"];
            referencedRelation: "work_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_items: {
        Row: {
          id: string;
          user_id: string;
          sku: string | null;
          name: string;
          category: "oil" | "filter" | "brake" | "bulb" | "fluid" | "tyre" | "other";
          unit: string;
          quantity: number;
          min_quantity: number;
          purchase_price: number;
          sale_price: number;
          supplier: string | null;
          location: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          sku?: string | null;
          name: string;
          category?: "oil" | "filter" | "brake" | "bulb" | "fluid" | "tyre" | "other";
          unit?: string;
          quantity?: number;
          min_quantity?: number;
          purchase_price?: number;
          sale_price?: number;
          supplier?: string | null;
          location?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          sku?: string | null;
          name?: string;
          category?: "oil" | "filter" | "brake" | "bulb" | "fluid" | "tyre" | "other";
          unit?: string;
          quantity?: number;
          min_quantity?: number;
          purchase_price?: number;
          sale_price?: number;
          supplier?: string | null;
          location?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      inventory_movements: {
        Row: {
          id: string;
          user_id: string;
          inventory_item_id: string;
          work_order_id: string | null;
          delta: number;
          reason: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          inventory_item_id: string;
          work_order_id?: string | null;
          delta: number;
          reason?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          inventory_item_id?: string;
          work_order_id?: string | null;
          delta?: number;
          reason?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      tyre_sets: {
        Row: {
          id: string;
          user_id: string;
          customer_id: string;
          vehicle_id: string | null;
          season: "summer" | "winter" | "all_season";
          storage_location: string;
          tyre_size: string | null;
          brand_model: string | null;
          dot_code: string | null;
          tread_fl_mm: number | null;
          tread_fr_mm: number | null;
          tread_rl_mm: number | null;
          tread_rr_mm: number | null;
          has_rims: boolean;
          rim_type: "alu" | "steel" | "none";
          condition_notes: string | null;
          status: "stored" | "mounted" | "returned";
          stored_at: string;
          returned_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          customer_id: string;
          vehicle_id?: string | null;
          season?: "summer" | "winter" | "all_season";
          storage_location: string;
          tyre_size?: string | null;
          brand_model?: string | null;
          dot_code?: string | null;
          tread_fl_mm?: number | null;
          tread_fr_mm?: number | null;
          tread_rl_mm?: number | null;
          tread_rr_mm?: number | null;
          has_rims?: boolean;
          rim_type?: "alu" | "steel" | "none";
          condition_notes?: string | null;
          status?: "stored" | "mounted" | "returned";
          stored_at?: string;
          returned_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          customer_id?: string;
          vehicle_id?: string | null;
          season?: "summer" | "winter" | "all_season";
          storage_location?: string;
          tyre_size?: string | null;
          brand_model?: string | null;
          dot_code?: string | null;
          tread_fl_mm?: number | null;
          tread_fr_mm?: number | null;
          tread_rl_mm?: number | null;
          tread_rr_mm?: number | null;
          has_rims?: boolean;
          rim_type?: "alu" | "steel" | "none";
          condition_notes?: string | null;
          status?: "stored" | "mounted" | "returned";
          stored_at?: string;
          returned_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      dashboard_orders_last_30_days: {
        Args: { p_user_id: string };
        Returns: {
          day: string;
          received_count: number;
          completed_count: number;
        }[];
      };
      dashboard_revenue_last_6_months: {
        Args: { p_user_id: string };
        Returns: {
          month_start: string;
          revenue: number;
        }[];
      };
      dashboard_status_overview: {
        Args: { p_user_id: string; p_from: string; p_to: string };
        Returns: {
          status: string;
          orders_count: number;
        }[];
      };
      dashboard_top_customers: {
        Args: { p_user_id: string; p_from: string; p_to: string; p_limit?: number };
        Returns: {
          customer_id: string;
          customer_name: string;
          orders_count: number;
          total_spent: number;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type TableRow<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TableInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TableUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
