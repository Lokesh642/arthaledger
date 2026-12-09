import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import {
  computeLoanPrepayment,
  computeLoanPrincipalRemaining,
  formatINR,
} from '../../../shared/financeEngine';
import type { LoanItem } from '../../types/finance';

interface Props {
  loans: LoanItem[];
}

export const LoanPrepaymentCard: React.FC<Props> = ({ loans }) => {
  const activeLoans = useMemo(
    () =>
      loans.filter(
        (l) => !l.deletedAt && computeLoanPrincipalRemaining(l) > 0 && l.monthlyEmi > 0
      ),
    [loans]
  );

  const [selectedLoanId, setSelectedLoanId] = useState<string>(activeLoans[0]?.id || '');
  const [extraMonthly, setExtraMonthly] = useState<number>(3000);

  const selectedLoan =
    activeLoans.find((l) => l.id === selectedLoanId) || activeLoans[0] || null;

  const result = useMemo(
    () => (selectedLoan ? computeLoanPrepayment(selectedLoan, extraMonthly) : null),
    [selectedLoan, extraMonthly]
  );

  if (activeLoans.length === 0 || !selectedLoan || !result) return null;

  return (
    <section className="card">
      <div className="card-header">
        <div className="title-with-icon">
          <Calculator size={18} className="icon-indigo" />
          <div>
            <h3>Loan Prepayment &amp; Interest Savings Calculator</h3>
            <p className="muted-sm">
              Simulate adding extra principal each month (Avalanche priority: highest interest rate first)
            </p>
          </div>
        </div>
        <select
          className="compact-select"
          value={selectedLoan.id}
          onChange={(e) => setSelectedLoanId(e.target.value)}
        >
          {activeLoans.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.interestRate}%)
            </option>
          ))}
        </select>
      </div>

      <div className="sim-grid">
        <div className="sim-controls">
          <div className="slider-group">
            <div className="slider-head">
              <span>Extra Monthly Prepayment on {selectedLoan.name}</span>
              <strong className="tabular">{formatINR(extraMonthly)}/mo</strong>
            </div>
            <input
              type="range"
              min="0"
              max="25000"
              step="500"
              value={extraMonthly}
              onChange={(e) => setExtraMonthly(Number(e.target.value))}
            />
          </div>
          <div className="muted-xs tabular">
            Current EMI: {formatINR(selectedLoan.monthlyEmi)} · Principal:{' '}
            {formatINR(computeLoanPrincipalRemaining(selectedLoan))} · Rate:{' '}
            {selectedLoan.interestRate}% p.a.
          </div>
        </div>

        <div className="sim-results tabular">
          <div className="sim-metric-row">
            <span>Months Saved</span>
            <strong className="text-emerald">
              {result.monthsSaved} months faster ({result.baseMonths} → {result.newMonths} mo)
            </strong>
          </div>
          <div className="sim-metric-row">
            <span>Total Interest Saved</span>
            <strong className="text-indigo">{formatINR(result.interestSaved)}</strong>
          </div>
          <div className="sim-metric-row">
            <span>New Total Interest</span>
            <span>
              {formatINR(result.newInterest)} <small className="muted-xs">(vs {formatINR(result.baseInterest)})</small>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
