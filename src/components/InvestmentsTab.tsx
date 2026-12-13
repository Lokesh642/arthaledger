import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Flag,
  Pencil,
  PiggyBank,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  computeChitEndDate,
  computeChitFundItemSummary,
  computeSubTaskProgress,
  formatINR,
  formatMonthLabel,
  GRAMS_PER_POUN,
} from '../../shared/financeEngine';
import {
  fetchLiveMetalRates,
  getCachedMetalRates,
  getMetalRatePerGram,
  type LiveMetalRates,
} from '../services/metalPriceSync';
import type {
  AnimeThemeId,
  ChitFundItem,
  ChitMonthlyDueItem,
  CollectionName,
  FinancialGoalItem,
  FinancialReport,
  GoalSubTask,
  InvestmentItem,
  Ledger,
  SavingsAccountItem,
  UserProfile,
} from '../types/finance';
import { ANIME_THEMES, GoalJourneyTrack } from './AnimeSystem';
import { DonutBreakdown } from './Charts';

function addMonthsYm(startDateIso: string, zeroBasedOffset: number): string {
  const parts = String(startDateIso || '').slice(0, 7).split('-');
  const y = Number(parts[0]) || new Date().getFullYear();
  const m = Number(parts[1]) || new Date().getMonth() + 1;
  const total = y * 12 + (m - 1) + Math.max(0, zeroBasedOffset);
  const resY = Math.floor(total / 12);
  const resM = (total % 12) + 1;
  return `${resY}-${String(resM).padStart(2, '0')}`;
}

function buildChitMonthSlots(
  startDate: string,
  tenureMonths: number,
  existingDues: ChitMonthlyDueItem[] = []
): ChitMonthlyDueItem[] {
  const tenure = Math.max(1, Math.min(120, Math.round(Number(tenureMonths) || 20)));
  const byIdx = new Map<number, ChitMonthlyDueItem>();
  for (const row of existingDues) {
    const idx = Number(row?.monthIndex);
    if (idx >= 1) byIdx.set(idx, row);
  }
  const slots: ChitMonthlyDueItem[] = [];
  for (let i = 1; i <= tenure; i += 1) {
    const prev = byIdx.get(i);
    slots.push({
      monthIndex: i,
      month: addMonthsYm(startDate, i - 1),
      dueAmount: prev ? Number(prev.dueAmount) || 0 : 0,
      isPaid: prev ? Boolean(prev.isPaid) : false,
      note: prev?.note,
    });
  }
  return slots;
}

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
  onRefreshReport?: () => Promise<void>;
}

const ALLOC_COLORS: Record<string, string> = {
  'Mutual Funds / SIP': '#059669',
  'Stocks / Equity': '#6366f1',
  'FD / RD': '#0ea5e9',
  'PPF / EPF / NPS': '#14b8a6',
  'Gold / SGB': '#f59e0b',
  'Silver & Other Metals': '#94a3b8',
  'Endowment / Insurance': '#ec4899',
  Other: '#64748b',
};

