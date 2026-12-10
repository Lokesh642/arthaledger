import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import {
  computeLoanPrepaymentPlan,
  computeLoanPrincipalRemaining,
  formatINR,
} from '../../../shared/financeEngine';
import type { LoanItem } from '../../types/finance';

interface Props {
  loans: LoanItem[];
}

type PlanMode = 'annual_pct' | 'preclose_only' | 'monthly_and_preclose';

export const LoanPrepaymentCard: React.FC<Props> = ({ loans }) => {
  const activeLoans = useMemo(
    () =>
      loans.filter(
        (l) => !l.deletedAt && computeLoanPrincipalRemaining(l) > 0 && l.monthlyEmi > 0
      ),
    [loans]
  );

  const [selectedLoanId, setSelectedLoanId] = useState<string>(activeLoans[0]?.id || '');
  const [mode, setMode] = useState<PlanMode>('annual_pct');
  const [annualPartPct, setAnnualPartPct] = useState<number>(25);
  const [annualPartCount, setAnnualPartCount] = useState<number>(2);
  const [extraMonthly, setExtraMonthly] = useState<number>(3000);
  const [preclosePenaltyPct, setPreclosePenaltyPct] = useState<number>(0);
  const [targetPrecloseMonth, setTargetPrecloseMonth] = useState<number>(0);

  const selectedLoan =
    activeLoans.find((l) => l.id === selectedLoanId) || activeLoans[0] || null;

  const plan = useMemo(
    () =>
      selectedLoan
        ? computeLoanPrepaymentPlan(selectedLoan, {
            mode,
            extraMonthly,
            annualPartPct,
            annualPartCount,
            preclosePenaltyPct,
            targetPrecloseMonth,
          })
        : null,
    [
      selectedLoan,
      mode,
      extraMonthly,
      annualPartPct,
      annualPartCount,
      preclosePenaltyPct,
      targetPrecloseMonth,
    ]
  );

  if (activeLoans.length === 0 || !selectedLoan || !plan) return null;

  return (
    <section className="card">
      <div className="card-header">
        <div className="title-with-icon">
          <Calculator size={18} className="icon-indigo" />
          <div>
            <h3>Customizable Loan Part-Payment &amp; Preclosure Analyzer</h3>
            <p className="muted-sm">
              Compare regular EMIs vs annual % part-payments vs preclosing now or after part-payments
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

      {/* Strategy Selector Pills */}
      <div className="filter-pills" style={{ marginBottom: 14 }}>
        <button
          type="button"
          className={`filter-pill ${mode === 'annual_pct' ? 'active' : ''}`}
          onClick={() => setMode('annual_pct')}
        >
          Annual / FY % Cap + Preclose
        </button>
        <button
          type="button"
          className={`filter-pill ${mode === 'preclose_only' ? 'active' : ''}`}
          onClick={() => setMode('preclose_only')}
        >
          Preclose Only
        </button>
        <button
          type="button"
          className={`filter-pill ${mode === 'monthly_and_preclose' ? 'active' : ''}`}
          onClick={() => setMode('monthly_and_preclose')}
        >
          Monthly Part-Pay &amp; Preclose
        </button>
      </div>

      <div className="sim-grid">
        <div className="sim-controls">
          {mode === 'annual_pct' && (
            <div className="form-row-2">
              <label className="inline-field">
                Max Part-Payment % / FY
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  value={annualPartPct}
                  onChange={(e) => setAnnualPartPct(Number(e.target.value) || 0)}
                />
              </label>
              <label className="inline-field">
                Number of Financial Years
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={annualPartCount}
                  onChange={(e) => setAnnualPartCount(Number(e.target.value) || 0)}
                />
              </label>
            </div>
          )}

          {mode === 'monthly_and_preclose' && (
            <div className="slider-group">
              <div className="slider-head">
                <span>Monthly Extra Part-Payment (₹)</span>
                <strong className="tabular">{formatINR(extraMonthly)}/mo</strong>
              </div>
              <input
                type="range"
                min="0"
                max="30000"
                step="500"
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Number(e.target.value))}
              />
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                style={{ marginTop: 8 }}
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Number(e.target.value) || 0)}
              />
            </div>
          )}

          <div className="form-row-2">
            <label className="inline-field">
              Preclosure Fee / Penalty (%)
              <input
                type="number"
                min="0"
                max="15"
                step="0.01"
                value={preclosePenaltyPct}
                onChange={(e) => setPreclosePenaltyPct(Number(e.target.value) || 0)}
              />
            </label>
            {mode !== 'preclose_only' && (
              <label className="inline-field">
                Preclose After Month (0 = Full Payoff)
                <input
                  type="number"
                  min="0"
                  max="360"
                  value={targetPrecloseMonth}
                  onChange={(e) => setTargetPrecloseMonth(Number(e.target.value) || 0)}
                />
              </label>
            )}
          </div>

          <div className="muted-xs tabular">
            Outstanding: {formatINR(plan.principal)} · EMI: {formatINR(plan.monthlyEmi)} · Rate:{' '}
            {plan.annualRate}% p.a. · Payoff tenure left: {plan.baseMonths} mo
            {selectedLoan.maturityDate ? ` (Maturity ${selectedLoan.maturityDate})` : ''}
          </div>
        </div>

        <div className="sim-results tabular">
          <div className="sim-metric-row">
            <span>Preclose Total Loan Now</span>
            <strong>
              {formatINR(plan.precloseNowTotal)}{' '}
              <small className="text-emerald">(Saves {formatINR(plan.precloseNowInterestSaved)})</small>
            </strong>
          </div>

          {mode !== 'preclose_only' && (
            <>
              <div className="sim-metric-row">
                <span>
                  {targetPrecloseMonth > 0
                    ? `Balance to Preclose at Month ${targetPrecloseMonth}`
                    : mode === 'annual_pct' && plan.partPaymentSchedule.length > 0
                    ? 'Balance After FY Part-Payments'
                    : 'Payoff Timeline'}
                </span>
                <strong className="text-indigo">
                  {targetPrecloseMonth > 0 || (mode === 'annual_pct' && plan.partPaymentSchedule.length > 0)
                    ? formatINR(plan.precloseAtTargetTotal)
                    : `${plan.planMonths} mo`}
                </strong>
              </div>
              <div className="sim-metric-row">
                <span>Months Saved vs Regular</span>
                <strong className="text-emerald">
                  {plan.monthsSaved} months faster ({plan.baseMonths} → {plan.planMonths} mo)
                </strong>
              </div>
              <div className="sim-metric-row">
                <span>Interest Saved vs Regular</span>
                <strong className="text-emerald">
                  {formatINR(plan.interestSaved)}{' '}
                  <small className="muted-xs">
                    ({formatINR(plan.planInterest)} vs {formatINR(plan.baseInterest)})
                  </small>
                </strong>
              </div>
            </>
          )}

          {mode === 'annual_pct' && plan.partPaymentSchedule.length > 0 && (
            <div className="part-pay-schedule">
              {plan.partPaymentSchedule.map((row) => (
                <div key={row.yearIndex} className="muted-xs">
                  FY {row.yearIndex} (Mo {row.monthNumber}): {annualPartPct}% of{' '}
                  {formatINR(row.outstandingBefore)} ={' '}
                  <strong>{formatINR(row.partPaymentAmount)}</strong> → Left{' '}
                  {formatINR(row.outstandingAfter)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
