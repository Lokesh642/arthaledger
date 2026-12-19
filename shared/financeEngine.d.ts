export interface DeduplicationBillBreakdown {
  billId: string;
  cardName: string;
  statementAmount: number;
  friendCoveredAmount: number;
  yourBillAmount: number;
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

export interface CreditUtilizationSummary {
  totalLimit: number;
  totalStatement: number;
  overallUtilizationPct: number | null;
  highUtilizationCards: Array<{
    id: string;
    cardName: string;
    statementAmount: number;
    creditLimit: number;
    utilizationPct: number;
  }>;
}

export interface UpcomingDueItem {
  id: string;
  kind: 'Credit Card' | 'Loan' | 'Gadget EMI' | 'Rent' | 'Insurance' | 'Friend' | 'Chit';
  title: string;
  amount: number;
  dueDate: string;
  daysLeft: number;
  targetTab: 'liabilities' | 'friends' | 'investments';
}

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  income: number;
  liabilities: number;
  foodDelivery: number;
  otherExpenses: number;
  chitsMonth: number;
  ccBillsMonth: number;
  variableExpenses: number;
  totalMonthlyOutflow: number;
  sips: number;
  surplus: number;
}

export interface BudgetStatusRow {
  key: 'quickCommerce' | 'bikeAndFuel' | 'travelAndTrips';
  label: string;
  spent: number;
  budget: number;
  pct: number;
  status: 'ok' | 'warning' | 'over' | 'unset';
}

export interface LoanPrepaymentPlanOptions {
  mode: 'annual_pct' | 'preclose_only' | 'monthly_and_preclose';
  extraMonthly?: number;
  annualPartPct?: number;
  annualPartCount?: number;
  preclosePenaltyPct?: number;
  targetPrecloseMonth?: number;
}

export interface LoanPrepaymentPlanResult {
  mode: 'annual_pct' | 'preclose_only' | 'monthly_and_preclose';
  principal: number;
  annualRate: number;
  monthlyEmi: number;
  baseMonths: number;
  baseInterest: number;
  precloseNowTotal: number;
  precloseNowInterestSaved: number;
  planMonths: number;
  planInterest: number;
  monthsSaved: number;
  interestSaved: number;
  totalPartPayments: number;
  partPaymentSchedule: Array<{
    yearIndex: number;
    monthNumber: number;
    outstandingBefore: number;
    partPaymentAmount: number;
    outstandingAfter: number;
  }>;
  remainingAtTargetPreclose: number;
  precloseAtTargetTotal: number;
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
  zomatoTotal: number;
  zomatoCount: number;
  feesTotal: number;
  impulseTotal: number;
  impulseCount: number;
  groceriesTotal: number;
  discretionaryDeliverySpend: number;
  projectedAnnualSpend: number;
  byCategory: Record<string, number>;
}

export interface OtherExpensesSummary {
  totalSpend: number;
  count: number;
  bikeAndFuelTotal: number;
  travelAndTripsTotal: number;
  onlineShoppingTotal: number;
  ridesTotal: number;
  latestServiceOdometerKm: number | null;
  latestServiceDate: string | null;
  byCategory: Record<string, number>;
}

export interface FriendBalanceRow {
  friendName: string;
  toGetBack: number;
  toGiveBack: number;
  netBalance: number;
  pendingCount: number;
}

export interface FriendLedgerSummary {
  totalToGetBack: number;
  totalToGiveBack: number;
  netToGetBack: number;
  netToGiveBack: number;
  netFriendBalance: number;
  pendingCount: number;
  settledCount: number;
  byFriend: FriendBalanceRow[];
}

export interface SuggestionItem {
  id: string;
  priority: 'high' | 'medium' | 'info';
  category: string;
  title: string;
  detail: string;
  impactMonthly: number;
  actionLabel: string;
  targetTab: 'overview' | 'liabilities' | 'expenses' | 'friends' | 'investments' | 'advisor';
}

export interface SavingsAccountBreakdown {
  id: string;
  accountName: string;
  bucketType: string;
  balance: number;
  liquidAvailable: number;
  lockedAmount: number;
  ruleLabel: string;
  nextEligibleDate?: string;
  interestRate: number;
  interestCreditFreq: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';
  periodicInterest: number;
  annualInterest: number;
}

