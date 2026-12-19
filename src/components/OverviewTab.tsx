import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CreditCard,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';
import { formatINR, formatMonthLabel } from '../../shared/financeEngine';
import type { ActiveTab, AnimeThemeId, FinancialReport, Ledger } from '../types/finance';
import { ANIME_THEMES, getAnimeRank } from './AnimeSystem';
import {
  CashflowAllocationBar,
  DonutBreakdown,
  MonthlyExpenseLineChart,
  MonthlyTrendChart,
  StabilityGauge,
} from './Charts';

interface Props {
  ledger: Ledger;
  report: FinancialReport;
  selectedMonth: string;
  driveExpired?: boolean;
  onChangeMonth: (month: string) => void;
  onNavigate: (tab: ActiveTab) => void;
  onQuickEditIncome: () => void;
  onOpenDriveSync?: () => void;
}

export const OverviewTab: React.FC<Props> = ({
  ledger,
  report,
  selectedMonth,
  driveExpired = false,
  onChangeMonth,
  onNavigate,
  onQuickEditIncome,
  onOpenDriveSync,
}) => {
  const {
    cashflow,
    liabilities,
    savingsAndInvestments,
    quickCommerce,
    otherExpenses,
    friends,
    upcomingDues,
    monthlyTrends,
    stability,
    suggestions,
  } = report;
  const userName = report.profile.userName || 'Loki';
  const activeTheme: AnimeThemeId = ANIME_THEMES.some((t) => t.id === ledger.profile.animeTheme)
    ? (ledger.profile.animeTheme as AnimeThemeId)
    : 'naruto';
  const themeInfo = ANIME_THEMES.find((t) => t.id === activeTheme) || ANIME_THEMES[0];
  const animeRank = getAnimeRank(stability.score, userName, activeTheme);

  const liabilitySlices = [
    { label: 'Term & Personal Loans', value: liabilities.loansMonthly, color: '#6366f1' },
    {
      label: 'Unpaid Card Bills (Non-EMI)',
      value: Math.max(0, liabilities.ccBillsUnpaid - liabilities.deduplicatedOverlapTotal),
      color: '#ec4899',
    },
    { label: 'Gadget & Purchase EMIs', value: liabilities.productEmisMonthly, color: '#f59e0b' },
    { label: 'Housing & Rent', value: liabilities.rentMonthly, color: '#0ea5e9' },
    { label: 'Insurance Plans (Mo.)', value: liabilities.premiumsMonthly, color: '#14b8a6' },
    { label: 'Chit Funds (Mo.)', value: liabilities.chitsMonthly || 0, color: '#a855f7' },
  ];

  const topSuggestions = suggestions.slice(0, 3);
  const salaryTotal = cashflow.monthlyIncome;
  const recurringMonthly = liabilities.recurringMonthlyLiabilities ?? liabilities.netMonthlyLiabilities;
  const recurringDti =
    liabilities.recurringDtiRatio ?? (salaryTotal > 0 ? (recurringMonthly / salaryTotal) * 100 : 0);
  const fixedPct = salaryTotal > 0 ? (recurringMonthly / salaryTotal) * 100 : 0;
  const wantsPct = salaryTotal > 0 ? (cashflow.totalLivingAndFoodSpend / salaryTotal) * 100 : 0;
  const wealthPct =
    salaryTotal > 0
      ? ((savingsAndInvestments.totalMonthlySip +
          savingsAndInvestments.monthlySavingsContribution +
          Math.max(0, cashflow.unallocatedMonthlySurplus)) /
          salaryTotal) *
        100
      : 0;

  const availableMonths = Array.from(
    new Set([
      report.activeMonth,
      ...(ledger.quickCommerceOrders || []).filter((x) => !x.deletedAt).map((x) => x.date?.slice(0, 7)),
      ...(ledger.otherExpenses || []).filter((x) => !x.deletedAt).map((x) => x.date?.slice(0, 7)),
    ].filter((m): m is string => Boolean(m && /^\d{4}-\d{2}$/.test(m))))
  )
    .sort()
    .reverse();

  const totalHomeWealth =
    savingsAndInvestments.totalPortfolioValue +
    savingsAndInvestments.totalSavingsBalance +
    (savingsAndInvestments.totalSecurityDeposits || 0);
  const ins = liabilities.insuranceSummary;

  return (
    <div className="tab-stack">
      {driveExpired && (
        <div className="inline-alert warning">
          <AlertTriangle size={16} />
          <span style={{ flex: 1 }}>
            Google Drive session expired on this device — Net Worth may differ from your other
            device until reconnected.
          </span>
          {onOpenDriveSync && (
            <button type="button" className="btn-primary-sm" onClick={onOpenDriveSync}>
              Reconnect Drive Sync
            </button>
          )}
        </div>
      )}

      {/* Hero Anime Power Banner */}
      <section className="card anime-hero-card">
        <div className="anime-hero-inner">
          <div>
            <div className="hero-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className={`anime-rank-badge ${animeRank.cls}`}>
                {animeRank.icon} {animeRank.rank} · {animeRank.title}
              </span>
              <span className="pill-neutral" style={{ fontSize: '0.72rem' }}>
                {themeInfo.label}
              </span>
            </div>
            <h2 className="hero-greeting">Welcome back, {userName}</h2>
            <p className="muted-sm">{animeRank.quote}</p>
            {(liabilities.debtFreeDate || report.goals.activeCount > 0 || (ins && ins.activeCount > 0)) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {liabilities.debtFreeDate && (
                  <span className="pill-neutral tabular">
                    Debt-Free Target: {formatMonthLabel(liabilities.debtFreeDate)} ({liabilities.debtFreeMonths} mo)
                  </span>
                )}
                {report.goals.activeCount > 0 && (
                  <button
                    type="button"
                    className="pill-good tabular"
                    style={{ border: 0, cursor: 'pointer' }}
                    onClick={() => onNavigate('investments')}
                  >
                    Goals: {report.goals.activeCount} active ({report.goals.overallPct.toFixed(0)}%)
                  </button>
                )}
                {ins && ins.totalSumInsured > 0 && (
                  <button
                    type="button"
                    className={
                      ins.expiredCount > 0
                        ? 'pill-danger tabular'
                        : ins.expiringSoonCount > 0
                        ? 'pill-warn tabular'
                        : 'pill-good tabular'
                    }
                    style={{ border: 0, cursor: 'pointer' }}
                    onClick={() => onNavigate('liabilities')}
                  >
                    Cover: {formatINR(ins.totalSumInsured)} ({ins.activeCount} active
                    {ins.expiredCount > 0 ? ` · ${ins.expiredCount} expired!` : ''})
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="hero-quick-stats tabular">
            <div className="hero-stat-pill">
              <span>Report Month</span>
              <select
                className="compact-select"
                value={selectedMonth || report.activeMonth}
                onChange={(e) => onChangeMonth(e.target.value)}
                style={{ padding: '3px 6px', fontSize: '0.8rem', marginTop: 2 }}
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
            </div>
            <div className="hero-stat-pill">
              <span>Power Score</span>
              <strong>{stability.score}/100</strong>
            </div>
            <div className="hero-stat-pill">
              <span>Net Worth</span>
              <strong>{formatINR(cashflow.netWorth)}</strong>
            </div>
          </div>
        </div>
      </section>
      {/* Top KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>Net Worth Snapshot</span>
            <Wallet size={17} className="icon-emerald" />
          </div>
          <div className="kpi-value tabular">{formatINR(cashflow.netWorth)}</div>
          <div className="kpi-sub tabular">
            Assets {formatINR(cashflow.totalAssets)} − Debt {formatINR(cashflow.totalDebtBalance)}
          </div>
          <div className="muted-xs tabular" style={{ marginTop: 4 }}>
            Cash {formatINR(savingsAndInvestments.totalSavingsBalance)} · Portfolio{' '}
            {formatINR(savingsAndInvestments.totalPortfolioValue)}
            {savingsAndInvestments.totalSecurityDeposits > 0
              ? ` · Deposit ${formatINR(savingsAndInvestments.totalSecurityDeposits)}`
              : ''}
            {friends.netToGetBack > 0 ? ` · Friends +${formatINR(friends.netToGetBack)}` : ''}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>True Monthly Liabilities</span>
            <CreditCard size={17} className="icon-rose" />
          </div>
          <div className="kpi-value tabular">{formatINR(recurringMonthly)}</div>
          <div className="kpi-sub">
            <span>{recurringDti.toFixed(1)}% of income · Monthly recurring only</span>
            {(liabilities.unpaidCcNet > 0 || liabilities.insurancePeriodicMonthlyEq > 0) && (
              <div className="muted-xs tabular" style={{ marginTop: 3 }}>
                {liabilities.unpaidCcNet > 0 ? `+ ${formatINR(liabilities.unpaidCcNet)} unpaid CC` : ''}
                {liabilities.unpaidCcNet > 0 && liabilities.insurancePeriodicMonthlyEq > 0 ? ' · ' : ''}
                {liabilities.insurancePeriodicMonthlyEq > 0
                  ? `+ ${formatINR(liabilities.insurancePeriodicMonthlyEq)}/mo annual ins.`
                  : ''}
              </div>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Total Wealth &amp; Savings</span>
            <TrendingUp size={17} className="icon-indigo" />
          </div>
          <div className="kpi-value tabular">{formatINR(totalHomeWealth)}</div>
          <div className="kpi-sub tabular">
            Liquid {formatINR(savingsAndInvestments.totalLiquidSavings)}
            {savingsAndInvestments.totalLockedSavings > 0
              ? ` · Locked/PF ${formatINR(savingsAndInvestments.totalLockedSavings)}`
              : ''}{' '}
            · {cashflow.emergencyRunwayMonths.toFixed(1)} mo runway
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Expenses ({formatMonthLabel(report.activeMonth)})</span>
            <Utensils size={17} className="icon-orange" />
          </div>
          <div className="kpi-value tabular">{formatINR(cashflow.totalLivingAndFoodSpend)}</div>
          <div className="kpi-sub">
            Bike/Travel {formatINR(otherExpenses.totalSpend)} · Food {formatINR(quickCommerce.totalSpend)}
          </div>
        </div>
      </div>

      {/* Monthwise Expense Trend Line Chart (X: Month, Y: Amount) above Salary Analysis */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Monthly Expense Trend (Month vs Amount)</h2>
            <p className="muted-sm">
              Track how your monthly expenses change over recent months — switch between Living &amp;
              Delivery, Chits + CC, or Total Outflow
            </p>
          </div>
        </div>
        <MonthlyExpenseLineChart points={monthlyTrends} />
      </section>

      {/* Salary vs Liabilities & Expenses Analysis Card */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>{userName}&apos;s Salary Analysis (50 / 30 / 20 Benchmark)</h2>
            <p className="muted-sm">
              Salary {formatINR(cashflow.monthlySalary)}
              {cashflow.otherMonthlyIncome > 0
                ? ` + Other ${formatINR(cashflow.otherMonthlyIncome)}`
                : ''}{' '}
              = <strong>{formatINR(cashflow.monthlyIncome)}/mo</strong>{' '}
              <button className="link-btn" onClick={onQuickEditIncome}>
                (Edit Salary)
              </button>{' '}
              · <strong>{cashflow.salaryDaysForDebt.toFixed(1)} days</strong> of salary pay recurring
              liabilities
            </p>
          </div>
          <button className="btn-ghost-sm" onClick={() => onNavigate('friends')}>
            Friends Net: {friends.netFriendBalance >= 0 ? '+' : ''}
            {formatINR(friends.netFriendBalance)} <ArrowRight size={14} />
          </button>
        </div>

        <div className="salary-benchmark-grid">
          <div className="salary-bench-item">
            <div className="pillar-labels">
              <span>Monthly Recurring Liabilities (Target ≤ 50%)</span>
              <strong className="tabular">{fixedPct.toFixed(1)}%</strong>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, fixedPct)}%`,
                  backgroundColor: fixedPct <= 45 ? '#059669' : '#e11d48',
                }}
              />
            </div>
          </div>

          <div className="salary-bench-item">
            <div className="pillar-labels">
              <span>Bike, Fuel, Travel &amp; Food (Target ≤ 30%)</span>
              <strong className="tabular">{wantsPct.toFixed(1)}%</strong>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, wantsPct)}%`,
                  backgroundColor: wantsPct <= 25 ? '#38bdf8' : '#f97316',
                }}
              />
            </div>
          </div>

          <div className="salary-bench-item">
            <div className="pillar-labels">
              <span>SIPs &amp; Salary Surplus (Target ≥ 20%)</span>
              <strong className="tabular">{wealthPct.toFixed(1)}%</strong>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, wealthPct))}%`,
                  backgroundColor: wealthPct >= 20 ? '#10b981' : '#f59e0b',
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Executive Row */}
      <div className="two-col-grid">
        {/* Stability Score & Pillars */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Financial Stability Score</h2>
              <p className="muted-sm">
                Weighted health across debt load, savings rate, emergency buffer & spending
              </p>
            </div>
            <button className="btn-ghost-sm" onClick={() => onNavigate('advisor')}>
              Open Simulator <ArrowRight size={14} />
            </button>
          </div>

          <div className="stability-overview-body">
            <StabilityGauge score={stability.score} band={stability.band} />
            <div className="pillar-list">
              {stability.pillars.map((p) => {
                const pct = (p.score / p.max) * 100;
                return (
                  <div key={p.key} className="pillar-row">
                    <div className="pillar-labels">
                      <span>{p.label}</span>
                      <span className="tabular muted-sm">
                        {p.metric} · <strong>{p.score}/{p.max} pts</strong>
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct >= 75 ? '#059669' : pct >= 50 ? '#d97706' : '#e11d48',
                        }}
                      />
                    </div>
                    {p.hint && <div className="muted-xs">{p.hint}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Smart Deduplication & Liabilities Breakdown */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Monthly Liability Composition</h2>
              <p className="muted-sm">
                Gross {formatINR(liabilities.grossMonthlyLiabilities)} −{' '}
                {formatINR(liabilities.deduplicatedOverlapTotal)} CC/EMI overlap ={' '}
                <strong>{formatINR(liabilities.netMonthlyLiabilities)}</strong>
              </p>
            </div>
            <button className="btn-ghost-sm" onClick={() => onNavigate('liabilities')}>
              Manage <ArrowRight size={14} />
            </button>
          </div>

          <DonutBreakdown
            slices={liabilitySlices}
            centerLabel="True Outflow"
            centerValue={formatINR(liabilities.netMonthlyLiabilities)}
          />

          {liabilities.deduplication.potentialOverlaps.length > 0 && (
            <div className="inline-alert warning">
              <AlertTriangle size={16} />
              <span>
                {liabilities.deduplication.potentialOverlaps.length} potential EMI/Card bill overlap
                detected.{' '}
                <button className="link-btn" onClick={() => onNavigate('liabilities')}>
                  Review now
                </button>
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Upcoming Due Dates (Next 15 Days) */}
      {upcomingDues.length > 0 && (
        <section className="card">
          <div className="card-header">
            <div className="title-with-icon">
              <CalendarClock size={18} className="icon-amber" />
              <div>
                <h2>Upcoming Due Dates (Next 15 Days)</h2>
                <p className="muted-sm">
                  Bills, EMIs, rent, insurance renewals &amp; friend due dates
                </p>
              </div>
            </div>
          </div>
          <div className="due-strip-grid">
            {upcomingDues.slice(0, 6).map((due) => (
              <button
                key={due.id}
                type="button"
                className="due-chip-card"
                onClick={() => onNavigate(due.targetTab)}
              >
                <div className="due-chip-top">
                  <span className="pill-neutral">{due.kind}</span>
                  <span className={due.daysLeft <= 2 ? 'pill-danger' : 'pill-warn'}>
                    {due.daysLeft <= 0
                      ? due.daysLeft === 0
                        ? 'Due today'
                        : `${Math.abs(due.daysLeft)}d overdue`
                      : `In ${due.daysLeft}d`}
                  </span>
                </div>
                <strong className="due-chip-title">{due.title}</strong>
                <div className="due-chip-meta tabular">
                  <strong>{formatINR(due.amount)}</strong>
                  <span className="muted-xs">{due.dueDate}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 6-Month Cashflow Trend + Allocation */}
      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>6-Month Outflow &amp; Surplus Trend</h2>
              <p className="muted-sm">
                Dash marker = Salary + Income · Hover or tap bars for monthly breakdown
              </p>
            </div>
          </div>
          <MonthlyTrendChart points={monthlyTrends} />
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Monthly Income Allocation</h2>
              <p className="muted-sm">
                Monthly take-home income: <strong>{formatINR(cashflow.monthlyIncome)}</strong>{' '}
                <button className="link-btn" onClick={onQuickEditIncome}>
                  (Update salary)
                </button>
              </p>
            </div>
            <span className="pill-neutral tabular">
              {cashflow.unallocatedMonthlySurplus >= 0
                ? `Surplus: ${formatINR(cashflow.unallocatedMonthlySurplus)}/mo`
                : `Deficit: −${formatINR(Math.abs(cashflow.unallocatedMonthlySurplus))}/mo`}
            </span>
          </div>

          <CashflowAllocationBar
            income={cashflow.monthlyIncome}
            liabilities={liabilities.netMonthlyLiabilities}
            sips={savingsAndInvestments.totalMonthlySip + savingsAndInvestments.monthlySavingsContribution}
            quickCommerce={quickCommerce.totalSpend}
            otherExpenses={otherExpenses.totalSpend}
            surplus={cashflow.unallocatedMonthlySurplus}
          />
        </section>
      </div>

      {/* Top Personalized Tips from Report */}
      <section className="card">
        <div className="card-header">
          <div className="title-with-icon">
            <Sparkles size={18} className="icon-emerald" />
            <div>
              <h2>Top Actionable Suggestions from Your Report</h2>
              <p className="muted-sm">
                Tailored to your {ledger.loans.filter((x) => !x.deletedAt).length} loans,{' '}
                {ledger.productEmis.filter((x) => !x.deletedAt).length} product EMIs,{' '}
                {ledger.investments.filter((x) => !x.deletedAt).length} investments &amp;{' '}
                {quickCommerce.orderCount} Swiggy/Zepto orders
              </p>
            </div>
          </div>
          <button className="btn-primary-sm" onClick={() => onNavigate('advisor')}>
            View Full Report & Tips ({suggestions.length})
          </button>
        </div>

        <div className="tips-grid">
          {topSuggestions.map((tip) => (
            <div key={tip.id} className={`tip-card priority-${tip.priority}`}>
              <div className="tip-top">
                <span className={`priority-tag ${tip.priority}`}>
                  {tip.priority === 'high' ? 'High Priority' : tip.priority === 'medium' ? 'Optimize' : 'Insight'}
                </span>
                <span className="tip-cat">{tip.category}</span>
              </div>
              <h3>{tip.title}</h3>
              <p>{tip.detail}</p>
              <div className="tip-footer">
                {tip.impactMonthly > 0 ? (
                  <span className="impact-badge tabular">
                    Potential impact: {formatINR(tip.impactMonthly)}/mo
                  </span>
                ) : (
                  <span className="muted-sm">
                    <ShieldCheck size={13} style={{ verticalAlign: 'middle' }} /> Stability check
                  </span>
                )}
                <button className="btn-ghost-sm" onClick={() => onNavigate(tip.targetTab)}>
                  {tip.actionLabel} <ArrowRight size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
