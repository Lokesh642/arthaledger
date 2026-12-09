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
  const segs = [
    { label: 'Net Liabilities', value: liabilities, color: '#e11d48' },
    { label: 'Bike, Fuel & Travel', value: otherExpenses, color: '#a855f7' },
    { label: 'Swiggy & Zepto', value: quickCommerce, color: '#f97316' },
    { label: 'Investments / SIPs', value: sips, color: '#059669' },
    { label: 'Unallocated Surplus', value: Math.max(0, surplus), color: '#3b82f6' },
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
