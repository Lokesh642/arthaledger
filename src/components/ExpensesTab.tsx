import React, { useMemo, useState } from 'react';
import {
  Bike,
  Fuel,
  Gauge,
  Mail,
  MapPin,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sliders,
  Trash2,
  Utensils,
  Wrench,
} from 'lucide-react';
import { computeOtherExpensesSummary, formatINR, formatMonthLabel } from '../../shared/financeEngine';
import { connectGoogleDrive } from '../services/googleDriveSync';
import { syncGmailInboxReceipts, type GmailSyncProgress } from '../services/gmailReceiptSync';
import {
  isNativeAndroidSmsSupported,
  parseAndDedupPastedSmsText,
  syncAndroidSmsReceipts,
  syncCombinedGmailAndSmsReceipts,
} from '../services/smsReceiptSync';
import type {
  CollectionName,
  FinancialReport,
  Ledger,
  OtherExpenseItem,
  QuickCommerceOrderItem,
  UserProfile,
} from '../types/finance';
import { DonutBreakdown } from './Charts';
import { QuickCommerceTab } from './QuickCommerceTab';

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
  onBulkAddQc: (items: Array<Omit<QuickCommerceOrderItem, 'id'>>) => Promise<void>;
  onGmailImport: (payload: {
    uniqueQuickCommerce: Array<Record<string, unknown>>;
    uniqueOtherExpenses: Array<Record<string, unknown>>;
    skippedDuplicates: number;
    scannedEmails: number;
    totalMatched: number;
    syncedAt: string;
    source?: 'gmail' | 'sms' | 'combined';
    smsTotalMatched?: number;
  }) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
}

const EXPENSE_COLORS: Record<string, string> = {
  'Bike Maintenance': '#f59e0b',
  Fuel: '#fb923c',
  'Rides (Rapido / Ola)': '#06b6d4',
  'Online Shopping': '#ec4899',
  'Travel & Commute': '#38bdf8',
  'Trips & Holidays': '#a855f7',
  'Utilities & Bills': '#10b981',
  'Shopping & Other': '#64748b',
};