export interface DeployableAssetEntry {
  id: string;
  label: string;
  category: string;
  group: 'Cash & PF' | 'Investments' | 'Chits';
  amount: number;
}

export interface ExcludedAssetEntry {
  id: string;
  label: string;
  reason: string;
  amount: number;
}

export interface EndowmentPolicySummary {
  id: string;
  policyName: string;
  startDate?: string;
  payoutDate?: string;
  contributionsPaid: number;
  accruedValue: number;
  expectedPayoutAmount: number;
  yearsRemaining: number;
}

export interface ActiveDebtItem {
  id: string;
  name: string;
  kind: 'Loan' | 'Gadget EMI';
  principal: number;
  interestRate: number;
  monthlyEmi: number;
  remainingMonths: number;
}

export interface DebtPayoffOrderItem {
  id: string;
  name: string;
  kind: 'Loan' | 'Gadget EMI';
  interestRate: number;
  initialPrincipal: number;
  monthlyEmi: number;
  closeMonth: number;
  closeDate: string | null;
}

export interface DebtReliefMilestone {
  stage: number;
  monthNumber: number;
  date: string;
  closedNames: string[];
  closedKinds: Array<'Loan' | 'Gadget EMI'>;
  freedThisStage: number;
  cumulativeFreed: number;
  remainingEmisMonthly: number;
}

export interface DebtStrategyResult {
  months: number;
  debtFreeDate: string | null;
  totalInterest: number;
  payoffOrder: DebtPayoffOrderItem[];
  milestones: DebtReliefMilestone[];
  monthsSaved?: number;
  interestSaved?: number;
}

export interface DebtPayoffComparison {
  activeCount: number;
  totalPrincipal: number;
  totalMonthlyEmis: number;
  weightedAvgInterestRate: number;
  monthlyInterestBurn: number;
  monthlyPrincipalReduction: number;
  regular: DebtStrategyResult;
  avalanche: DebtStrategyResult & { monthsSaved: number; interestSaved: number };
  snowball: DebtStrategyResult & { monthsSaved: number; interestSaved: number };
}

export interface GoalCollisionRow {
  goalId: string;
  goalTitle: string;
  targetDate: string | null;
  gap: number;
  monthsLeft: number | null;
  requiredMonthly: number;
  shortfallMonthly: number;
  status: 'crunch' | 'tight' | 'on_track';
  note: string;
}

export interface StabilityNextAction {
  id: string;
  pillarKey: string;
  pointsGain: number;
  impactRupees: number;
  title: string;
  detail: string;
  actionLabel: string;
  targetTab: 'overview' | 'liabilities' | 'expenses' | 'friends' | 'investments' | 'advisor';
}

export interface GoalsSummary {
  activeCount: number;
  completedCount: number;
  totalTarget: number;
  totalSaved: number;
  overallPct: number;
  subTasksTotal: number;
  subTasksDone: number;
  monthlyGoalRequiredTotal?: number;
  collisions?: GoalCollisionRow[];
}

export interface ParsedCreditCardBillCandidate {
  sourceMessageId: string;
  cardHint: string;
  cardLast4?: string;
  matchedSavedCardId?: string;
  statementAmount: number;
  minimumDue: number;
  amountInPdf?: boolean;
  isPaid?: boolean;
  paymentSource?: string;
  existingBillIdToUpdate?: string;
  billingMonth: string;
  dueDate: string;
  subject: string;
}

export interface NormalizedPremiumPolicy {
  id: string;
  policyName: string;
  insurerName: string;
  category: string;
  sumInsured: number;
  billedAmount: number;
  frequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual' | 'multi_year' | 'single_one_time';
  startDate?: string;
  expiryDate?: string;
  nextDueDate: string | null;
  isAutoRenew: boolean;
  durationDays: number;
  amortizedAnnualCost: number;
  monthlyCashOutflow: number;
  policyStatus: 'Active' | 'Expiring Soon' | 'Expired' | 'Upcoming';
  policyNumber?: string;
  nomineeName?: string;
  linkedLiabilityOrAsset?: string;
  isAssignedToLender: boolean;
  taxDeductibleAmount?: number;
  waitingPeriodNotes?: string;
}

