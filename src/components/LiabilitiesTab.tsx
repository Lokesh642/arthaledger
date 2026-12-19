import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  CreditCard,
  Home,
  Landmark,
  Link2,
  Mail,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  computeChitFundItemSummary,
  computeLoanPrincipalRemaining,
  computeRemainingMonths,
  findDuplicateCreditCardBillIds,
  formatINR,
  formatMonthLabel,
  formatOrdinalDay,
  isPolicyDueCurrentOrNextMonth,
  normalizePremiumPolicy,
} from '../../shared/financeEngine';
import { scanGmailCreditCardStatements } from '../services/gmailReceiptSync';
import { connectGoogleDrive } from '../services/googleDriveSync';
import type {
  ActiveTab,
  ChitFundItem,
  CollectionName,
  CreditCardBillItem,
  FinancialReport,
  FriendLedgerItem,
  Ledger,
  PremiumItem,
  ProductEmiItem,
} from '../types/finance';
import { ChitFundModal } from './ChitFundModal';
import { PolicyModal } from './PolicyModal';
import { LiabilityModals, type LiabilityModalState } from './liabilities/LiabilityModals';
import { LoanPrepaymentCard } from './liabilities/LoanPrepaymentCard';

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
  onStampCcSync?: (syncedAt: string, scannedCount: number) => Promise<void>;
  onDriveAuthChanged?: () => void;
  onNavigate?: (tab: ActiveTab) => void;
}

type LiabilitySubTab =
  | 'all'
  | 'creditCards'
  | 'productEmis'
  | 'loans'
  | 'rent'
  | 'premiums'
  | 'chits'
  | 'friends';

