export interface DeduplicationBillBreakdown {
  billId: string;
  cardName: string;
  statementAmount: number;
  deduplicatedEmiAmount: number;
  nonEmiCardSpend: number;
  linkedEmis: Array<{
    id: string;
    productName: string;
    monthlyEmi: number;
  }>;
}

export interface DeduplicationPotentialOverlap {
  emiId: string;
  productName: string;
  monthlyEmi: number;
  billId: string;
  cardName: string;
  reason: string;
}

export interface DeduplicationResult {
  totalDeduplicated: number;
  claimedEmiIds: string[];
  billBreakdowns: DeduplicationBillBreakdown[];
  potentialOverlaps: DeduplicationPotentialOverlap[];
  warnings: Array<{
    billId: string;
    cardName: string;
    message: string;
  }>;
}

export interface QuickCommerceSummary {
  totalSpend: number;
  orderCount: number;
  averageOrderValue: number;
  swiggyTotal: number;
  swiggyFoodTotal: number;
  swiggyFoodCount: number;
  swiggyInstamartTotal: number;
  swiggyInstamartCount: number;
  zeptoTotal: number;
  zeptoCount: number;
  feesTotal: number;
  impulseTotal: number;
  impulseCount: number;
  groceriesTotal: number;
  discretionaryDeliverySpend: number;
  projectedAnnualSpend: number;
  byCategory: Record<string, number>;
}

export interface SuggestionItem {
  id: string;
  priority: 'high' | 'medium' | 'info';
  category: string;
  title: string;
  detail: string;
  impactMonthly: number;
  actionLabel: string;
  targetTab: 'overview' | 'liabilities' | 'investments' | 'quickcommerce' | 'advisor';
}

export interface FinancialReport {
  activeMonth: string;
  profile: {
    userName: string;
    monthlyIncome: number;
    totalLiquidSavings: number;
    monthlySavingsGoal: number;
    targetEmergencyMonths: number;
  };
  liabilities: {
    loansMonthly: number;
    totalLoanPrincipal: number;
    productEmisMonthly: number;
    activeProductEmisCount: number;
    ccBillsTotal: number;
    ccBillsUnpaid: number;
    rentMonthly: number;
    premiumsMonthly: number;
    grossMonthlyLiabilities: number;
    deduplicatedOverlapTotal: number;
    netMonthlyLiabilities: number;
    deduplication: DeduplicationResult;
  };
  savingsAndInvestments: {
    totalLiquidSavings: number;
    monthlySavingsContribution: number;
    totalInvested: number;
    totalPortfolioValue: number;
    portfolioGain: number;
    portfolioGainPct: number;
    totalMonthlySip: number;
    assetAllocation: Record<string, number>;
  };
  quickCommerce: QuickCommerceSummary;
  cashflow: {
    monthlyIncome: number;
    netMonthlyLiabilities: number;
    totalMonthlySip: number;
    quickCommerceSpend: number;
    totalCommittedOutflow: number;
    unallocatedMonthlySurplus: number;
    effectiveMonthlySavings: number;
    dtiRatio: number;
    investmentRate: number;
    savingsAndInvestmentRate: number;
    quickCommerceIncomePct: number;
    emergencyRunwayMonths: number;
    totalAssets: number;
    totalDebtBalance: number;
    netWorth: number;
  };
  stability: {
    score: number;
    band: string;
    pillars: Array<{
      key: string;
      label: string;
      score: number;
      max: number;
      metric: string;
    }>;
  };
  suggestions: SuggestionItem[];
}

export function normalizeName(s: string): string;
export function computeRemainingMonths(
  startDate?: string,
  tenureMonths?: number,
  fallbackRemaining?: number,
  refDate?: Date
): number;
export function toMonthlyPremium(
  amount: number,
  frequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual'
): number;
export function formatINR(amount: number): string;
export function computeDeduplication(productEmis: any[], creditCardBills: any[]): DeduplicationResult;
export function computeQuickCommerceSummary(orders: any[], targetMonth?: string): QuickCommerceSummary;
export function computeFinancialReport(ledger: any, options?: { month?: string }): FinancialReport;
export function parseQuickCommerceText(rawText: string): Array<{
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
}>;
