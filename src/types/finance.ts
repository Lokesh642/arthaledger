import type { FinancialReport } from '../../shared/financeEngine';

export type { FinancialReport };

export type AnimeThemeId = 'naruto' | 'onepiece' | 'aot' | 'deathnote' | 'vinland' | 'daylight';

export interface CategoryBudgets {
  quickCommerce?: number;
  bikeAndFuel?: number;
  travelAndTrips?: number;
}

export interface UserProfile {
  userName?: string;
  animeTheme?: AnimeThemeId;
  monthlySalary?: number;
  otherMonthlyIncome?: number;
  salaryCreditDay?: number;
  monthlyIncome: number;
  liquidSavings: number;
  monthlySavingsGoal: number;
  targetEmergencyMonths: number;
  categoryBudgets?: CategoryBudgets;
  nextServiceIntervalKm?: number;
  securityPinHash?: string;
  notificationsEnabled?: boolean;
}

export interface SyncMetaFields {
  updatedAt?: string;
  deletedAt?: string;
}

export interface LoanItem extends SyncMetaFields {
  id: string;
  name: string;
  loanType: 'Home' | 'Car' | 'Personal' | 'Education' | 'Other';
  totalLoanAmount?: number;
  principalRemaining: number;
  useManualPrincipal?: boolean;
  interestRate: number;
  monthlyEmi: number;
  startDate?: string;
  tenureMonths?: number;
  maturityDate?: string;
  remainingMonths: number;
  dueDay: number;
}

