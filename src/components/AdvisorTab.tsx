import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Compass,
  Flag,
  Flame,
  Layers,
  Printer,
  ShieldAlert,
  Sliders,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  computeDebtPayoffComparison,
  formatINR,
  formatMonthLabel,
} from '../../shared/financeEngine';
import type { ActiveTab, FinancialReport } from '../types/finance';
import { CashflowAllocationBar, StabilityGauge } from './Charts';

interface Props {
  report: FinancialReport;
  onNavigate: (tab: ActiveTab) => void;
}

type PayoffStrategyKey = 'regular' | 'avalanche' | 'snowball';

function scoreFromBands(val: number, bands: Array<[number, number]>, fallback: number, descending = false): number {
  for (const [threshold, pts] of bands) {
    if (descending ? val <= threshold : val >= threshold) return pts;
  }
  return fallback;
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

  // Interactive Debt Payoff Strategy Planner (Regular vs Avalanche vs Snowball)
  const [strategy, setStrategy] = useState<PayoffStrategyKey>('avalanche');
  const [plannerExtra, setPlannerExtra] = useState(3000);

  const plannerComparison = useMemo(() => {
    return computeDebtPayoffComparison(liabilities.activeDebtItems || [], plannerExtra);
  }, [liabilities.activeDebtItems, plannerExtra]);

  const selectedPlan = plannerComparison[strategy];
  const stageOneMilestone = liabilities.debtPayoffComparison?.regular?.milestones?.[0] || null;

  const deployablePool =
    savingsAndInvestments.deployableAssetWorth ?? savingsAndInvestments.totalLiquidSavings;
  const deployableInvOnly = Math.max(0, deployablePool - savingsAndInvestments.totalLiquidSavings);
  const nonDeployablePortfolio = Math.max(
    0,
    savingsAndInvestments.totalPortfolioValue - deployableInvOnly
  );

  // 3-Tier Liquidity Bar calculations (no double-counting between Deployable Pool & Remaining Long-Term Assets)
  const totalLiquidityAndWealth =
    deployablePool + savingsAndInvestments.totalLockedSavings + nonDeployablePortfolio;

  const interestPer100 =
    cashflow.monthlyIncome > 0
      ? ((stability.monthlyInterestBurn || 0) / cashflow.monthlyIncome) * 100
      : 0;
  const principalPer100 =
    cashflow.monthlyIncome > 0 && liabilities.debtPayoffComparison
      ? (liabilities.debtPayoffComparison.monthlyPrincipalReduction / cashflow.monthlyIncome) * 100
      : 0;

  // Interactive Full 5-Pillar "What-If" Stability Simulator controls (start at live baseline 0)
  const [cutQcPct, setCutQcPct] = useState(0);
  const [extraDebtPay, setExtraDebtPay] = useState(0);
  const [boostSip, setBoostSip] = useState(0);

  const simulation = useMemo(() => {
    const income = Math.max(1, cashflow.monthlyIncome);
    const qcSaved = Math.round(quickCommerce.discretionaryDeliverySpend * (cutQcPct / 100));
    const newLivingSpend = Math.max(0, cashflow.totalLivingAndFoodSpend - qcSaved);
    const newLivingPct = (newLivingSpend / income) * 100;

    const simPayoff = computeDebtPayoffComparison(liabilities.activeDebtItems || [], extraDebtPay);
    const recurringBase =
      liabilities.recurringMonthlyLiabilities ?? liabilities.netMonthlyLiabilities;
    const newLiabilities = Math.max(0, recurringBase - extraDebtPay * 0.4);
    const newDti = (newLiabilities / income) * 100;

    const newMonthlySip =
      savingsAndInvestments.totalMonthlySip +
      savingsAndInvestments.monthlySavingsContribution +
      boostSip +
      qcSaved;
    const newInvestRate = (newMonthlySip / income) * 100;

    // 6-month liquid buffer growth if surplus/boost builds emergency runway
    const projectedLiquid = deployablePool + (qcSaved + boostSip) * 6;
    const burnBase = Math.max(1, cashflow.essentialMonthlyBurn || recurringBase);
    const projectedRunwayMo = projectedLiquid / burnBase;

    const dtiPts = scoreFromBands(
      newDti,
      [
        [25, 25],
        [35, 21],
        [45, 15],
        [55, 9],
      ],
      4,
      true
    );

    const invPts = scoreFromBands(
      newInvestRate,
      [
        [30, 25],
        [20, 20],
        [12, 14],
        [5, 8],
      ],
      2
    );

    const emergencyPts = scoreFromBands(
      projectedRunwayMo,
      [
        [6, 20],
        [4, 15],
        [2, 10],
        [1, 5],
      ],
      1
    );

    const qcPts = scoreFromBands(
      newLivingPct,
      [
        [8, 15],
        [14, 12],
        [22, 8],
        [30, 4],
      ],
      1,
      true
    );

    const baseProtPts = stability.pillars.find((p) => p.key === 'protection')?.score || 0;
    const debtBoostProt = extraDebtPay >= 3000 && simPayoff.avalanche.monthsSaved >= 2 ? 2 : 0;
    const protPts = Math.min(15, baseProtPts + debtBoostProt);

    const projectedScore = Math.min(100, Math.round(dtiPts + invPts + emergencyPts + qcPts + protPts));

    const monthlyWealthDelta = qcSaved + boostSip + extraDebtPay;
    const oneYearBenefit = monthlyWealthDelta * 12;
    const monthlyRedirect = qcSaved + boostSip;
    const r = 0.12 / 12;
    const tenYearSipValue =
      monthlyRedirect > 0
        ? Math.round(monthlyRedirect * ((Math.pow(1 + r, 120) - 1) / r) * (1 + r))
        : 0;

    const newSurplus = Math.max(0, cashflow.unallocatedMonthlySurplus + qcSaved + boostSip);
    const simMonthsToFundGoals =
      goalFundingGap > 0 && newSurplus > 500 ? Math.ceil(goalFundingGap / newSurplus) : null;

    return {
      qcSaved,
      newDti,
      newInvestRate,
      projectedRunwayMo,
      debtMonthsSaved: simPayoff.avalanche.monthsSaved,
      debtInterestSaved: simPayoff.avalanche.interestSaved,
      projectedScore,
      scoreGain: projectedScore - stability.score,
      oneYearBenefit,
      tenYearSipValue,
      simMonthsToFundGoals,
    };
  }, [
    cashflow.monthlyIncome,
    cashflow.totalLivingAndFoodSpend,
    cashflow.essentialMonthlyBurn,
    cashflow.unallocatedMonthlySurplus,
    quickCommerce.discretionaryDeliverySpend,
    liabilities.netMonthlyLiabilities,
    liabilities.recurringMonthlyLiabilities,
    liabilities.activeDebtItems,
    savingsAndInvestments.totalMonthlySip,
    savingsAndInvestments.monthlySavingsContribution,
    savingsAndInvestments.totalLiquidSavings,
    savingsAndInvestments.deployableAssetWorth,
    deployablePool,
    stability.pillars,
    stability.score,
    goalFundingGap,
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
            <h2>Financial Stability Report &amp; Action Plan</h2>
            <p className="muted-sm">
              Generated live from your liabilities, deduplicated CC/EMIs, investments &amp; Swiggy/Zepto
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
            <span>Recurring Liabilities ({cashflow.salaryDaysForDebt.toFixed(1)}d salary)</span>
            <strong className="tabular">
              {formatINR(liabilities.recurringMonthlyLiabilities ?? liabilities.netMonthlyLiabilities)}{' '}
              ({(liabilities.recurringDtiRatio ?? cashflow.dtiRatio).toFixed(1)}%)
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
            sips={savingsAndInvestments.totalMonthlySip + savingsAndInvestments.monthlySavingsContribution}
            quickCommerce={quickCommerce.totalSpend}
            otherExpenses={cashflow.otherExpensesSpend}
            surplus={cashflow.unallocatedMonthlySurplus}
          />
        </div>

        {/* Interest-Leak Callout */}
        {(stability.monthlyInterestBurn > 0 || liabilities.loansMonthly > 0) && (
          <div className="interest-leak-callout">
            <Flame size={15} className="icon-rose" />
            <span>
              <strong>Interest Leak Check:</strong> Out of every ₹100 earned,{' '}
              <strong className="text-rose">₹{interestPer100.toFixed(1)}</strong> goes purely to bank
              interest ({formatINR(stability.monthlyInterestBurn)}/mo burn ·{' '}
              {stability.weightedAvgInterestRate.toFixed(1)}% weighted APR), while{' '}
              <strong className="text-emerald">₹{principalPer100.toFixed(1)}</strong> reduces actual
              loan principal.
            </span>
          </div>
        )}
      </section>

      {/* 4-Card Executive Diagnostics Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>Debt-Free Countdown</span>
            <CalendarCheck size={17} className="icon-emerald" />
          </div>
          <div className="kpi-value tabular">
            {liabilities.debtFreeDate ? `${liabilities.debtFreeMonths} mo` : 'Debt-Free ✓'}
          </div>
          <div className="kpi-sub">
            {liabilities.debtFreeDate
              ? stageOneMilestone && stageOneMilestone.monthNumber < liabilities.debtFreeMonths
                ? `Next drop: ${formatMonthLabel(stageOneMilestone.date)} (+${formatINR(
                    stageOneMilestone.freedThisStage
                  )}/mo) · Full by ${formatMonthLabel(liabilities.debtFreeDate)}`
                : `By ${formatMonthLabel(liabilities.debtFreeDate)} · Frees ${formatINR(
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
              ? `Focus: ${weakestPillar.label} — +${
                  weakestPillar.max - weakestPillar.score
                } pts upside`
              : 'All pillars maxed'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Deployable vs Locked Cash</span>
            <Compass size={17} className="icon-sky" />
          </div>
          <div className="kpi-value tabular">{formatINR(deployablePool)}</div>
          <div className="kpi-sub">
            {cashflow.emergencyRunwayMonths.toFixed(1)} mo true runway
            {savingsAndInvestments.totalLockedSavings > 0
              ? ` · ${formatINR(savingsAndInvestments.totalLockedSavings)} locked${
                  savingsAndInvestments.earliestUnlockDate
                    ? ` (unlocks ${savingsAndInvestments.earliestUnlockDate})`
                    : ''
                }`
              : ''}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Goals &amp; 30d Buffer</span>
            <Flag size={17} className="icon-indigo" />
          </div>
          <div className="kpi-value tabular">
            {goals.totalTarget > 0
              ? `${goals.overallPct.toFixed(0)}% funded`
              : formatINR(cashflow.liquidAfterUpcomingDues)}
          </div>
          <div className="kpi-sub">
            {goals.totalTarget > 0
              ? `Gap ${formatINR(goalFundingGap)}${
                  monthsToFundGoals ? ` (~${monthsToFundGoals} mo)` : ''
                } · 30d dues ${formatINR(cashflow.upcoming30dDuesTotal)}`
              : `After 30d dues (${formatINR(cashflow.upcoming30dDuesTotal)} upcoming)`}
          </div>
        </div>
      </div>

      {/* 3-Tier Liquidity & Wealth Bar + Goal Liquidity Collision Detector */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <Layers size={18} className="icon-sky" />
              <div>
                <h2>3-Tier Cash &amp; Wealth Liquidity</h2>
                <p className="muted-sm">
                  Only Tier 1 protects your {cashflow.emergencyRunwayMonths.toFixed(1)}-month
                  emergency runway (burn {formatINR(cashflow.essentialMonthlyBurn)}/mo)
                </p>
              </div>
            </div>
          </div>

          {totalLiquidityAndWealth > 0 ? (
            <>
              <div className="liquidity-bar-track">
                {[
                  {
                    label: 'Tier 1: Deployable Pool',
                    val: deployablePool,
                    color: '#10b981',
                  },
                  {
                    label: 'Tier 2: PF / Cooldown Hold',
                    val: savingsAndInvestments.totalLockedSavings,
                    color: '#f59e0b',
                  },
                  {
                    label: 'Tier 3: Goal Gold & Endowment',
                    val: nonDeployablePortfolio,
                    color: '#6366f1',
                  },
                ].map((tier) => {
                  const pct = (tier.val / totalLiquidityAndWealth) * 100;
                  if (pct <= 0.5) return null;
                  return (
                    <div
                      key={tier.label}
                      className="cashflow-segment"
                      style={{ width: `${pct}%`, backgroundColor: tier.color }}
                      title={`${tier.label}: ${formatINR(tier.val)} (${pct.toFixed(1)}%)`}
                    />
                  );
                })}
              </div>

              <div className="liquidity-tier-list tabular">
                <div className="liquidity-tier-row">
                  <span>
                    <i className="legend-dot" style={{ backgroundColor: '#10b981' }} />
                    <strong>Deployable Contingency Pool</strong>
                    <small>Cash + Withdrawable PF + Unreserved Investments</small>
                  </span>
                  <strong>{formatINR(deployablePool)}</strong>
                </div>
                <div className="liquidity-tier-row">
                  <span>
                    <i className="legend-dot" style={{ backgroundColor: '#f59e0b' }} />
                    <strong>Restricted / Cooldown Cash</strong>
                    <small>
                      PF ({formatINR(savingsAndInvestments.pfLockedTotal)}) · Hold (
                      {formatINR(savingsAndInvestments.holdLockedTotal)})
                      {savingsAndInvestments.earliestUnlockDate
                        ? ` · Unlocks ${savingsAndInvestments.earliestUnlockDate}`
                        : ''}
                    </small>
                  </span>
                  <strong>{formatINR(savingsAndInvestments.totalLockedSavings)}</strong>
                </div>
                <div className="liquidity-tier-row">
                  <span>
                    <i className="legend-dot" style={{ backgroundColor: '#6366f1' }} />
                    <strong>Goal-Reserved &amp; Future Endowment</strong>
                    <small>
                      Reserved Gold + Endowment (
                      {formatINR(savingsAndInvestments.endowmentAccruedValue)})
                    </small>
                  </span>
                  <strong>{formatINR(nonDeployablePortfolio)}</strong>
                </div>
              </div>
            </>
          ) : (
            <p className="muted-sm">
              Add liquid savings, PF/High-Yield buckets, or investments to map liquidity tiers.
            </p>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <ShieldAlert size={18} className="icon-amber" />
              <div>
                <h2>Goal &amp; 30-Day Cashflow Check</h2>
                <p className="muted-sm">
                  Upcoming 30d bills: {formatINR(cashflow.upcoming30dDuesTotal)} · Buffer after dues:{' '}
                  <strong
                    className={
                      cashflow.liquidAfterUpcomingDues >= 0 ? 'text-emerald' : 'text-rose'
                    }
                  >
                    {formatINR(cashflow.liquidAfterUpcomingDues)}
                  </strong>
                </p>
              </div>
            </div>
            <button className="btn-outline-sm no-print" onClick={() => onNavigate('investments')}>
              Manage Goals <ArrowRight size={13} />
            </button>
          </div>

          {goals.collisions && goals.collisions.length > 0 ? (
            <div className="collision-list">
              {goals.collisions.slice(0, 4).map((c) => (
                <div key={c.goalId} className={`collision-row status-${c.status}`}>
                  <div className="collision-top">
                    <strong>{c.goalTitle}</strong>
                    <span className={`collision-pill ${c.status}`}>
                      {c.status === 'crunch'
                        ? 'Cash Crunch'
                        : c.status === 'tight'
                        ? 'Tight Pace'
                        : 'On Track'}
                    </span>
                  </div>
                  <div className="collision-meta tabular">
                    Gap {formatINR(c.gap)} · {c.note}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-sm">
              No active goal funding conflicts detected. Add target dates under Goals &amp; Life
              Quests to stress-test cashflow timelines.
            </p>
          )}
        </section>
      </div>

      {/* Boss-Clear Debt Milestone Ladder + Interactive Avalanche vs Snowball Planner */}
      {plannerComparison.activeCount > 0 && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <Zap size={18} className="icon-emerald" />
              <div>
                <h2>Avalanche vs Snowball Debt Payoff Planner</h2>
                <p className="muted-sm">
                  Automatically rolls freed EMIs from finished loans into the next target (Weighted
                  APR: {plannerComparison.weightedAvgInterestRate.toFixed(1)}%)
                </p>
              </div>
            </div>

            <div className="strategy-pills no-print">
              {(
                [
                  ['regular', 'Regular EMIs'],
                  ['avalanche', 'Avalanche (Highest %)'],
                  ['snowball', 'Snowball (Smallest ₹)'],
                ] as Array<[PayoffStrategyKey, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`strategy-pill ${strategy === key ? 'active' : ''}`}
                  onClick={() => setStrategy(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="planner-top-grid">
            <div className="slider-group no-print">
              <div className="slider-head">
                <span>Extra Monthly Payoff Accelerator</span>
                <strong className="tabular">{formatINR(plannerExtra)}/mo</strong>
              </div>
              <input
                type="range"
                min="0"
                max="30000"
                step="500"
                value={plannerExtra}
                onChange={(e) => setPlannerExtra(Number(e.target.value))}
              />
            </div>

            <div className="planner-kpis tabular">
              <div className="pk-box">
                <span>Projected Debt-Free</span>
                <strong>
                  {selectedPlan.months} mo ({formatMonthLabel(selectedPlan.debtFreeDate || undefined)})
                </strong>
                {strategy !== 'regular' && (selectedPlan.monthsSaved || 0) > 0 && (
                  <small className="text-emerald">
                    {selectedPlan.monthsSaved} mo faster than Regular
                  </small>
                )}
              </div>
              <div className="pk-box">
                <span>Total Future Interest</span>
                <strong>{formatINR(selectedPlan.totalInterest)}</strong>
                {strategy !== 'regular' && (selectedPlan.interestSaved || 0) > 0 && (
                  <small className="text-emerald">
                    Saves {formatINR(selectedPlan.interestSaved || 0)}
                  </small>
                )}
              </div>
              <div className="pk-box">
                <span>Monthly Interest Burn</span>
                <strong className="text-rose">{formatINR(plannerComparison.monthlyInterestBurn)}/mo</strong>
                <small>
                  Principal cut: {formatINR(plannerComparison.monthlyPrincipalReduction)}/mo
                </small>
              </div>
            </div>
          </div>

          {/* Boss-Clear Milestone Ladder */}
          <div className="milestone-ladder-wrap">
            <div className="ladder-title">
              Boss-Clear Debt Relief Ladder ({strategy === 'regular' ? 'Regular' : strategy === 'avalanche' ? 'Avalanche' : 'Snowball'} Order)
            </div>
            <div className="milestone-ladder">
              {selectedPlan.milestones.map((m) => (
                <div key={`${m.stage}-${m.monthNumber}`} className="milestone-node">
                  <div className="mn-stage">
                    Stage {m.stage} · {formatMonthLabel(m.date)} ({m.monthNumber} mo)
                  </div>
                  <div className="mn-names">{m.closedNames.join(' + ')}</div>
                  <div className="mn-freed tabular">
                    +{formatINR(m.freedThisStage)}/mo freed
                    <span>Cumulative raise: +{formatINR(m.cumulativeFreed)}/mo</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5-Pillar Stability Scorecard + Next Rank Boosts Action Queue */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>5-Pillar Financial Health Breakdown</h2>
              <p className="muted-sm">
                Each bar shows points earned toward your {stability.score}/100 Stability Score (25 +
                25 + 20 + 15 + 15 = 100 pts)
              </p>
            </div>
          </div>
          <div className="category-bars">
            {stability.pillars.map((p) => {
              const pct = (p.score / p.max) * 100;
              const color = pct >= 75 ? '#10b981' : pct >= 45 ? '#f59e0b' : '#e11d48';
              return (
                <div key={p.key} className="pillar-row" title={p.hint}>
                  <div className="pillar-labels">
                    <span>
                      {p.label} <span className="muted-xs">({p.metric})</span>
                    </span>
                    <strong className="tabular">
                      {p.score} / {p.max} pts
                    </strong>
                  </div>
                  <div className="progress-track sm">
                    <div
                      className="progress-fill"
                      style={{ width: `${pct}%`, backgroundColor: color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <Trophy size={18} className="icon-amber" />
              <div>
                <h2>Next Rank Boost Checklist</h2>
                <p className="muted-sm">Highest-ROI steps to push your Stability Score up fastest</p>
              </div>
            </div>
          </div>

          {stability.nextActions && stability.nextActions.length > 0 ? (
            <div className="next-actions-list">
              {stability.nextActions.slice(0, 4).map((act) => (
                <div key={act.id} className="next-action-row">
                  <div className="na-body">
                    <div className="na-top">
                      <span className="na-pts-badge">+{act.pointsGain} pts</span>
                      <strong>{act.title}</strong>
                    </div>
                    <p className="muted-xs">{act.detail}</p>
                  </div>
                  <button
                    className="btn-outline-sm no-print"
                    onClick={() => onNavigate(act.targetTab)}
                  >
                    {act.actionLabel} <ArrowRight size={13} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-sm">
              All 5 financial stability pillars are maxed out at elite rank!
            </p>
          )}
        </section>
      </div>

      {/* Interactive Full 5-Pillar What-If Simulator */}
      <section className="card no-print">
        <div className="card-header">
          <div className="title-with-icon">
            <Sliders size={18} className="icon-indigo" />
            <div>
              <h2>“What-If” Full 5-Pillar Stability Simulator</h2>
              <p className="muted-sm">
                Adjust levers below from your current baseline ({stability.score}/100) to see exact
                Score, Runway, Debt-Free &amp; Goal ETA gains
              </p>
            </div>
          </div>
          <div className="add-btn-group">
            {cutQcPct === 0 && extraDebtPay === 0 && boostSip === 0 ? (
              <button
                type="button"
                className="btn-outline-sm"
                onClick={() => {
                  setCutQcPct(quickCommerce.discretionaryDeliverySpend > 0 ? 35 : 0);
                  setExtraDebtPay(liabilities.activeDebtItems?.length ? 5000 : 0);
                  setBoostSip(5000);
                }}
              >
                Preview Boosts
              </button>
            ) : (
              <button
                type="button"
                className="btn-outline-sm"
                onClick={() => {
                  setCutQcPct(0);
                  setExtraDebtPay(0);
                  setBoostSip(0);
                }}
              >
                Reset to Baseline
              </button>
            )}
          </div>
        </div>

        <div className="sim-grid">
          <div className="sim-controls">
            <div className="slider-group">
              <div className="slider-head">
                <span>Trim discretionary Swiggy &amp; Zepto orders</span>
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
                <span>6-Mo Projected Emergency Runway</span>
                <strong>{simulation.projectedRunwayMo.toFixed(1)} mo</strong>
              </div>
              {simulation.debtMonthsSaved > 0 && (
                <div className="sim-metric-row">
                  <span>Avalanche Debt-Free Speedup</span>
                  <strong className="text-emerald">
                    {simulation.debtMonthsSaved} mo faster (saves {formatINR(simulation.debtInterestSaved)})
                  </strong>
                </div>
              )}
              {simulation.simMonthsToFundGoals && (
                <div className="sim-metric-row">
                  <span>Simulated Goal Funding ETA</span>
                  <strong>~{simulation.simMonthsToFundGoals} mo</strong>
                </div>
              )}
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

      {/* Insurance & Protection Shield Analytics */}
      {liabilities.insuranceSummary && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <ShieldAlert size={18} className="icon-emerald" />
              <div>
                <h2>Protection &amp; Insurance Analytics</h2>
                <p className="muted-sm">
                  Counts active (non-expired) Health, Term, Accident &amp; Multi-Year / Paid-Up Loan
                  Shield plans without distorting recurring outflow
                </p>
              </div>
            </div>
            <button className="btn-outline-sm no-print" onClick={() => onNavigate('liabilities')}>
              Manage Policies <ArrowRight size={13} />
            </button>
          </div>
          <div className="planner-kpis tabular">
            <div className="pk-box">
              <span>Active Total Cover</span>
              <strong>{formatINR(liabilities.insuranceSummary.totalSumInsured)}</strong>
              <small>
                {liabilities.insuranceSummary.activeCount} active
                {liabilities.insuranceSummary.expiredCount > 0
                  ? ` · ${liabilities.insuranceSummary.expiredCount} expired`
                  : ''}
              </small>
            </div>
            <div className="pk-box">
              <span>Amortized Annual Cost</span>
              <strong>{formatINR(liabilities.insuranceSummary.amortizedAnnualTotal)}/yr</strong>
              <small>
                Recurring outflow: {formatINR(liabilities.insuranceSummary.recurringMonthlyTotal)}/mo
              </small>
            </div>
            <div className="pk-box">
              <span>Loan Shield &amp; 80D Tax</span>
              <strong>
                {liabilities.insuranceSummary.debtShieldedAmount > 0
                  ? `${formatINR(liabilities.insuranceSummary.debtShieldedAmount)} debt covered`
                  : `${formatINR(liabilities.insuranceSummary.tax80dEligibleTotal)} 80D eligible`}
              </strong>
              <small>
                Health cover: {formatINR(liabilities.insuranceSummary.healthSumInsured)}
              </small>
            </div>
          </div>
        </section>
      )}

      {/* Full Personalized Tips & Suggestions */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <Sparkles size={18} className="icon-emerald" />
            <div>
              <h2>Personalized Tips &amp; Recommendations ({suggestions.length})</h2>
              <p className="muted-sm">
                Ordered by impact on your cashflow stability, debt cost &amp; wealth trajectory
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
