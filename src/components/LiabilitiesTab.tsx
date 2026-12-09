import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Home,
  Landmark,
  Link2,
  Package,
  Plus,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { computeRemainingMonths, formatINR, toMonthlyPremium } from '../../shared/financeEngine';
import type {
  CollectionName,
  CreditCardBillItem,
  FinancialReport,
  Ledger,
  LoanItem,
  PremiumItem,
  ProductEmiItem,
  RentItem,
} from '../types/finance';

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(collection: CollectionName, id: string, patch: Partial<T>) => Promise<void>;
  onDelete: (collection: CollectionName, id: string) => Promise<void>;
}

type LiabilitySubTab = 'all' | 'creditCards' | 'productEmis' | 'loans' | 'rent' | 'premiums';

export const LiabilitiesTab: React.FC<Props> = ({ ledger, report, onAdd, onUpdate, onDelete }) => {
  const [subTab, setSubTab] = useState<LiabilitySubTab>('all');
  const [modalKind, setModalKind] = useState<
    null | 'creditCard' | 'productEmi' | 'loan' | 'rent' | 'premium'
  >(null);

  const { liabilities } = report;
  const dedup = liabilities.deduplication;
  const currentMonthStr = new Date().toISOString().slice(0, 7);

  // Form States
  const [ccForm, setCcForm] = useState({
    cardName: '',
    statementAmount: '',
    minimumDue: '',
    billingMonth: currentMonthStr,
    dueDate: new Date().toISOString().slice(0, 10),
    autoDeduplicateLinkedEmis: true,
    apr: '40',
  });

  const [emiForm, setEmiForm] = useState({
    productName: '',
    merchantOrLender: '',
    monthlyEmi: '',
    startDate: currentMonthStr,
    totalMonths: '12',
    interestRate: '0',
    paymentSource: 'credit_card' as 'credit_card' | 'bank_nbfc',
    creditCardName: ledger.creditCardBills[0]?.cardName || '',
    creditCardBillId: ledger.creditCardBills[0]?.id || '',
    includedInCardBill: true,
    dueDay: '15',
  });

  const [loanForm, setLoanForm] = useState({
    name: '',
    loanType: 'Personal' as LoanItem['loanType'],
    principalRemaining: '',
    interestRate: '11.5',
    monthlyEmi: '',
    startDate: currentMonthStr,
    tenureMonths: '36',
    dueDay: '5',
  });

  const [rentForm, setRentForm] = useState({
    label: '',
    monthlyAmount: '',
    dueDay: '3',
    securityDeposit: '',
  });

  const [premForm, setPremForm] = useState({
    policyName: '',
    category: 'Health' as PremiumItem['category'],
    amount: '',
    frequency: 'annual' as PremiumItem['frequency'],
    nextDueDate: new Date().toISOString().slice(0, 10),
  });

  const computedLoanRemaining = useMemo(
    () =>
      computeRemainingMonths(
        loanForm.startDate,
        Number(loanForm.tenureMonths) || 0,
        Number(loanForm.tenureMonths) || 0
      ),
    [loanForm.startDate, loanForm.tenureMonths]
  );

  const computedEmiRemaining = useMemo(
    () =>
      computeRemainingMonths(
        emiForm.startDate,
        Number(emiForm.totalMonths) || 0,
        Number(emiForm.totalMonths) || 0
      ),
    [emiForm.startDate, emiForm.totalMonths]
  );

  const handleLinkOverlap = async (emiId: string, billId: string, cardName: string) => {
    await onUpdate<ProductEmiItem>('productEmis', emiId, {
      paymentSource: 'credit_card',
      includedInCardBill: true,
      creditCardBillId: billId,
      creditCardName: cardName,
    });
  };

  const handleAddCc = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<CreditCardBillItem, 'id'>>('creditCardBills', {
      cardName: ccForm.cardName.trim(),
      statementAmount: Number(ccForm.statementAmount) || 0,
      minimumDue: Number(ccForm.minimumDue) || 0,
      billingMonth: ccForm.billingMonth,
      dueDate: ccForm.dueDate,
      isPaid: false,
      autoDeduplicateLinkedEmis: ccForm.autoDeduplicateLinkedEmis,
      apr: Number(ccForm.apr) || 40,
    });
    setModalKind(null);
    setCcForm({ ...ccForm, cardName: '', statementAmount: '', minimumDue: '' });
  };

  const handleAddEmi = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedBill = ledger.creditCardBills.find((b) => b.id === emiForm.creditCardBillId);
    const totalMo = Number(emiForm.totalMonths) || 12;
    const remMo = computeRemainingMonths(emiForm.startDate, totalMo, totalMo);
    await onAdd<Omit<ProductEmiItem, 'id'>>('productEmis', {
      productName: emiForm.productName.trim(),
      merchantOrLender: emiForm.merchantOrLender.trim() || 'Merchant / Card EMI',
      monthlyEmi: Number(emiForm.monthlyEmi) || 0,
      startDate: emiForm.startDate,
      totalMonths: totalMo,
      remainingMonths: remMo,
      interestRate: Number(emiForm.interestRate) || 0,
      paymentSource: emiForm.paymentSource,
      creditCardName:
        emiForm.paymentSource === 'credit_card'
          ? selectedBill?.cardName || emiForm.creditCardName.trim()
          : '',
      creditCardBillId:
        emiForm.paymentSource === 'credit_card' && emiForm.creditCardBillId
          ? emiForm.creditCardBillId
          : null,
      includedInCardBill:
        emiForm.paymentSource === 'credit_card' ? emiForm.includedInCardBill : false,
      dueDay: Number(emiForm.dueDay) || 15,
    });
    setModalKind(null);
    setEmiForm({ ...emiForm, productName: '', merchantOrLender: '', monthlyEmi: '' });
  };

  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const tenureMo = Number(loanForm.tenureMonths) || 12;
    const remMo = computeRemainingMonths(loanForm.startDate, tenureMo, tenureMo);
    await onAdd<Omit<LoanItem, 'id'>>('loans', {
      name: loanForm.name.trim(),
      loanType: loanForm.loanType,
      principalRemaining: Number(loanForm.principalRemaining) || 0,
      interestRate: Number(loanForm.interestRate) || 0,
      monthlyEmi: Number(loanForm.monthlyEmi) || 0,
      startDate: loanForm.startDate,
      tenureMonths: tenureMo,
      remainingMonths: remMo,
      dueDay: Number(loanForm.dueDay) || 5,
    });
    setModalKind(null);
    setLoanForm({ ...loanForm, name: '', principalRemaining: '', monthlyEmi: '' });
  };

  const handleAddRent = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<RentItem, 'id'>>('rents', {
      label: rentForm.label.trim(),
      monthlyAmount: Number(rentForm.monthlyAmount) || 0,
      dueDay: Number(rentForm.dueDay) || 3,
      securityDeposit: Number(rentForm.securityDeposit) || 0,
    });
    setModalKind(null);
    setRentForm({ ...rentForm, label: '', monthlyAmount: '', securityDeposit: '' });
  };

  const handleAddPremium = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd<Omit<PremiumItem, 'id'>>('premiums', {
      policyName: premForm.policyName.trim(),
      category: premForm.category,
      amount: Number(premForm.amount) || 0,
      frequency: premForm.frequency,
      nextDueDate: premForm.nextDueDate,
    });
    setModalKind(null);
    setPremForm({ ...premForm, policyName: '', amount: '' });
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
              ArthaLedger tracks its tenure separately while automatically subtracting the overlap so
              nothing is double-counted.
            </p>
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
              ['creditCards', `Card Bills (${ledger.creditCardBills.length})`],
              ['productEmis', `Gadget EMIs (${ledger.productEmis.length})`],
              ['loans', `Loans (${ledger.loans.length})`],
              ['rent', `Housing (${ledger.rents.length})`],
              ['premiums', `Insurance (${ledger.premiums.length})`],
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
          <button className="btn-outline-sm" onClick={() => setModalKind('creditCard')}>
            <Plus size={14} /> Card Statement
          </button>
          <button className="btn-outline-sm" onClick={() => setModalKind('productEmi')}>
            <Plus size={14} /> Gadget EMI
          </button>
          <button className="btn-outline-sm" onClick={() => setModalKind('loan')}>
            <Plus size={14} /> Loan
          </button>
          <button className="btn-outline-sm" onClick={() => setModalKind('rent')}>
            <Plus size={14} /> Rent
          </button>
          <button className="btn-outline-sm" onClick={() => setModalKind('premium')}>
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
                  Statement totals with automatic deduction of linked Gadget &amp; Purchase EMIs
                </p>
              </div>
            </div>
            <button className="btn-primary-sm" onClick={() => setModalKind('creditCard')}>
              <Plus size={14} /> Add Statement
            </button>
          </div>

          {ledger.creditCardBills.length === 0 ? (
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
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.creditCardBills.map((bill) => {
                    const bd = dedup.billBreakdowns.find((b) => b.billId === bill.id);
                    const dedupAmt = bd?.deduplicatedEmiAmount || 0;
                    const nonEmi = bd?.nonEmiCardSpend ?? bill.statementAmount;
                    return (
                      <tr key={bill.id}>
                        <td data-label="Card">
                          <strong>{bill.cardName}</strong>
                          <div className="muted-xs">
                            {bill.billingMonth} · APR {bill.apr}%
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
                        <td data-label="Remove">
                          <button
                            className="icon-btn-danger"
                            title="Delete statement"
                            onClick={() => onDelete('creditCardBills', bill.id)}
                          >
                            <Trash2 size={15} />
                          </button>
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
                  Laptops, phones, appliances &amp; furniture EMIs (auto-calculates remaining months
                  from start date + tenure)
                </p>
              </div>
            </div>
            <button className="btn-primary-sm" onClick={() => setModalKind('productEmi')}>
              <Plus size={14} /> Add Gadget EMI
            </button>
          </div>

          {ledger.productEmis.length === 0 ? (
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
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.productEmis.map((emi) => {
                    const isDeduplicated = dedup.claimedEmiIds.includes(emi.id);
                    const remMonths = computeRemainingMonths(
                      emi.startDate,
                      emi.totalMonths,
                      emi.remainingMonths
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
                        <td data-label="Remove">
                          <button
                            className="icon-btn-danger"
                            title="Delete EMI"
                            onClick={() => onDelete('productEmis', emi.id)}
                          >
                            <Trash2 size={15} />
                          </button>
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

      {/* 3. Term & Personal Loans */}
      {showSection('loans') && (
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
            <button className="btn-primary-sm" onClick={() => setModalKind('loan')}>
              <Plus size={14} /> Add Loan
            </button>
          </div>

          {ledger.loans.length === 0 ? (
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
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.loans.map((loan) => {
                    const remMo = computeRemainingMonths(
                      loan.startDate,
                      loan.tenureMonths,
                      loan.remainingMonths
                    );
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
                          {formatINR(loan.principalRemaining)}
                        </td>
                        <td data-label="Interest Rate" className="tabular">
                          <span className={loan.interestRate >= 12 ? 'pill-danger' : 'pill-neutral'}>
                            {loan.interestRate}% p.a.
                          </span>
                        </td>
                        <td data-label="Tenure Left" className="tabular">
                          <div>
                            {remMo} {totalTenure ? `/ ${totalTenure}` : ''} mo left
                            {loan.startDate && <span className="muted-xs"> · From {loan.startDate}</span>}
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
                        <td data-label="Remove">
                          <button
                            className="icon-btn-danger"
                            title="Delete loan"
                            onClick={() => onDelete('loans', loan.id)}
                          >
                            <Trash2 size={15} />
                          </button>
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
                <button className="btn-primary-sm" onClick={() => setModalKind('rent')}>
                  <Plus size={14} /> Add Rent
                </button>
              </div>
              {ledger.rents.length === 0 ? (
                <p className="empty-state">No rent added.</p>
              ) : (
                <div className="compact-list">
                  {ledger.rents.map((r) => (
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
                <button className="btn-primary-sm" onClick={() => setModalKind('premium')}>
                  <Plus size={14} /> Add Policy
                </button>
              </div>
              {ledger.premiums.length === 0 ? (
                <p className="empty-state">No insurance policies added.</p>
              ) : (
                <div className="compact-list">
                  {ledger.premiums.map((p) => {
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

      {/* Modal Forms */}
      {modalKind && (
        <div className="modal-backdrop" onClick={() => setModalKind(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            {modalKind === 'creditCard' && (
              <form onSubmit={handleAddCc} className="modal-form">
                <h3>Add Credit Card Statement</h3>
                <label>
                  Card Name
                  <input
                    required
                    placeholder="e.g., HDFC Millennia"
                    value={ccForm.cardName}
                    onChange={(e) => setCcForm({ ...ccForm, cardName: e.target.value })}
                  />
                </label>
                <div className="form-row-2">
                  <label>
                    Total Statement Amount (₹)
                    <input
                      required
                      type="number"
                      min="0"
                      value={ccForm.statementAmount}
                      onChange={(e) => setCcForm({ ...ccForm, statementAmount: e.target.value })}
                    />
                  </label>
                  <label>
                    Minimum Due (₹)
                    <input
                      type="number"
                      min="0"
                      value={ccForm.minimumDue}
                      onChange={(e) => setCcForm({ ...ccForm, minimumDue: e.target.value })}
                    />
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Billing Month
                    <input
                      type="month"
                      value={ccForm.billingMonth}
                      onChange={(e) => setCcForm({ ...ccForm, billingMonth: e.target.value })}
                    />
                  </label>
                  <label>
                    Due Date
                    <input
                      type="date"
                      value={ccForm.dueDate}
                      onChange={(e) => setCcForm({ ...ccForm, dueDate: e.target.value })}
                    />
                  </label>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={ccForm.autoDeduplicateLinkedEmis}
                    onChange={(e) =>
                      setCcForm({ ...ccForm, autoDeduplicateLinkedEmis: e.target.checked })
                    }
                  />
                  <span>Auto-deduplicate Gadget EMIs billed on this card</span>
                </label>
                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModalKind(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Statement
                  </button>
                </div>
              </form>
            )}

            {modalKind === 'productEmi' && (
              <form onSubmit={handleAddEmi} className="modal-form">
                <h3>Add Gadget / Purchase EMI</h3>
                <label>
                  Item Name
                  <input
                    required
                    placeholder="e.g., iPhone 16 Pro / MacBook / Sony TV"
                    value={emiForm.productName}
                    onChange={(e) => setEmiForm({ ...emiForm, productName: e.target.value })}
                  />
                </label>
                <label>
                  Merchant / Lender
                  <input
                    placeholder="e.g., Amazon / HDFC No-Cost EMI"
                    value={emiForm.merchantOrLender}
                    onChange={(e) => setEmiForm({ ...emiForm, merchantOrLender: e.target.value })}
                  />
                </label>
                <div className="form-row-3">
                  <label>
                    Monthly EMI (₹)
                    <input
                      required
                      type="number"
                      min="1"
                      value={emiForm.monthlyEmi}
                      onChange={(e) => setEmiForm({ ...emiForm, monthlyEmi: e.target.value })}
                    />
                  </label>
                  <label>
                    Start Month
                    <input
                      required
                      type="month"
                      value={emiForm.startDate}
                      onChange={(e) => setEmiForm({ ...emiForm, startDate: e.target.value })}
                    />
                  </label>
                  <label>
                    Total Tenure (Mo)
                    <input
                      required
                      type="number"
                      min="1"
                      value={emiForm.totalMonths}
                      onChange={(e) => setEmiForm({ ...emiForm, totalMonths: e.target.value })}
                    />
                  </label>
                </div>
                <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
                  Auto-calculated remaining: {computedEmiRemaining} / {emiForm.totalMonths || 0} months
                </div>
                <label>
                  Payment Source
                  <select
                    value={emiForm.paymentSource}
                    onChange={(e) =>
                      setEmiForm({
                        ...emiForm,
                        paymentSource: e.target.value as 'credit_card' | 'bank_nbfc',
                      })
                    }
                  >
                    <option value="credit_card">Credit Card EMI (Can deduplicate with CC Bill)</option>
                    <option value="bank_nbfc">Bank / NBFC Auto-Debit (Bajaj Finserv, etc.)</option>
                  </select>
                </label>

                {emiForm.paymentSource === 'credit_card' && (
                  <>
                    {ledger.creditCardBills.length > 0 ? (
                      <label>
                        Link to Credit Card Statement
                        <select
                          value={emiForm.creditCardBillId}
                          onChange={(e) => {
                            const bill = ledger.creditCardBills.find((b) => b.id === e.target.value);
                            setEmiForm({
                              ...emiForm,
                              creditCardBillId: e.target.value,
                              creditCardName: bill?.cardName || emiForm.creditCardName,
                            });
                          }}
                        >
                          <option value="">-- Match by Card Name --</option>
                          {ledger.creditCardBills.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.cardName} ({formatINR(b.statementAmount)})
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label>
                        Credit Card Name
                        <input
                          placeholder="e.g., HDFC Millennia"
                          value={emiForm.creditCardName}
                          onChange={(e) => setEmiForm({ ...emiForm, creditCardName: e.target.value })}
                        />
                      </label>
                    )}

                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={emiForm.includedInCardBill}
                        onChange={(e) =>
                          setEmiForm({ ...emiForm, includedInCardBill: e.target.checked })
                        }
                      />
                      <span>
                        Already included in the Credit Card statement (deduplicate from net total)
                      </span>
                    </label>
                  </>
                )}

                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModalKind(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Gadget EMI
                  </button>
                </div>
              </form>
            )}

            {modalKind === 'loan' && (
              <form onSubmit={handleAddLoan} className="modal-form">
                <h3>Add Term / Personal Loan</h3>
                <div className="form-row-2">
                  <label>
                    Loan Name
                    <input
                      required
                      placeholder="e.g., SBI Home Loan / HDFC Personal"
                      value={loanForm.name}
                      onChange={(e) => setLoanForm({ ...loanForm, name: e.target.value })}
                    />
                  </label>
                  <label>
                    Loan Type
                    <select
                      value={loanForm.loanType}
                      onChange={(e) =>
                        setLoanForm({ ...loanForm, loanType: e.target.value as LoanItem['loanType'] })
                      }
                    >
                      <option value="Home">Home</option>
                      <option value="Car">Car / Bike</option>
                      <option value="Personal">Personal</option>
                      <option value="Education">Education</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Monthly EMI (₹)
                    <input
                      required
                      type="number"
                      min="1"
                      value={loanForm.monthlyEmi}
                      onChange={(e) => setLoanForm({ ...loanForm, monthlyEmi: e.target.value })}
                    />
                  </label>
                  <label>
                    Principal Remaining (₹)
                    <input
                      required
                      type="number"
                      min="0"
                      value={loanForm.principalRemaining}
                      onChange={(e) =>
                        setLoanForm({ ...loanForm, principalRemaining: e.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="form-row-2">
                  <label>
                    Loan Start Month
                    <input
                      required
                      type="month"
                      value={loanForm.startDate}
                      onChange={(e) => setLoanForm({ ...loanForm, startDate: e.target.value })}
                    />
                  </label>
                  <label>
                    Total Tenure (Months)
                    <input
                      required
                      type="number"
                      min="1"
                      value={loanForm.tenureMonths}
                      onChange={(e) => setLoanForm({ ...loanForm, tenureMonths: e.target.value })}
                    />
                  </label>
                </div>
                <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
                  Auto-calculated remaining: {computedLoanRemaining} / {loanForm.tenureMonths || 0} months
                </div>
                <div className="form-row-2">
                  <label>
                    Interest Rate (% p.a.)
                    <input
                      required
                      type="number"
                      step="0.1"
                      min="0"
                      value={loanForm.interestRate}
                      onChange={(e) => setLoanForm({ ...loanForm, interestRate: e.target.value })}
                    />
                  </label>
                  <label>
                    EMI Due Day
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={loanForm.dueDay}
                      onChange={(e) => setLoanForm({ ...loanForm, dueDay: e.target.value })}
                    />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModalKind(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Loan
                  </button>
                </div>
              </form>
            )}

            {modalKind === 'rent' && (
              <form onSubmit={handleAddRent} className="modal-form">
                <h3>Add Housing / Rent</h3>
                <label>
                  Property / Label
                  <input
                    required
                    placeholder="e.g., 2BHK Apartment — HSR Layout"
                    value={rentForm.label}
                    onChange={(e) => setRentForm({ ...rentForm, label: e.target.value })}
                  />
                </label>
                <div className="form-row-3">
                  <label>
                    Monthly Rent (₹)
                    <input
                      required
                      type="number"
                      min="0"
                      value={rentForm.monthlyAmount}
                      onChange={(e) => setRentForm({ ...rentForm, monthlyAmount: e.target.value })}
                    />
                  </label>
                  <label>
                    Security Deposit (₹)
                    <input
                      type="number"
                      min="0"
                      value={rentForm.securityDeposit}
                      onChange={(e) =>
                        setRentForm({ ...rentForm, securityDeposit: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Due Day
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={rentForm.dueDay}
                      onChange={(e) => setRentForm({ ...rentForm, dueDay: e.target.value })}
                    />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModalKind(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Rent
                  </button>
                </div>
              </form>
            )}

            {modalKind === 'premium' && (
              <form onSubmit={handleAddPremium} className="modal-form">
                <h3>Add Insurance / Protection Plan</h3>
                <div className="form-row-2">
                  <label>
                    Policy Name
                    <input
                      required
                      placeholder="e.g., Star Health / Term Life Plan"
                      value={premForm.policyName}
                      onChange={(e) => setPremForm({ ...premForm, policyName: e.target.value })}
                    />
                  </label>
                  <label>
                    Category
                    <select
                      value={premForm.category}
                      onChange={(e) =>
                        setPremForm({
                          ...premForm,
                          category: e.target.value as PremiumItem['category'],
                        })
                      }
                    >
                      <option value="Health">Health</option>
                      <option value="Term Life">Term Life</option>
                      <option value="Motor">Motor / Vehicle</option>
                      <option value="Endowment/ULIP">Endowment / ULIP</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>
                </div>
                <div className="form-row-3">
                  <label>
                    Billed Amount (₹)
                    <input
                      required
                      type="number"
                      min="1"
                      value={premForm.amount}
                      onChange={(e) => setPremForm({ ...premForm, amount: e.target.value })}
                    />
                  </label>
                  <label>
                    Frequency
                    <select
                      value={premForm.frequency}
                      onChange={(e) =>
                        setPremForm({
                          ...premForm,
                          frequency: e.target.value as PremiumItem['frequency'],
                        })
                      }
                    >
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                      <option value="half_yearly">Half-Yearly</option>
                      <option value="annual">Annual</option>
                    </select>
                  </label>
                  <label>
                    Next Due Date
                    <input
                      type="date"
                      value={premForm.nextDueDate}
                      onChange={(e) => setPremForm({ ...premForm, nextDueDate: e.target.value })}
                    />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setModalKind(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Policy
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