export interface ProductEmiItem extends SyncMetaFields {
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

export interface CreditCardBillItem extends SyncMetaFields {
  id: string;
  cardName: string;
  savedCardId?: string;
  cardLast4?: string;
  statementAmount: number;
  friendCoveredAmount?: number;
  friendName?: string;
  minimumDue: number;
  creditLimit?: number;
  billingMonth: string;
  dueDate: string;
  isPaid: boolean;
  autoDeduplicateLinkedEmis: boolean;
  apr: number;
  sourceMessageId?: string;
}

export interface SavedCreditCardItem extends SyncMetaFields {
  id: string;
  cardName: string;
  bankName?: string;
  last4: string;
  creditLimit?: number;
  othersUsageAmount?: number;
  othersUsageName?: string;
  isActive?: boolean;
  notes?: string;
}

export interface RentItem extends SyncMetaFields {
  id: string;
  label: string;
  monthlyAmount: number;
  dueDay: number;
  securityDeposit: number;
}

export type PremiumCategory =
  | 'Health'
  | 'Term Life'
  | 'Motor'
  | 'Motor / Vehicle'
  | 'Personal Accident'
  | 'Critical Illness'
  | 'Loan / Credit Protection'
  | 'Cyber / Fraud'
  | 'Endowment/ULIP'
  | 'Home / Property'
  | 'Other';

export type PremiumFrequency =
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'annual'
  | 'multi_year'
  | 'single_one_time';

export interface PremiumItem extends SyncMetaFields {
  id: string;
  policyName: string;
  insurerName?: string;
  category: PremiumCategory;
  sumInsured?: number;
  billedAmount?: number;
  amount: number;
  frequency: PremiumFrequency;
  startDate?: string;
  expiryDate?: string;
  nextDueDate?: string | null;
  isAutoRenew?: boolean;
  policyNumber?: string;
  nomineeName?: string;
  linkedLiabilityOrAsset?: string;
  isAssignedToLender?: boolean;
  taxDeductibleAmount?: number;
  waitingPeriodNotes?: string;
  payoutDate?: string;
  expectedPayoutAmount?: number;
}

export interface SavingsAccountItem extends SyncMetaFields {
  id: string;
  accountName: string;
  bucketType:
    | 'Emergency Fund'
    | 'Bank Savings'
    | 'Goal Savings'
    | 'PF Account'
    | 'High-Yield App'
    | 'Cash';
  balance: number;
  monthlyContribution: number;
  interestRate: number;
  interestCreditFreq?: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';
  instantWithdrawPct?: number;
  pfMaxWithdrawPct?: number;
  pfWithdrawFrequency?: 'once_yearly' | 'once_2_years' | 'retirement_only';
  pfLastWithdrawalDate?: string;
}

export interface InvestmentItem extends SyncMetaFields {
  id: string;
  name: string;
  category:
    | 'Mutual Funds / SIP'
    | 'Stocks / Equity'
    | 'FD / RD'
    | 'PPF / EPF / NPS'
    | 'Gold / SGB'
    | 'Silver & Other Metals'
    | 'Other';
  investedAmount: number;
  currentValue: number;
  monthlySip: number;
  expectedAnnualReturn: number;
  metalType?: 'gold' | 'silver' | 'platinum' | 'other';
  metalPurity?: '24K' | '22K' | '18K' | '14K' | '999' | '925' | '950' | 'custom';
  metalGrams?: number;
  buyPricePerGram?: number;
  useLiveMetalPrice?: boolean;
  liveRatePerGram?: number;
}

export interface QuickCommerceOrderItem extends SyncMetaFields {
  id: string;
  platform: 'Swiggy Food' | 'Swiggy Instamart' | 'Zepto' | 'Zomato';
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
  sourceChannel?: 'gmail' | 'sms';
  sourceMessageId?: string;
  orderRef?: string;
  transactionId?: string;
}

export interface OtherExpenseItem extends SyncMetaFields {
  id: string;
  title: string;
  category:
    | 'Bike Maintenance'
    | 'Fuel'
    | 'Travel & Commute'
    | 'Trips & Holidays'
    | 'Online Shopping'
    | 'Rides (Rapido / Ola)'
    | 'Utilities & Bills'
    | 'Shopping & Other';
  amount: number;
  date: string;
  notes?: string;
  odometerKm?: number;
  isRecurring?: boolean;
  sourceChannel?: 'gmail' | 'sms';
  sourceMessageId?: string;
  orderRef?: string;
  transactionId?: string;
  merchant?: string;
}

export interface FriendLedgerItem extends SyncMetaFields {
  id: string;
  friendName: string;
  direction: 'give' | 'owe';
  amount: number;
  reason: string;
  date: string;
  dueDate?: string;
  status: 'pending' | 'settled';
  settledDate?: string;
}

export interface GoalSubTask {
  id: string;
  title: string;
  criteria?: 'currency' | 'poun' | 'grams' | 'count' | 'custom';
  targetValue?: number;
  targetUnit?: 'poun' | 'grams' | '₹' | 'units';
  savedValue?: number;
  savedUnit?: 'poun' | 'grams' | '₹' | 'units';
  linkWealthGold?: boolean;
  targetAmount?: number;
  savedAmount?: number;
  targetQtyLabel?: string;
  savedQtyLabel?: string;
  completed: boolean;
}

export interface FinancialGoalItem extends SyncMetaFields {
  id: string;
  title: string;
  category:
    | 'Wedding & Gold'
    | 'Health & Dental'
    | 'Gadget / Repair'
    | 'Business / Venture'
    | 'Bike / Travel'
    | 'Custom';
  targetAmount: number;
  savedAmount: number;
  targetDate?: string;
  notes?: string;
  status: 'active' | 'completed';
  subTasks: GoalSubTask[];
}

export interface ChitMonthlyDueItem {
  monthIndex: number;
  month: string; // YYYY-MM
  dueAmount: number;
  isPaid?: boolean;
  note?: string;
}

export interface ChitFundItem extends SyncMetaFields {
  id: string;
  name: string;
  chitAmount: number;
  startDate: string; // YYYY-MM-DD
  tenureMonths: number;
  endDate?: string; // YYYY-MM-DD (auto-calculated)
  alreadyReceived: boolean;
  receivedAmount?: number;
  receivedDate?: string;
  includeInAvailableCash?: boolean;
  monthlyDues: ChitMonthlyDueItem[];
  notes?: string;
}

export interface Ledger {
  meta?: {
    isSampleData?: boolean;
    updatedAt?: string;
    gmailLastSyncedAt?: string;
    gmailScannedCount?: number;
    ccGmailLastSyncedAt?: string;
    ccGmailScannedCount?: number;
    smsLastSyncedAt?: string;
    smsScannedCount?: number;
  };
  profile: UserProfile;
  loans: LoanItem[];
  productEmis: ProductEmiItem[];
  creditCardBills: CreditCardBillItem[];
  savedCreditCards?: SavedCreditCardItem[];
  rents: RentItem[];
  premiums: PremiumItem[];
  savingsAccounts: SavingsAccountItem[];
  investments: InvestmentItem[];
  chitFunds?: ChitFundItem[];
  goals?: FinancialGoalItem[];
  quickCommerceOrders: QuickCommerceOrderItem[];
  otherExpenses?: OtherExpenseItem[];
  friendTransactions?: FriendLedgerItem[];
}

export type CollectionName =
  | 'loans'
  | 'productEmis'
  | 'creditCardBills'
  | 'savedCreditCards'
  | 'rents'
  | 'premiums'
  | 'savingsAccounts'
  | 'investments'
  | 'chitFunds'
  | 'goals'
  | 'quickCommerceOrders'
  | 'otherExpenses'
  | 'friendTransactions';

export type ActiveTab =
  | 'overview'
  | 'liabilities'
  | 'expenses'
  | 'friends'
  | 'investments'
  | 'advisor';
