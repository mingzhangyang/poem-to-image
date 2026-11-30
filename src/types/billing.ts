export type AiProvider = 'gemini' | 'openai';
export const CREDIT_COST: Record<AiProvider, number> = { gemini: 2, openai: 1 };

export interface BillingPackage {
  id: string;
  name: string;
  credits: number;
  priceCents: number;
  currency: string;
}

export interface BillingTransactionItem {
  id: string;
  type: string;
  amount: number;
  status: string;
  provider: string | null;
  created_at: string;
}

export interface BillingSectionProps {
  balance: number | null;
  isLoadingBalance: boolean;
  packages: BillingPackage[];
  isLoadingPackages: boolean;
  history: BillingTransactionItem[];
  isLoadingHistory: boolean;
  isPurchasing: boolean;
  onPurchase: (packageId: string) => Promise<void>;
}