export const ExpensesTab: React.FC<Props> = ({
  ledger,
  report,
  onUpdateProfile,
  onAdd,
  onUpdate,
  onBulkAddQc,
  onGmailImport,
  onDelete,
}) => {
  const [view, setView] = useState<'lifestyle' | 'quickcommerce'>('lifestyle');
  const [selectedMonth, setSelectedMonth] = useState<string>(report.activeMonth);
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [editingExpense, setEditingExpense] = useState<OtherExpenseItem | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);

  const [gmailBusy, setGmailBusy] = useState(false);
  const [gmailProgress, setGmailProgress] = useState<GmailSyncProgress | null>(null);
  const [gmailStatus, setGmailStatus] = useState<string | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [showSmsPaste, setShowSmsPaste] = useState(false);
  const [smsPasteDraft, setSmsPasteDraft] = useState('');
  const androidSmsSupported = isNativeAndroidSmsSupported();

  const [budgetDraft, setBudgetDraft] = useState({
    quickCommerce: String(ledger.profile.categoryBudgets?.quickCommerce || 4500),
    bikeAndFuel: String(ledger.profile.categoryBudgets?.bikeAndFuel || 5500),
    travelAndTrips: String(ledger.profile.categoryBudgets?.travelAndTrips || 6000),
    nextServiceIntervalKm: String(ledger.profile.nextServiceIntervalKm || 3500),
  });

  const [form, setForm] = useState({
    title: '',
    category: 'Bike Maintenance' as OtherExpenseItem['category'],
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
    odometerKm: '',
  });

  const expenses = useMemo(
    () => (ledger.otherExpenses || []).filter((x) => !x.deletedAt),
    [ledger.otherExpenses]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>([report.activeMonth]);
    for (const e of expenses) {
      if (e.date?.length >= 7) set.add(e.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [expenses, report.activeMonth]);

  const summary = useMemo(
    () => computeOtherExpensesSummary(expenses, selectedMonth || undefined),
    [expenses, selectedMonth]
  );

  const visibleExpenses = useMemo(() => {
    return expenses
      .filter((e) => (!selectedMonth ? true : e.date.startsWith(selectedMonth)))
      .filter((e) => (catFilter === 'ALL' ? true : e.category === catFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, selectedMonth, catFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<OtherExpenseItem, 'id'>>('otherExpenses', {
      title: form.title.trim(),
      category: form.category,
      amount: Number(form.amount) || 0,
      date: form.date,
      notes: form.notes.trim(),
      odometerKm: form.odometerKm ? Number(form.odometerKm) : undefined,
    });
    setForm({ ...form, title: '', amount: '', notes: '', odometerKm: '' });
  };

  const handleUpdateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;
    await onUpdate<OtherExpenseItem>('otherExpenses', editingExpense.id, {
      title: editingExpense.title.trim(),
      category: editingExpense.category,
      amount: Number(editingExpense.amount) || 0,
      date: editingExpense.date,
      notes: editingExpense.notes?.trim() || '',
      odometerKm: editingExpense.odometerKm ? Number(editingExpense.odometerKm) : undefined,
    });
    setEditingExpense(null);
  };

  const handleSaveBudgets = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProfile({
      categoryBudgets: {
        quickCommerce: Number(budgetDraft.quickCommerce) || 0,
        bikeAndFuel: Number(budgetDraft.bikeAndFuel) || 0,
        travelAndTrips: Number(budgetDraft.travelAndTrips) || 0,
      },
      nextServiceIntervalKm: Number(budgetDraft.nextServiceIntervalKm) || 3500,
    });
    setBudgetModalOpen(false);
  };

  const slices = Object.entries(summary.byCategory).map(([label, value]) => ({
    label,
    value,
    color: EXPENSE_COLORS[label] || '#64748b',
  }));

  const salaryPct =
    report.cashflow.monthlyIncome > 0
      ? (summary.totalSpend / report.cashflow.monthlyIncome) * 100
      : 0;

  const serviceInterval = ledger.profile.nextServiceIntervalKm || 3500;
  const nextServiceKm =
    summary.latestServiceOdometerKm !== null
      ? summary.latestServiceOdometerKm + serviceInterval
      : null;

  const handleGmailSync = async (mode: 'full' | 'recent') => {
    try {
      setGmailBusy(true);
      setGmailError(null);
      setGmailStatus(null);
      const res = await syncGmailInboxReceipts(ledger, {
        mode,
        onProgress: (p) => setGmailProgress(p),
      });
      await onGmailImport({ ...res, source: 'gmail' });
      const addedTotal = res.uniqueQuickCommerce.length + res.uniqueOtherExpenses.length;
      setGmailStatus(
        `Gmail: Scanned ${res.scannedEmails} new emails (${res.totalMatched} matched): imported ${addedTotal} transactions (${res.uniqueQuickCommerce.length} Swiggy/Zomato/Zepto, ${res.uniqueOtherExpenses.length} Shopping/Rides/Other) and skipped ${res.skippedDuplicates} duplicates.`
      );
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Gmail sync failed');
    } finally {
      setGmailBusy(false);
      setGmailProgress(null);
    }
  };

  const handleSmsSync = async (mode: 'full' | 'recent') => {
    try {
      setGmailBusy(true);
      setGmailError(null);
      setGmailStatus(null);
      const res = await syncAndroidSmsReceipts(ledger, { mode });
      await onGmailImport({
        uniqueQuickCommerce: res.uniqueQuickCommerce,
        uniqueOtherExpenses: res.uniqueOtherExpenses,
        skippedDuplicates: res.skippedDuplicates,
        scannedEmails: 0,
        totalMatched: ledger.meta?.gmailScannedCount || 0,
        syncedAt: res.syncedAt,
        source: 'sms',
        smsTotalMatched: res.matchedSms,
      });
      const addedTotal = res.uniqueQuickCommerce.length + res.uniqueOtherExpenses.length;
      setGmailStatus(
        `Mobile SMS: Scanned ${res.scannedSms} SMS messages (${res.matchedSms} matched): imported ${addedTotal} transactions and skipped ${res.skippedDuplicates} duplicates via Txn ID & amount matching.`
      );
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Mobile SMS scan failed');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleCombinedSync = async (mode: 'full' | 'recent') => {
    try {
      setGmailBusy(true);
      setGmailError(null);
      setGmailStatus(null);
      const res = await syncCombinedGmailAndSmsReceipts(ledger, {
        mode,
        onProgress: (p) => setGmailProgress(p),
      });
      await onGmailImport({
        uniqueQuickCommerce: res.uniqueQuickCommerce,
        uniqueOtherExpenses: res.uniqueOtherExpenses,
        skippedDuplicates: res.skippedDuplicates,
        scannedEmails: res.scannedEmails,
        totalMatched: res.totalMatched,
        syncedAt: res.syncedAt,
        source: 'combined',
        smsTotalMatched: res.matchedSms,
      });
      const addedTotal = res.uniqueQuickCommerce.length + res.uniqueOtherExpenses.length;
      setGmailStatus(
        `Combined Sync: Checked ${res.scannedEmails} emails + ${res.scannedSms} mobile SMS messages. Imported ${addedTotal} unique transactions and skipped ${res.skippedDuplicates} duplicates.`
      );
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Combined Gmail + SMS sync failed');
    } finally {
      setGmailBusy(false);
      setGmailProgress(null);
    }
  };

  const handlePasteSmsImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsPasteDraft.trim()) return;
    const res = parseAndDedupPastedSmsText(smsPasteDraft, ledger);
    await onGmailImport({
      uniqueQuickCommerce: res.uniqueQuickCommerce,
      uniqueOtherExpenses: res.uniqueOtherExpenses,
      skippedDuplicates: res.skippedDuplicates,
      scannedEmails: 0,
      totalMatched: ledger.meta?.gmailScannedCount || 0,
      syncedAt: res.syncedAt,
      source: 'sms',
      smsTotalMatched: res.matchedSms,
    });
    const addedTotal = res.uniqueQuickCommerce.length + res.uniqueOtherExpenses.length;
    setGmailStatus(
      `SMS Text Import: Parsed ${res.matchedSms} alerts from ${res.scannedSms} lines, imported ${addedTotal} unique transactions, and skipped ${res.skippedDuplicates} duplicates.`
    );
    setSmsPasteDraft('');
    setShowSmsPaste(false);
  };

  return (
    <div className="tab-stack">
      {/* Gmail & Mobile SMS Auto-Sync Card */}
      <section className="card dedup-banner">
        <div className="card-header" style={{ marginBottom: 8 }}>
          <div className="title-with-icon">
            <Mail size={18} className="icon-emerald" />
            <div>
              <h3>Gmail &amp; Mobile SMS Transaction Auto-Sync</h3>
              <p className="muted-sm">
                Tracks Swiggy, Zomato, Zepto, Amazon, Flipkart, Myntra, Rapido, Ola &amp; UPI/Bank
                debits while excluding credit card bills (e.g. Amazon Pay ICICI) and deduplicating
                by Txn ID, Order ID &amp; amount.
                {ledger.meta?.gmailLastSyncedAt && (
                  <> Gmail: {new Date(ledger.meta.gmailLastSyncedAt).toLocaleString()} ·</>
                )}
                {ledger.meta?.smsLastSyncedAt && (
                  <> SMS: {new Date(ledger.meta.smsLastSyncedAt).toLocaleString()}</>
                )}
              </p>
            </div>
          </div>
          <div className="add-btn-group">
            {androidSmsSupported && (
              <button
                type="button"
                className="btn-primary-sm"
                disabled={gmailBusy}
                onClick={() => handleCombinedSync('full')}
              >
                <RefreshCw size={13} className={gmailBusy ? 'spin' : ''} /> Sync Gmail + Mobile SMS
              </button>
            )}
            <button
              type="button"
              className={androidSmsSupported ? 'btn-outline-sm' : 'btn-primary-sm'}
              disabled={gmailBusy}
              onClick={() => handleGmailSync('full')}
            >
              <Mail size={13} /> Scan Full Gmail
            </button>
            {ledger.meta?.gmailLastSyncedAt && (
              <button
                type="button"
                className="btn-outline-sm"
                disabled={gmailBusy}
                onClick={() => handleGmailSync('recent')}
              >
                Sync New Emails
              </button>
            )}
            {androidSmsSupported ? (
              <button
                type="button"
                className="btn-outline-sm"
                disabled={gmailBusy}
                onClick={() => handleSmsSync(ledger.meta?.smsLastSyncedAt ? 'recent' : 'full')}
              >
                <MessageSquareText size={13} />{' '}
                {ledger.meta?.smsLastSyncedAt ? 'Sync Mobile SMS' : 'Scan Full SMS Inbox'}
              </button>
            ) : (
              <button
                type="button"
                className="btn-outline-sm"
                disabled={gmailBusy}
                onClick={() => setShowSmsPaste((v) => !v)}
              >
                <MessageSquareText size={13} /> {showSmsPaste ? 'Hide SMS Paste' : 'Paste Mobile SMS'}
              </button>
            )}
          </div>
        </div>

        {showSmsPaste && !androidSmsSupported && (
          <form onSubmit={handlePasteSmsImport} className="modal-form" style={{ marginTop: 10 }}>
            <textarea
              rows={3}
              placeholder="Paste bank/UPI SMS messages (one per line or blank-line separated, optional YYYY-MM-DD date). Duplicates vs Gmail are automatically skipped via Txn ID + amount."
              value={smsPasteDraft}
              onChange={(e) => setSmsPasteDraft(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="submit" className="btn-primary-sm">
                Import &amp; Deduplicate SMS
              </button>
            </div>
          </form>
        )}

        {gmailProgress && (
          <div className="pill-neutral tabular" style={{ marginTop: 4 }}>
            {gmailProgress.phase === 'listing'
              ? `Finding matching inbox emails (${gmailProgress.processed} found)...`
              : `Scanning ${gmailProgress.processed} / ${gmailProgress.total} emails (${gmailProgress.importedSoFar} receipts parsed)...`}
          </div>
        )}
        {gmailStatus && (
          <div className="pill-good" style={{ marginTop: 8 }}>
            {gmailStatus}
          </div>
        )}
        {gmailError && (
          <div className="inline-alert warning" style={{ marginTop: 8 }}>
            <span style={{ flex: 1 }}>{gmailError}</span>
            {!/sms/i.test(gmailError) && (
              <button
                type="button"
                className="btn-primary-sm"
                onClick={async () => {
                  try {
                    await connectGoogleDrive(true);
                    setGmailError(null);
                    setGmailStatus('Gmail permission granted! Click Scan Full Gmail now.');
                  } catch (e) {
                    setGmailError(e instanceof Error ? e.message : 'Permission grant failed');
                  }
                }}
              >
                Grant Gmail Access
              </button>
            )}
          </div>
        )}
      </section>

      {/* Sub-view Switcher + Budget Caps Button */}
      <div className="action-toolbar">
        <div className="filter-pills">
          <button
            className={`filter-pill ${view === 'lifestyle' ? 'active' : ''}`}
            onClick={() => setView('lifestyle')}
          >
            <Bike size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Bike, Fuel, Travel &amp; Trips ({formatINR(report.otherExpenses.totalSpend)})
          </button>
          <button
            className={`filter-pill ${view === 'quickcommerce' ? 'active' : ''}`}
            onClick={() => setView('quickcommerce')}
          >
            <Utensils size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Swiggy &amp; Zepto ({formatINR(report.quickCommerce.totalSpend)})
          </button>
        </div>

        <button
          className="btn-outline-sm"
          onClick={() => {
            setBudgetDraft({
              quickCommerce: String(ledger.profile.categoryBudgets?.quickCommerce || 0),
              bikeAndFuel: String(ledger.profile.categoryBudgets?.bikeAndFuel || 0),
              travelAndTrips: String(ledger.profile.categoryBudgets?.travelAndTrips || 0),
              nextServiceIntervalKm: String(ledger.profile.nextServiceIntervalKm || 3500),
            });
            setBudgetModalOpen(true);
          }}
        >
          <Sliders size={14} /> Monthly Budget Caps
        </button>
      </div>

      {/* Budget Guards Strip */}
      <section className="card">
        <div className="salary-benchmark-grid">
          {report.budgets.map((b) => {
            const barPct = b.budget > 0 ? Math.min(100, b.pct) : 0;
            const color =
              b.status === 'over' ? '#e11d48' : b.status === 'warning' ? '#f59e0b' : '#10b981';
            return (
              <div key={b.key} className="salary-bench-item">
                <div className="pillar-labels">
                  <span>{b.label} Cap</span>
                  <strong className="tabular">
                    {formatINR(b.spent)} / {b.budget > 0 ? formatINR(b.budget) : 'No cap'}
                  </strong>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${barPct}%`, backgroundColor: color }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {view === 'quickcommerce' ? (
        <QuickCommerceTab
          ledger={ledger}
          report={report}
          onAdd={onAdd}
          onUpdate={onUpdate}
          onBulkAdd={onBulkAddQc}
          onDelete={onDelete}
        />
      ) : (
        <>
          {/* KPI Strip */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-head">
                <span>Bike Maintenance</span>
                <Wrench size={17} className="icon-amber" />
              </div>
              <div className="kpi-value tabular">
                {formatINR(summary.byCategory['Bike Maintenance'] || 0)}
              </div>
              <div className="kpi-sub">
                {nextServiceKm
                  ? `Next service due ~${nextServiceKm.toLocaleString('en-IN')} km`
                  : 'Log odometer km to track service'}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-head">
                <span>Fuel</span>
                <Fuel size={17} className="icon-orange" />
              </div>
              <div className="kpi-value tabular">{formatINR(summary.byCategory['Fuel'] || 0)}</div>
              <div className="kpi-sub">
                Petrol &amp; rides ({selectedMonth ? formatMonthLabel(selectedMonth) : 'All'})
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-head">
                <span>Shopping &amp; Rides</span>
                <ShoppingBag size={17} className="icon-indigo" />
              </div>
              <div className="kpi-value tabular">
                {formatINR(summary.onlineShoppingTotal + summary.ridesTotal)}
              </div>
              <div className="kpi-sub">
                Amazon/Flipkart/Myntra {formatINR(summary.onlineShoppingTotal)} · Rapido/Ola{' '}
                {formatINR(summary.ridesTotal)}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-head">
                <span>Total Other Expenses</span>
                <MapPin size={17} className="icon-sky" />
              </div>
              <div className="kpi-value tabular">{formatINR(summary.totalSpend)}</div>
              <div className="kpi-sub">
                {summary.count} entries · {salaryPct.toFixed(1)}% of salary
              </div>
            </div>
          </div>

          {/* Add Expense + Breakdown */}
          <div className="two-col-grid">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>Log Bike, Fuel, Travel &amp; Other Expense</h2>
                  <p className="muted-sm">
                    Automatically factored into your Salary &amp; Stability Report
                  </p>
                </div>
              </div>
              <form onSubmit={handleAdd} className="modal-form">
                <div className="form-row-2">
                  <label>
                    Category
                    <select
                      value={form.category}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          category: e.target.value as OtherExpenseItem['category'],
                        })
                      }
                    >
                      <option value="Bike Maintenance">Bike Maintenance</option>
                      <option value="Fuel">Fuel</option>
                      <option value="Rides (Rapido / Ola)">Rides (Rapido / Ola)</option>
                      <option value="Online Shopping">Online Shopping (Amazon/Flipkart/Myntra)</option>
                      <option value="Travel & Commute">Travel &amp; Commute</option>
                      <option value="Trips & Holidays">Trips &amp; Holidays</option>
                      <option value="Utilities & Bills">Utilities &amp; Bills</option>
                      <option value="Shopping & Other">Shopping &amp; Other</option>
                    </select>
                  </label>
                  <label>
                    Amount (₹)
                    <input
                      required
                      type="number"
                      min="1"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    />
                  </label>
                </div>

                <label>
                  Title / Description
                  <input
                    required
                    placeholder="e.g., Bike Chain & Oil Service / HP Petrol / Goa Trip"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </label>

                <div className="form-row-3">
                  <label>
                    Date
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                    />
                  </label>
                  <label>
                    Odometer (km, opt.)
                    <input
                      type="number"
                      min="0"
                      placeholder="14200"
                      value={form.odometerKm}
                      onChange={(e) => setForm({ ...form, odometerKm: e.target.value })}
                    />
                  </label>
                  <label>
                    Notes (Optional)
                    <input
                      placeholder="Split stay / Oil change"
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    />
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn-primary">
                    <Plus size={15} /> Add Expense
                  </button>
                </div>
              </form>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2>Expense Category Breakdown</h2>
                  <p className="muted-sm">
                    {salaryPct.toFixed(1)}% of monthly income ({formatMonthLabel(selectedMonth || undefined)})
                  </p>
                </div>
                {summary.latestServiceOdometerKm && (
                  <span className="pill-neutral">
                    <Gauge size={13} /> Last Service: {summary.latestServiceOdometerKm.toLocaleString('en-IN')} km
                  </span>
                )}
              </div>
              <DonutBreakdown
                slices={slices}
                centerLabel={formatMonthLabel(selectedMonth || undefined)}
                centerValue={formatINR(summary.totalSpend)}
              />
            </section>
          </div>

          {/* Expense Log */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3>Expense Log ({visibleExpenses.length})</h3>
                <p className="muted-sm">Track vehicle upkeep, fuel burn &amp; trip spending</p>
              </div>
              <div className="filter-controls">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="compact-select"
                >
                  <option value="">All Months</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="compact-select"
                >
                  <option value="ALL">All Categories</option>
                  <option value="Bike Maintenance">Bike Maintenance</option>
                  <option value="Fuel">Fuel</option>
                  <option value="Rides (Rapido / Ola)">Rides (Rapido / Ola)</option>
                  <option value="Online Shopping">Online Shopping</option>
                  <option value="Travel & Commute">Travel &amp; Commute</option>
                  <option value="Trips & Holidays">Trips &amp; Holidays</option>
                  <option value="Utilities & Bills">Utilities &amp; Bills</option>
                  <option value="Shopping & Other">Shopping &amp; Other</option>
                </select>
              </div>
            </div>

            {visibleExpenses.length === 0 ? (
              <p className="empty-state">No expenses logged for this filter.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table responsive-cards">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Category</th>
                      <th>Description</th>
                      <th>Amount</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleExpenses.map((exp) => (
                      <tr key={exp.id}>
                        <td data-label="Date" className="tabular">
                          {exp.date}
                        </td>
                        <td data-label="Category">
                          <span className="pill-neutral">{exp.category}</span>
                        </td>
                        <td data-label="Description">
                          <strong>{exp.title}</strong>
                          {(exp.notes || exp.odometerKm || exp.transactionId || exp.orderRef) && (
                            <div className="muted-xs">
                              {exp.odometerKm ? `${exp.odometerKm.toLocaleString('en-IN')} km · ` : ''}
                              {exp.notes}
                              {!exp.notes?.includes('Txn ') && exp.transactionId
                                ? ` · Txn ${exp.transactionId}`
                                : ''}
                              {exp.orderRef ? ` · Order ${exp.orderRef}` : ''}
                            </div>
                          )}
                        </td>
                        <td data-label="Amount" className="tabular">
                          <strong>{formatINR(exp.amount)}</strong>
                        </td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <button
                              className="icon-btn"
                              title="Edit expense"
                              onClick={() => setEditingExpense({ ...exp })}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              className="icon-btn-danger"
                              onClick={() => onDelete('otherExpenses', exp.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Edit Expense Modal */}
      {editingExpense && (
        <div className="modal-backdrop" onClick={() => setEditingExpense(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleUpdateExpense} className="modal-form">
              <h3>Edit Expense</h3>
              <div className="form-row-2">
                <label>
                  Category
                  <select
                    value={editingExpense.category}
                    onChange={(e) =>
                      setEditingExpense({
                        ...editingExpense,
                        category: e.target.value as OtherExpenseItem['category'],
                      })
                    }
                  >
                    <option value="Bike Maintenance">Bike Maintenance</option>
                    <option value="Fuel">Fuel</option>
                    <option value="Rides (Rapido / Ola)">Rides (Rapido / Ola)</option>
                    <option value="Online Shopping">Online Shopping</option>
                    <option value="Travel & Commute">Travel &amp; Commute</option>
                    <option value="Trips & Holidays">Trips &amp; Holidays</option>
                    <option value="Utilities & Bills">Utilities &amp; Bills</option>
                    <option value="Shopping & Other">Shopping &amp; Other</option>
                  </select>
                </label>
                <label>
                  Amount (₹)
                  <input
                    required
                    type="number"
                    min="1"
                    value={editingExpense.amount}
                    onChange={(e) =>
                      setEditingExpense({ ...editingExpense, amount: Number(e.target.value) || 0 })
                    }
                  />
                </label>
              </div>
              <label>
                Description
                <input
                  required
                  value={editingExpense.title}
                  onChange={(e) => setEditingExpense({ ...editingExpense, title: e.target.value })}
                />
              </label>
              <div className="form-row-3">
                <label>
                  Date
                  <input
                    type="date"
                    value={editingExpense.date}
                    onChange={(e) => setEditingExpense({ ...editingExpense, date: e.target.value })}
                  />
                </label>
                <label>
                  Odometer (km)
                  <input
                    type="number"
                    min="0"
                    value={editingExpense.odometerKm || ''}
                    onChange={(e) =>
                      setEditingExpense({
                        ...editingExpense,
                        odometerKm: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                  />
                </label>
                <label>
                  Notes
                  <input
                    value={editingExpense.notes || ''}
                    onChange={(e) => setEditingExpense({ ...editingExpense, notes: e.target.value })}
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setEditingExpense(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Update Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Monthly Budget Caps Modal */}
      {budgetModalOpen && (
        <div className="modal-backdrop" onClick={() => setBudgetModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleSaveBudgets} className="modal-form">
              <h3>Monthly Budget Caps &amp; Service Interval</h3>
              <label>
                Swiggy &amp; Zepto Monthly Cap (₹)
                <input
                  type="number"
                  min="0"
                  value={budgetDraft.quickCommerce}
                  onChange={(e) =>
                    setBudgetDraft({ ...budgetDraft, quickCommerce: e.target.value })
                  }
                />
              </label>
              <label>
                Bike Maintenance &amp; Fuel Cap (₹)
                <input
                  type="number"
                  min="0"
                  value={budgetDraft.bikeAndFuel}
                  onChange={(e) =>
                    setBudgetDraft({ ...budgetDraft, bikeAndFuel: e.target.value })
                  }
                />
              </label>
              <label>
                Travel &amp; Trips Cap (₹)
                <input
                  type="number"
                  min="0"
                  value={budgetDraft.travelAndTrips}
                  onChange={(e) =>
                    setBudgetDraft({ ...budgetDraft, travelAndTrips: e.target.value })
                  }
                />
              </label>
              <label>
                Bike Service Interval (km)
                <input
                  type="number"
                  min="500"
                  step="500"
                  value={budgetDraft.nextServiceIntervalKm}
                  onChange={(e) =>
                    setBudgetDraft({ ...budgetDraft, nextServiceIntervalKm: e.target.value })
                  }
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setBudgetModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Caps
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
