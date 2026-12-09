import React, { useState } from 'react';
import { Pencil, PiggyBank, Plus, Trash2, TrendingUp } from 'lucide-react';
import { formatINR } from '../../shared/financeEngine';
import type {
  CollectionName,
  FinancialReport,
  InvestmentItem,
  Ledger,
  SavingsAccountItem,
  UserProfile,
} from '../types/finance';
import { DonutBreakdown } from './Charts';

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
}

const ALLOC_COLORS: Record<string, string> = {
  'Mutual Funds / SIP': '#059669',
  'Stocks / Equity': '#6366f1',
  'FD / RD': '#0ea5e9',
  'PPF / EPF / NPS': '#14b8a6',
  'Gold / SGB': '#f59e0b',
  Other: '#64748b',
};

export const InvestmentsTab: React.FC<Props> = ({
  ledger,
  report,
  onUpdateProfile,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const { savingsAndInvestments, cashflow } = report;
  const [modal, setModal] = useState<
    | null
    | { kind: 'savings'; editItem?: SavingsAccountItem }
    | { kind: 'investment'; editItem?: InvestmentItem }
  >(null);

  const [salaryDraft, setSalaryDraft] = useState(
    String(ledger.profile.monthlySalary ?? ledger.profile.monthlyIncome ?? 0)
  );
  const [otherIncDraft, setOtherIncDraft] = useState(
    String(ledger.profile.otherMonthlyIncome ?? 0)
  );
  const [goalDraft, setGoalDraft] = useState(String(ledger.profile.monthlySavingsGoal));
  const [runwayDraft, setRunwayDraft] = useState(String(ledger.profile.targetEmergencyMonths || 6));

  const [savForm, setSavForm] = useState({
    accountName: '',
    bucketType: 'Emergency Fund' as SavingsAccountItem['bucketType'],
    balance: '',
    monthlyContribution: '',
    interestRate: '6.5',
  });

  const [invForm, setInvForm] = useState({
    name: '',
    category: 'Mutual Funds / SIP' as InvestmentItem['category'],
    investedAmount: '',
    currentValue: '',
    monthlySip: '',
    expectedAnnualReturn: '12',
  });

  const activeSavings = ledger.savingsAccounts.filter((x) => !x.deletedAt);
  const activeInvestments = ledger.investments.filter((x) => !x.deletedAt);

  const openSavingsModal = (editItem?: SavingsAccountItem) => {
    setSavForm({
      accountName: editItem?.accountName || '',
      bucketType: editItem?.bucketType || 'Emergency Fund',
      balance: editItem ? String(editItem.balance) : '',
      monthlyContribution: editItem ? String(editItem.monthlyContribution) : '',
      interestRate: editItem ? String(editItem.interestRate) : '6.5',
    });
    setModal({ kind: 'savings', editItem });
  };

  const openInvestmentModal = (editItem?: InvestmentItem) => {
    setInvForm({
      name: editItem?.name || '',
      category: editItem?.category || 'Mutual Funds / SIP',
      investedAmount: editItem ? String(editItem.investedAmount) : '',
      currentValue: editItem ? String(editItem.currentValue) : '',
      monthlySip: editItem ? String(editItem.monthlySip) : '',
      expectedAnnualReturn: editItem ? String(editItem.expectedAnnualReturn) : '12',
    });
    setModal({ kind: 'investment', editItem });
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
    const payload: Omit<SavingsAccountItem, 'id'> = {
      accountName: savForm.accountName.trim(),
      bucketType: savForm.bucketType,
      balance: Number(savForm.balance) || 0,
      monthlyContribution: Number(savForm.monthlyContribution) || 0,
      interestRate: Number(savForm.interestRate) || 0,
    };
    if (modal?.kind === 'savings' && modal.editItem) {
      await onUpdate('savingsAccounts', modal.editItem.id, payload);
    } else {
      await onAdd('savingsAccounts', payload);
    }
    setModal(null);
  };

  const handleSaveInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Omit<InvestmentItem, 'id'> = {
      name: invForm.name.trim(),
      category: invForm.category,
      investedAmount: Number(invForm.investedAmount) || 0,
      currentValue: Number(invForm.currentValue) || 0,
      monthlySip: Number(invForm.monthlySip) || 0,
      expectedAnnualReturn: Number(invForm.expectedAnnualReturn) || 0,
    };
    if (modal?.kind === 'investment' && modal.editItem) {
      await onUpdate('investments', modal.editItem.id, payload);
    } else {
      await onAdd('investments', payload);
    }
    setModal(null);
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
                  min="0"
                  value={salaryDraft}
                  onChange={(e) => setSalaryDraft(e.target.value)}
                />
              </label>
              <label>
                Other Monthly Income (₹)
                <input
                  type="number"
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
              <h3>Liquid Savings &amp; Emergency Accounts</h3>
              <p className="muted-sm">
                Total liquid cash:{' '}
                <strong>{formatINR(savingsAndInvestments.totalLiquidSavings)}</strong> · Monthly
                contribution: {formatINR(savingsAndInvestments.monthlySavingsContribution)}/mo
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
                  <th>Type</th>
                  <th>Current Balance</th>
                  <th>Monthly Addition</th>
                  <th>Interest</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeSavings.map((acc) => (
                  <tr key={acc.id}>
                    <td data-label="Account">
                      <strong>{acc.accountName}</strong>
                    </td>
                    <td data-label="Type">
                      <span className="pill-neutral">{acc.bucketType}</span>
                    </td>
                    <td data-label="Balance" className="tabular">
                      <strong>{formatINR(acc.balance)}</strong>
                    </td>
                    <td data-label="Monthly" className="tabular">
                      {formatINR(acc.monthlyContribution)}/mo
                    </td>
                    <td data-label="Interest" className="tabular">
                      {acc.interestRate}% p.a.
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Investments Portfolio */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <TrendingUp size={18} className="icon-indigo" />
            <div>
              <h3>Investments &amp; SIP Portfolio</h3>
              <p className="muted-sm">
                Invested {formatINR(savingsAndInvestments.totalInvested)} → Current{' '}
                <strong>{formatINR(savingsAndInvestments.totalPortfolioValue)}</strong>
              </p>
            </div>
          </div>
          <button className="btn-primary-sm" onClick={() => openInvestmentModal()}>
            <Plus size={14} /> Add Investment
          </button>
        </div>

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
                  return (
                    <tr key={inv.id}>
                      <td data-label="Asset">
                        <strong>{inv.name}</strong>
                        <div className="muted-xs">Est. {inv.expectedAnnualReturn}% p.a.</div>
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
                      <option value="PF Account">PF Account</option>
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
                      min="0"
                      value={savForm.balance}
                      onChange={(e) => setSavForm({ ...savForm, balance: e.target.value })}
                    />
                  </label>
                  <label>
                    Monthly Addition (₹)
                    <input
                      type="number"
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
                      min="0"
                      value={savForm.interestRate}
                      onChange={(e) => setSavForm({ ...savForm, interestRate: e.target.value })}
                    />
                  </label>
                </div>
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
                <h3>{modal.editItem ? 'Edit Investment' : 'Add Investment'}</h3>
                <div className="form-row-2">
                  <label>
                    Asset / Fund Name
                    <input
                      required
                      placeholder="e.g., Nifty Next 50 / HDFC FD"
                      value={invForm.name}
                      onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
                    />
                  </label>
                  <label>
                    Category
                    <select
                      value={invForm.category}
                      onChange={(e) =>
                        setInvForm({
                          ...invForm,
                          category: e.target.value as InvestmentItem['category'],
                        })
                      }
                    >
                      <option value="Mutual Funds / SIP">Mutual Funds / SIP</option>
                      <option value="Stocks / Equity">Stocks / Equity</option>
                      <option value="FD / RD">FD / RD</option>
                      <option value="PPF / EPF / NPS">PPF / EPF / NPS</option>
                      <option value="Gold / SGB">Gold / SGB</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Invested Amount (₹)
                    <input
                      required
                      type="number"
                      min="0"
                      value={invForm.investedAmount}
                      onChange={(e) => setInvForm({ ...invForm, investedAmount: e.target.value })}
                    />
                  </label>
                  <label>
                    Current Value (₹)
                    <input
                      required
                      type="number"
                      min="0"
                      value={invForm.currentValue}
                      onChange={(e) => setInvForm({ ...invForm, currentValue: e.target.value })}
                    />
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Monthly SIP / Contribution (₹)
                    <input
                      type="number"
                      min="0"
                      value={invForm.monthlySip}
                      onChange={(e) => setInvForm({ ...invForm, monthlySip: e.target.value })}
                    />
                  </label>
                  <label>
                    Expected Return (% p.a.)
                    <input
                      type="number"
                      step="0.5"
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
          </div>
        </div>
      )}
    </div>
  );
};