export interface ParsedInsurancePolicyResult {
  policyName: string;
  insurerName: string;
  category:
    | 'Health'
    | 'Term Life'
    | 'Motor / Vehicle'
    | 'Personal Accident'
    | 'Critical Illness'
    | 'Loan / Credit Protection'
    | 'Cyber / Fraud'
    | 'Endowment/ULIP'
    | 'Home / Property'
    | 'Other';
  sumInsured: number;
  billedAmount: number;
  basePremium?: number;
  frequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual' | 'multi_year' | 'single_one_time';
  startDate: string;
  expiryDate: string;
  nextDueDate: string | null;
  isAutoRenew: boolean;
  policyNumber: string;
  nomineeName: string;
  linkedLiabilityOrAsset: string;
  isAssignedToLender: boolean;
  taxDeductibleAmount: number;
  waitingPeriodNotes: string;
  lowConfidenceFields: string[];
  rawTextMatched: boolean;
}

export interface InsuranceSummary {
  activeCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  totalSumInsured: number;
  healthSumInsured: number;
  debtShieldedAmount: number;
  tax80dEligibleTotal: number;
  amortizedAnnualTotal: number;
  recurringMonthlyTotal: number;
  expiredNames: string[];
  expiringSoonNames: string[];
}

export interface ChitFundSummaryItem {
  id: string;
  name: string;
  chitAmount: number;
  startDate: string;
  endDate: string;
  tenureMonths: number;
  baseMonthlyShare: number;
  elapsedMonths: number;
  remainingMonths: number;
  enteredMonthsCount: number;
  totalPaidDues: number;
  avgMonthlyDue: number;
  dividendSavedSoFar: number;
  alreadyReceived: boolean;
  receivedAmount: number;
  currentMonthlyDue: number;
  includeInAvailableCash: boolean;
  availableCashContribution: number;
  profitAmount: number;
  profitPct: number;
  status: 'Upcoming' | 'Active' | 'Completed';
}

export interface ChitFundsSummary {
  activeCount: number;
  completedCount: number;
  totalChitFaceValue: number;
  totalPaidDues: number;
  totalReceivedAmount: number;
  chitsMonthly: number;
  chitAvailableCash: number;
  totalProfitAmount: number;
  overallProfitPct: number;
  items: ChitFundSummaryItem[];
}

