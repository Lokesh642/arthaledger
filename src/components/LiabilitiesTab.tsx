import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Home,
  Landmark,
  Link2,
  Package,
  Pencil,
  Plus,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeLoanPrincipalRemaining,
  computeRemainingMonths,
  formatINR,
  toMonthlyPremium,
} from '../../shared/financeEngine';
import type {
  CollectionName,
  CreditCardBillItem,
  FinancialReport,
  Ledger,
  ProductEmiItem,
} from '../types/finance';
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
}

type LiabilitySubTab = 'all' | 'creditCards' | 'productEmis' | 'loans' | 'rent' | 'premiums';

export const LiabilitiesTab: React.FC<Props> = ({ ledger, report, onAdd, onUpdate, onDelete }) => {
  const [subTab, setSubTab] = useState<LiabilitySubTab>('all');
  const [modal, setModal] = useState<LiabilityModalState>(null);

  const { liabilities } = report;
  const dedup = liabilities.deduplication;
  const utilization = liabilities.creditUtilization;

  const activeBills = ledger.creditCardBills.filter((x) => !x.deletedAt);
  const activeEmis = ledger.productEmis.filter((x) => !x.deletedAt);
  const activeLoans = ledger.loans.filter((x) => !x.deletedAt);
  const activeRents = ledger.rents.filter((x) => !x.deletedAt);
  const activePremiums = ledger.premiums.filter((x) => !x.deletedAt);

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
            <h2>True Monthly Liability: {formatINR(liabilities.netMonthlyLiabilities)}/mo</h2>
            <p className="muted-sm">
              When a Gadget or Purchase EMI is billed inside your Credit Card statement,
              Semmai tracks its tenure separately while automatically subtracting the overlap so
              nothing is double-counted.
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
          </div>
          <div className="dedup-math-box tabular">
            <div className="math-row">
              <span>Gross Declared Liabilities</span>
              <span>{formatINR(liabilities.grossMonthlyLiabilities)}</span>
            </div>
            <div className="math-row dedup-minus">
              <span>− Deduplicated CC-Linked EMIs</span>
              <span>− {formatINR(liabilities.deduplicatedOverlapTotal)}</span>
            </div>
            <div className="math-row math-total">
              <span>Net Effective Monthly Outflow</span>
              <span>{formatINR(liabilities.netMonthlyLiabilities)}</span>
            </div>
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
              ['creditCards', `Card Bills (${activeBills.length})`],
              ['productEmis', `Gadget EMIs (${activeEmis.length})`],
              ['loans', `Loans (${activeLoans.length})`],
              ['rent', `Housing (${activeRents.length})`],
              ['premiums', `Insurance (${activePremiums.length})`],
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
          <button className="btn-outline-sm" onClick={() => setModal({ kind: 'premium' })}>
            <Plus size={14} /> Insurance
          </button>
        </div>
      </div>

      {/* 1. Credit Card Statements */}
      {showSection('creditCards') && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <CreditCard size={18} className="icon-rose" />
              <div>
                <h3>Credit Card Statements</h3>
                <p className="muted-sm">
                  Statement totals with automatic deduction of linked EMIs &amp; CIBIL utilization
                </p>
              </div>
            </div>
            <button className="btn-primary-sm" onClick={() => setModal({ kind: 'creditCard' })}>
              <Plus size={14} /> Add Statement
            </button>
          </div>

          {activeBills.length === 0 ? (
            <p className="empty-state">No credit card statements added yet.</p>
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
                  {activeBills.map((bill) => {
                    const bd = dedup.billBreakdowns.find((b) => b.billId === bill.id);
                    const dedupAmt = bd?.deduplicatedEmiAmount || 0;
                    const nonEmi = bd?.nonEmiCardSpend ?? bill.statementAmount;
                    const utilPct =
                      bill.creditLimit && bill.creditLimit > 0
                        ? (bill.statementAmount / bill.creditLimit) * 100
                        : null;
                    return (
                      <tr key={bill.id}>
                        <td data-label="Card">
                          <strong>{bill.cardName}</strong>
                          <div className="muted-xs">
                            {bill.billingMonth} · APR {bill.apr}%
                            {utilPct !== null ? ` · Util ${utilPct.toFixed(0)}%` : ''}
                          </div>
                        </td>
                        <td data-label="Statement" className="tabular">
                          <strong>{formatINR(bill.statementAmount)}</strong>
                          <div className="muted-xs">Min {formatINR(bill.minimumDue)}</div>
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
                          <div className="muted-xs">Due {emi.dueDay}th</div>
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
                        loan.dueDay
                      );
                      const livePrincipal = computeLoanPrincipalRemaining(loan);
                      const totalTenure = loan.tenureMonths || remMo;
                      const paidMo = Math.max(0, totalTenure - remMo);
                      return (
                        <tr key={loan.id}>
                          <td data-label="Loan">
                            <strong>{loan.name}</strong>
                            <div className="muted-xs">Due {loan.dueDay}th every month</div>
                          </td>
                          <td data-label="Type">
                            <span className="pill-neutral">{loan.loanType}</span>
                          </td>
                          <td data-label="Monthly EMI" className="tabular">
                            <strong>{formatINR(loan.monthlyEmi)}</strong>
                          </td>
                          <td data-label="Principal Left" className="tabular">
                            <strong>{formatINR(livePrincipal)}</strong>
                            {loan.totalLoanAmount ? (
                              <div className="muted-xs">of {formatINR(loan.totalLoanAmount)}</div>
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
                          Due {r.dueDay}th · Security Deposit {formatINR(r.securityDeposit)}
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
                    <h3>Insurance &amp; Protection Plans</h3>
                    <p className="muted-sm">
                      Monthly equivalent: {formatINR(liabilities.premiumsMonthly)}/mo
                    </p>
                  </div>
                </div>
                <button className="btn-primary-sm" onClick={() => setModal({ kind: 'premium' })}>
                  <Plus size={14} /> Add Policy
                </button>
              </div>
              {activePremiums.length === 0 ? (
                <p className="empty-state">No insurance policies added.</p>
              ) : (
                <div className="compact-list">
                  {activePremiums.map((p) => {
                    const monthlyEq = toMonthlyPremium(p.amount, p.frequency);
                    return (
                      <div key={p.id} className="compact-item">
                        <div>
                          <strong>{p.policyName}</strong>
                          <div className="muted-xs">
                            {p.category} · {formatINR(p.amount)} ({p.frequency}) · Next{' '}
                            {p.nextDueDate}
                          </div>
                        </div>
                        <div className="compact-right">
                          <strong className="tabular">{formatINR(monthlyEq)}/mo</strong>
                          <button
                            className="icon-btn"
                            title="Edit policy"
                            onClick={() => setModal({ kind: 'premium', editItem: p })}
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

      <LiabilityModals
        modal={modal}
        ledger={ledger}
        onClose={() => setModal(null)}
        onAdd={onAdd}
        onUpdate={onUpdate}
      />
    </div>
  );
};