export const LiabilitiesTab: React.FC<Props> = ({
  ledger,
  report,
  onAdd,
  onUpdate,
  onDelete,
  onStampCcSync,
  onDriveAuthChanged,
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<LiabilitySubTab>('all');
  const [modal, setModal] = useState<LiabilityModalState>(null);
  const [chitModal, setChitModal] = useState<{
    editItem?: ChitFundItem;
    initialMonthIdx?: number;
  } | null>(null);
  const [policyModal, setPolicyModal] = useState<{
    editItem?: PremiumItem;
  } | null>(null);
  const [ccMonthFilter, setCcMonthFilter] = useState<string>('active');
  const [showZeroCc, setShowZeroCc] = useState(false);
  const [lastCcScanMode, setLastCcScanMode] = useState<'auto' | 'full' | 'recent'>('recent');

  const [ccScanBusy, setCcScanBusy] = useState(false);
  const [ccScanError, setCcScanError] = useState<string | null>(null);
  const [ccScanMeta, setCcScanMeta] = useState<{
    syncedAt: string;
    scannedEmails: number;
    isHistoricalInitialSync: boolean;
  } | null>(null);
  const [ccDrafts, setCcDrafts] = useState<
    Array<{
      selected: boolean;
      sourceMessageId: string;
      existingBillIdToUpdate?: string;
      savedCardId: string;
      cardName: string;
      cardLast4: string;
      statementAmount: string;
      friendCoveredAmount: string;
      friendName: string;
      minimumDue: string;
      amountInPdf?: boolean;
      isPaid?: boolean;
      paymentSource?: string;
      billingMonth: string;
      dueDate: string;
      subject: string;
    }>
  >([]);
  const [ccImportOpen, setCcImportOpen] = useState(false);

  const { liabilities } = report;
  const dedup = liabilities.deduplication;
  const utilization = liabilities.creditUtilization;

  const savedCards = (ledger.savedCreditCards || []).filter((x) => !x.deletedAt);
  const activeBills = ledger.creditCardBills.filter((x) => !x.deletedAt);
  const duplicateBillIds = findDuplicateCreditCardBillIds(activeBills);
  const activeEmis = ledger.productEmis.filter((x) => !x.deletedAt);
  const activeLoans = ledger.loans.filter((x) => !x.deletedAt);
  const activeRents = ledger.rents.filter((x) => !x.deletedAt);
  const activePremiums = ledger.premiums.filter((x) => !x.deletedAt);
  const dueInsurancePolicies = activePremiums.filter((p) => isPolicyDueCurrentOrNextMonth(p));
  const activeChits = (ledger.chitFunds || []).filter((x) => !x.deletedAt);
  const activeFriendTxs = (ledger.friendTransactions || []).filter((x) => !x.deletedAt);
  const friendsYouOwe = (report.friends?.byFriend || []).filter((f) => f.netBalance < 0);

  const nowDt = new Date();
  const currentYm = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, '0')}`;
  const nextDt = new Date(nowDt.getFullYear(), nowDt.getMonth() + 1, 1);
  const nextYm = `${nextDt.getFullYear()}-${String(nextDt.getMonth() + 1).padStart(2, '0')}`;

  const ccMonths = useMemo(() => {
    const months = new Set<string>();
    for (const b of activeBills) {
      if (b.billingMonth && /^\d{4}-\d{2}$/.test(b.billingMonth)) {
        months.add(b.billingMonth);
      }
    }
    return Array.from(months).sort().reverse();
  }, [activeBills]);

  const ccMonthlyTrend = useMemo(() => {
    const byMonth = new Map<string, { month: string; yourTotal: number; count: number }>();
    for (const b of activeBills) {
      const m = b.billingMonth || String(b.dueDate || '').slice(0, 7);
      if (!m || !/^\d{4}-\d{2}$/.test(m)) continue;
      const amt = Math.max(0, Number(b.statementAmount) || 0);
      if (amt <= 0) continue;
      const yours = Math.max(0, amt - Math.min(amt, Math.max(0, Number(b.friendCoveredAmount) || 0)));
      const prev = byMonth.get(m) || { month: m, yourTotal: 0, count: 0 };
      prev.yourTotal += yours;
      prev.count += 1;
      byMonth.set(m, prev);
    }
    return Array.from(byMonth.values())
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 6);
  }, [activeBills]);

  const visibleBills = useMemo(() => {
    const filtered = activeBills.filter((bill) => {
      const amt = Number(bill.statementAmount) || 0;
      if (!showZeroCc && amt <= 0) return false;
      const billYm = bill.billingMonth || String(bill.dueDate || '').slice(0, 7);
      const dueYm = String(bill.dueDate || '').slice(0, 7);
      if (ccMonthFilter === 'all') return true;
      if (ccMonthFilter === 'active') {
        return !bill.isPaid || billYm === currentYm || billYm === nextYm || dueYm === currentYm || dueYm === nextYm;
      }
      return billYm === ccMonthFilter;
    });
    return filtered.sort((a, b) => {
      if (Boolean(a.isPaid) !== Boolean(b.isPaid)) return a.isPaid ? 1 : -1;
      const mCmp = String(b.billingMonth || '').localeCompare(String(a.billingMonth || ''));
      if (mCmp !== 0) return mCmp;
      return (Number(b.statementAmount) || 0) - (Number(a.statementAmount) || 0);
    });
  }, [activeBills, ccMonthFilter, currentYm, nextYm, showZeroCc]);

  const visibleYourTotal = useMemo(
    () =>
      visibleBills.reduce((s, b) => {
        const amt = Math.max(0, Number(b.statementAmount) || 0);
        const fr = Math.min(amt, Math.max(0, Number(b.friendCoveredAmount) || 0));
        return s + (amt - fr);
      }, 0),
    [visibleBills]
  );

  const visibleFriendTotal = useMemo(
    () =>
      visibleBills.reduce((s, b) => {
        const amt = Math.max(0, Number(b.statementAmount) || 0);
        return s + Math.min(amt, Math.max(0, Number(b.friendCoveredAmount) || 0));
      }, 0),
    [visibleBills]
  );

  const hiddenCcCount = Math.max(0, activeBills.length - visibleBills.length);

  const handleSettleFriendDebt = async (friendName: string) => {
    const matching = activeFriendTxs.filter(
      (t) =>
        t.status === 'pending' &&
        t.friendName.trim().toLowerCase() === friendName.trim().toLowerCase()
    );
    const settledIso = new Date().toISOString().slice(0, 10);
    for (const item of matching) {
      await onUpdate<FriendLedgerItem>('friendTransactions', item.id, {
        status: 'settled',
        settledDate: settledIso,
      });
    }
  };

  const handleScanCcGmail = async (mode: 'auto' | 'full' | 'recent' = 'auto') => {
    setLastCcScanMode(mode);
    try {
      setCcScanBusy(true);
      setCcScanError(null);
      const scanRes = await scanGmailCreditCardStatements(ledger, { mode });
      setCcScanMeta({
        syncedAt: scanRes.syncedAt,
        scannedEmails: scanRes.scannedEmails,
        isHistoricalInitialSync: scanRes.isHistoricalInitialSync,
      });
      if (scanRes.candidates.length === 0) {
        if (onStampCcSync) {
          await onStampCcSync(scanRes.syncedAt, scanRes.scannedEmails);
        }
        setCcScanError(
          scanRes.mode === 'recent'
            ? 'No new Credit Card statements or CRED confirmations since your last scan.'
            : 'No Credit Card statement or CRED confirmation emails found matching your cards.'
        );
        return;
      }
      const mapped = scanRes.candidates.map((c) => {
        const matchedCard =
          (c.matchedSavedCardId ? savedCards.find((sc) => sc.id === c.matchedSavedCardId) : undefined) ||
          savedCards.find((sc) => c.cardLast4 && sc.last4 === c.cardLast4) ||
          savedCards.find(
            (sc) =>
              sc.cardName &&
              c.cardHint.toLowerCase().includes(sc.cardName.toLowerCase().split(' ')[0])
          );
        const defaultOthers =
          matchedCard?.othersUsageAmount && matchedCard.othersUsageAmount > 0
            ? String(matchedCard.othersUsageAmount)
            : matchedCard?.isActive === false && c.statementAmount > 0
            ? String(c.statementAmount)
            : '0';
        return {
          selected: c.statementAmount > 0,
          sourceMessageId: c.sourceMessageId,
          existingBillIdToUpdate: c.existingBillIdToUpdate,
          savedCardId: matchedCard?.id || '',
          cardName: matchedCard?.cardName || c.cardHint,
          cardLast4: matchedCard?.last4 || c.cardLast4 || '',
          statementAmount: c.statementAmount > 0 ? String(c.statementAmount) : '',
          friendCoveredAmount: defaultOthers,
          friendName: matchedCard?.othersUsageName || '',
          minimumDue: c.minimumDue > 0 ? String(c.minimumDue) : '0',
          amountInPdf: c.amountInPdf,
          isPaid: Boolean(c.isPaid),
          paymentSource: c.paymentSource,
          billingMonth: c.billingMonth,
          dueDate: c.dueDate,
          subject: c.subject,
        };
      });
      setCcDrafts(mapped);
      setCcImportOpen(true);
    } catch (err) {
      onDriveAuthChanged?.();
      setCcScanError(err instanceof Error ? err.message : 'Failed to scan Gmail card bills');
    } finally {
      setCcScanBusy(false);
    }
  };

  const handleCleanupDuplicateBills = async () => {
    for (const id of duplicateBillIds) {
      await onDelete('creditCardBills', id);
    }
  };

  const handleConfirmCcDrafts = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const d of ccDrafts) {
      if (!d.selected) continue;
      const stmt = Number(d.statementAmount) || 0;
      if (stmt <= 0) continue;
      const friendAmt = Math.min(stmt, Math.max(0, Number(d.friendCoveredAmount) || 0));
      const matchedCard = savedCards.find((c) => c.id === d.savedCardId);
      const payload: Omit<CreditCardBillItem, 'id'> = {
        cardName: d.cardName.trim() || 'Credit Card',
        savedCardId: d.savedCardId || undefined,
        cardLast4: d.cardLast4 || undefined,
        statementAmount: stmt,
        friendCoveredAmount: friendAmt > 0 ? friendAmt : undefined,
        friendName: friendAmt > 0 ? d.friendName.trim() || 'Friend' : undefined,
        minimumDue: Number(d.minimumDue) || 0,
        creditLimit: matchedCard?.creditLimit,
        billingMonth: d.billingMonth,
        dueDate: d.dueDate,
        isPaid: Boolean(d.isPaid),
        autoDeduplicateLinkedEmis: true,
        apr: 40,
        sourceMessageId: d.sourceMessageId,
      };
      if (d.existingBillIdToUpdate) {
        await onUpdate<CreditCardBillItem>('creditCardBills', d.existingBillIdToUpdate, payload);
      } else {
        await onAdd<Omit<CreditCardBillItem, 'id'>>('creditCardBills', payload);
      }
    }
    if (ccScanMeta && onStampCcSync) {
      await onStampCcSync(ccScanMeta.syncedAt, ccScanMeta.scannedEmails);
    }
    setCcImportOpen(false);
    setCcDrafts([]);
  };

  const handleLinkOverlap = async (emiId: string, billId: string, cardName: string) => {
    await onUpdate<ProductEmiItem>('productEmis', emiId, {
      paymentSource: 'credit_card',
      includedInCardBill: true,
      creditCardBillId: billId,
      creditCardName: cardName,
    });
  };

  const showSection = (key: LiabilitySubTab) => subTab === 'all' || subTab === key;

  return (
    <div className="tab-stack">
      {/* Smart Deduplication Explainer Banner */}
      <section className="card dedup-banner">
        <div className="dedup-banner-grid">
          <div>
            <div className="pill-good" style={{ marginBottom: 8 }}>
              <Sparkles size={13} /> Smart Credit Card &amp; Gadget EMI Deduplication Active
            </div>
            <h2>
              Monthly Recurring Liabilities:{' '}
              {formatINR(liabilities.recurringMonthlyLiabilities ?? liabilities.netMonthlyLiabilities)}
              /mo
            </h2>
            <p className="muted-sm">
              Shows your fixed monthly recurring commitments (Loans, Gadget EMIs, Rent, Chits &amp;
              Monthly Insurance) separately from variable unpaid card bills &amp; annual renewals.
            </p>
            {utilization?.overallUtilizationPct !== null && (
              <div style={{ marginTop: 10 }}>
                <span
                  className={
                    utilization.overallUtilizationPct >= 30 ? 'pill-warn' : 'pill-good'
                  }
                >
                  CIBIL Credit Utilization: {utilization.overallUtilizationPct.toFixed(1)}% (Limit{' '}
                  {formatINR(utilization.totalLimit)})
                </span>
              </div>
            )}
            {(report.friends?.netToGiveBack || 0) > 0 && (
              <div style={{ marginTop: 8 }}>
                <span className="pill-warn">
                  <Users size={13} /> Friend Debts (No Due Date):{' '}
                  {formatINR(report.friends.netToGiveBack)}
                </span>
              </div>
            )}
          </div>
          <div className="dedup-math-box tabular">
            <div className="math-row">
              <span>Loans ({activeLoans.length})</span>
              <span>{formatINR(liabilities.loansMonthly)}</span>
            </div>
            {liabilities.productEmisMonthly > 0 && (
              <div className="math-row">
                <span>Gadget EMIs ({activeEmis.length})</span>
                <span>{formatINR(liabilities.productEmisMonthly)}</span>
              </div>
            )}
            {liabilities.rentMonthly > 0 && (
              <div className="math-row">
                <span>Housing &amp; Rent ({activeRents.length})</span>
                <span>{formatINR(liabilities.rentMonthly)}</span>
              </div>
            )}
            {(liabilities.chitsMonthly || 0) > 0 && (
              <div className="math-row">
                <span>Active Chits ({activeChits.filter((c) => computeChitFundItemSummary(c).currentMonthlyDue > 0).length})</span>
                <span>{formatINR(liabilities.chitsMonthly)}</span>
              </div>
            )}
            {(liabilities.insuranceMonthlyOnly || 0) > 0 && (
              <div className="math-row">
                <span>Monthly Insurance Plans</span>
                <span>{formatINR(liabilities.insuranceMonthlyOnly)}</span>
              </div>
            )}
            <div className="math-row math-total">
              <span>Monthly Recurring Total</span>
              <span>
                {formatINR(liabilities.recurringMonthlyLiabilities ?? liabilities.netMonthlyLiabilities)}
              </span>
            </div>
            {(liabilities.unpaidCcNet > 0 ||
              liabilities.insurancePeriodicMonthlyEq > 0 ||
              liabilities.deduplicatedOverlapTotal > 0) && (
              <>
                {liabilities.unpaidCcNet > 0 && (
                  <div className="math-row" style={{ marginTop: 6, opacity: 0.9 }}>
                    <span>+ Unpaid Card Bills (Variable)</span>
                    <span>{formatINR(liabilities.unpaidCcNet)}</span>
                  </div>
                )}
                {liabilities.insurancePeriodicMonthlyEq > 0 && (
                  <div className="math-row" style={{ opacity: 0.9 }}>
                    <span>+ Annual/Periodic Ins. (Mo. Eq.)</span>
                    <span>{formatINR(liabilities.insurancePeriodicMonthlyEq)}</span>
                  </div>
                )}
                {liabilities.deduplicatedOverlapTotal > 0 && (
                  <div className="math-row dedup-minus">
                    <span>− Deduplicated CC-Linked EMIs</span>
                    <span>− {formatINR(liabilities.deduplicatedOverlapTotal)}</span>
                  </div>
                )}
                <div className="math-row" style={{ fontWeight: 700, paddingTop: 4 }}>
                  <span>Full Cycle Outflow (Cashflow)</span>
                  <span>{formatINR(liabilities.netMonthlyLiabilities)}</span>
                </div>
              </>
            )}
          </div>
        </div>

        {dedup.warnings.map((w) => (
          <div key={w.billId} className="inline-alert warning" style={{ marginTop: 12 }}>
            <AlertTriangle size={16} />
            <span>{w.message}</span>
          </div>
        ))}

        {dedup.potentialOverlaps.map((ov) => (
          <div key={ov.emiId} className="inline-alert warning" style={{ marginTop: 12 }}>
            <AlertTriangle size={16} />
            <span style={{ flex: 1 }}>
              <strong>Possible double-count:</strong> {ov.reason}
            </span>
            <button
              className="btn-primary-sm"
              onClick={() => handleLinkOverlap(ov.emiId, ov.billId, ov.cardName)}
            >
              <Link2 size={13} /> Link &amp; Deduplicate ({formatINR(ov.monthlyEmi)}/mo)
            </button>
          </div>
        ))}
      </section>

      {/* Filter Pills + Quick Add Action Bar */}
      <div className="action-toolbar">
        <div className="filter-pills">
          {(
            [
              ['all', 'All'],
              ['creditCards', `Card Bills (${visibleBills.length})`],
              ['productEmis', `Gadget EMIs (${activeEmis.length})`],
              ['loans', `Loans (${activeLoans.length})`],
              ['rent', `Housing (${activeRents.length})`],
              ['premiums', `Insurance Due (${dueInsurancePolicies.length})`],
              ['chits', `Chits (${activeChits.length})`],
              ['friends', `Friends (${friendsYouOwe.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className={`filter-pill ${subTab === id ? 'active' : ''}`}
              onClick={() => setSubTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="add-btn-group">
          <button className="btn-outline-sm" onClick={() => setModal({ kind: 'creditCard' })}>
            <Plus size={14} /> Card Statement
          </button>
          <button className="btn-outline-sm" onClick={() => setModal({ kind: 'productEmi' })}>
            <Plus size={14} /> Gadget EMI
          </button>
          <button className="btn-outline-sm" onClick={() => setModal({ kind: 'loan' })}>
            <Plus size={14} /> Loan
          </button>
          <button className="btn-outline-sm" onClick={() => setModal({ kind: 'rent' })}>
            <Plus size={14} /> Rent
          </button>
          <button className="btn-outline-sm" onClick={() => setChitModal({})}>
            <Plus size={14} /> Chit Fund
          </button>
        </div>
      </div>

      {/* 1. Saved Credit Cards + Credit Card Statements */}
      {showSection('creditCards') && (
        <>
          <section className="card">
            <div className="card-header">
              <div className="title-with-icon">
                <CreditCard size={18} className="icon-indigo" />
                <div>
                  <h3>My Credit Cards Directory ({savedCards.length})</h3>
                  <p className="muted-sm">
                    Save your cards (e.g. Amazon ICICI, unused card) so Gmail bills &amp; friend EMIs
                    map cleanly to the right card
                  </p>
                </div>
              </div>
              <button className="btn-outline-sm" onClick={() => setModal({ kind: 'savedCard' })}>
                <Plus size={14} /> Add Card
              </button>
            </div>
            {savedCards.length === 0 ? (
              <p className="empty-state">
                No cards saved yet — add your credit cards with last 4 digits to enable smart bill
                selection.
              </p>
            ) : (
              <div className="compact-list">
                {savedCards.map((card) => (
                  <div key={card.id} className="compact-item">
                    <div>
                      <strong>
                        {card.cardName} (••{card.last4})
                      </strong>
                      <div className="muted-xs">
                        {card.bankName ? `${card.bankName} · ` : ''}
                        {card.creditLimit ? `Limit ${formatINR(card.creditLimit)} · ` : ''}
                        {card.othersUsageAmount && card.othersUsageAmount > 0
                          ? `Others using ${formatINR(card.othersUsageAmount)}${
                              card.othersUsageName ? ` (${card.othersUsageName})` : ''
                            } · `
                          : ''}
                        <span className={card.isActive === false ? 'text-amber' : 'text-emerald'}>
                          {card.isActive === false ? 'Unused / Friend Usage' : 'Active'}
                        </span>
                        {card.notes ? ` · ${card.notes}` : ''}
                      </div>
                    </div>
                    <div className="compact-right">
                      <button
                        className="icon-btn"
                        title="Edit card"
                        onClick={() => setModal({ kind: 'savedCard', editItem: card })}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-btn-danger"
                        onClick={() => onDelete('savedCreditCards', card.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div className="title-with-icon">
                <CreditCard size={18} className="icon-rose" />
                <div>
                  <h3>Credit Card Statements</h3>
                  <p className="muted-sm">
                    {ccMonthFilter === 'active'
                      ? `Unpaid / Active Due: ${formatINR(liabilities.ccBillsUnpaid)}`
                      : ccMonthFilter === 'all'
                      ? `Visible history total: ${formatINR(visibleYourTotal)}`
                      : `${formatMonthLabel(ccMonthFilter)} share: ${formatINR(visibleYourTotal)}`}
                    {visibleFriendTotal > 0
                      ? ` (${formatINR(visibleFriendTotal)} covered by friends excluded)`
                      : ccMonthFilter === 'active' &&
                        liabilities.ccBillsUnpaid === 0 &&
                        liabilities.ccBillsYourTotal > 0
                      ? ` · Latest cycle settled (${formatINR(liabilities.ccBillsYourTotal)})`
                      : ''}{' '}
                    · Deduplicates linked Gadget EMIs
                  </p>
                </div>
              </div>
              <div className="add-btn-group">
                {duplicateBillIds.length > 0 && (
                  <button
                    className="btn-outline-sm"
                    onClick={handleCleanupDuplicateBills}
                    title="Remove duplicate cards in same billing month and ₹0 PDF placeholders"
                  >
                    Clean Duplicates ({duplicateBillIds.length})
                  </button>
                )}
                {ledger.meta?.ccGmailLastSyncedAt ? (
                  <>
                    <button
                      className="btn-outline-sm"
                      disabled={ccScanBusy}
                      onClick={() => handleScanCcGmail('recent')}
                    >
                      {ccScanBusy ? <RefreshCw size={13} className="spin" /> : <Mail size={13} />}{' '}
                      Sync New Bills
                    </button>
                    <button
                      className="btn-outline-sm"
                      disabled={ccScanBusy}
                      onClick={() => handleScanCcGmail('full')}
                      title="Rescan historical Gmail statements & CRED payments (auto-marked Paid)"
                    >
                      Rescan History
                    </button>
                  </>
                ) : (
                  <button
                    className="btn-outline-sm"
                    disabled={ccScanBusy}
                    onClick={() => handleScanCcGmail('auto')}
                  >
                    {ccScanBusy ? <RefreshCw size={13} className="spin" /> : <Mail size={13} />}{' '}
                    Scan CC History
                  </button>
                )}
                <button className="btn-primary-sm" onClick={() => setModal({ kind: 'creditCard' })}>
                  <Plus size={14} /> Add Statement
                </button>
              </div>
            </div>

            {ccScanError && (
              <div className="inline-alert warning" style={{ marginBottom: 10 }}>
                <span style={{ flex: 1 }}>{ccScanError}</span>
                {/expired|reconnect|401|token|permission|access denied/i.test(ccScanError) && (
                  <button
                    type="button"
                    className="btn-primary-sm"
                    disabled={ccScanBusy}
                    onClick={async () => {
                      try {
                        setCcScanBusy(true);
                        await connectGoogleDrive(true);
                        onDriveAuthChanged?.();
                        await handleScanCcGmail(lastCcScanMode);
                      } catch (e) {
                        onDriveAuthChanged?.();
                        setCcScanError(
                          e instanceof Error ? e.message : 'Failed to reconnect Google account'
                        );
                      } finally {
                        setCcScanBusy(false);
                      }
                    }}
                  >
                    Reconnect &amp; Retry
                  </button>
                )}
              </div>
            )}

            {/* Monthwise CC Spend Trend + Smart View Filter */}
            {activeBills.length > 0 && (
              <div className="chit-box" style={{ marginBottom: 12 }}>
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
                    <strong style={{ fontSize: 13 }}>
                      Current &amp; Next Month Due Statements
                    </strong>
                    <div className="muted-xs">
                      Showing {visibleBills.length} statement(s)
                      {hiddenCcCount > 0
                        ? ` · ${hiddenCcCount} historical paid / ₹0 bills used in spend trend`
                        : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <select
                      className="compact-select"
                      value={ccMonthFilter}
                      onChange={(e) => setCcMonthFilter(e.target.value)}
                      style={{ minWidth: 165, width: 'auto' }}
                    >
                      <option value="active">Current &amp; Next Mo. + Unpaid</option>
                      {ccMonths.map((m) => (
                        <option key={m} value={m}>
                          {formatMonthLabel(m)}
                        </option>
                      ))}
                      <option value="all">All History ({activeBills.length})</option>
                    </select>
                    <label className="checkbox-row" style={{ margin: 0, fontSize: '0.76rem' }}>
                      <input
                        type="checkbox"
                        checked={showZeroCc}
                        onChange={(e) => setShowZeroCc(e.target.checked)}
                      />
                      <span>Show ₹0 bills</span>
                    </label>
                  </div>
                </div>

                {ccMonthlyTrend.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="muted-xs">Monthly Trend:</span>
                    {ccMonthlyTrend.map((t) => (
                      <button
                        key={t.month}
                        type="button"
                        onClick={() =>
                          setCcMonthFilter((prev) => (prev === t.month ? 'active' : t.month))
                        }
                        className={`chit-due-chip ${ccMonthFilter === t.month ? 'paid' : ''}`}
                        title={`View ${formatMonthLabel(t.month)} bills (${t.count})`}
                      >
                        <span>{formatMonthLabel(t.month)}:</span>
                        <strong className="tabular">{formatINR(t.yourTotal)}</strong>
                      </button>
                    ))}
                    {ccMonthFilter !== 'active' && (
                      <button
                        type="button"
                        className="btn-outline-sm"
                        style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                        onClick={() => setCcMonthFilter('active')}
                      >
                        Back to Active Due
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

          {activeBills.length === 0 ? (
            <p className="empty-state">No credit card statements added yet.</p>
          ) : visibleBills.length === 0 ? (
            <p className="empty-state">
              No active/unpaid bills above ₹0 for this view. Use the month selector above or check
              &quot;Show ₹0 bills&quot; to inspect archived statements.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table responsive-cards">
                <thead>
                  <tr>
                    <th>Card</th>
                    <th>Statement Total</th>
                    <th>Linked EMI Deducted</th>
                    <th>Non-EMI Spend</th>
                    <th>Due Date</th>
                    <th>Auto-Dedup</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleBills.map((bill) => {
                    const bd = dedup.billBreakdowns.find((b) => b.billId === bill.id);
                    const dedupAmt = bd?.deduplicatedEmiAmount || 0;
                    const friendAmt = bd?.friendCoveredAmount || bill.friendCoveredAmount || 0;
                    const yourBill = bd?.yourBillAmount ?? Math.max(0, bill.statementAmount - friendAmt);
                    const nonEmi = bd?.nonEmiCardSpend ?? yourBill;
                    const utilPct =
                      bill.creditLimit && bill.creditLimit > 0
                        ? (bill.statementAmount / bill.creditLimit) * 100
                        : null;
                    return (
                      <tr key={bill.id}>
                        <td data-label="Card">
                          <strong>
                            {bill.cardName}
                            {bill.cardLast4 ? ` (••${bill.cardLast4})` : ''}
                          </strong>
                          <div className="muted-xs">
                            {bill.billingMonth} · APR {bill.apr}%
                            {utilPct !== null ? ` · Util ${utilPct.toFixed(0)}%` : ''}
                          </div>
                        </td>
                        <td data-label="Statement" className="tabular">
                          <strong>{formatINR(yourBill)}</strong>
                          {friendAmt > 0 ? (
                            <div className="muted-xs">
                              Bill {formatINR(bill.statementAmount)} − Friend {formatINR(friendAmt)}
                              {bill.friendName ? ` (${bill.friendName})` : ''}
                            </div>
                          ) : (
                            <div className="muted-xs">Min {formatINR(bill.minimumDue)}</div>
                          )}
                        </td>
                        <td data-label="Linked EMI" className="tabular">
                          {dedupAmt > 0 ? (
                            <div>
                              <span className="pill-good">− {formatINR(dedupAmt)}</span>
                              <div className="muted-xs">
                                {bd?.linkedEmis.map((e) => e.productName).join(', ')}
                              </div>
                            </div>
                          ) : (
                            <span className="muted-sm">₹0</span>
                          )}
                        </td>
                        <td data-label="Non-EMI Spend" className="tabular">
                          {formatINR(nonEmi)}
                        </td>
                        <td data-label="Due Date" className="tabular">
                          {bill.dueDate}
                        </td>
                        <td data-label="Auto-Dedup">
                          <label className="toggle-inline">
                            <input
                              type="checkbox"
                              checked={bill.autoDeduplicateLinkedEmis !== false}
                              onChange={(e) =>
                                onUpdate<CreditCardBillItem>('creditCardBills', bill.id, {
                                  autoDeduplicateLinkedEmis: e.target.checked,
                                })
                              }
                            />
                            <span>{bill.autoDeduplicateLinkedEmis !== false ? 'On' : 'Off'}</span>
                          </label>
                        </td>
                        <td data-label="Status">
                          <button
                            className={`status-btn ${bill.isPaid ? 'paid' : 'unpaid'}`}
                            onClick={() =>
                              onUpdate<CreditCardBillItem>('creditCardBills', bill.id, {
                                isPaid: !bill.isPaid,
                              })
                            }
                          >
                            {bill.isPaid ? 'Paid ✓' : 'Unpaid'}
                          </button>
                        </td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <button
                              className="icon-btn"
                              title="Edit statement"
                              onClick={() => setModal({ kind: 'creditCard', editItem: bill })}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              className="icon-btn-danger"
                              title="Delete statement"
                              onClick={() => onDelete('creditCardBills', bill.id)}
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
        </>
      )}

      {/* 2. Gadget & Purchase EMIs */}
      {showSection('productEmis') && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <Package size={18} className="icon-amber" />
              <div>
                <h3>Gadget &amp; Purchase EMIs</h3>
                <p className="muted-sm">
                  Laptops, phones, appliances &amp; furniture EMIs (auto-calculates remaining months)
                </p>
              </div>
            </div>
            <button className="btn-primary-sm" onClick={() => setModal({ kind: 'productEmi' })}>
              <Plus size={14} /> Add Gadget EMI
            </button>
          </div>

          {activeEmis.length === 0 ? (
            <p className="empty-state">No gadget or purchase EMIs added yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table responsive-cards">
                <thead>
                  <tr>
                    <th>Purchase &amp; Lender</th>
                    <th>Monthly EMI</th>
                    <th>Start &amp; Tenure Left</th>
                    <th>Payment Source</th>
                    <th>In CC Bill?</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {activeEmis.map((emi) => {
                    const isDeduplicated = dedup.claimedEmiIds.includes(emi.id);
                    const remMonths = computeRemainingMonths(
                      emi.startDate,
                      emi.totalMonths,
                      emi.remainingMonths,
                      new Date(),
                      emi.dueDay
                    );
                    const paidMonths = Math.max(0, emi.totalMonths - remMonths);
                    return (
                      <tr key={emi.id}>
                        <td data-label="Purchase">
                          <strong>{emi.productName}</strong>
                          <div className="muted-xs">
                            {emi.merchantOrLender} ·{' '}
                            {emi.interestRate === 0 ? 'No-Cost EMI' : `${emi.interestRate}%`}
                          </div>
                        </td>
                        <td data-label="Monthly EMI" className="tabular">
                          <strong>{formatINR(emi.monthlyEmi)}</strong>
                          <div className="muted-xs">Due {formatOrdinalDay(emi.dueDay)}</div>
                        </td>
                        <td data-label="Tenure Left">
                          <div className="tabular">
                            {remMonths} / {emi.totalMonths} mo left
                            {emi.startDate && <span className="muted-xs"> · From {emi.startDate}</span>}
                          </div>
                          <div className="progress-track sm">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${emi.totalMonths > 0 ? (paidMonths / emi.totalMonths) * 100 : 0}%`,
                                backgroundColor: 'var(--accent)',
                              }}
                            />
                          </div>
                        </td>
                        <td data-label="Source">
                          {isDeduplicated ? (
                            <span className="pill-good">
                              <CheckCircle2 size={12} /> Deduplicated via{' '}
                              {emi.creditCardName || 'CC Bill'}
                            </span>
                          ) : emi.paymentSource === 'credit_card' ? (
                            <span className="pill-warn">
                              On {emi.creditCardName || 'Card'} (Separate)
                            </span>
                          ) : (
                            <span className="pill-neutral">Bank / NBFC Auto-Debit</span>
                          )}
                        </td>
                        <td data-label="In CC Bill">
                          {emi.paymentSource === 'credit_card' ? (
                            <label className="toggle-inline">
                              <input
                                type="checkbox"
                                checked={emi.includedInCardBill}
                                onChange={(e) =>
                                  onUpdate<ProductEmiItem>('productEmis', emi.id, {
                                    includedInCardBill: e.target.checked,
                                  })
                                }
                              />
                              <span>{emi.includedInCardBill ? 'Yes (Dedup)' : 'No'}</span>
                            </label>
                          ) : (
                            <span className="muted-xs">N/A (Bank debit)</span>
                          )}
                        </td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <button
                              className="icon-btn"
                              title="Edit EMI"
                              onClick={() => setModal({ kind: 'productEmi', editItem: emi })}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              className="icon-btn-danger"
                              title="Delete EMI"
                              onClick={() => onDelete('productEmis', emi.id)}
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
      )}

      {/* 3. Term & Personal Loans + Prepayment Calculator */}
      {showSection('loans') && (
        <>
          <section className="card">
            <div className="card-header">
              <div className="title-with-icon">
                <Landmark size={18} className="icon-indigo" />
                <div>
                  <h3>Term &amp; Personal Loans</h3>
                  <p className="muted-sm">
                    Total EMI: {formatINR(liabilities.loansMonthly)}/mo · Outstanding principal:{' '}
                    {formatINR(liabilities.totalLoanPrincipal)}
                  </p>
                </div>
              </div>
              <button className="btn-primary-sm" onClick={() => setModal({ kind: 'loan' })}>
                <Plus size={14} /> Add Loan
              </button>
            </div>

            {activeLoans.length === 0 ? (
              <p className="empty-state">No loans recorded.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table responsive-cards">
                  <thead>
                    <tr>
                      <th>Loan</th>
                      <th>Type</th>
                      <th>Monthly EMI</th>
                      <th>Principal Left</th>
                      <th>Rate</th>
                      <th>Start &amp; Tenure Left</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeLoans.map((loan) => {
                      const remMo = computeRemainingMonths(
                        loan.startDate,
                        loan.tenureMonths,
                        loan.remainingMonths,
                        new Date(),
                        loan.dueDay,
                        loan.maturityDate
                      );
                      const livePrincipal = computeLoanPrincipalRemaining(loan);
                      const hasPaise = Math.abs(livePrincipal - Math.round(livePrincipal)) > 0.005;
                      const formattedPrincipal = hasPaise
                        ? `₹${livePrincipal.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : formatINR(livePrincipal);
                      const totalTenure = loan.tenureMonths || remMo;
                      const paidMo = Math.max(0, totalTenure - remMo);
                      return (
                        <tr key={loan.id}>
                          <td data-label="Loan">
                            <strong>{loan.name}</strong>
                            <div className="muted-xs">
                              Due {formatOrdinalDay(loan.dueDay)} every month
                              {loan.maturityDate ? ` · Matures ${loan.maturityDate}` : ''}
                            </div>
                          </td>
                          <td data-label="Type">
                            <span className="pill-neutral">{loan.loanType}</span>
                          </td>
                          <td data-label="Monthly EMI" className="tabular">
                            <strong>{formatINR(loan.monthlyEmi)}</strong>
                          </td>
                          <td data-label="Principal Left" className="tabular">
                            <strong>{formattedPrincipal}</strong>
                            {loan.totalLoanAmount ? (
                              <div className="muted-xs">
                                of {formatINR(loan.totalLoanAmount)}
                                {loan.useManualPrincipal ? ' (Manual)' : ''}
                              </div>
                            ) : null}
                          </td>
                          <td data-label="Interest Rate" className="tabular">
                            <span
                              className={loan.interestRate >= 12 ? 'pill-danger' : 'pill-neutral'}
                            >
                              {loan.interestRate}% p.a.
                            </span>
                          </td>
                          <td data-label="Tenure Left" className="tabular">
                            <div>
                              {remMo} {totalTenure ? `/ ${totalTenure}` : ''} mo left
                              {loan.startDate && (
                                <span className="muted-xs"> · From {loan.startDate}</span>
                              )}
                            </div>
                            {totalTenure > 0 && (
                              <div className="progress-track sm">
                                <div
                                  className="progress-fill"
                                  style={{
                                    width: `${(paidMo / totalTenure) * 100}%`,
                                    backgroundColor: 'var(--emerald)',
                                  }}
                                />
                              </div>
                            )}
                          </td>
                          <td data-label="Actions">
                            <div className="row-actions">
                              <button
                                className="icon-btn"
                                title="Edit loan"
                                onClick={() => setModal({ kind: 'loan', editItem: loan })}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                className="icon-btn-danger"
                                title="Delete loan"
                                onClick={() => onDelete('loans', loan.id)}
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

          <LoanPrepaymentCard loans={activeLoans} />
        </>
      )}

      {/* 4 & 5: Housing & Rent and Insurance & Protection Plans */}
      {(showSection('rent') || showSection('premiums')) && (
        <div className={subTab === 'all' ? 'two-col-grid' : 'tab-stack'}>
          {showSection('rent') && (
            <section className="card">
              <div className="card-header">
                <div className="title-with-icon">
                  <Home size={18} className="icon-sky" />
                  <div>
                    <h3>Housing &amp; Rent</h3>
                    <p className="muted-sm">Total {formatINR(liabilities.rentMonthly)}/mo</p>
                  </div>
                </div>
                <button className="btn-primary-sm" onClick={() => setModal({ kind: 'rent' })}>
                  <Plus size={14} /> Add Rent
                </button>
              </div>
              {activeRents.length === 0 ? (
                <p className="empty-state">No rent added.</p>
              ) : (
                <div className="compact-list">
                  {activeRents.map((r) => (
                    <div key={r.id} className="compact-item">
                      <div>
                        <strong>{r.label}</strong>
                        <div className="muted-xs">
                          Due {formatOrdinalDay(r.dueDay)} · Security Deposit {formatINR(r.securityDeposit)}
                        </div>
                      </div>
                      <div className="compact-right">
                        <strong className="tabular">{formatINR(r.monthlyAmount)}/mo</strong>
                        <button
                          className="icon-btn"
                          title="Edit rent"
                          onClick={() => setModal({ kind: 'rent', editItem: r })}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="icon-btn-danger"
                          onClick={() => onDelete('rents', r.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {showSection('premiums') && (
            <section className="card">
              <div className="card-header">
                <div className="title-with-icon">
                  <Shield size={18} className="icon-emerald" />
                  <div>
                    <h3>Insurance Bills (Due This / Next Month)</h3>
                    <p className="muted-sm">
                      Recurring outflow: {formatINR(liabilities.premiumsMonthly)}/mo · Paid-up
                      one-time &amp; later renewals are managed in Wealth
                    </p>
                  </div>
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    className="btn-outline-sm"
                    onClick={() => onNavigate('investments')}
                  >
                    Manage All in Wealth <ArrowUpRight size={13} />
                  </button>
                )}
              </div>
              {dueInsurancePolicies.length === 0 ? (
                <p className="empty-state">
                  No insurance bills due in {formatMonthLabel(currentYm)} or{' '}
                  {formatMonthLabel(nextYm)} ({activePremiums.length} total polic
                  {activePremiums.length === 1 ? 'y' : 'ies'} tracked in Wealth → Insurance).
                </p>
              ) : (
                <div className="compact-list">
                  {dueInsurancePolicies.map((p) => {
                    const norm = normalizePremiumPolicy(p);
                    const freqLabel =
                      norm.frequency === 'multi_year'
                        ? 'Multi-Year'
                        : norm.frequency.replace('_', '-');
                    return (
                      <div key={p.id} className="compact-item">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong>{norm.policyName}</strong>
                            <span
                              className={
                                norm.policyStatus === 'Expired'
                                  ? 'pill-danger'
                                  : norm.policyStatus === 'Expiring Soon'
                                  ? 'pill-warn'
                                  : 'pill-good'
                              }
                            >
                              {norm.policyStatus}
                            </span>
                          </div>
                          <div className="muted-xs">
                            {norm.insurerName ? `${norm.insurerName} · ` : ''}
                            {norm.category} · Bill {formatINR(norm.billedAmount)} ({freqLabel})
                            {norm.nextDueDate
                              ? ` · Due ${norm.nextDueDate}`
                              : norm.expiryDate
                              ? ` · Renews ${norm.expiryDate}`
                              : ''}
                          </div>
                        </div>
                        <div className="compact-right">
                          <div className="tabular" style={{ textAlign: 'right' }}>
                            <strong>{formatINR(norm.billedAmount)}</strong>
                            <div className="muted-xs">{formatINR(norm.monthlyCashOutflow)}/mo</div>
                          </div>
                          <button
                            className="icon-btn"
                            title="Edit policy"
                            onClick={() => setPolicyModal({ editItem: p })}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            className="icon-btn-danger"
                            onClick={() => onDelete('premiums', p.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* 6. Chit Funds Monthly Commitment (tracked as expense until chit end month) */}
      {showSection('chits') && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <Coins size={18} className="icon-amber" />
              <div>
                <h3>Chit Funds (Monthly Expense till End Month)</h3>
                <p className="muted-sm">
                  Active monthly commitment:{' '}
                  <strong>{formatINR(liabilities.chitsMonthly || 0)}/mo</strong> · Automatically
                  stops counting after each chit&apos;s end month
                </p>
              </div>
            </div>
            <button className="btn-primary-sm" onClick={() => setChitModal({})}>
              <Plus size={14} /> Add Chit Fund
            </button>
          </div>
          {activeChits.length === 0 ? (
            <p className="empty-state">No chit funds added yet.</p>
          ) : (
            <div className="compact-list">
              {activeChits.map((c) => {
                const s = computeChitFundItemSummary(c);
                const enteredRows = (c.monthlyDues || [])
                  .filter((d) => Number(d.dueAmount) > 0)
                  .sort((a, b) => Number(a.monthIndex) - Number(b.monthIndex));
                const nextMonthIdx = Math.min(
                  s.tenureMonths,
                  (enteredRows.length > 0 ? enteredRows[enteredRows.length - 1].monthIndex : 0) + 1
                );

                return (
                  <div key={c.id} className="compact-item">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong>{s.name}</strong>
                        <span
                          className={
                            s.status === 'Completed'
                              ? 'pill-good'
                              : s.status === 'Upcoming'
                              ? 'pill-warn'
                              : 'pill-neutral'
                          }
                        >
                          {s.status}
                        </span>
                        {s.alreadyReceived && s.totalPaidDues > 0 && (
                          <span className={s.profitAmount >= 0 ? 'pill-good' : 'pill-danger'}>
                            {s.profitPct >= 0 ? 'Profit +' : 'Loss '}
                            {s.profitPct.toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <div className="muted-xs">
                        Pool {formatINR(s.chitAmount)} · {formatMonthLabel(s.startDate.slice(0, 7))} →{' '}
                        {formatMonthLabel(s.endDate.slice(0, 7))} · Running Total Dues:{' '}
                        {formatINR(s.totalPaidDues)} ({s.enteredMonthsCount}/{s.tenureMonths} mo)
                      </div>
                    </div>
                    <div className="compact-right">
                      <div className="tabular" style={{ textAlign: 'right' }}>
                        <strong>
                          {s.status === 'Completed'
                            ? '₹0/mo'
                            : s.status === 'Upcoming'
                            ? 'Starts later'
                            : `${formatINR(s.currentMonthlyDue)}/mo`}
                        </strong>
                        <div className="muted-xs">
                          {s.status === 'Completed'
                            ? `Ended ${formatMonthLabel(s.endDate.slice(0, 7))}`
                            : `Till ${formatMonthLabel(s.endDate.slice(0, 7))}`}
                        </div>
                      </div>
                      {s.enteredMonthsCount < s.tenureMonths && (
                        <button
                          type="button"
                          className="btn-outline-sm"
                          onClick={() => setChitModal({ editItem: c, initialMonthIdx: nextMonthIdx })}
                        >
                          Log M{nextMonthIdx}
                        </button>
                      )}
                      <button
                        className="icon-btn"
                        title="Edit chit fund"
                        onClick={() => setChitModal({ editItem: c })}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-btn-danger"
                        onClick={() => onDelete('chitFunds', c.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 7. Friend Debts (No Due Date — Manageable under Friends tab) */}
      {showSection('friends') && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <Users size={18} className="icon-rose" />
              <div>
                <h3>Friend Debts (No Due Date)</h3>
                <p className="muted-sm">
                  You owe friends: <strong>{formatINR(report.friends?.netToGiveBack || 0)}</strong>{' '}
                  · No fixed monthly due date · Full ledger stays manageable in Friends tab
                </p>
              </div>
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn-outline-sm"
                onClick={() => onNavigate('friends')}
              >
                Manage in Friends <ArrowUpRight size={13} />
              </button>
            )}
          </div>
          {friendsYouOwe.length === 0 ? (
            <p className="empty-state">No pending friend debts owed by you.</p>
          ) : (
            <div className="compact-list">
              {friendsYouOwe.map((fr) => {
                const owed = Math.abs(fr.netBalance);
                const latestReason = activeFriendTxs
                  .filter(
                    (t) =>
                      t.status === 'pending' &&
                      t.direction === 'owe' &&
                      t.friendName.trim().toLowerCase() === fr.friendName.trim().toLowerCase()
                  )
                  .map((t) => `${t.reason}${t.dueDate ? ` (Due ${t.dueDate})` : ''}`)
                  .slice(0, 2)
                  .join(' · ');

                return (
                  <div key={fr.friendName} className="compact-item">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong>{fr.friendName}</strong>
                        <span className="pill-neutral">No due date</span>
                      </div>
                      <div className="muted-xs">
                        {fr.pendingCount} pending entry · {latestReason || 'Payable to friend'}
                      </div>
                    </div>
                    <div className="compact-right">
                      <strong className="tabular text-rose">{formatINR(owed)}</strong>
                      <button
                        type="button"
                        className="btn-outline-sm"
                        onClick={() => void handleSettleFriendDebt(fr.friendName)}
                      >
                        <CheckCircle2 size={13} /> Settle
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {ccImportOpen && (
        <div className="modal-backdrop" onClick={() => setCcImportOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleConfirmCcDrafts} className="modal-form">
              <h3>Review Gmail Credit Card Statements ({ccDrafts.length})</h3>
              <p className="muted-sm">
                {ccScanMeta?.isHistoricalInitialSync
                  ? 'Historical scan: past statements & CRED payments are pre-marked Paid ✓. Uncheck Paid if any current bill is still due.'
                  : 'Incremental scan: new statements default to Unpaid so you can mark Paid manually once settled.'}
              </p>
              <div className="compact-list" style={{ maxHeight: 360, overflowY: 'auto' }}>
                {ccDrafts.map((d, idx) => {
                  const stmt = Number(d.statementAmount) || 0;
                  const fr = Math.min(stmt, Math.max(0, Number(d.friendCoveredAmount) || 0));
                  const yours = Math.max(0, stmt - fr);
                  return (
                    <div key={d.sourceMessageId} className="card" style={{ padding: 12 }}>
                      <label className="checkbox-row" style={{ marginBottom: 8 }}>
                        <input
                          type="checkbox"
                          checked={d.selected}
                          onChange={(e) => {
                            const next = [...ccDrafts];
                            next[idx] = { ...d, selected: e.target.checked };
                            setCcDrafts(next);
                          }}
                        />
                        <strong>
                          {d.subject || d.cardName} ({formatMonthLabel(d.billingMonth)})
                        </strong>
                      </label>
                      {d.isPaid && (
                        <div className="muted-xs text-emerald" style={{ marginBottom: 6 }}>
                          ✓ Paid confirmation detected ({d.paymentSource || 'CRED'}){d.existingBillIdToUpdate ? ' · Updates existing ₹0/unpaid card' : ''}
                        </div>
                      )}
                      {!d.isPaid && d.existingBillIdToUpdate && (
                        <div className="muted-xs text-emerald" style={{ marginBottom: 6 }}>
                          Updates your existing ₹0 statement for this card &amp; month
                        </div>
                      )}
                      {d.amountInPdf && (
                        <div className="muted-xs text-amber" style={{ marginBottom: 6 }}>
                          Amount hidden in password-protected PDF — check &amp; enter Total Due only if CRED/bank alert didn&apos;t catch it.
                        </div>
                      )}
                      {savedCards.length > 0 && (
                        <label>
                          Assign to Saved Card
                          <select
                            value={d.savedCardId}
                            onChange={(e) => {
                              const picked = savedCards.find((c) => c.id === e.target.value);
                              const next = [...ccDrafts];
                              next[idx] = {
                                ...d,
                                savedCardId: e.target.value,
                                cardName: picked ? picked.cardName : d.cardName,
                                cardLast4: picked ? picked.last4 : d.cardLast4,
                                friendCoveredAmount:
                                  picked?.othersUsageAmount && picked.othersUsageAmount > 0
                                    ? String(picked.othersUsageAmount)
                                    : picked?.isActive === false
                                    ? d.statementAmount
                                    : d.friendCoveredAmount,
                                friendName: picked?.othersUsageName || d.friendName,
                              };
                              setCcDrafts(next);
                            }}
                          >
                            <option value="">-- Use detected: {d.cardName} --</option>
                            {savedCards.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.cardName} (••{c.last4}) {c.isActive === false ? '· Unused' : ''}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <div className="form-row-3" style={{ marginTop: 6 }}>
                        <label>
                          Bill Amount (₹)
                          <input
                            type="number"
                            step="0.01"
                            inputMode="decimal"
                            min="0"
                            value={d.statementAmount}
                            onChange={(e) => {
                              const next = [...ccDrafts];
                              next[idx] = { ...d, statementAmount: e.target.value };
                              setCcDrafts(next);
                            }}
                          />
                        </label>
                        <label>
                          Friend Pays (₹)
                          <input
                            type="number"
                            step="0.01"
                            inputMode="decimal"
                            min="0"
                            value={d.friendCoveredAmount}
                            onChange={(e) => {
                              const next = [...ccDrafts];
                              next[idx] = { ...d, friendCoveredAmount: e.target.value };
                              setCcDrafts(next);
                            }}
                          />
                        </label>
                        <label>
                          Friend Name
                          <input
                            placeholder="Opt."
                            value={d.friendName}
                            onChange={(e) => {
                              const next = [...ccDrafts];
                              next[idx] = { ...d, friendName: e.target.value };
                              setCcDrafts(next);
                            }}
                          />
                        </label>
                      </div>
                      <div className="pill-good tabular" style={{ marginTop: 6 }}>
                        Your liability: {formatINR(yours)} {yours === 0 ? '(Friend covers 100%)' : ''} · Due {d.dueDate}
                      </div>
                      <label className="checkbox-row" style={{ marginTop: 8 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(d.isPaid)}
                          onChange={(e) => {
                            const next = [...ccDrafts];
                            next[idx] = { ...d, isPaid: e.target.checked };
                            setCcDrafts(next);
                          }}
                        />
                        <span>Mark bill as Paid ✓ (already settled)</span>
                      </label>
                    </div>
                  );
                })}
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setCcImportOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Import Selected Statements
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LiabilityModals
        modal={modal}
        ledger={ledger}
        onClose={() => setModal(null)}
        onAdd={onAdd}
        onUpdate={onUpdate}
      />

      <ChitFundModal
        open={Boolean(chitModal)}
        editItem={chitModal?.editItem}
        initialMonthIdx={chitModal?.initialMonthIdx}
        onClose={() => setChitModal(null)}
        onAdd={onAdd}
        onUpdate={onUpdate}
      />

      <PolicyModal
        open={Boolean(policyModal)}
        editItem={policyModal?.editItem}
        ledger={ledger}
        onClose={() => setPolicyModal(null)}
        onAdd={onAdd}
        onUpdate={onUpdate}
      />
    </div>
  );
};