export interface FinancialReport {
  activeMonth: string;
  profile: {
    userName: string;
    monthlySalary: number;
    otherMonthlyIncome: number;
    monthlyIncome: number;
    salaryCreditDay: number;
    totalLiquidSavings: number;
    totalLockedSavings: number;
    totalSavingsBalance: number;
    monthlySavingsGoal: number;
    targetEmergencyMonths: number;
  };
  liabilities: {
    loansMonthly: number;
    totalLoanPrincipal: number;
    productEmisMonthly: number;
    activeProductEmisCount: number;
    ccBillsTotal: number;
    ccBillsYourTotal: number;
    ccFriendCoveredTotal: number;
    ccBillsUnpaid: number;
    rentMonthly: number;
    premiumsMonthly: number;
    insuranceMonthlyOnly: number;
    insurancePeriodicMonthlyEq: number;
    chitsMonthly: number;
    unpaidCcNet: number;
    recurringMonthlyLiabilities: number;
    recurringDtiRatio: number;
    amortizedInsuranceAnnualTotal: number;
    normalizedPolicies: NormalizedPremiumPolicy[];
    insuranceSummary: InsuranceSummary;
    grossMonthlyLiabilities: number;
    deduplicatedOverlapTotal: number;
    netMonthlyLiabilities: number;
    debtFreeMonths: number;
    debtFreeDate: string | null;
    activeDebtItems: ActiveDebtItem[];
    debtPayoffComparison: DebtPayoffComparison;
    deduplication: DeduplicationResult;
    creditUtilization: CreditUtilizationSummary;
  };
  savingsAndInvestments: {
    totalLiquidSavings: number;
    totalLockedSavings: number;
    pfLockedTotal: number;
    holdLockedTotal: number;
    earliestUnlockDate: string | null;
    totalSavingsBalance: number;
    accountBreakdowns: SavingsAccountBreakdown[];
    monthlySavingsContribution: number;
    totalInvested: number;
    totalPortfolioValue: number;
    pfTotalBalance: number;
    assetAllocationTotal: number;
    deployableAssetWorth: number;
    deployableBreakdown: DeployableAssetEntry[];
    deployableExcluded: ExcludedAssetEntry[];
    totalSecurityDeposits: number;
    endowmentAccruedValue: number;
    endowmentProjectedPayout: number;
    endowmentPolicies: EndowmentPolicySummary[];
    chitSummary: ChitFundsSummary;
    goldTotalGrams: number;
    goldTotalPoun: number;
    silverTotalGrams: number;
    platinumTotalGrams: number;
    portfolioGain: number;
    portfolioGainPct: number;
    totalMonthlySip: number;
    assetAllocation: Record<string, number>;
  };
  goals: GoalsSummary;
  quickCommerce: QuickCommerceSummary;
  otherExpenses: OtherExpensesSummary;
  friends: FriendLedgerSummary;
  budgets: BudgetStatusRow[];
  upcomingDues: UpcomingDueItem[];
  monthlyTrends: MonthlyTrendPoint[];
  cashflow: {
    monthlySalary: number;
    otherMonthlyIncome: number;
    monthlyIncome: number;
    netMonthlyLiabilities: number;
    totalMonthlySip: number;
    quickCommerceSpend: number;
    otherExpensesSpend: number;
    totalLivingAndFoodSpend: number;
    essentialLivingBaseline: number;
    essentialMonthlyBurn: number;
    upcoming30dDuesTotal: number;
    liquidAfterUpcomingDues: number;
    totalCommittedOutflow: number;
    unallocatedMonthlySurplus: number;
    effectiveMonthlySavings: number;
    dtiRatio: number;
    salaryDaysForDebt: number;
    livingExpensesPctOfIncome: number;
    investmentRate: number;
    savingsAndInvestmentRate: number;
    quickCommerceIncomePct: number;
    debtOnlyRunwayMonths: number;
    emergencyRunwayMonths: number;
    totalAssets: number;
    totalDebtBalance: number;
    netWorth: number;
  };
  stability: {
    score: number;
    band: string;
    weightedAvgInterestRate: number;
    monthlyInterestBurn: number;
    nextActions: StabilityNextAction[];
    pillars: Array<{
      key: string;
      label: string;
      score: number;
      max: number;
      metric: string;
      hint: string;
    }>;
  };
  suggestions: SuggestionItem[];
}

