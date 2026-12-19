import React, { useState } from 'react';
import { formatINR } from '../../shared/financeEngine';
import type { MonthlyTrendPoint } from '../../shared/financeEngine';

interface GaugeProps {
  score: number;
  band: string;
}

export const StabilityGauge: React.FC<GaugeProps> = ({ score, band }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 66;
  const circumference = Math.PI * radius; // semicircle
  const offset = circumference - (clamped / 100) * circumference;

  let strokeColor = '#e11d48';
  let badgeBg = 'rgba(225, 29, 72, 0.12)';
  let badgeText = '#be123c';
  if (clamped >= 80) {
    strokeColor = '#059669';
    badgeBg = 'rgba(5, 150, 105, 0.12)';
    badgeText = '#047857';
  } else if (clamped >= 65) {
    strokeColor = '#0d9488';
    badgeBg = 'rgba(13, 148, 136, 0.12)';
    badgeText = '#0f766e';
  } else if (clamped >= 45) {
    strokeColor = '#d97706';
    badgeBg = 'rgba(217, 119, 6, 0.14)';
    badgeText = '#b45309';
  }

  return (
    <div className="gauge-wrap">
      <svg viewBox="0 0 180 108" className="gauge-svg" aria-label={`Financial stability score ${clamped} out of 100`}>
        <path
          d="M 24 92 A 66 66 0 0 1 156 92"
          fill="none"
          stroke="var(--track-bg)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 24 92 A 66 66 0 0 1 156 92"
          fill="none"
          stroke={strokeColor}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
        <text x="90" y="76" textAnchor="middle" className="gauge-score-text">
          {clamped}
        </text>
        <text x="90" y="95" textAnchor="middle" className="gauge-sub-text">
          OUT OF 100
        </text>
      </svg>
      <span className="gauge-band-pill" style={{ backgroundColor: badgeBg, color: badgeText }}>
        {band}
      </span>
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DonutProps {
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
}

export const DonutBreakdown: React.FC<DonutProps> = ({ slices, centerLabel, centerValue }) => {
  const [hovered, setHovered] = useState<string | null>(null);
  const nonZero = slices.filter((s) => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);

  if (total <= 0) {
    return (
      <div className="empty-chart">
        <span>No values recorded yet</span>
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="donut-layout">
      <div className="donut-svg-box">
        <svg viewBox="0 0 150 150" className="donut-svg">
          {nonZero.map((slice) => {
            const pct = slice.value / total;
            const dash = pct * circumference;
            const gap = circumference - dash;
            const rotate = cumulative * 360 - 90;
            cumulative += pct;
            const isActive = hovered === slice.label;

            return (
              <circle
                key={slice.label}
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={isActive ? 22 : 18}
                strokeDasharray={`${dash} ${gap}`}
                transform={`rotate(${rotate} 75 75)`}
                style={{ transition: 'stroke-width 0.18s ease', cursor: 'pointer' }}
                onMouseEnter={() => setHovered(slice.label)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>
        <div className="donut-center">
          <span className="donut-center-label">{hovered || centerLabel}</span>
          <strong className="donut-center-value">
            {hovered
              ? formatINR(nonZero.find((s) => s.label === hovered)?.value || 0)
              : centerValue}
          </strong>
        </div>
      </div>

      <div className="donut-legend">
        {nonZero.map((slice) => {
          const pct = ((slice.value / total) * 100).toFixed(1);
          return (
            <div
              key={slice.label}
              className={`legend-row ${hovered === slice.label ? 'is-active' : ''}`}
              onMouseEnter={() => setHovered(slice.label)}
              onMouseLeave={() => setHovered(null)}
            >
              <span className="legend-dot" style={{ backgroundColor: slice.color }} />
              <span className="legend-name">{slice.label}</span>
              <span className="legend-val tabular">
                {formatINR(slice.value)} <small>({pct}%)</small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface CashflowBarProps {
  income: number;
  liabilities: number;
  sips: number;
  quickCommerce: number;
  otherExpenses?: number;
  surplus: number;
}

export const CashflowAllocationBar: React.FC<CashflowBarProps> = ({
  income,
  liabilities,
  sips,
  quickCommerce,
  otherExpenses = 0,
  surplus,
}) => {
  const denom = Math.max(income, liabilities + sips + quickCommerce + otherExpenses, 1);
  const isDeficit = surplus < 0;
  const segs = [
    { label: 'Net Liabilities', value: liabilities, color: '#e11d48' },
    { label: 'Bike, Fuel & Travel', value: otherExpenses, color: '#a855f7' },
    { label: 'Swiggy & Zepto', value: quickCommerce, color: '#f97316' },
    { label: 'SIPs & Monthly Savings', value: sips, color: '#059669' },
    ...(isDeficit
      ? []
      : [{ label: 'Unallocated Surplus', value: surplus, color: '#3b82f6' }]),
  ];

  return (
    <div className="cashflow-bar-block">
      <div className="cashflow-track">
        {segs.map((seg) => {
          const widthPct = (seg.value / denom) * 100;
          if (widthPct <= 0.5) return null;
          return (
            <div
              key={seg.label}
              className="cashflow-segment"
              style={{ width: `${widthPct}%`, backgroundColor: seg.color }}
              title={`${seg.label}: ${formatINR(seg.value)} (${((seg.value / denom) * 100).toFixed(1)}%)`}
            />
          );
        })}
      </div>
      <div className="cashflow-legend-grid">
        {segs.map((seg) => (
          <div key={seg.label} className="cashflow-legend-item">
            <span className="legend-dot" style={{ backgroundColor: seg.color }} />
            <div>
              <div className="cf-legend-label">{seg.label}</div>
              <div className="cf-legend-val tabular">
                {formatINR(seg.value)}{' '}
                <small>{income > 0 ? `(${((seg.value / income) * 100).toFixed(1)}%)` : ''}</small>
              </div>
            </div>
          </div>
        ))}
        {isDeficit && (
          <div className="cashflow-legend-item">
            <span className="legend-dot" style={{ backgroundColor: '#fb7185' }} />
            <div>
              <div className="cf-legend-label">Deficit (Outflow &gt; Income)</div>
              <div className="cf-legend-val tabular text-rose">
                −{formatINR(Math.abs(surplus))}{' '}
                <small>{income > 0 ? `(${((Math.abs(surplus) / income) * 100).toFixed(1)}%)` : ''}</small>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface TrendChartProps {
  points: MonthlyTrendPoint[];
}

export const MonthlyTrendChart: React.FC<TrendChartProps> = ({ points }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!points || points.length === 0) {
    return <div className="empty-chart">No trend data yet</div>;
  }

  const maxVal = Math.max(
    1,
    ...points.map((p) =>
      Math.max(p.income, p.liabilities + p.foodDelivery + p.otherExpenses + p.sips)
    )
  );

  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="trend-chart-wrap">
      <div className="trend-bars-grid">
        {points.map((pt, idx) => {
          const totalOut = pt.liabilities + pt.foodDelivery + pt.otherExpenses + pt.sips;
          const outH = (totalOut / maxVal) * 100;
          const incH = (pt.income / maxVal) * 100;
          const isHovered = hoverIdx === idx;
          return (
            <div
              key={pt.month}
              className={`trend-col ${isHovered ? 'is-active' : ''}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <div className="trend-bar-stage">
                <div
                  className="trend-income-marker"
                  style={{ bottom: `${incH}%` }}
                  title={`Income: ${formatINR(pt.income)}`}
                />
                <div className="trend-stacked-bar" style={{ height: `${outH}%` }}>
                  {pt.liabilities > 0 && (
                    <div
                      className="tb-seg"
                      style={{
                        flexGrow: pt.liabilities,
                        backgroundColor: '#e11d48',
                      }}
                    />
                  )}
                  {pt.otherExpenses > 0 && (
                    <div
                      className="tb-seg"
                      style={{
                        flexGrow: pt.otherExpenses,
                        backgroundColor: '#a855f7',
                      }}
                    />
                  )}
                  {pt.foodDelivery > 0 && (
                    <div
                      className="tb-seg"
                      style={{
                        flexGrow: pt.foodDelivery,
                        backgroundColor: '#f97316',
                      }}
                    />
                  )}
                  {pt.sips > 0 && (
                    <div
                      className="tb-seg"
                      style={{
                        flexGrow: pt.sips,
                        backgroundColor: '#10b981',
                      }}
                    />
                  )}
                </div>
              </div>
              <span className="trend-month-label">{pt.label}</span>
            </div>
          );
        })}
      </div>

      <div className="trend-hover-summary tabular">
        <span>
          <strong>{active.label} ({active.month})</strong>
        </span>
        <span>Liabilities {formatINR(active.liabilities)}</span>
        <span>Bike/Travel {formatINR(active.otherExpenses)}</span>
        <span>Swiggy/Zepto {formatINR(active.foodDelivery)}</span>
        <span>SIPs {formatINR(active.sips)}</span>
        <span className={active.surplus >= 0 ? 'text-emerald' : 'text-rose'}>
          Surplus {formatINR(active.surplus)}
        </span>
      </div>
    </div>
  );
};

type ExpenseSeriesMode = 'living' | 'living_cc_chit' | 'all_outflow';

export const MonthlyExpenseLineChart: React.FC<TrendChartProps> = ({ points }) => {
  const [mode, setMode] = useState<ExpenseSeriesMode>('living');
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, (points?.length || 1) - 1));

  if (!points || points.length === 0) {
    return <div className="empty-chart">No monthly expense data yet</div>;
  }

  const getValue = (pt: MonthlyTrendPoint): number => {
    if (mode === 'living') return (pt.variableExpenses ?? pt.foodDelivery + pt.otherExpenses) || 0;
    if (mode === 'living_cc_chit') {
      return (
        ((pt.variableExpenses ?? pt.foodDelivery + pt.otherExpenses) || 0) +
        (pt.chitsMonth || 0) +
        (pt.ccBillsMonth || 0)
      );
    }
    return pt.totalMonthlyOutflow ?? pt.liabilities + pt.foodDelivery + pt.otherExpenses + pt.sips;
  };

  const vals = points.map(getValue);
  const rawMax = Math.max(1000, ...vals);
  const maxY = Math.ceil(rawMax * 1.15);

  const W = 640;
  const H = 205;
  const padL = 56;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const coords = points.map((pt, i) => {
    const x =
      points.length === 1
        ? padL + plotW / 2
        : padL + (i / (points.length - 1)) * plotW;
    const y = padT + plotH - (vals[i] / maxY) * plotH;
    return { x, y, pt, val: vals[i], idx: i };
  });

  const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    val: Math.round(maxY * t),
    y: padT + plotH - plotH * t,
  }));

  const formatShortY = (v: number) => {
    if (v === 0) return '₹0';
    if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
    if (v >= 1000) return `₹${Math.round(v / 1000)}k`;
    return `₹${v}`;
  };

  const safeIdx = Math.min(activeIdx, coords.length - 1);
  const selected = coords[safeIdx];
  const prevVal = safeIdx > 0 ? vals[safeIdx - 1] : null;
  const momDelta = prevVal !== null ? selected.val - prevVal : null;
  const momPct = prevVal && prevVal > 0 && momDelta !== null ? (momDelta / prevVal) * 100 : null;

  return (
    <div className="trend-chart-wrap">
      <div className="expense-trend-toolbar">
        <div className="filter-pills">
          {(
            [
              ['living', 'Living & Delivery'],
              ['living_cc_chit', 'Living + Chits + CC'],
              ['all_outflow', 'Total Monthly Outflow'],
            ] as Array<[ExpenseSeriesMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`filter-pill ${mode === id ? 'active' : ''}`}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {momDelta !== null && (
          <span className={`tabular ${momDelta <= 0 ? 'pill-good' : 'pill-warn'}`}>
            MoM: {momDelta >= 0 ? '+' : '−'}
            {formatINR(Math.abs(momDelta))}
            {momPct !== null ? ` (${momPct >= 0 ? '+' : ''}${momPct.toFixed(1)}%)` : ''}
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="expense-line-svg" role="img" aria-label="Monthly expense trend line chart">
        <defs>
          <linearGradient id="expenseAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => (
          <g key={tick.val}>
            <line
              x1={padL}
              y1={tick.y}
              x2={W - padR}
              y2={tick.y}
              stroke="var(--border)"
              strokeDasharray="4 4"
            />
            <text
              x={padL - 8}
              y={tick.y + 4}
              textAnchor="end"
              className="line-axis-label tabular"
            >
              {formatShortY(tick.val)}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill="url(#expenseAreaGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c) => {
          const isSel = c.idx === safeIdx;
          return (
            <g
              key={c.pt.month}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setActiveIdx(c.idx)}
              onClick={() => setActiveIdx(c.idx)}
            >
              <circle cx={c.x} cy={c.y} r={16} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={isSel ? 6 : 4}
                fill={isSel ? 'var(--accent)' : 'var(--surface)'}
                stroke="var(--accent)"
                strokeWidth="2.5"
              />
              <text
                x={c.x}
                y={H - 10}
                textAnchor="middle"
                className={`line-axis-label ${isSel ? 'active' : ''}`}
              >
                {c.pt.month}
              </text>
              {(isSel || coords.length <= 6) && (
                <text
                  x={c.x}
                  y={Math.max(12, c.y - 10)}
                  textAnchor="middle"
                  className="line-val-label tabular"
                >
                  {formatShortY(c.val)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="trend-hover-summary tabular">
        <strong>{selected.pt.month}</strong>
        <span>Food {formatINR(selected.pt.foodDelivery)}</span>
        <span>Bike/Travel {formatINR(selected.pt.otherExpenses)}</span>
        {(selected.pt.chitsMonth || 0) > 0 && <span>Chit {formatINR(selected.pt.chitsMonth)}</span>}
        {(selected.pt.ccBillsMonth || 0) > 0 && <span>CC Bill {formatINR(selected.pt.ccBillsMonth)}</span>}
        <strong>Selected: {formatINR(selected.val)}</strong>
      </div>
    </div>
  );
};
