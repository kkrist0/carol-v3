export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type TableDefinition<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type AccountRow = {
  user_id: string;
  id: string;
  name: string;
  account_type: string;
  icon: string;
  color: string;
  opening_balance: number;
  iban: string | null;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type CategoryRow = {
  user_id: string;
  id: string;
  name: string;
  icon: string;
  color: string;
  sort_order: number;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type TransactionRow = {
  user_id: string;
  id: string;
  transaction_type: "spesa" | "entrata" | "trasferimento";
  amount: number;
  transaction_date: string;
  account_id: string | null;
  destination_account_id: string | null;
  category_id: string | null;
  category_label: string | null;
  subcategory_name: string | null;
  subcategory_label: string | null;
  payment_method: string;
  note: string;
  tags: string[];
  deleted_at: string | null;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type BudgetRow = {
  user_id: string;
  id: string;
  category_id: string | null;
  category_label: string | null;
  subcategory_name: string | null;
  subcategory_label: string | null;
  monthly_limit: number;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type SavingsGoalRow = {
  user_id: string;
  id: string;
  name: string;
  target_amount: number;
  saved_amount: number;
  color: string;
  sort_order: number;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type RecurringPaymentRow = {
  user_id: string;
  id: string;
  name: string;
  amount: number;
  frequency: string;
  next_date: string;
  account_id: string | null;
  category_id: string | null;
  category_label: string | null;
  subcategory_name: string | null;
  subcategory_label: string | null;
  company: string | null;
  remaining_installments: number | null;
  is_active: boolean;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type CreditRow = {
  user_id: string;
  id: string;
  person: string;
  amount: number;
  collected_amount: number;
  description: string;
  due_date: string | null;
  notes: string;
  transaction_id: string | null;
  email: string | null;
  repayment_account_id: string | null;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type TripRow = {
  user_id: string;
  id: string;
  name: string;
  country: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  start_date: string;
  end_date: string;
  people: number;
  budget: number;
  currency: string;
  icon: string;
  color: string;
  cover_url: string;
  photos: Json;
  description: string;
  note: string;
  sync_finance: boolean;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type TripExpenseRow = {
  user_id: string;
  id: string;
  trip_id: string;
  expense_date: string;
  category: string;
  amount: number;
  description: string;
  payment_method: string;
  account_id: string | null;
  note: string;
  receipt_url: string;
  extra: Json;
  created_at: string;
  updated_at: string;
};

type TravelWishlistRow = {
  user_id: string;
  id: string;
  name: string;
  country: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  priority: "alta" | "media" | "bassa";
  estimated_cost: number;
  note: string;
  link: string;
  photo_url: string;
  extra: Json;
  created_at: string;
  updated_at: string;
};

export interface Database {
  public: {
    Tables: {
      app_state: TableDefinition<
        {
          user_id: string;
          data: Json;
          revision: number;
          updated_at: string;
          legacy_data: Json | null;
          legacy_backup_at: string | null;
        },
        {
          user_id: string;
          data?: Json;
          revision?: number;
          updated_at?: string;
          legacy_data?: Json | null;
          legacy_backup_at?: string | null;
        },
        {
          user_id?: string;
          data?: Json;
          revision?: number;
          updated_at?: string;
          legacy_data?: Json | null;
          legacy_backup_at?: string | null;
        }
      >;
      accounts: TableDefinition<
        AccountRow,
        Omit<AccountRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<AccountRow>
      >;
      finance_groups: TableDefinition<
        { user_id: string; name: string; sort_order: number },
        { user_id: string; name: string; sort_order?: number },
        { user_id?: string; name?: string; sort_order?: number }
      >;
      categories: TableDefinition<
        CategoryRow,
        Omit<CategoryRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<CategoryRow>
      >;
      category_group_memberships: TableDefinition<
        { user_id: string; category_id: string; group_name: string },
        { user_id: string; category_id: string; group_name: string },
        { user_id?: string; category_id?: string; group_name?: string }
      >;
      category_subcategories: TableDefinition<
        {
          user_id: string;
          category_id: string;
          name: string;
          sort_order: number;
          extra: Json;
        },
        {
          user_id: string;
          category_id: string;
          name: string;
          sort_order?: number;
          extra?: Json;
        },
        {
          user_id?: string;
          category_id?: string;
          name?: string;
          sort_order?: number;
          extra?: Json;
        }
      >;
      transactions: TableDefinition<
        TransactionRow,
        Omit<TransactionRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<TransactionRow>
      >;
      budgets: TableDefinition<
        BudgetRow,
        Omit<BudgetRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<BudgetRow>
      >;
      savings_goals: TableDefinition<
        SavingsGoalRow,
        Omit<SavingsGoalRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<SavingsGoalRow>
      >;
      recurring_payments: TableDefinition<
        RecurringPaymentRow,
        Omit<RecurringPaymentRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<RecurringPaymentRow>
      >;
      credits: TableDefinition<
        CreditRow,
        Omit<CreditRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<CreditRow>
      >;
      trips: TableDefinition<
        TripRow,
        Omit<TripRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<TripRow>
      >;
      trip_expenses: TableDefinition<
        TripExpenseRow,
        Omit<TripExpenseRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<TripExpenseRow>
      >;
      travel_wishlist: TableDefinition<
        TravelWishlistRow,
        Omit<TravelWishlistRow, "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        },
        Partial<TravelWishlistRow>
      >;
    };
    Views: Record<string, never>;
    Functions: {
      load_my_app_state: {
        Args: Record<PropertyKey, never>;
        Returns: {
          data: Json;
          revision: number;
          updated_at: string;
        }[];
      };
      save_my_app_state: {
        Args: {
          p_data: Json;
          p_expected_revision: number;
        };
        Returns: {
          revision: number;
          updated_at: string;
        }[];
      };
      get_my_finance_dashboard: {
        Args: { p_month_start: string };
        Returns: {
          month_income: number;
          month_expenses: number;
          recent_transactions: Json;
        }[];
      };
      get_my_account_balances: {
        Args: Record<PropertyKey, never>;
        Returns: {
          account_id: string;
          balance: number;
          transaction_count: number;
          total_balance: number;
        }[];
      };
      delete_my_account: {
        Args: { p_account_id: string };
        Returns: undefined;
      };
      save_my_category: {
        Args: {
          p_id: string;
          p_name: string;
          p_icon: string;
          p_color: string;
          p_sort_order: number;
          p_groups: string[];
          p_subcategories: string[];
        };
        Returns: undefined;
      };
      delete_my_category: {
        Args: { p_category_id: string };
        Returns: undefined;
      };
      create_my_finance_group: {
        Args: { p_name: string };
        Returns: undefined;
      };
      delete_my_finance_group: {
        Args: { p_name: string };
        Returns: undefined;
      };
      get_my_monthly_budgets: {
        Args: { p_month_start: string };
        Returns: {
          budget_id: string;
          category_id: string | null;
          category_label: string | null;
          category_name: string;
          category_icon: string;
          category_color: string;
          subcategory: string | null;
          monthly_limit: number;
          amount_spent: number;
        }[];
      };
      add_my_goal_contribution: {
        Args: { p_goal_id: string; p_amount: number };
        Returns: undefined;
      };
      record_my_recurring_payment: {
        Args: { p_recurring_id: string; p_transaction_id: string; p_payment_date: string };
        Returns: undefined;
      };
      save_my_credit: {
        Args: { p_credit: Json };
        Returns: undefined;
      };
      save_my_credits: {
        Args: { p_credits: Json };
        Returns: undefined;
      };
      delete_my_credit: {
        Args: { p_credit_id: string };
        Returns: undefined;
      };
      collect_my_credit: {
        Args: {
          p_credit_id: string;
          p_amount: number;
          p_collection_date: string;
          p_account_id: string | null;
          p_income_transaction_id: string;
          p_rounding_transaction_id: string;
        };
        Returns: undefined;
      };
      save_my_trip_expense: {
        Args: { p_expense: Json; p_transaction_id: string };
        Returns: undefined;
      };
      delete_my_trip_expense: {
        Args: { p_expense_id: string };
        Returns: undefined;
      };
      delete_my_trip: {
        Args: { p_trip_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