export function normalizeName(s: string): string;
export function computeRemainingMonths(
  startDate?: string,
  tenureMonths?: number,
  fallbackRemaining?: number,
  refDate?: Date,
  dueDay?: number,
  maturityDate?: string
): number;
export function computeAccountLiquidBreakdown(acc: any, refDate?: Date): SavingsAccountBreakdown;
export function computeEndowmentWealthSummary(
  premiums: any[],
  refDate?: Date
): {
  endowmentAccruedValue: number;
  endowmentProjectedPayout: number;
  policies: EndowmentPolicySummary[];
};
export const GRAMS_PER_POUN: number;
export const TROY_OZ_TO_GRAMS: number;
export const METAL_PURITY_FACTORS: Record<string, number>;
export function computeMetalPurityFactor(purity?: string): number;
export function computeSubTaskProgress(
  subTask: any,
  wealthGoldGrams?: number
): {
  pct: number;
  savedDisplay: string;
  targetDisplay: string;
  remainingDisplay: string;
};
export function computeGoalsSummary(
  goals: any[],
  wealthGoldGrams?: number,
  wealthGoldValue?: number
): GoalsSummary;
export function computeChitEndDate(startDate?: string, tenureMonths?: number): string;
export function computeChitFundItemSummary(chit: any, refDate?: Date): ChitFundSummaryItem;
export function computeChitsSummary(chitFunds?: any[], refDate?: Date): ChitFundsSummary;
export function parseGmailCreditCardBill(
  email: {
    id: string;
    from?: string;
    subject?: string;
    bodyText?: string;
    dateIso?: string;
  },
  savedCards?: any[]
): ParsedCreditCardBillCandidate | null;
export function deduplicateCreditCardCandidates(
  candidates: ParsedCreditCardBillCandidate[],
  existingBills?: any[]
): ParsedCreditCardBillCandidate[];
export function findDuplicateCreditCardBillIds(creditCardBills?: any[]): string[];
export function computeLoanPrincipalRemaining(loan: any, refDate?: Date): number;
export function toMonthlyPremium(
  amount: number,
  frequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual' | 'multi_year' | 'single_one_time',
  startDate?: string,
  expiryDate?: string
): number;
export function normalizePremiumPolicy(policy: any, refDate?: Date): NormalizedPremiumPolicy;
export function isPolicyDueCurrentOrNextMonth(policy: any, refDate?: Date): boolean;
export function parseInsurancePolicyText(
  rawText: string,
  existingLoans?: any[]
): ParsedInsurancePolicyResult;
export function formatINR(amount: number): string;
export function formatMonthLabel(ym?: string): string;
export function formatOrdinalDay(day?: number): string;
export function computeDeduplication(productEmis: any[], creditCardBills: any[]): DeduplicationResult;
export function computeCreditUtilization(creditCardBills: any[]): CreditUtilizationSummary;
export function computeLoanPrepayment(
  loan: any,
  extraMonthly: number
): {
  principal: number;
  annualRate: number;
  monthlyEmi: number;
  extraMonthly: number;
  baseMonths: number;
  newMonths: number;
  monthsSaved: number;
  baseInterest: number;
  newInterest: number;
  interestSaved: number;
};
export function computeLoanPrepaymentPlan(
  loan: any,
  options: LoanPrepaymentPlanOptions,
  refDate?: Date
): LoanPrepaymentPlanResult;
export function buildActiveDebtItems(
  loans?: any[],
  productEmis?: any[],
  refDate?: Date,
  unpaidCcBills?: any[]
): ActiveDebtItem[];
export function computeDebtPayoffComparison(
  debtItems: ActiveDebtItem[],
  extraMonthly?: number,
  refDate?: Date
): DebtPayoffComparison;
export function computeUpcomingDueDates(ledger: any, refDate?: Date, windowDays?: number): UpcomingDueItem[];
export function computeMonthlyTrends(ledger: any, refDate?: Date, monthsCount?: number): MonthlyTrendPoint[];
export function computeQuickCommerceSummary(orders: any[], targetMonth?: string): QuickCommerceSummary;
export function computeOtherExpensesSummary(expenses: any[], targetMonth?: string): OtherExpensesSummary;
export function computeFriendLedgerSummary(transactions: any[]): FriendLedgerSummary;
export function computeFinancialReport(
  ledger: any,
  options?: {
    month?: string;
    metalRates?: {
      gold24kPerGram?: number;
      silver999PerGram?: number;
      platinum999PerGram?: number;
    } | null;
  }
): FinancialReport;
export function mergeLedgers(localLedger: any, remoteLedger: any): any;
export function parseQuickCommerceText(rawText: string): Array<{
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
}>;
export function parseUniversalStatementText(rawText: string): Array<{
  target: 'quickCommerceOrders' | 'otherExpenses' | 'friendTransactions';
  summary: string;
  payload: Record<string, any>;
}>;
export interface ParsedImportCandidate {
  target: 'quickCommerceOrders' | 'otherExpenses';
  merchantKey: string;
  sourceChannel: 'gmail' | 'sms';
  sourceMessageId: string;
  orderRef?: string;
  transactionId?: string;
  isBankAlert: boolean;
  payload: Record<string, any>;
}

export function parseGmailReceiptMessage(email: {
  id: string;
  from?: string;
  subject?: string;
  bodyText?: string;
  dateIso?: string;
}): ParsedImportCandidate | null;

export function parseSmsTransactionMessage(sms: {
  id: string;
  address?: string;
  body?: string;
  dateMs?: number;
  dateIso?: string;
}): ParsedImportCandidate | null;

export function parseSmsBackupXmlOrText(rawContent: string): {
  candidates: ParsedImportCandidate[];
  scannedCount: number;
};

export function deduplicateImportedTransactions(
  candidates: ParsedImportCandidate[],
  existingLedger: any
): {
  uniqueQuickCommerce: Array<Record<string, any>>;
  uniqueOtherExpenses: Array<Record<string, any>>;
  skippedDuplicates: number;
};