export const InvestmentsTab: React.FC<Props> = ({
  ledger,
  report,
  onUpdateProfile,
  onAdd,
  onUpdate,
  onDelete,
  onRefreshReport,
}) => {
  const { savingsAndInvestments, cashflow, goals: goalsSummary } = report;
  const activeTheme: AnimeThemeId = ANIME_THEMES.some((t) => t.id === ledger.profile.animeTheme)
    ? (ledger.profile.animeTheme as AnimeThemeId)
    : 'naruto';

  const [modal, setModal] = useState<
    | null
    | { kind: 'savings'; editItem?: SavingsAccountItem }
    | { kind: 'investment'; editItem?: InvestmentItem }
    | { kind: 'goal'; editItem?: FinancialGoalItem }
    | { kind: 'chit'; editItem?: ChitFundItem }
  >(null);

  const [salaryDraft, setSalaryDraft] = useState(
    String(ledger.profile.monthlySalary ?? ledger.profile.monthlyIncome ?? 0)
  );
  const [otherIncDraft, setOtherIncDraft] = useState(
    String(ledger.profile.otherMonthlyIncome ?? 0)
  );
  const [goalDraft, setGoalDraft] = useState(String(ledger.profile.monthlySavingsGoal));
  const [runwayDraft, setRunwayDraft] = useState(String(ledger.profile.targetEmergencyMonths || 6));

  useEffect(() => {
    setSalaryDraft(String(ledger.profile.monthlySalary ?? ledger.profile.monthlyIncome ?? 0));
    setOtherIncDraft(String(ledger.profile.otherMonthlyIncome ?? 0));
    setGoalDraft(String(ledger.profile.monthlySavingsGoal));
    setRunwayDraft(String(ledger.profile.targetEmergencyMonths || 6));
  }, [ledger.profile]);

  const [savForm, setSavForm] = useState({
    accountName: '',
    bucketType: 'Emergency Fund' as SavingsAccountItem['bucketType'],
    balance: '',
    monthlyContribution: '',
    interestRate: '6.5',
    interestCreditFreq: 'monthly' as NonNullable<SavingsAccountItem['interestCreditFreq']>,
    instantWithdrawPct: '90',
    pfMaxWithdrawPct: '75',
    pfWithdrawFrequency: 'once_yearly' as NonNullable<SavingsAccountItem['pfWithdrawFrequency']>,
    pfLastWithdrawalDate: '',
  });

  const [invForm, setInvForm] = useState({
    name: '',
    category: 'Mutual Funds / SIP' as InvestmentItem['category'],
    investedAmount: '',
    currentValue: '',
    monthlySip: '',
    expectedAnnualReturn: '12',
    metalType: 'gold' as NonNullable<InvestmentItem['metalType']>,
    metalPurity: '24K' as NonNullable<InvestmentItem['metalPurity']>,
    metalGrams: '',
    buyPricePerGram: '',
    useLiveMetalPrice: true,
  });

  const [liveRates, setLiveRates] = useState<LiveMetalRates | null>(() => getCachedMetalRates());
  const [ratesBusy, setRatesBusy] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);

  useEffect(() => {
    fetchLiveMetalRates(false)
      .then((r) => {
        setLiveRates(r);
        onRefreshReport?.();
      })
      .catch(() => {
        // silent background fallback to cached rates
      });
  }, [onRefreshReport]);

  const [goalForm, setGoalForm] = useState({
    title: '',
    category: 'Wedding & Gold' as FinancialGoalItem['category'],
    targetAmount: '',
    savedAmount: '',
    targetDate: '',
    notes: '',
    subTasks: [] as GoalSubTask[],
  });

  const [chitForm, setChitForm] = useState({
    name: '',
    chitAmount: '',
    startDate: new Date().toISOString().slice(0, 10),
    tenureMonths: '20',
    alreadyReceived: false,
    receivedAmount: '',
    receivedDate: '',
    includeInAvailableCash: false,
    monthlyDues: buildChitMonthSlots(new Date().toISOString().slice(0, 10), 20, []),
    selectedMonthIdx: 1,
    notes: '',
  });

  const activeSavings = ledger.savingsAccounts.filter((x) => !x.deletedAt);
  const activeInvestments = ledger.investments.filter((x) => !x.deletedAt);
  const activeGoals = (ledger.goals || []).filter((x) => !x.deletedAt);
  const activeChits = (ledger.chitFunds || []).filter((x) => !x.deletedAt);
  const chitSummary = savingsAndInvestments.chitSummary;

  const openChitModal = (editItem?: ChitFundItem, initialMonthIdx?: number) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const start = editItem?.startDate || todayIso;
    const tenure = Math.max(1, Number(editItem?.tenureMonths) || 20);
    const slots = buildChitMonthSlots(start, tenure, editItem?.monthlyDues || []);
    const isFutureStart = start.slice(0, 10) > todayIso;

    let defaultMonthIdx = 1;
    if (initialMonthIdx && initialMonthIdx >= 1 && initialMonthIdx <= tenure) {
      defaultMonthIdx = initialMonthIdx;
    } else if (editItem) {
      const nextUnfilled = slots.find((s) => !(Number(s.dueAmount) > 0));
      defaultMonthIdx = nextUnfilled ? nextUnfilled.monthIndex : tenure;
    }

    setChitForm({
      name: editItem?.name || '',
      chitAmount: editItem ? String(editItem.chitAmount) : '',
      startDate: start,
      tenureMonths: String(tenure),
      alreadyReceived: Boolean(editItem?.alreadyReceived),
      receivedAmount:
        editItem?.alreadyReceived && editItem?.receivedAmount !== undefined
          ? String(editItem.receivedAmount)
          : '',
      receivedDate: editItem?.alreadyReceived ? editItem?.receivedDate || '' : '',
      includeInAvailableCash: editItem
        ? Boolean(editItem.includeInAvailableCash) && !Boolean(editItem.alreadyReceived)
        : isFutureStart,
      monthlyDues: slots,
      selectedMonthIdx: defaultMonthIdx,
      notes: editItem?.notes || '',
    });
    setModal({ kind: 'chit', editItem });
  };

  const syncChitSlots = (nextStart: string, nextTenureRaw: string, prevDues: ChitMonthlyDueItem[]) => {
    const parsedTenure = Math.max(1, Math.min(120, Math.round(Number(nextTenureRaw) || 20)));
    return buildChitMonthSlots(nextStart, parsedTenure, prevDues);
  };

  const updateActiveMonthDue = (
    monthIdx: number,
    patch: Partial<{ dueAmount: number; isPaid: boolean; note: string }>
  ) => {
    setChitForm((prev) => ({
      ...prev,
      monthlyDues: prev.monthlyDues.map((row) =>
        row.monthIndex === monthIdx ? { ...row, ...patch } : row
      ),
    }));
  };

  const openSavingsModal = (editItem?: SavingsAccountItem) => {
    setSavForm({
      accountName: editItem?.accountName || '',
      bucketType: editItem?.bucketType || 'Emergency Fund',
      balance: editItem ? String(editItem.balance) : '',
      monthlyContribution: editItem ? String(editItem.monthlyContribution) : '',
      interestRate: editItem ? String(editItem.interestRate) : '6.5',
      interestCreditFreq:
        editItem?.interestCreditFreq ||
        (editItem?.bucketType === 'High-Yield App' ? 'daily' : 'monthly'),
      instantWithdrawPct:
        editItem?.instantWithdrawPct !== undefined ? String(editItem.instantWithdrawPct) : '90',
      pfMaxWithdrawPct:
        editItem?.pfMaxWithdrawPct !== undefined ? String(editItem.pfMaxWithdrawPct) : '75',
      pfWithdrawFrequency: editItem?.pfWithdrawFrequency || 'once_yearly',
      pfLastWithdrawalDate: editItem?.pfLastWithdrawalDate || '',
    });
    setModal({ kind: 'savings', editItem });
  };

  const openInvestmentModal = (editItem?: InvestmentItem) => {
    const inferredType =
      editItem?.metalType ||
      (editItem?.category === 'Silver & Other Metals' ? 'silver' : 'gold');
    const inferredPurity =
      editItem?.metalPurity || (inferredType === 'silver' ? '999' : '24K');
    const grams = editItem?.metalGrams ? String(editItem.metalGrams) : '';
    const buyPerG =
      editItem?.buyPricePerGram !== undefined
        ? String(editItem.buyPricePerGram)
        : editItem?.metalGrams && editItem.metalGrams > 0 && editItem.investedAmount > 0
        ? (editItem.investedAmount / editItem.metalGrams).toFixed(2)
        : '';
    setInvForm({
      name: editItem?.name || '',
      category: editItem?.category || 'Mutual Funds / SIP',
      investedAmount: editItem ? String(editItem.investedAmount) : '',
      currentValue: editItem ? String(editItem.currentValue) : '',
      monthlySip: editItem ? String(editItem.monthlySip) : '',
      expectedAnnualReturn: editItem ? String(editItem.expectedAnnualReturn) : '12',
      metalType: inferredType,
      metalPurity: inferredPurity,
      metalGrams: grams,
      buyPricePerGram: buyPerG,
      useLiveMetalPrice: editItem ? editItem.useLiveMetalPrice !== false : true,
    });
    setModal({ kind: 'investment', editItem });
  };

  const openGoalModal = (editItem?: FinancialGoalItem) => {
    setGoalForm({
      title: editItem?.title || '',
      category: editItem?.category || 'Custom',
      targetAmount: editItem ? String(editItem.targetAmount) : '',
      savedAmount: editItem ? String(editItem.savedAmount) : '0',
      targetDate: editItem?.targetDate || '',
      notes: editItem?.notes || '',
      subTasks: editItem?.subTasks ? editItem.subTasks.map((t) => ({ ...t })) : [],
    });
    setModal({ kind: 'goal', editItem });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const sal = Number(salaryDraft) || 0;
    const oth = Number(otherIncDraft) || 0;
    await onUpdateProfile({
      monthlySalary: sal,
      otherMonthlyIncome: oth,
      monthlyIncome: sal + oth,
      monthlySavingsGoal: Number(goalDraft) || 0,
      targetEmergencyMonths: Number(runwayDraft) || 6,
    });
  };

  const handleSaveSavings = async (e: React.FormEvent) => {
    e.preventDefault();
    const isPf = savForm.bucketType === 'PF Account';
    const isHighYield = savForm.bucketType === 'High-Yield App';
    const payload: Omit<SavingsAccountItem, 'id'> = {
      accountName: savForm.accountName.trim(),
      bucketType: savForm.bucketType,
      balance: Number(savForm.balance) || 0,
      monthlyContribution: Number(savForm.monthlyContribution) || 0,
      interestRate: Number(savForm.interestRate) || 0,
      interestCreditFreq: savForm.interestCreditFreq,
      instantWithdrawPct: isHighYield ? Number(savForm.instantWithdrawPct) || 90 : undefined,
      pfMaxWithdrawPct: isPf ? Number(savForm.pfMaxWithdrawPct) || 75 : undefined,
      pfWithdrawFrequency: isPf ? savForm.pfWithdrawFrequency : undefined,
      pfLastWithdrawalDate: isPf && savForm.pfLastWithdrawalDate ? savForm.pfLastWithdrawalDate : undefined,
    };
    if (modal?.kind === 'savings' && modal.editItem) {
      await onUpdate('savingsAccounts', modal.editItem.id, payload);
    } else {
      await onAdd('savingsAccounts', payload);
    }
    setModal(null);
  };

  const isMetalCategory = (cat: InvestmentItem['category']) =>
    cat === 'Gold / SGB' || cat === 'Silver & Other Metals';

  const handleRefreshMetalPrices = async () => {
    try {
      setRatesBusy(true);
      setRatesError(null);
      const fresh = await fetchLiveMetalRates(true);
      setLiveRates(fresh);
      for (const inv of activeInvestments) {
        if (
          inv.useLiveMetalPrice !== false &&
          inv.metalGrams &&
          inv.metalGrams > 0 &&
          (inv.metalType || isMetalCategory(inv.category))
        ) {
          const mType = inv.metalType || (inv.category === 'Silver & Other Metals' ? 'silver' : 'gold');
          const mPurity = inv.metalPurity || (mType === 'silver' ? '999' : '24K');
          const rate = getMetalRatePerGram(fresh, mType, mPurity);
          if (rate > 0) {
            await onUpdate<InvestmentItem>('investments', inv.id, {
              liveRatePerGram: rate,
              currentValue: Number((inv.metalGrams * rate).toFixed(2)),
            });
          }
        }
      }
    } catch (err) {
      setRatesError(err instanceof Error ? err.message : 'Failed to fetch live metal prices');
    } finally {
      setRatesBusy(false);
    }
  };

  const handleSaveInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    const isMetal = isMetalCategory(invForm.category);
    const grams = isMetal ? Math.max(0, Number(invForm.metalGrams) || 0) : 0;
    const livePerG = isMetal
      ? getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity)
      : 0;
    const buyPerG = isMetal
      ? Number(invForm.buyPricePerGram) ||
        (grams > 0 ? Number(((Number(invForm.investedAmount) || 0) / grams).toFixed(2)) : 0)
      : undefined;
    const investedAmt =
      isMetal && grams > 0 && buyPerG && !invForm.investedAmount
        ? Number((grams * buyPerG).toFixed(2))
        : Number(invForm.investedAmount) || 0;
    const computedCurrent =
      isMetal && invForm.useLiveMetalPrice && grams > 0 && livePerG > 0
        ? Number((grams * livePerG).toFixed(2))
        : Number(invForm.currentValue) || 0;

    const payload: Omit<InvestmentItem, 'id'> = {
      name: invForm.name.trim(),
      category: invForm.category,
      investedAmount: investedAmt,
      currentValue: computedCurrent,
      monthlySip: Number(invForm.monthlySip) || 0,
      expectedAnnualReturn: Number(invForm.expectedAnnualReturn) || 0,
      metalType: isMetal ? invForm.metalType : undefined,
      metalPurity: isMetal ? invForm.metalPurity : undefined,
      metalGrams: isMetal && grams > 0 ? Number(grams.toFixed(4)) : undefined,
      buyPricePerGram: isMetal ? buyPerG : undefined,
      useLiveMetalPrice: isMetal ? invForm.useLiveMetalPrice : undefined,
      liveRatePerGram: isMetal && livePerG > 0 ? livePerG : undefined,
    };
    if (modal?.kind === 'investment' && modal.editItem) {
      await onUpdate('investments', modal.editItem.id, payload);
    } else {
      await onAdd('investments', payload);
    }
    setModal(null);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmt = Number(goalForm.targetAmount) || 0;
    const savedAmt = Number(goalForm.savedAmount) || 0;
    const cleanTasks = goalForm.subTasks.filter((t) => t.title.trim());
    const done = targetAmt > 0 && savedAmt >= targetAmt && cleanTasks.every((t) => t.completed);
    const payload: Omit<FinancialGoalItem, 'id'> = {
      title: goalForm.title.trim(),
      category: goalForm.category,
      targetAmount: targetAmt,
      savedAmount: savedAmt,
      targetDate: goalForm.targetDate.trim() || undefined,
      notes: goalForm.notes.trim() || undefined,
      status: done ? 'completed' : 'active',
      subTasks: cleanTasks.map((t) => ({
        ...t,
        title: t.title.trim(),
      })),
    };
    if (modal?.kind === 'goal' && modal.editItem) {
      await onUpdate('goals', modal.editItem.id, payload);
    } else {
      await onAdd('goals', payload);
    }
    setModal(null);
  };

  const handleSaveChit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tenure = Math.max(1, Math.min(120, Math.round(Number(chitForm.tenureMonths) || 20)));
    const endDate = computeChitEndDate(chitForm.startDate, tenure);
    const receivedAmt = chitForm.alreadyReceived
      ? Math.max(0, Number(chitForm.receivedAmount) || 0)
      : undefined;
    const cleanedDues = chitForm.monthlyDues
      .filter((d) => Number(d.dueAmount) > 0 || d.isPaid || (d.note && d.note.trim()))
      .map((d) => ({
        monthIndex: d.monthIndex,
        month: d.month,
        dueAmount: Math.max(0, Number(d.dueAmount) || 0),
        isPaid: Boolean(d.isPaid),
        note: d.note?.trim() || undefined,
      }));

    const payload: Omit<ChitFundItem, 'id'> = {
      name: chitForm.name.trim() || 'Auction Chit',
      chitAmount: Math.max(0, Number(chitForm.chitAmount) || 0),
      startDate: chitForm.startDate,
      tenureMonths: tenure,
      endDate,
      alreadyReceived: Boolean(chitForm.alreadyReceived),
      receivedAmount: receivedAmt,
      receivedDate: chitForm.alreadyReceived && chitForm.receivedDate ? chitForm.receivedDate : undefined,
      includeInAvailableCash: Boolean(chitForm.includeInAvailableCash) && !chitForm.alreadyReceived,
      monthlyDues: cleanedDues,
      notes: chitForm.notes.trim() || undefined,
    };

    if (modal?.kind === 'chit' && modal.editItem) {
      await onUpdate('chitFunds', modal.editItem.id, payload);
    } else {
      await onAdd('chitFunds', payload);
    }
    setModal(null);
  };

  const toggleSubTask = async (goal: FinancialGoalItem, subTaskId: string) => {
    const updatedTasks = (goal.subTasks || []).map((t) =>
      t.id === subTaskId ? { ...t, completed: !t.completed } : t
    );
    const allDone =
      goal.savedAmount >= goal.targetAmount && updatedTasks.every((t) => t.completed);
    await onUpdate<FinancialGoalItem>('goals', goal.id, {
      subTasks: updatedTasks,
      status: allDone ? 'completed' : 'active',
    });
  };

  const allocSlices = Object.entries(savingsAndInvestments.assetAllocation).map(
    ([label, value]) => ({
      label,
      value,
      color: ALLOC_COLORS[label] || '#64748b',
    })
  );

  const targetRunway = ledger.profile.targetEmergencyMonths || 6;
  const runwayPct = Math.min(100, (cashflow.emergencyRunwayMonths / targetRunway) * 100);

  return (
    <div className="tab-stack">
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Salary &amp; Emergency Buffer Targets</h2>
              <p className="muted-sm">Used to calculate DTI, savings rate &amp; stability score</p>
            </div>
          </div>
          <form onSubmit={handleSaveProfile} className="inline-profile-form">
            <div className="form-row-2">
              <label>
                Monthly Take-Home Salary (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={salaryDraft}
                  onChange={(e) => setSalaryDraft(e.target.value)}
                />
              </label>
              <label>
                Other Monthly Income (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={otherIncDraft}
                  onChange={(e) => setOtherIncDraft(e.target.value)}
                />
              </label>
            </div>
            <div className="form-row-2" style={{ marginTop: 10 }}>
              <label>
                Monthly Savings Goal (₹)
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  min="0"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                />
              </label>
              <label>
                Target Runway (Months)
                <input
                  type="number"
                  min="1"
                  max="24"
                  value={runwayDraft}
                  onChange={(e) => setRunwayDraft(e.target.value)}
                />
              </label>
            </div>
            <div className="runway-box">
              <div className="pillar-labels">
                <span>Emergency Fund Coverage</span>
                <strong className="tabular">
                  {cashflow.emergencyRunwayMonths.toFixed(1)} / {targetRunway} months (
                  {formatINR(savingsAndInvestments.totalLiquidSavings)})
                </strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${runwayPct}%`,
                    backgroundColor:
                      runwayPct >= 100 ? '#059669' : runwayPct >= 50 ? '#d97706' : '#e11d48',
                  }}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="submit" className="btn-primary-sm">
                Save Targets
              </button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Investment Asset Allocation</h2>
              <p className="muted-sm">
                Gain:{' '}
                <strong
                  className={
                    savingsAndInvestments.portfolioGain >= 0 ? 'text-emerald' : 'text-rose'
                  }
                >
                  {savingsAndInvestments.portfolioGain >= 0 ? '+' : ''}
                  {formatINR(savingsAndInvestments.portfolioGain)} (
                  {savingsAndInvestments.portfolioGainPct.toFixed(1)}%)
                </strong>{' '}
                · Monthly SIP {formatINR(savingsAndInvestments.totalMonthlySip)}
              </p>
            </div>
          </div>
          <DonutBreakdown
            slices={allocSlices}
            centerLabel="Portfolio Value"
            centerValue={formatINR(savingsAndInvestments.totalPortfolioValue)}
          />
        </section>
      </div>

      {/* Liquid Savings Accounts */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <PiggyBank size={18} className="icon-emerald" />
            <div>
              <h3>Liquid Savings, PF &amp; High-Yield Apps</h3>
              <p className="muted-sm">
                Emergency Liquid:{' '}
                <strong>{formatINR(savingsAndInvestments.totalLiquidSavings)}</strong>
                {savingsAndInvestments.totalLockedSavings > 0
                  ? ` · Locked/Held: ${formatINR(savingsAndInvestments.totalLockedSavings)}`
                  : ''}{' '}
                · Monthly add: {formatINR(savingsAndInvestments.monthlySavingsContribution)}/mo
              </p>
            </div>
          </div>
          <button className="btn-primary-sm" onClick={() => openSavingsModal()}>
            <Plus size={14} /> Add Savings Account
          </button>
        </div>

        {activeSavings.length === 0 ? (
          <p className="empty-state">No savings accounts added yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table responsive-cards">
              <thead>
                <tr>
                  <th>Account / Bucket</th>
                  <th>Type &amp; Liquidity Rule</th>
                  <th>Balance / Liquid</th>
                  <th>Monthly Addition</th>
                  <th>Interest &amp; Credit</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeSavings.map((acc) => {
                  const bd = savingsAndInvestments.accountBreakdowns.find((x) => x.id === acc.id);
                  const liquidNow = bd ? bd.liquidAvailable : acc.balance;
                  const lockedNow = bd ? bd.lockedAmount : 0;
                  const freq = bd?.interestCreditFreq || acc.interestCreditFreq || 'monthly';
                  return (
                    <tr key={acc.id}>
                      <td data-label="Account">
                        <strong>{acc.accountName}</strong>
                      </td>
                      <td data-label="Type">
                        <span className="pill-neutral">{acc.bucketType}</span>
                        {bd && lockedNow > 0 && (
                          <div className="muted-xs" style={{ marginTop: 3 }}>
                            {bd.ruleLabel}
                          </div>
                        )}
                      </td>
                      <td data-label="Balance" className="tabular">
                        <strong>{formatINR(acc.balance)}</strong>
                        {lockedNow > 0 && (
                          <div className="muted-xs">
                            Liquid {formatINR(liquidNow)} · Held {formatINR(lockedNow)}
                          </div>
                        )}
                      </td>
                      <td data-label="Monthly" className="tabular">
                        {formatINR(acc.monthlyContribution)}/mo
                      </td>
                      <td data-label="Interest" className="tabular">
                        <strong>{acc.interestRate}% p.a.</strong>
                        <div className="muted-xs">
                          ~₹{bd?.periodicInterest ?? 0} / {freq}
                        </div>
                      </td>
                      <td data-label="Actions">
                        <div className="row-actions">
                          <button
                            className="icon-btn"
                            title="Edit account"
                            onClick={() => openSavingsModal(acc)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            className="icon-btn-danger"
                            onClick={() => onDelete('savingsAccounts', acc.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Endowment Insurance Maturity Wealth (Point 2) */}
      {savingsAndInvestments.endowmentPolicies.length > 0 && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <ShieldCheck size={18} className="icon-emerald" />
              <div>
                <h3>Endowment Insurance Wealth &amp; Payouts</h3>
                <p className="muted-sm">
                  Accrued {formatINR(savingsAndInvestments.endowmentAccruedValue)} included in
                  Portfolio/Net Worth · Expected Payouts{' '}
                  {formatINR(savingsAndInvestments.endowmentProjectedPayout)}
                </p>
              </div>
            </div>
          </div>
          <div className="compact-list">
            {savingsAndInvestments.endowmentPolicies.map((ep) => (
              <div key={ep.id} className="compact-item">
                <div>
                  <strong>{ep.policyName}</strong>
                  <div className="muted-xs">
                    {ep.startDate ? `Start ${ep.startDate} · ` : ''}
                    {ep.payoutDate ? `Payout ${ep.payoutDate} (${ep.yearsRemaining} yrs)` : ''}
                    {ep.contributionsPaid > 0 ? ` · Paid ${formatINR(ep.contributionsPaid)}` : ''}
                  </div>
                </div>
                <div className="compact-right tabular">
                  <div>
                    <div className="muted-xs">Accrued / Payout</div>
                    <strong>
                      {formatINR(ep.accruedValue)} → {formatINR(ep.expectedPayoutAmount)}
                    </strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Goals & Life Quests Tracker (Point 6) */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <Flag size={18} className="icon-amber" />
            <div>
              <h3>Goals &amp; Life Quests ({activeGoals.length})</h3>
              <p className="muted-sm">
                Saved {formatINR(goalsSummary.totalSaved)} of {formatINR(goalsSummary.totalTarget)} ·{' '}
                {goalsSummary.subTasksDone}/{goalsSummary.subTasksTotal} sub-tasks done
              </p>
            </div>
          </div>
          <button className="btn-primary-sm" onClick={() => openGoalModal()}>
            <Plus size={14} /> Add Goal
          </button>
        </div>

        {activeGoals.length === 0 ? (
          <p className="empty-state">
            Add goals like Marriage (with Gold + Ceremony sub-tasks), Mobile Battery Replacement,
            Business Fund, or Dental Treatment — with animated anime quest progress!
          </p>
        ) : (
          <div className="two-col-grid">
            {activeGoals.map((goal) => {
              const hasLinkedGold = goal.subTasks?.some((t) => t.linkWealthGold);
              const linkedGoldVal =
                hasLinkedGold && savingsAndInvestments.goldTotalGrams > 0
                  ? Math.round(
                      savingsAndInvestments.assetAllocation['Gold / SGB'] || 0
                    )
                  : 0;
              const effectiveSaved = Math.min(
                goal.targetAmount > 0 ? goal.targetAmount : Infinity,
                goal.savedAmount + linkedGoldVal
              );
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, (effectiveSaved / goal.targetAmount) * 100)
                  : goal.subTasks?.length
                  ? (goal.subTasks.filter((t) => t.completed).length / goal.subTasks.length) * 100
                  : 0;
              const gap = Math.max(0, goal.targetAmount - effectiveSaved);
              const estMonths =
                gap > 0 && cashflow.unallocatedMonthlySurplus > 500
                  ? Math.ceil(gap / cashflow.unallocatedMonthlySurplus)
                  : null;
              return (
                <div key={goal.id} className="goal-card">
                  <div className="card-header" style={{ marginBottom: 0 }}>
                    <div>
                      <span className="pill-neutral">{goal.category}</span>
                      <h3 style={{ marginTop: 6 }}>{goal.title}</h3>
                      <div className="muted-xs">
                        {goal.targetDate ? `Target ${goal.targetDate}` : 'Flexible / No Deadline'}
                        {estMonths ? ` · ~${estMonths} mo at current surplus` : ''}
                      </div>
                    </div>
                    <div className="row-actions">
                      <button
                        className="icon-btn"
                        title="Edit goal"
                        onClick={() => openGoalModal(goal)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-btn-danger"
                        onClick={() => onDelete('goals', goal.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="pillar-labels tabular" style={{ fontSize: '0.86rem' }}>
                    <span>
                      Saved: {formatINR(effectiveSaved)}
                      {linkedGoldVal > 0 ? ` (incl. ${formatINR(linkedGoldVal)} Gold)` : ''}
                    </span>
                    <strong>Target: {formatINR(goal.targetAmount)}</strong>
                  </div>

                  <GoalJourneyTrack theme={activeTheme} pct={pct} category={goal.category} />

                  {goal.subTasks && goal.subTasks.length > 0 && (
                    <div className="compact-list" style={{ gap: 8 }}>
                      {goal.subTasks.map((st) => {
                        const subProg = computeSubTaskProgress(
                          st,
                          savingsAndInvestments.goldTotalGrams
                        );
                        return (
                          <div key={st.id} className="goal-subtask-card">
                            <div className="goal-subtask-row" style={{ padding: 0, background: 'transparent' }}>
                              <label className="checkbox-row" style={{ margin: 0, flex: 1 }}>
                                <input
                                  type="checkbox"
                                  checked={st.completed}
                                  onChange={() => toggleSubTask(goal, st.id)}
                                />
                                <strong
                                  style={{
                                    textDecoration: st.completed ? 'line-through' : 'none',
                                    opacity: st.completed ? 0.65 : 1,
                                  }}
                                >
                                  {st.title}
                                </strong>
                              </label>
                              <span className="pill-neutral tabular" style={{ fontSize: '0.72rem' }}>
                                {subProg.pct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="muted-xs tabular">
                              {subProg.savedDisplay} / {subProg.targetDisplay} · {subProg.remainingDisplay}
                            </div>
                            <GoalJourneyTrack
                              theme={activeTheme}
                              pct={subProg.pct}
                              category={st.title}
                              compact
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {(goal.category === 'Wedding & Gold' ||
                    goal.subTasks?.some((t) => /gold|poun|gram/i.test(`${t.title} ${t.targetQtyLabel || ''}`))) &&
                    savingsAndInvestments.goldTotalGrams > 0 && (
                      <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
                        Wealth Gold Reserve: {savingsAndInvestments.goldTotalGrams.toFixed(4)} g (
                        {savingsAndInvestments.goldTotalPoun.toFixed(3)} poun · 1 poun = 8g)
                      </div>
                    )}
                  {goal.notes && <div className="muted-xs">{goal.notes}</div>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Investments & Precious Metals Portfolio */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <TrendingUp size={18} className="icon-indigo" />
            <div>
              <h3>Investments, Gold &amp; Precious Metals</h3>
              <p className="muted-sm">
                Invested {formatINR(savingsAndInvestments.totalInvested)} → Current{' '}
                <strong>{formatINR(savingsAndInvestments.totalPortfolioValue)}</strong>
                {savingsAndInvestments.goldTotalGrams > 0
                  ? ` · Gold: ${savingsAndInvestments.goldTotalGrams.toFixed(4)} g (${savingsAndInvestments.goldTotalPoun.toFixed(3)} poun)`
                  : ''}
                {savingsAndInvestments.silverTotalGrams > 0
                  ? ` · Silver: ${savingsAndInvestments.silverTotalGrams.toFixed(4)} g`
                  : ''}
              </p>
            </div>
          </div>
          <div className="add-btn-group">
            <button
              type="button"
              className="btn-outline-sm"
              disabled={ratesBusy}
              onClick={handleRefreshMetalPrices}
            >
              <RefreshCw size={13} className={ratesBusy ? 'spin' : ''} /> Sync Live Metal Rates
            </button>
            <button className="btn-primary-sm" onClick={() => openInvestmentModal()}>
              <Plus size={14} /> Add Investment / Metal
            </button>
          </div>
        </div>

        {liveRates && (
          <div className="pill-neutral tabular" style={{ marginBottom: 10 }}>
            Live Online Rates ({liveRates.date}): 24K Gold ₹{liveRates.gold24kPerGram}/g · 22K Gold ₹
            {getMetalRatePerGram(liveRates, 'gold', '22K')}/g · Silver 999 ₹
            {liveRates.silver999PerGram}/g
            {liveRates.platinum999PerGram > 0 ? ` · Platinum ₹${liveRates.platinum999PerGram}/g` : ''}
          </div>
        )}
        {ratesError && (
          <div className="inline-alert warning" style={{ marginBottom: 10 }}>
            <span>{ratesError}</span>
          </div>
        )}

        {activeInvestments.length === 0 ? (
          <p className="empty-state">No investments added yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table responsive-cards">
              <thead>
                <tr>
                  <th>Asset / Fund</th>
                  <th>Category</th>
                  <th>Invested</th>
                  <th>Current Value</th>
                  <th>Unrealized P&amp;L</th>
                  <th>Monthly SIP</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeInvestments.map((inv) => {
                  const pnl = inv.currentValue - inv.investedAmount;
                  const pnlPct = inv.investedAmount > 0 ? (pnl / inv.investedAmount) * 100 : 0;
                  const hasGrams = Boolean(inv.metalGrams && inv.metalGrams > 0);
                  const isGoldMetal =
                    inv.metalType === 'gold' || (!inv.metalType && inv.category === 'Gold / SGB');
                  return (
                    <tr key={inv.id}>
                      <td data-label="Asset">
                        <strong>{inv.name}</strong>
                        <div className="muted-xs">
                          {hasGrams
                            ? `${Number(inv.metalGrams).toFixed(4)} g${
                                isGoldMetal
                                  ? ` (${(Number(inv.metalGrams) / GRAMS_PER_POUN).toFixed(3)} poun)`
                                  : ''
                              } · ${inv.metalPurity || '24K'}${
                                inv.buyPricePerGram ? ` · Buy ₹${inv.buyPricePerGram}/g` : ''
                              }${inv.liveRatePerGram ? ` · Live ₹${inv.liveRatePerGram}/g` : ''}`
                            : `Est. ${inv.expectedAnnualReturn}% p.a.`}
                        </div>
                      </td>
                      <td data-label="Category">
                        <span className="pill-neutral">{inv.category}</span>
                      </td>
                      <td data-label="Invested" className="tabular">
                        {formatINR(inv.investedAmount)}
                      </td>
                      <td data-label="Current" className="tabular">
                        <strong>{formatINR(inv.currentValue)}</strong>
                      </td>
                      <td data-label="P&L" className="tabular">
                        <span className={pnl >= 0 ? 'text-emerald' : 'text-rose'}>
                          {pnl >= 0 ? '+' : ''}
                          {formatINR(pnl)} ({pnlPct.toFixed(1)}%)
                        </span>
                      </td>
                      <td data-label="SIP" className="tabular">
                        {formatINR(inv.monthlySip)}/mo
                      </td>
                      <td data-label="Actions">
                        <div className="row-actions">
                          <button
                            className="icon-btn"
                            title="Edit investment"
                            onClick={() => openInvestmentModal(inv)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            className="icon-btn-danger"
                            onClick={() => onDelete('investments', inv.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Auction / ROSCA Chit Funds Tracker */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <Coins size={18} className="icon-amber" />
            <div>
              <h3>Chit Funds (Auction / ROSCA Tracker)</h3>
              <p className="muted-sm">
                Total Dues Logged:{' '}
                <strong>{formatINR(chitSummary?.totalPaidDues || 0)}</strong> · Received:{' '}
                <strong className="text-emerald">
                  {formatINR(chitSummary?.totalReceivedAmount || 0)}
                </strong>
                {chitSummary && chitSummary.totalPaidDues > 0 && chitSummary.totalReceivedAmount > 0 ? (
                  <>
                    {' '}
                    · Overall Profit:{' '}
                    <strong
                      className={
                        chitSummary.totalProfitAmount >= 0 ? 'text-emerald' : 'text-rose'
                      }
                    >
                      {chitSummary.totalProfitAmount >= 0 ? '+' : ''}
                      {formatINR(chitSummary.totalProfitAmount)} (
                      {chitSummary.overallProfitPct >= 0 ? '+' : ''}
                      {chitSummary.overallProfitPct.toFixed(2)}%)
                    </strong>
                  </>
                ) : null}
                {chitSummary && chitSummary.chitAvailableCash > 0
                  ? ` · Included in Available Cash: ${formatINR(chitSummary.chitAvailableCash)}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => openChitModal()}
          >
            <Plus size={15} /> Add Chit Fund
          </button>
        </div>

        {activeChits.length === 0 ? (
          <p className="empty-state">
            No chit funds tracked yet. Track fixed pool value (e.g. ₹2L), calendar start &amp;
            auto end month, monthwise auction dues (e.g. ₹9,350, ₹8,100), prize received, and true
            profit % summed through the end of the chit.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {activeChits.map((chit) => {
              const s = computeChitFundItemSummary(chit);
              const enteredRows = (chit.monthlyDues || [])
                .filter((d) => Number(d.dueAmount) > 0)
                .sort((a, b) => Number(a.monthIndex) - Number(b.monthIndex));
              const nextMonthIdx = Math.min(
                s.tenureMonths,
                (enteredRows.length > 0 ? enteredRows[enteredRows.length - 1].monthIndex : 0) + 1
              );

              return (
                <div
                  key={chit.id}
                  style={{
                    border: '1px solid var(--border, #e2e8f0)',
                    borderRadius: 12,
                    padding: '12px 14px',
                    background: 'var(--bg-subtle, rgba(248, 250, 252, 0.7))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15 }}>{s.name}</strong>
                        <span
                          className={`badge ${
                            s.status === 'Completed'
                              ? 'badge-emerald'
                              : s.status === 'Upcoming'
                              ? 'badge-amber'
                              : 'badge-indigo'
                          }`}
                        >
                          {s.status}
                        </span>
                        <span
                          className={`badge ${
                            s.alreadyReceived ? 'badge-emerald' : 'badge-neutral'
                          }`}
                        >
                          {s.alreadyReceived ? 'Prize Received' : 'Not Yet Taken'}
                        </span>
                        <span
                          className={`badge ${
                            s.availableCashContribution > 0 ? 'badge-emerald' : 'badge-neutral'
                          }`}
                        >
                          {s.availableCashContribution > 0
                            ? `In Available Cash: ${formatINR(s.availableCashContribution)}`
                            : 'Excluded from Available Cash'}
                        </span>
                      </div>
                      <p className="muted-sm" style={{ marginTop: 4 }}>
                        {formatMonthLabel(s.startDate.slice(0, 7))} ({s.startDate}) →{' '}
                        {formatMonthLabel(s.endDate.slice(0, 7))} ({s.endDate}) ·{' '}
                        {s.tenureMonths} months · Logged {s.enteredMonthsCount}/{s.tenureMonths}{' '}
                        months
                        {s.status !== 'Upcoming'
                          ? ` (Elapsed ${s.elapsedMonths}/${s.tenureMonths})`
                          : ''}
                      </p>
                    </div>
                    <div className="row-actions">
                      {s.enteredMonthsCount < s.tenureMonths && (
                        <button
                          type="button"
                          className="btn-secondary-sm"
                          onClick={() => openChitModal(chit, nextMonthIdx)}
                          title="Log next month due amount"
                        >
                          <Plus size={13} /> Log M{nextMonthIdx} Due
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Edit chit fund"
                        onClick={() => openChitModal(chit)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        aria-label="Delete chit fund"
                        onClick={() => onDelete('chitFunds', chit.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div className="muted-sm">Fixed Chit Pool</div>
                      <strong className="tabular">{formatINR(s.chitAmount)}</strong>
                      <div className="muted-sm">
                        Base share {formatINR(s.baseMonthlyShare)}/mo
                      </div>
                    </div>
                    <div>
                      <div className="muted-sm">Total Dues Sum (Till End)</div>
                      <strong className="tabular">{formatINR(s.totalPaidDues)}</strong>
                      <div className="muted-sm">
                        Avg {formatINR(s.avgMonthlyDue)}/mo · Auction saved{' '}
                        {formatINR(s.dividendSavedSoFar)}
                      </div>
                    </div>
                    <div>
                      <div className="muted-sm">Received Amount</div>
                      <strong className="tabular text-emerald">
                        {s.alreadyReceived ? formatINR(s.receivedAmount) : 'Pending / Blank'}
                      </strong>
                      {chit.alreadyReceived && chit.receivedDate && (
                        <div className="muted-sm">On {chit.receivedDate}</div>
                      )}
                    </div>
                    <div>
                      <div className="muted-sm">Chit Profit % (vs Total Dues)</div>
                      {s.alreadyReceived && s.totalPaidDues > 0 ? (
                        <>
                          <strong
                            className={`tabular ${
                              s.profitAmount >= 0 ? 'text-emerald' : 'text-rose'
                            }`}
                          >
                            {s.profitPct >= 0 ? '+' : ''}
                            {s.profitPct.toFixed(2)}%
                          </strong>
                          <div
                            className={`muted-sm ${
                              s.profitAmount >= 0 ? 'text-emerald' : 'text-rose'
                            }`}
                          >
                            Net {s.profitAmount >= 0 ? '+' : ''}
                            {formatINR(s.profitAmount)}
                          </div>
                        </>
                      ) : (
                        <span className="muted-sm">
                          {s.alreadyReceived ? 'Enter monthly dues to compute' : 'Unlocks once received'}
                        </span>
                      )}
                    </div>
                  </div>

                  {enteredRows.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        gap: 6,
                        flexWrap: 'wrap',
                        paddingTop: 4,
                      }}
                    >
                      {enteredRows.map((row) => (
                        <button
                          key={row.monthIndex}
                          type="button"
                          onClick={() => openChitModal(chit, row.monthIndex)}
                          style={{
                            border: '1px solid var(--border, #cbd5e1)',
                            borderRadius: 999,
                            padding: '3px 9px',
                            fontSize: 11.5,
                            background: row.isPaid ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
                            color: 'inherit',
                            cursor: 'pointer',
                          }}
                          title={`Edit Month ${row.monthIndex} (${formatMonthLabel(row.month)})`}
                        >
                          M{row.monthIndex} ({formatMonthLabel(row.month)}):{' '}
                          <strong className="tabular">{formatINR(row.dueAmount)}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            {modal.kind === 'savings' && (
              <form onSubmit={handleSaveSavings} className="modal-form">
                <h3>
                  {modal.editItem ? 'Edit Savings / Emergency Bucket' : 'Add Savings / Emergency Bucket'}
                </h3>
                <div className="form-row-2">
                  <label>
                    Account Name
                    <input
                      required
                      placeholder="e.g., ICICI Savings / Liquid Fund"
                      value={savForm.accountName}
                      onChange={(e) => setSavForm({ ...savForm, accountName: e.target.value })}
                    />
                  </label>
                  <label>
                    Bucket Type
                    <select
                      value={savForm.bucketType}
                      onChange={(e) =>
                        setSavForm({
                          ...savForm,
                          bucketType: e.target.value as SavingsAccountItem['bucketType'],
                        })
                      }
                    >
                      <option value="Emergency Fund">Emergency Fund</option>
                      <option value="Bank Savings">Bank Savings</option>
                      <option value="Goal Savings">Goal Savings</option>
                      <option value="PF Account">PF Account (Restricted)</option>
                      <option value="High-Yield App">High-Yield Interest App (90% Liquidity)</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </label>
                </div>
                <div className="form-row-3">
                  <label>
                    Current Balance (₹)
                    <input
                      required
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={savForm.balance}
                      onChange={(e) => setSavForm({ ...savForm, balance: e.target.value })}
                    />
                  </label>
                  <label>
                    Monthly Addition (₹)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={savForm.monthlyContribution}
                      onChange={(e) =>
                        setSavForm({ ...savForm, monthlyContribution: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Interest (% p.a.)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={savForm.interestRate}
                      onChange={(e) => setSavForm({ ...savForm, interestRate: e.target.value })}
                    />
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Interest Credit Frequency
                    <select
                      value={savForm.interestCreditFreq}
                      onChange={(e) =>
                        setSavForm({
                          ...savForm,
                          interestCreditFreq: e.target.value as NonNullable<
                            SavingsAccountItem['interestCreditFreq']
                          >,
                        })
                      }
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                      <option value="annual">Annual</option>
                    </select>
                  </label>
                  {savForm.bucketType === 'High-Yield App' && (
                    <label>
                      Instant Withdrawal Limit (%)
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="100"
                        value={savForm.instantWithdrawPct}
                        onChange={(e) =>
                          setSavForm({ ...savForm, instantWithdrawPct: e.target.value })
                        }
                      />
                    </label>
                  )}
                </div>
                {savForm.bucketType === 'High-Yield App' && (
                  <div className="pill-good" style={{ alignSelf: 'flex-start' }}>
                    {savForm.instantWithdrawPct || 90}% counts as liquid emergency cash; remaining{' '}
                    {100 - (Number(savForm.instantWithdrawPct) || 90)}% is held under Net Worth
                    until cleared.
                  </div>
                )}
                {savForm.bucketType === 'PF Account' && (
                  <>
                    <div className="form-row-3">
                      <label>
                        Max Withdrawable (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={savForm.pfMaxWithdrawPct}
                          onChange={(e) =>
                            setSavForm({ ...savForm, pfMaxWithdrawPct: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Withdrawal Limit
                        <select
                          value={savForm.pfWithdrawFrequency}
                          onChange={(e) =>
                            setSavForm({
                              ...savForm,
                              pfWithdrawFrequency: e.target.value as NonNullable<
                                SavingsAccountItem['pfWithdrawFrequency']
                              >,
                            })
                          }
                        >
                          <option value="once_yearly">Once per year</option>
                          <option value="once_2_years">Once in 2 years</option>
                          <option value="retirement_only">Locked until exit/retirement</option>
                        </select>
                      </label>
                      <label>
                        Last Withdrawal Date
                        <input
                          type="date"
                          value={savForm.pfLastWithdrawalDate}
                          onChange={(e) =>
                            setSavForm({ ...savForm, pfLastWithdrawalDate: e.target.value })
                          }
                        />
                      </label>
                    </div>
                    <div className="pill-neutral" style={{ alignSelf: 'flex-start' }}>
                      PF restrictions apply: only eligible % outside cooldown counts as emergency
                      cash; full PF balance stays in Net Worth.
                    </div>
                  </>
                )}
                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    {modal.editItem ? 'Update Account' : 'Save Account'}
                  </button>
                </div>
              </form>
            )}

            {modal.kind === 'investment' && (
              <form onSubmit={handleSaveInvestment} className="modal-form">
                <h3>{modal.editItem ? 'Edit Investment / Metal' : 'Add Investment / Metal'}</h3>
                <div className="form-row-2">
                  <label>
                    Asset / Metal Name
                    <input
                      required
                      placeholder="e.g., Digital Gold 24K / Marriage Gold / Nifty 50"
                      value={invForm.name}
                      onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
                    />
                  </label>
                  <label>
                    Category
                    <select
                      value={invForm.category}
                      onChange={(e) => {
                        const nextCat = e.target.value as InvestmentItem['category'];
                        const nextMetal = nextCat === 'Silver & Other Metals' ? 'silver' : 'gold';
                        const nextPurity = nextMetal === 'silver' ? '999' : '24K';
                        setInvForm({
                          ...invForm,
                          category: nextCat,
                          metalType: nextMetal,
                          metalPurity: nextPurity,
                        });
                      }}
                    >
                      <option value="Mutual Funds / SIP">Mutual Funds / SIP</option>
                      <option value="Stocks / Equity">Stocks / Equity</option>
                      <option value="FD / RD">FD / RD</option>
                      <option value="PPF / EPF / NPS">PPF / EPF / NPS</option>
                      <option value="Gold / SGB">Gold / Digital Gold / SGB</option>
                      <option value="Silver & Other Metals">Silver &amp; Other Metals</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>
                </div>

                {isMetalCategory(invForm.category) && (
                  <>
                    <div className="form-row-3">
                      <label>
                        Metal Type
                        <select
                          value={invForm.metalType}
                          onChange={(e) => {
                            const mt = e.target.value as NonNullable<InvestmentItem['metalType']>;
                            const defaultPur =
                              mt === 'gold' ? '24K' : mt === 'silver' ? '999' : mt === 'platinum' ? '999' : 'custom';
                            setInvForm({
                              ...invForm,
                              metalType: mt,
                              metalPurity: defaultPur,
                            });
                          }}
                        >
                          <option value="gold">Gold</option>
                          <option value="silver">Silver</option>
                          <option value="platinum">Platinum</option>
                          <option value="other">Other Metal</option>
                        </select>
                      </label>
                      <label>
                        Quality / Purity
                        <select
                          value={invForm.metalPurity}
                          onChange={(e) =>
                            setInvForm({
                              ...invForm,
                              metalPurity: e.target.value as NonNullable<InvestmentItem['metalPurity']>,
                            })
                          }
                        >
                          {invForm.metalType === 'gold' && (
                            <>
                              <option value="24K">24K (99.9% Pure)</option>
                              <option value="22K">22K (91.6% Jewellery)</option>
                              <option value="18K">18K (75%)</option>
                              <option value="14K">14K (58.3%)</option>
                            </>
                          )}
                          {invForm.metalType === 'silver' && (
                            <>
                              <option value="999">999 Fine Silver</option>
                              <option value="925">925 Sterling Silver</option>
                            </>
                          )}
                          {invForm.metalType === 'platinum' && (
                            <>
                              <option value="999">999 Pure Platinum</option>
                              <option value="950">950 Platinum</option>
                            </>
                          )}
                          <option value="custom">Custom / Other</option>
                        </select>
                      </label>
                      <label>
                        Weight (Grams, 4 dec.)
                        <input
                          type="number"
                          step="0.0001"
                          inputMode="decimal"
                          min="0"
                          placeholder="e.g., 0.4000"
                          value={invForm.metalGrams}
                          onChange={(e) => {
                            const gStr = e.target.value;
                            const g = Number(gStr) || 0;
                            const bpg = Number(invForm.buyPricePerGram) || 0;
                            const liveG = getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity);
                            setInvForm({
                              ...invForm,
                              metalGrams: gStr,
                              investedAmount:
                                bpg > 0 && g > 0 ? (g * bpg).toFixed(2) : invForm.investedAmount,
                              currentValue:
                                invForm.useLiveMetalPrice && liveG > 0 && g > 0
                                  ? (g * liveG).toFixed(2)
                                  : invForm.currentValue,
                            });
                          }}
                        />
                      </label>
                    </div>
                    <div className="form-row-2">
                      <label>
                        Buy Price / Gram (₹)
                        <input
                          type="number"
                          step="0.01"
                          inputMode="decimal"
                          min="0"
                          placeholder="Optional (auto-fills total buy ₹)"
                          value={invForm.buyPricePerGram}
                          onChange={(e) => {
                            const bpgStr = e.target.value;
                            const bpg = Number(bpgStr) || 0;
                            const g = Number(invForm.metalGrams) || 0;
                            setInvForm({
                              ...invForm,
                              buyPricePerGram: bpgStr,
                              investedAmount:
                                bpg > 0 && g > 0 ? (g * bpg).toFixed(2) : invForm.investedAmount,
                            });
                          }}
                        />
                      </label>
                      <label className="checkbox-row" style={{ alignSelf: 'end', paddingBottom: 8 }}>
                        <input
                          type="checkbox"
                          checked={invForm.useLiveMetalPrice}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const g = Number(invForm.metalGrams) || 0;
                            const liveG = getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity);
                            setInvForm({
                              ...invForm,
                              useLiveMetalPrice: checked,
                              currentValue:
                                checked && g > 0 && liveG > 0
                                  ? (g * liveG).toFixed(2)
                                  : invForm.currentValue,
                            });
                          }}
                        />
                        <span>Use live online price for P&amp;L</span>
                      </label>
                    </div>
                    {Number(invForm.metalGrams) > 0 && (
                      <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
                        {invForm.metalType === 'gold'
                          ? `${Number(invForm.metalGrams).toFixed(4)} g = ${(
                              Number(invForm.metalGrams) / GRAMS_PER_POUN
                            ).toFixed(4)} poun · `
                          : ''}
                        Live {invForm.metalPurity}:{' '}
                        {getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity) > 0
                          ? `₹${getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity)}/g → Est. ₹${(
                              Number(invForm.metalGrams) *
                              getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity)
                            ).toFixed(2)}`
                          : 'Click Sync Live Metal Rates after saving'}
                      </div>
                    )}
                  </>
                )}

                <div className="form-row-2">
                  <label>
                    {isMetalCategory(invForm.category) ? 'Total Buy Price (₹)' : 'Invested Amount (₹)'}
                    <input
                      required
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={invForm.investedAmount}
                      onChange={(e) => {
                        const invStr = e.target.value;
                        const g = Number(invForm.metalGrams) || 0;
                        const tot = Number(invStr) || 0;
                        setInvForm({
                          ...invForm,
                          investedAmount: invStr,
                          buyPricePerGram:
                            isMetalCategory(invForm.category) && g > 0 && tot > 0
                              ? (tot / g).toFixed(2)
                              : invForm.buyPricePerGram,
                        });
                      }}
                    />
                  </label>
                  <label>
                    Current Value (₹)
                    <input
                      required={!(isMetalCategory(invForm.category) && invForm.useLiveMetalPrice)}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={
                        isMetalCategory(invForm.category) &&
                        invForm.useLiveMetalPrice &&
                        Number(invForm.metalGrams) > 0 &&
                        getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity) > 0
                          ? (
                              Number(invForm.metalGrams) *
                              getMetalRatePerGram(liveRates, invForm.metalType, invForm.metalPurity)
                            ).toFixed(2)
                          : invForm.currentValue
                      }
                      onChange={(e) => setInvForm({ ...invForm, currentValue: e.target.value })}
                    />
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Monthly SIP / Contribution (₹)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={invForm.monthlySip}
                      onChange={(e) => setInvForm({ ...invForm, monthlySip: e.target.value })}
                    />
                  </label>
                  <label>
                    Expected Return (% p.a.)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={invForm.expectedAnnualReturn}
                      onChange={(e) =>
                        setInvForm({ ...invForm, expectedAnnualReturn: e.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    {modal.editItem ? 'Update Investment' : 'Save Investment'}
                  </button>
                </div>
              </form>
            )}

            {modal.kind === 'goal' && (
              <form onSubmit={handleSaveGoal} className="modal-form">
                <h3>{modal.editItem ? 'Edit Goal / Quest' : 'Add Goal / Life Quest'}</h3>
                <div className="form-row-2">
                  <label>
                    Goal Title
                    <input
                      required
                      placeholder="e.g., Marriage Ceremony / Mobile Battery / Chained Business"
                      value={goalForm.title}
                      onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
                    />
                  </label>
                  <label>
                    Category
                    <select
                      value={goalForm.category}
                      onChange={(e) =>
                        setGoalForm({
                          ...goalForm,
                          category: e.target.value as FinancialGoalItem['category'],
                        })
                      }
                    >
                      <option value="Wedding & Gold">Wedding &amp; Gold</option>
                      <option value="Health & Dental">Health &amp; Dental</option>
                      <option value="Gadget / Repair">Gadget / Repair</option>
                      <option value="Business / Venture">Business / Venture</option>
                      <option value="Bike / Travel">Bike / Travel</option>
                      <option value="Custom">Custom</option>
                    </select>
                  </label>
                </div>
                <div className="form-row-3">
                  <label>
                    Target Amount (₹)
                    <input
                      required
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      placeholder="e.g., 350000"
                      value={goalForm.targetAmount}
                      onChange={(e) => setGoalForm({ ...goalForm, targetAmount: e.target.value })}
                    />
                  </label>
                  <label>
                    Saved So Far (₹)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      value={goalForm.savedAmount}
                      onChange={(e) => setGoalForm({ ...goalForm, savedAmount: e.target.value })}
                    />
                  </label>
                  <label>
                    Target Date (Opt.)
                    <input
                      type="date"
                      value={goalForm.targetDate}
                      onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })}
                    />
                  </label>
                </div>

                <div>
                  <div className="card-header" style={{ marginBottom: 6 }}>
                    <span className="muted-sm">Sub-Tasks (Optional — e.g. Gold 6 poun, Ceremony)</span>
                    <button
                      type="button"
                      className="btn-outline-sm"
                      onClick={() =>
                        setGoalForm({
                          ...goalForm,
                          subTasks: [
                            ...goalForm.subTasks,
                            {
                              id: `st-${Date.now()}-${goalForm.subTasks.length}`,
                              title: '',
                              criteria: 'currency',
                              targetUnit: '₹',
                              savedUnit: '₹',
                              completed: false,
                            },
                          ],
                        })
                      }
                    >
                      <Plus size={12} /> Add Sub-Task
                    </button>
                  </div>
                  {goalForm.subTasks.map((st, idx) => {
                    const crit = st.criteria || 'currency';
                    const isWeight = crit === 'poun' || crit === 'grams';
                    return (
                      <div key={st.id} className="goal-subtask-card" style={{ marginBottom: 8 }}>
                        <div className="form-row-2">
                          <input
                            placeholder="Task title (e.g., Gold / Ceremony / Dental)"
                            value={st.title}
                            onChange={(e) => {
                              const next = [...goalForm.subTasks];
                              next[idx] = { ...st, title: e.target.value };
                              setGoalForm({ ...goalForm, subTasks: next });
                            }}
                          />
                          <div style={{ display: 'flex', gap: 4 }}>
                            <select
                              value={crit}
                              onChange={(e) => {
                                const c = e.target.value as NonNullable<GoalSubTask['criteria']>;
                                const defUnit =
                                  c === 'poun'
                                    ? 'poun'
                                    : c === 'grams'
                                    ? 'grams'
                                    : c === 'currency'
                                    ? '₹'
                                    : 'units';
                                const next = [...goalForm.subTasks];
                                next[idx] = {
                                  ...st,
                                  criteria: c,
                                  targetUnit: defUnit,
                                  savedUnit: c === 'poun' ? 'grams' : defUnit,
                                };
                                setGoalForm({ ...goalForm, subTasks: next });
                              }}
                            >
                              <option value="currency">Money (₹)</option>
                              <option value="poun">Gold — Poun (1 poun = 8g)</option>
                              <option value="grams">Weight — Grams (0.0001)</option>
                              <option value="count">Count / Milestone</option>
                            </select>
                            <button
                              type="button"
                              className="icon-btn-danger"
                              onClick={() =>
                                setGoalForm({
                                  ...goalForm,
                                  subTasks: goalForm.subTasks.filter((_, i) => i !== idx),
                                })
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="form-row-2">
                          <div style={{ display: 'flex', gap: 4 }}>
                            <input
                              type="number"
                              step="0.0001"
                              inputMode="decimal"
                              min="0"
                              placeholder="Target (e.g. 6)"
                              value={st.targetValue ?? ''}
                              onChange={(e) => {
                                const next = [...goalForm.subTasks];
                                next[idx] = {
                                  ...st,
                                  targetValue: e.target.value ? Number(e.target.value) : undefined,
                                };
                                setGoalForm({ ...goalForm, subTasks: next });
                              }}
                            />
                            <select
                              value={st.targetUnit || (isWeight ? 'poun' : crit === 'currency' ? '₹' : 'units')}
                              onChange={(e) => {
                                const next = [...goalForm.subTasks];
                                next[idx] = {
                                  ...st,
                                  targetUnit: e.target.value as GoalSubTask['targetUnit'],
                                };
                                setGoalForm({ ...goalForm, subTasks: next });
                              }}
                              style={{ maxWidth: 96 }}
                            >
                              {isWeight ? (
                                <>
                                  <option value="poun">Poun</option>
                                  <option value="grams">Grams</option>
                                </>
                              ) : crit === 'currency' ? (
                                <option value="₹">₹</option>
                              ) : (
                                <option value="units">Units</option>
                              )}
                            </select>
                          </div>

                          <div style={{ display: 'flex', gap: 4 }}>
                            <input
                              type="number"
                              step="0.0001"
                              inputMode="decimal"
                              min="0"
                              placeholder="Accumulated (e.g. 0.4015)"
                              value={st.savedValue ?? ''}
                              onChange={(e) => {
                                const next = [...goalForm.subTasks];
                                next[idx] = {
                                  ...st,
                                  savedValue: e.target.value ? Number(e.target.value) : undefined,
                                };
                                setGoalForm({ ...goalForm, subTasks: next });
                              }}
                            />
                            <select
                              value={st.savedUnit || (isWeight ? 'grams' : crit === 'currency' ? '₹' : 'units')}
                              onChange={(e) => {
                                const next = [...goalForm.subTasks];
                                next[idx] = {
                                  ...st,
                                  savedUnit: e.target.value as GoalSubTask['savedUnit'],
                                };
                                setGoalForm({ ...goalForm, subTasks: next });
                              }}
                              style={{ maxWidth: 96 }}
                            >
                              {isWeight ? (
                                <>
                                  <option value="grams">Grams</option>
                                  <option value="poun">Poun</option>
                                </>
                              ) : crit === 'currency' ? (
                                <option value="₹">₹</option>
                              ) : (
                                <option value="units">Units</option>
                              )}
                            </select>
                          </div>
                        </div>

                        {isWeight && (
                          <label className="checkbox-row" style={{ margin: 0 }}>
                            <input
                              type="checkbox"
                              checked={Boolean(st.linkWealthGold)}
                              onChange={(e) => {
                                const next = [...goalForm.subTasks];
                                next[idx] = { ...st, linkWealthGold: e.target.checked };
                                setGoalForm({ ...goalForm, subTasks: next });
                              }}
                            />
                            <span className="muted-xs">
                              Auto-add Wealth Gold holdings ({savingsAndInvestments.goldTotalGrams.toFixed(4)} g)
                            </span>
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>

                <label>
                  Notes (Optional)
                  <input
                    placeholder="e.g., Accumulate 5-6 poun gold gradually before ceremony"
                    value={goalForm.notes}
                    onChange={(e) => setGoalForm({ ...goalForm, notes: e.target.value })}
                  />
                </label>

                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    {modal.editItem ? 'Update Goal' : 'Save Goal'}
                  </button>
                </div>
              </form>
            )}

            {modal.kind === 'chit' && (() => {
              const tenureNum = Math.max(1, Math.min(120, Math.round(Number(chitForm.tenureMonths) || 20)));
              const autoEndDate = computeChitEndDate(chitForm.startDate, tenureNum);
              const chitAmtNum = Math.max(0, Number(chitForm.chitAmount) || 0);
              const baseShare = Math.round(chitAmtNum / tenureNum);
              const activeSlot =
                chitForm.monthlyDues.find((d) => d.monthIndex === chitForm.selectedMonthIdx) ||
                chitForm.monthlyDues[0];
              const enteredSum = chitForm.monthlyDues.reduce(
                (sum, d) => sum + (Number(d.dueAmount) > 0 ? Number(d.dueAmount) : 0),
                0
              );
              const enteredCount = chitForm.monthlyDues.filter(
                (d) => Number(d.dueAmount) > 0
              ).length;
              const receivedNum = chitForm.alreadyReceived
                ? Math.max(0, Number(chitForm.receivedAmount) || 0)
                : 0;
              const liveProfit = receivedNum - enteredSum;
              const liveProfitPct =
                chitForm.alreadyReceived && enteredSum > 0
                  ? ((receivedNum - enteredSum) / enteredSum) * 100
                  : 0;
              const todayIso = new Date().toISOString().slice(0, 10);
              const isFutureChit = chitForm.startDate > todayIso;

              return (
                <form onSubmit={handleSaveChit} className="modal-form">
                  <h3>{modal.editItem ? 'Edit Chit Fund' : 'Add Chit Fund (Auction / ROSCA)'}</h3>
                  <label>
                    Custom Chit Name *
                    <input
                      required
                      value={chitForm.name}
                      onChange={(e) => setChitForm({ ...chitForm, name: e.target.value })}
                      placeholder="e.g., Gokulam 2L Chit · Friends Batch"
                    />
                  </label>
                  <div className="form-row-2">
                    <label>
                      Fixed Chit Amount (₹) *
                      <input
                        required
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        min="0"
                        value={chitForm.chitAmount}
                        onChange={(e) => setChitForm({ ...chitForm, chitAmount: e.target.value })}
                        placeholder="e.g., 200000"
                      />
                    </label>
                    <label>
                      Tenure (Total Months) *
                      <input
                        required
                        type="number"
                        min="1"
                        max="120"
                        value={chitForm.tenureMonths}
                        onChange={(e) => {
                          const nextTenure = e.target.value;
                          const nextSlots = syncChitSlots(
                            chitForm.startDate,
                            nextTenure,
                            chitForm.monthlyDues
                          );
                          const maxSlot = nextSlots.length;
                          setChitForm({
                            ...chitForm,
                            tenureMonths: nextTenure,
                            monthlyDues: nextSlots,
                            selectedMonthIdx: Math.min(chitForm.selectedMonthIdx, maxSlot),
                          });
                        }}
                        placeholder="e.g., 20"
                      />
                    </label>
                  </div>
                  <div className="form-row-2">
                    <label>
                      Start Date (Calendar) *
                      <input
                        required
                        type="date"
                        value={chitForm.startDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          const nextSlots = syncChitSlots(
                            nextStart,
                            chitForm.tenureMonths,
                            chitForm.monthlyDues
                          );
                          setChitForm({
                            ...chitForm,
                            startDate: nextStart,
                            monthlyDues: nextSlots,
                          });
                        }}
                      />
                    </label>
                    <label>
                      End Date (Auto-Calculated)
                      <input
                        readOnly
                        value={
                          autoEndDate
                            ? `${formatMonthLabel(autoEndDate.slice(0, 7))} (${autoEndDate})`
                            : ''
                        }
                      />
                    </label>
                  </div>

                  <div className="hint-banner" style={{ marginTop: 4 }}>
                    Base monthly share: <strong>{formatINR(baseShare)}/mo</strong> ({tenureNum}{' '}
                    months).
                    {chitAmtNum > 0
                      ? ` Standard 5% organizer commission is ${formatINR(
                          Math.round(chitAmtNum * 0.05)
                        )}.`
                      : ''}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--border, #e2e8f0)',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={chitForm.alreadyReceived}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setChitForm({
                            ...chitForm,
                            alreadyReceived: checked,
                            receivedAmount: checked ? chitForm.receivedAmount : '',
                            receivedDate: checked ? chitForm.receivedDate : '',
                            includeInAvailableCash: checked
                              ? false
                              : chitForm.includeInAvailableCash,
                          });
                        }}
                      />
                      <span>
                        <strong>Already received money</strong> (Auction lifted — unlocks Received
                        Amount)
                      </span>
                    </label>

                    {chitForm.alreadyReceived && (
                      <div className="form-row-2">
                        <label>
                          Received Amount (After Reduction &amp; Commission, ₹) *
                          <input
                            required
                            type="number"
                            step="0.01"
                            inputMode="decimal"
                            min="0"
                            value={chitForm.receivedAmount}
                            onChange={(e) =>
                              setChitForm({ ...chitForm, receivedAmount: e.target.value })
                            }
                            placeholder="e.g., 167000"
                          />
                        </label>
                        <label>
                          Received Date (Optional)
                          <input
                            type="date"
                            value={chitForm.receivedDate}
                            onChange={(e) =>
                              setChitForm({ ...chitForm, receivedDate: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    )}

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        margin: 0,
                        opacity: chitForm.alreadyReceived ? 0.6 : 1,
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={chitForm.alreadyReceived}
                        checked={chitForm.includeInAvailableCash && !chitForm.alreadyReceived}
                        onChange={(e) =>
                          setChitForm({
                            ...chitForm,
                            includeInAvailableCash: e.target.checked,
                          })
                        }
                      />
                      <span className="muted-sm">
                        Count accumulated chit savings as Available Cash{' '}
                        {chitForm.alreadyReceived
                          ? '(Disabled — prize already taken / past cashflow)'
                          : '(Only check for future / un-taken savings chits)'}
                      </span>
                    </label>
                  </div>

                  {/* Monthwise Auction Due Navigator */}
                  <div
                    style={{
                      border: '1px solid var(--border, #e2e8f0)',
                      borderRadius: 12,
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 13.5 }}>
                          Monthwise Auction Due Entry
                        </strong>
                        <div className="muted-sm">
                          {isFutureChit
                            ? 'Future chit: enter Month 1 due now, then log consecutive months as auctions happen.'
                            : 'Navigate month by month (M1..M' +
                              tenureNum +
                              ') to enter exact auction due amounts paid.'}
                        </div>
                      </div>
                      <span className="badge badge-indigo">
                        {enteredCount}/{tenureNum} months · Sum {formatINR(enteredSum)}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        className="btn-secondary-sm"
                        disabled={chitForm.selectedMonthIdx <= 1}
                        onClick={() =>
                          setChitForm((prev) => ({
                            ...prev,
                            selectedMonthIdx: Math.max(1, prev.selectedMonthIdx - 1),
                          }))
                        }
                      >
                        <ChevronLeft size={14} /> Prev
                      </button>

                      <select
                        value={chitForm.selectedMonthIdx}
                        onChange={(e) =>
                          setChitForm({
                            ...chitForm,
                            selectedMonthIdx: Number(e.target.value) || 1,
                          })
                        }
                        style={{ flex: 1, maxWidth: 260 }}
                      >
                        {chitForm.monthlyDues.map((slot) => (
                          <option key={slot.monthIndex} value={slot.monthIndex}>
                            Month {slot.monthIndex} — {formatMonthLabel(slot.month)}
                            {slot.dueAmount > 0 ? ` (${formatINR(slot.dueAmount)})` : ''}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        className="btn-secondary-sm"
                        disabled={chitForm.selectedMonthIdx >= tenureNum}
                        onClick={() =>
                          setChitForm((prev) => ({
                            ...prev,
                            selectedMonthIdx: Math.min(tenureNum, prev.selectedMonthIdx + 1),
                          }))
                        }
                      >
                        Next <ChevronRight size={14} />
                      </button>
                    </div>

                    {activeSlot && (
                      <div className="form-row-2" style={{ alignItems: 'end' }}>
                        <label style={{ margin: 0 }}>
                          Month {activeSlot.monthIndex} Due ({formatMonthLabel(activeSlot.month)}, ₹)
                          <input
                            type="number"
                            step="0.01"
                            inputMode="decimal"
                            min="0"
                            value={activeSlot.dueAmount > 0 ? String(activeSlot.dueAmount) : ''}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              updateActiveMonthDue(activeSlot.monthIndex, {
                                dueAmount: val,
                                isPaid: val > 0 ? true : activeSlot.isPaid,
                              });
                            }}
                            placeholder={
                              baseShare > 0
                                ? `e.g., ${Math.round(baseShare * 0.935)}`
                                : 'e.g., 9350'
                            }
                          />
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              margin: 0,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(activeSlot.isPaid)}
                              onChange={(e) =>
                                updateActiveMonthDue(activeSlot.monthIndex, {
                                  isPaid: e.target.checked,
                                })
                              }
                            />
                            <span>Paid</span>
                          </label>
                          {activeSlot.monthIndex < tenureNum && (
                            <button
                              type="button"
                              className="btn-primary-sm"
                              onClick={() =>
                                setChitForm((prev) => ({
                                  ...prev,
                                  selectedMonthIdx: Math.min(
                                    tenureNum,
                                    prev.selectedMonthIdx + 1
                                  ),
                                }))
                              }
                            >
                              Next Month ▶
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {chitForm.alreadyReceived && enteredSum > 0 && (
                      <div className="hint-banner">
                        Profit Summary across all {enteredCount} entered months (Total Dues{' '}
                        <strong>{formatINR(enteredSum)}</strong> vs Received{' '}
                        <strong>{formatINR(receivedNum)}</strong>):{' '}
                        <strong className={liveProfit >= 0 ? 'text-emerald' : 'text-rose'}>
                          {liveProfit >= 0 ? '+' : ''}
                          {formatINR(liveProfit)} ({liveProfitPct >= 0 ? '+' : ''}
                          {liveProfitPct.toFixed(2)}%)
                        </strong>
                      </div>
                    )}
                  </div>

                  <label>
                    Notes (Organizer / Auction Terms)
                    <input
                      value={chitForm.notes}
                      onChange={(e) => setChitForm({ ...chitForm, notes: e.target.value })}
                      placeholder="Optional: organizer contact, 5% commission terms, auction date..."
                    />
                  </label>

                  <div className="modal-actions">
                    <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn-primary">
                      {modal.editItem ? 'Update Chit Fund' : 'Save Chit Fund'}
                    </button>
                  </div>
                </form>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
