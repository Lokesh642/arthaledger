import type { FinancialReport } from '../../shared/financeEngine';

export type { FinancialReport };

export interface UserProfile {
  userName?: string;
  animeTheme?: 'jjk' | 'demonslayer' | 'onepiece' | 'deathnote' | 'daylight';
  monthlyIncome: number;
  liquidSavings: number;
  monthlySavingsGoal: number;
  targetEmergencyMonths: number;
}

export interface LoanItem {
  id: string;
  name: string;
  loanType: 'Home' | 'Car' | 'Personal' | 'Education' | 'Other';
  principalRemaining: number;
  interestRate: number;
  monthlyEmi: number;
  startDate?: string;
  tenureMonths?: number;
  remainingMonths: number;
  dueDay: number;
}

export interface ProductEmiItem {
  id: string;
  productName: string;
  merchantOrLender: string;
  monthlyEmi: number;
  startDate?: string;
  totalMonths: number;
  remainingMonths: number;
  interestRate: number;
  paymentSource: 'credit_card' | 'bank_nbfc';
  creditCardName: string;
  creditCardBillId: string | null;
  includedInCardBill: boolean;
  dueDay: number;
}

export interface CreditCardBillItem {
  id: string;
  cardName: string;
  statementAmount: number;
  minimumDue: number;
  billingMonth: string;
  dueDate: string;
  isPaid: boolean;
  autoDeduplicateLinkedEmis: boolean;
  apr: number;
}

export interface RentItem {
  id: string;
  label: string;
  monthlyAmount: number;
  dueDay: number;
  securityDeposit: number;
}

export interface PremiumItem {
  id: string;
  policyName: string;
  category: 'Health' | 'Term Life' | 'Motor' | 'Endowment/ULIP' | 'Other';
  amount: number;
  frequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual';
  nextDueDate: string;
}

export interface SavingsAccountItem {
  id: string;
  accountName: string;
  bucketType: 'Emergency Fund' | 'Bank Savings' | 'Goal Savings' | 'Cash';
  balance: number;
  monthlyContribution: number;
  interestRate: number;
}

export interface InvestmentItem {
  id: string;
  name: string;
  category:
    | 'Mutual Funds / SIP'
    | 'Stocks / Equity'
    | 'FD / RD'
    | 'PPF / EPF / NPS'
    | 'Gold / SGB'
    | 'Other';
  investedAmount: number;
  currentValue: number;
  monthlySip: number;
  expectedAnnualReturn: number;
}

export interface QuickCommerceOrderItem {
  id: string;
  platform: 'Swiggy Food' | 'Swiggy Instamart' | 'Zepto';
  title: string;
  category:
    | 'Meals / Restaurant'
    | 'Groceries & Essentials'
    | 'Snacks & Cravings'
    | 'Coffee / Beverages'
    | 'Late-Night Impulse';
  amount: number;
  feesAndTip: number;
  date: string;
  isLateNight: boolean;
}

export interface Ledger {
  meta?: {
    isSampleData?: boolean;
    updatedAt?: string;
  };
  profile: UserProfile;
  loans: LoanItem[];
  productEmis: ProductEmiItem[];
  creditCardBills: CreditCardBillItem[];
  rents: RentItem[];
  premiums: PremiumItem[];
  savingsAccounts: SavingsAccountItem[];
  investments: InvestmentItem[];
  quickCommerceOrders: QuickCommerceOrderItem[];
}

export type CollectionName =
  | 'loans'
  | 'productEmis'
  | 'creditCardBills'
  | 'rents'
  | 'premiums'
  | 'savingsAccounts'
  | 'investments'
  | 'quickCommerceOrders';

export type ActiveTab = 'overview' | 'liabilities' | 'investments' | 'quickcommerce' | 'advisor';
