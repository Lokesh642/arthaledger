import React, { useMemo, useState } from 'react';
import { ArrowRight, CalendarCheck, Compass, Flag, Printer, Sliders, Sparkles, Target } from 'lucide-react';
import { formatINR, formatMonthLabel } from '../../shared/financeEngine';
import type { ActiveTab, FinancialReport } from '../types/finance';
import { CashflowAllocationBar, StabilityGauge } from './Charts';

interface Props {
  report: FinancialReport;
  onNavigate: (tab: ActiveTab) => void;
}

export const AdvisorTab: React.FC<Props> = ({ report, onNavigate }) => {
  const { cashflow, liabilities, quickCommerce, savingsAndInvestments, goals, stability, suggestions } =
    report;

  const weakestPillar = useMemo(() => {
    return [...stability.pillars].sort((a, b) => a.score / a.max - b.score / b.max)[0];
  }, [stability.pillars]);

  const goalFundingGap = Math.max(0, goals.totalTarget - goals.totalSaved);
  const monthsToFundGoals =
    goalFundingGap > 0 && cashflow.unallocatedMonthlySurplus > 500
      ? Math.ceil(goalFundingGap / cashflow.unallocatedMonthlySurplus)
      : null;

  // Interactive "What-If" Stability Simulator controls
  const [cutQcPct, setCutQcPct] = useState(35);
  const [extraDebtPay, setExtraDebtPay] = useState(5000);
  const [boostSip, setBoostSip] = useState(5000);

  const simulation = useMemo(() => {
    const income = Math.max(1, cashflow.monthlyIncome);
    const qcSaved = Math.round(quickCommerce.discretionaryDeliverySpend * (cutQcPct / 100));
    const newQcSpend = Math.max(0, quickCommerce.totalSpend - qcSaved);
    const newQcPct = (newQcSpend / income) * 100;

    // Extra debt pay reduces annual interest & accelerates EMI payoff; reflect lower effective liability pressure
    const newLiabilities = Math.max(0, liabilities.netMonthlyLiabilities - extraDebtPay * 0.35);
    const newDti = (newLiabilities / income) * 100;

    const newMonthlySip =
      savingsAndInvestments.totalMonthlySip +
      savingsAndInvestments.monthlySavingsContribution +
      boostSip +
      qcSaved;
    const newInvestRate = (newMonthlySip / income) * 100;

    // Estimate new pillar scores
    let dtiPts = 4;
    if (newDti <= 25) dtiPts = 25;
    else if (newDti <= 35) dtiPts = 21;
    else if (newDti <= 45) dtiPts = 15;
    else if (newDti <= 55) dtiPts = 9;

    let invPts = 2;
    if (newInvestRate >= 30) invPts = 25;
    else if (newInvestRate >= 20) invPts = 20;
    else if (newInvestRate >= 12) invPts = 14;
    else if (newInvestRate >= 5) invPts = 8;

    let qcPts = 1;
    if (newQcPct <= 3) qcPts = 15;
    else if (newQcPct <= 5) qcPts = 12;
    else if (newQcPct <= 8) qcPts = 8;
    else if (newQcPct <= 12) qcPts = 4;

    const emergencyPts = stability.pillars.find((p) => p.key === 'emergency')?.score || 0;
    const protPts = stability.pillars.find((p) => p.key === 'protection')?.score || 0;
    const projectedScore = Math.min(100, Math.round(dtiPts + invPts + emergencyPts + qcPts + protPts));

    const monthlyWealthDelta = qcSaved + boostSip + extraDebtPay;
    const oneYearBenefit = monthlyWealthDelta * 12;
    // 10-year FV of redirected SIP (qcSaved + boostSip) at 12% p.a.
    const monthlyRedirect = qcSaved + boostSip;
    const r = 0.12 / 12;
    const tenYearSipValue =
      monthlyRedirect > 0
        ? Math.round(monthlyRedirect * ((Math.pow(1 + r, 120) - 1) / r) * (1 + r))
        : 0;

    return {
      qcSaved,
      newDti,
      newInvestRate,
      projectedScore,
      scoreGain: projectedScore - stability.score,
      oneYearBenefit,
      tenYearSipValue,
    };
  }, [
    cashflow.monthlyIncome,
    quickCommerce.discretionaryDeliverySpend,
    quickCommerce.totalSpend,
    liabilities.netMonthlyLiabilities,
    savingsAndInvestments.totalMonthlySip,
    savingsAndInvestments.monthlySavingsContribution,
    stability.pillars,
    stability.score,
    cutQcPct,
    extraDebtPay,
    boostSip,
  ]);

  return (
    <div className="tab-stack">
      {/* Executive Report Header */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Financial Stability Report & Action Plan</h2>
            <p className="muted-sm">
              Generated live from your liabilities, deduplicated CC/EMIs, investments & Swiggy/Zepto
              spending ({formatMonthLabel(report.activeMonth)})
            </p>
          </div>
          <button className="btn-outline-sm no-print" onClick={() => window.print()}>
            <Printer size={14} /> Print / Save PDF
          </button>
        </div>

        <div className="report-summary-strip">
          <div className="rs-item">
            <span>Monthly Salary + Income</span>
            <strong className="tabular">{formatINR(cashflow.monthlyIncome)}</strong>
          </div>
          <div className="rs-item">
            <span>True Liabilities ({cashflow.salaryDaysForDebt.toFixed(1)}d salary)</span>
            <strong className="tabular">
              {formatINR(liabilities.netMonthlyLiabilities)} ({cashflow.dtiRatio.toFixed(1)}%)
            </strong>
          </div>
          <div className="rs-item">
            <span>Bike, Fuel, Travel &amp; Food</span>
            <strong className="tabular">
              {formatINR(cashflow.totalLivingAndFoodSpend)} (
              {cashflow.livingExpensesPctOfIncome.toFixed(1)}%)
            </strong>
          </div>
          <div className="rs-item">
            <span>Savings + SIP Rate</span>
            <strong className="tabular">{cashflow.savingsAndInvestmentRate.toFixed(1)}%</strong>
          </div>
          <div className="rs-item">
            <span>Friends Net (Get − Give)</span>
            <strong className="tabular">
              {report.friends.netFriendBalance >= 0 ? '+' : ''}
              {formatINR(report.friends.netFriendBalance)}
            </strong>
          </div>
        </div>

        {/* Per-₹100 Cashflow Waterfall Bar */}
        <div style={{ marginTop: 14 }}>
          <CashflowAllocationBar
            income={cashflow.monthlyIncome}
            liabilities={liabilities.netMonthlyLiabilities}
            sips={savingsAndInvestments.totalMonthlySip}
            quickCommerce={quickCommerce.totalSpend}
            otherExpenses={cashflow.otherExpensesSpend}
            surplus={cashflow.unallocatedMonthlySurplus}
          />
        </div>
      </section>

      {/* Innovative Executive Diagnostics Strip (Point 9) */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>Debt-Free Countdown</span>
            <CalendarCheck size={17} className="icon-emerald" />
          </div>
          <div className="kpi-value tabular">
            {liabilities.debtFreeDate
              ? `${liabilities.debtFreeMonths} mo`
              : 'Debt-Free ✓'}
          </div>
          <div className="kpi-sub">
            {liabilities.debtFreeDate
              ? `By ${formatMonthLabel(liabilities.debtFreeDate)} · Frees ${formatINR(
                  liabilities.loansMonthly + liabilities.productEmisMonthly
                )}/mo`
              : 'Zero active loans or gadget EMIs'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Fastest Rank Boost</span>
            <Target size={17} className="icon-amber" />
          </div>
          <div className="kpi-value tabular">
            {weakestPillar ? `${weakestPillar.score}/${weakestPillar.max}` : `${stability.score}/100`}
          </div>
          <div className="kpi-sub">
            {weakestPillar
              ? `Focus: ${weakestPillar.label} (${weakestPillar.metric}) — +${
                  weakestPillar.max - weakestPillar.score
                } pts upside`
              : 'All pillars maxed'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Liquid vs Locked Cash</span>
            <Compass size={17} className="icon-sky" />
          </div>
          <div className="kpi-value tabular">
            {formatINR(savingsAndInvestments.totalLiquidSavings)}
          </div>
          <div className="kpi-sub">
            {savingsAndInvestments.totalLockedSavings > 0
              ? `${formatINR(savingsAndInvestments.totalLockedSavings)} locked (PF / 10% hold)`
              : `${cashflow.emergencyRunwayMonths.toFixed(1)} mo emergency runway`}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Goals &amp; Endowment Wealth</span>
            <Flag size={17} className="icon-indigo" />
          </div>
          <div className="kpi-value tabular">
            {goals.totalTarget > 0
              ? `${goals.overallPct.toFixed(0)}% funded`
              : formatINR(savingsAndInvestments.endowmentProjectedPayout)}
          </div>
          <div className="kpi-sub">
            {goals.totalTarget > 0
              ? `Gap ${formatINR(goalFundingGap)}${
                  monthsToFundGoals ? ` (~${monthsToFundGoals} mo)` : ''
                }${
                  savingsAndInvestments.endowmentProjectedPayout > 0
                    ? ` · Endowment ${formatINR(savingsAndInvestments.endowmentProjectedPayout)}`
                    : ''
                }`
              : 'Add Life Goals or Endowment maturity plans'}
          </div>
        </div>
      </div>

      {/* 5-Pillar Stability Scorecard */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>5-Pillar Financial Health Breakdown</h2>
            <p className="muted-sm">
              Pinpoints which exact ratio is helping or holding back your {stability.score}/100 rank
            </p>
          </div>
        </div>
        <div className="category-bars">
          {stability.pillars.map((p) => {
            const pct = (p.score / p.max) * 100;
            const color = pct >= 75 ? '#10b981' : pct >= 45 ? '#f59e0b' : '#e11d48';
            return (
              <div key={p.key} className="pillar-row">
                <div className="pillar-labels">
                  <span>
                    {p.label} <span className="muted-xs">({p.metric})</span>
                  </span>
                  <strong className="tabular">
                    {p.score} / {p.max}
                  </strong>
                </div>
                <div className="progress-track sm">
                  <div className="progress-fill" style={{ width: `${pct}%`, backgroundColor: color }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive What-If Simulator */}
      <section className="card no-print">
        <div className="card-header">
          <div className="title-with-icon">
            <Sliders size={18} className="icon-indigo" />
            <div>
              <h2>“What-If” Financial Stability Simulator</h2>
              <p className="muted-sm">
                Adjust levers below to see how small habit & debt changes raise your score and 10-year
                wealth
              </p>
            </div>
          </div>
        </div>

        <div className="sim-grid">
          <div className="sim-controls">
            <div className="slider-group">
              <div className="slider-head">
                <span>Trim discretionary Swiggy & Zepto orders</span>
                <strong className="tabular">
                  {cutQcPct}% (−{formatINR(simulation.qcSaved)}/mo)
                </strong>
              </div>
              <input
                type="range"
                min="0"
                max="80"
                step="5"
                value={cutQcPct}
                onChange={(e) => setCutQcPct(Number(e.target.value))}
              />
            </div>

            <div className="slider-group">
              <div className="slider-head">
                <span>Extra monthly high-interest debt prepayment</span>
                <strong className="tabular">{formatINR(extraDebtPay)}/mo</strong>
              </div>
              <input
                type="range"
                min="0"
                max="30000"
                step="1000"
                value={extraDebtPay}
                onChange={(e) => setExtraDebtPay(Number(e.target.value))}
              />
            </div>

            <div className="slider-group">
              <div className="slider-head">
                <span>Additional monthly SIP / emergency contribution</span>
                <strong className="tabular">{formatINR(boostSip)}/mo</strong>
              </div>
              <input
                type="range"
                min="0"
                max="30000"
                step="1000"
                value={boostSip}
                onChange={(e) => setBoostSip(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="sim-results">
            <div className="sim-score-box">
              <StabilityGauge
                score={simulation.projectedScore}
                band={
                  simulation.scoreGain > 0
                    ? `+${simulation.scoreGain} pts projected improvement`
                    : 'Current baseline'
                }
              />
            </div>
            <div className="sim-metrics tabular">
              <div className="sim-metric-row">
                <span>Projected Savings + SIP Rate</span>
                <strong>{simulation.newInvestRate.toFixed(1)}% of income</strong>
              </div>
              <div className="sim-metric-row">
                <span>1-Year Extra Cash / Debt Reduction</span>
                <strong className="text-emerald">+{formatINR(simulation.oneYearBenefit)}</strong>
              </div>
              <div className="sim-metric-row">
                <span>10-Year SIP Corpus (at 12% p.a.)</span>
                <strong className="text-indigo">{formatINR(simulation.tenYearSipValue)}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full Personalized Tips & Suggestions */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <Sparkles size={18} className="icon-emerald" />
            <div>
              <h2>Personalized Tips & Recommendations ({suggestions.length})</h2>
              <p className="muted-sm">
                Ordered by impact on your cashflow stability, debt cost & wealth trajectory
              </p>
            </div>
          </div>
        </div>

        <div className="tips-list">
          {suggestions.map((tip) => (
            <div key={tip.id} className={`tip-card horizontal priority-${tip.priority}`}>
              <div className="tip-body">
                <div className="tip-top">
                  <span className={`priority-tag ${tip.priority}`}>
                    {tip.priority === 'high'
                      ? 'High Priority'
                      : tip.priority === 'medium'
                      ? 'Recommended'
                      : 'Good to Know'}
                  </span>
                  <span className="tip-cat">{tip.category}</span>
                  {tip.impactMonthly > 0 && (
                    <span className="impact-badge tabular">
                      Impact: {formatINR(tip.impactMonthly)}/mo
                    </span>
                  )}
                </div>
                <h3>{tip.title}</h3>
                <p>{tip.detail}</p>
              </div>
              <button className="btn-outline-sm no-print" onClick={() => onNavigate(tip.targetTab)}>
                {tip.actionLabel} <ArrowRight size={13} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
