import React from 'react';
import { Anchor, Compass, Feather, Flame, Mountain, Shield, Skull, Sparkles, Swords } from 'lucide-react';
import type { AnimeThemeId } from '../types/finance';

export type { AnimeThemeId };

export interface AnimeThemeInfo {
  id: AnimeThemeId;
  label: string;
  animeRef: string;
  particleColor: string;
  secondaryParticle: string;
  milestones: [string, string, string, string];
  crestSvg: React.ReactNode;
}

export const ANIME_THEMES: AnimeThemeInfo[] = [
  {
    id: 'naruto',
    label: 'Hidden Leaf Chakra',
    animeRef: 'Naruto · Sage & Kurama',
    particleColor: '#fb923c',
    secondaryParticle: '#38bdf8',
    milestones: ['Academy', 'Chunin', 'Jonin', 'Hokage Peak'],
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="6 4" />
        <path
          d="M32 15c9.4 0 17 7.6 17 17s-7.6 17-17 17c-6.5 0-11.5-5-11.5-11.5 0-4.8 3.8-8.5 8.5-8.5 3.4 0 6 2.6 6 6s-2.6 5.5-5.5 5.5M47 16l6-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'onepiece',
    label: 'Grand Line Gold',
    animeRef: 'One Piece · Gear 5',
    particleColor: '#facc15',
    secondaryParticle: '#f43f5e',
    milestones: ['East Blue', 'Water 7', 'Wano', 'Laugh Tale'],
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="34" r="14" fill="none" stroke="currentColor" strokeWidth="2.3" />
        <path d="M12 29h40M20 29c0-9 5.5-15 12-15s12 6 12 15" fill="none" stroke="currentColor" strokeWidth="2.3" />
        <path d="M16 46l32-24M16 22l32 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
        <circle cx="27" cy="34" r="2" fill="currentColor" />
        <circle cx="37" cy="34" r="2" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'aot',
    label: 'Survey Corps',
    animeRef: 'Attack on Titan · Wings',
    particleColor: '#10b981',
    secondaryParticle: '#cbd5e1',
    milestones: ['Wall Maria', 'Wall Rose', 'Shiganshina', 'Beyond Walls'],
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <path d="M32 9l19 8v17c0 13-19 21-19 21S13 47 13 34V17l19-8z" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path
          d="M19 23c6 3 10 9 13 19 3-10 7-16 13-19M23 31c4 2 7 6 9 11 2-5 5-9 9-11"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'deathnote',
    label: 'Shinigami Ledger',
    animeRef: 'Death Note · Kira & L',
    particleColor: '#ef4444',
    secondaryParticle: '#e4e4e7',
    milestones: ['Case File', 'Deduction', 'Surveillance', 'Checkmate'],
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <rect x="15" y="10" width="34" height="44" rx="4" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M23 22h18M23 30h18M23 38h11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="42" cy="42" r="5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'vinland',
    label: 'True Warrior',
    animeRef: 'Vinland Saga · Aurora',
    particleColor: '#2dd4bf',
    secondaryParticle: '#f59e0b',
    milestones: ['Iceland', 'North Sea', 'Farmland', 'Vinland'],
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="23" fill="none" stroke="currentColor" strokeWidth="1.9" strokeDasharray="3 3" />
        <path d="M16 44c6 4 26 4 32 0l-4-6H20l-4 6zM32 14v24M32 16l13 18H32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'daylight',
    label: 'Daylight Clean',
    animeRef: 'Bright Crisp Mode',
    particleColor: '#059669',
    secondaryParticle: '#4f46e5',
    milestones: ['Start', 'Quarter', 'Halfway', 'Target'],
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="14" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M32 10v6M32 48v6M10 32h6M48 32h6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
];

interface RankDetail {
  rank: string;
  title: string;
  quote: string;
  icon: React.ReactNode;
  cls: string;
}

const THEME_RANKS: Record<AnimeThemeId, [RankDetail, RankDetail, RankDetail, RankDetail, RankDetail]> = {
  naruto: [
    { rank: 'S-Rank', title: 'Seventh Hokage · Six Paths', quote: 'Believe it, {name}! Debt is sealed away and your wealth flows like pure Six Paths chakra.', icon: <Flame size={15} />, cls: 'rank-s' },
    { rank: 'A-Rank', title: 'Sage Mode Master', quote: 'Perfect chakra control, {name}! Your savings rate is balanced like Mount Myoboku Sage Mode.', icon: <Sparkles size={15} />, cls: 'rank-a' },
    { rank: 'B-Rank', title: 'Jonin Squad Commander', quote: 'Strong shinobi discipline, {name}—keep trimming non-essential spend to unlock Sage Mode.', icon: <Swords size={15} />, cls: 'rank-b' },
    { rank: 'C-Rank', title: 'Chunin Tactician', quote: 'Every S-Rank mission starts here, {name}: trim high-APR loans and stack your 6-month buffer.', icon: <Feather size={15} />, cls: 'rank-c' },
    { rank: 'D-Rank', title: 'Academy Genin Arc', quote: 'Never go back on your word, {name}—follow your report tips to level up from Genin!', icon: <Shield size={15} />, cls: 'rank-d' },
  ],
  onepiece: [
    { rank: 'S-Rank', title: 'Pirate King · Gear 5 Liberator', quote: 'You found the One Piece of financial freedom, {name}! Smooth sailing on the Grand Line.', icon: <Anchor size={15} />, cls: 'rank-s' },
    { rank: 'A-Rank', title: 'Emperor of the Sea (Yonko)', quote: 'Massive bounty, {name}! Just one smart preclosure or SIP push to claim the Pirate King throne.', icon: <Flame size={15} />, cls: 'rank-a' },
    { rank: 'B-Rank', title: 'Straw Hat Captain', quote: 'Set sail, {name}! Log Pose is locked on wealth—stay disciplined against impulse spend waves.', icon: <Compass size={15} />, cls: 'rank-b' },
    { rank: 'C-Rank', title: 'Grand Line Supernova', quote: 'Steady at the helm, {name}—shrink debt days and stock up your emergency treasure chest.', icon: <Feather size={15} />, cls: 'rank-c' },
    { rank: 'D-Rank', title: 'East Blue Rookie Arc', quote: 'Every Straw Hat started in the East Blue, {name}—follow the tactical chart to grow your bounty!', icon: <Skull size={15} />, cls: 'rank-d' },
  ],
  aot: [
    { rank: 'S-Rank', title: 'Humanity’s Strongest Commander', quote: 'Beyond the walls of debt, {name}! Complete financial freedom achieved.', icon: <Swords size={15} />, cls: 'rank-s' },
    { rank: 'A-Rank', title: 'Levi Squad Special Ops', quote: 'Blade-sharp allocation, {name}! Keep clearing high-APR debt with precision.', icon: <Flame size={15} />, cls: 'rank-a' },
    { rank: 'B-Rank', title: 'Survey Corps Captain', quote: 'Dedicate your heart, {name}! Holding the line on EMIs keeps your expedition moving.', icon: <Compass size={15} />, cls: 'rank-b' },
    { rank: 'C-Rank', title: 'Wall Garrison Vanguard', quote: 'Fortify Wall Maria, {name}: strengthen your 6-month emergency buffer and trim high-APR debt.', icon: <Shield size={15} />, cls: 'rank-c' },
    { rank: 'D-Rank', title: '104th Cadet Trainee', quote: 'Keep moving forward, {name}—use the report plan below to break through the first wall!', icon: <Mountain size={15} />, cls: 'rank-d' },
  ],
  deathnote: [
    { rank: 'S-Rank', title: 'L & Kira Supreme Mastermind', quote: 'Calculated down to the second decimal, {name}. Every rupee obeys your ledger.', icon: <Sparkles size={15} />, cls: 'rank-s' },
    { rank: 'A-Rank', title: 'L’s Chief Strategist', quote: '99% certainty achieved, {name}—one final move closes out remaining debt risk.', icon: <Flame size={15} />, cls: 'rank-a' },
    { rank: 'B-Rank', title: 'SPK Lead Investigator', quote: 'Clean deduction, {name}! Keep monitoring card utilization and delivery leaks.', icon: <Compass size={15} />, cls: 'rank-b' },
    { rank: 'C-Rank', title: 'Task Force Analyst', quote: 'Like L studying every clue, {name}—cut high-interest leaks and reinforce your cash reserve.', icon: <Feather size={15} />, cls: 'rank-c' },
    { rank: 'D-Rank', title: 'First Entry in the Ledger', quote: 'Every master investigation starts with page one, {name}—follow the clues in your Report!', icon: <Skull size={15} />, cls: 'rank-d' },
  ],
  vinland: [
    { rank: 'S-Rank', title: 'True Warrior · Vinland Founder', quote: '"You have no enemies," {name}—your finances are peaceful, resilient, and completely free.', icon: <Mountain size={15} />, cls: 'rank-s' },
    { rank: 'A-Rank', title: 'Grand Baltic Navigator', quote: 'Clear horizon ahead, {name}! Your savings sail strong across calm waters.', icon: <Anchor size={15} />, cls: 'rank-a' },
    { rank: 'B-Rank', title: 'Vinland Pioneer Captain', quote: 'Steady oar strokes, {name}! Stay patient and keep building your farmland surplus.', icon: <Compass size={15} />, cls: 'rank-b' },
    { rank: 'C-Rank', title: 'North Sea Voyager', quote: 'Weathering the storm wisely, {name}—trim avoidable interest and stockpile reserves.', icon: <Shield size={15} />, cls: 'rank-c' },
    { rank: 'D-Rank', title: 'Iceland Departure Arc', quote: 'Every true voyage begins at the harbor, {name}—let your report guide the sails.', icon: <Feather size={15} />, cls: 'rank-d' },
  ],
  daylight: [
    { rank: 'S-Rank', title: 'Financial Freedom Master', quote: 'Exceptional discipline, {name}—low debt, strong runway, and compounding wealth.', icon: <Sparkles size={15} />, cls: 'rank-s' },
    { rank: 'A-Rank', title: 'Wealth Strategist', quote: 'Strong position, {name}—one optimization away from top-tier financial stability.', icon: <Flame size={15} />, cls: 'rank-a' },
    { rank: 'B-Rank', title: 'Steady Builder', quote: 'Solid momentum, {name}! Keep monthly outflows balanced while growing SIPs.', icon: <Compass size={15} />, cls: 'rank-b' },
    { rank: 'C-Rank', title: 'Foundation Planner', quote: 'Good start, {name}—prioritize your emergency runway and high-APR debt paydown.', icon: <Shield size={15} />, cls: 'rank-c' },
    { rank: 'D-Rank', title: 'Day-One Starter', quote: 'Every wealth plan starts with clarity, {name}—check your report action steps!', icon: <Feather size={15} />, cls: 'rank-d' },
  ],
};

export function getAnimeRank(score: number, userName: string, theme: AnimeThemeId = 'naruto') {
  const tierList = THEME_RANKS[theme] || THEME_RANKS.naruto;
  const idx = score >= 85 ? 0 : score >= 70 ? 1 : score >= 55 ? 2 : score >= 40 ? 3 : 4;
  const chosen = tierList[idx];
  return {
    ...chosen,
    quote: chosen.quote.replace('{name}', userName || 'Loki'),
  };
}

export const GoalJourneyTrack: React.FC<{
  theme: AnimeThemeId;
  pct: number;
  category: string;
  compact?: boolean;
}> = ({ theme, pct, category, compact = false }) => {
  const info = ANIME_THEMES.find((t) => t.id === theme) || ANIME_THEMES[0];
  const clamped = Math.min(100, Math.max(0, pct));
  const xPos = 22 + (clamped / 100) * 276;

  return (
    <div
      className={compact ? 'goal-journey-box compact' : 'goal-journey-box'}
      style={{ ['--journey-accent' as string]: info.particleColor }}
    >
      {!compact && (
        <div className="goal-journey-meta">
          <span>{info.animeRef} Quest</span>
          <strong className="tabular">{clamped.toFixed(1)}%</strong>
        </div>
      )}
      <svg
        viewBox={compact ? '0 0 320 38' : '0 0 320 58'}
        className={compact ? 'goal-journey-svg compact' : 'goal-journey-svg'}
        aria-label={`${category} quest track`}
      >
        <defs>
          <linearGradient id={`grad-${theme}-${compact ? 'sm' : 'lg'}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={info.secondaryParticle} />
            <stop offset="100%" stopColor={info.particleColor} />
          </linearGradient>
        </defs>
        {/* Base trail */}
        <path
          d={compact ? 'M22 22 L298 22' : 'M22 30 Q 92 14, 160 30 T 298 30'}
          fill="none"
          stroke="rgba(148,163,184,0.28)"
          strokeWidth={compact ? '3.5' : '4'}
          strokeLinecap="round"
        />
        {/* Active progress */}
        <line
          x1="22"
          y1={compact ? '22' : '30'}
          x2={xPos}
          y2={compact ? '22' : '30'}
          stroke={`url(#grad-${theme}-${compact ? 'sm' : 'lg'})`}
          strokeWidth={compact ? '4' : '4.5'}
          strokeLinecap="round"
        />
        {/* Milestone nodes */}
        {[22, 114, 206, 298].map((mx, idx) => (
          <g key={mx}>
            <circle
              cx={mx}
              cy={compact ? 22 : 30}
              r={xPos >= mx ? (compact ? 3.5 : 4.5) : compact ? 2.5 : 3.5}
              fill={xPos >= mx ? info.particleColor : '#334155'}
              stroke="#0f172a"
              strokeWidth="1.4"
            />
            {!compact && (
              <text x={mx} y="50" textAnchor="middle" fontSize="8" fill="currentColor" opacity="0.72">
                {info.milestones[idx]}
              </text>
            )}
          </g>
        ))}
        {/* Moving Anime Sticker */}
        <g transform={`translate(${xPos}, ${compact ? 11 : 16})`}>
          <circle cx="0" cy="0" r={compact ? 8 : 10.5} fill={info.particleColor} opacity="0.24" />
          <circle cx="0" cy="0" r={compact ? 5.8 : 7.5} fill="#0f172a" stroke={info.particleColor} strokeWidth="1.6" />
          {theme === 'onepiece' ? (
            <path d="M-3.5 1.5 L0 -3.5 L3.5 1.5 Z" fill={info.particleColor} />
          ) : theme === 'naruto' ? (
            <path d="M-2.5 1 C-1 -3.5, 2.5 -2.5, 2.5 1 C2.5 2.5, -1 2.5, -1 0" fill="none" stroke={info.particleColor} strokeWidth="1.5" />
          ) : theme === 'aot' ? (
            <path d="M-3.5 -1.5 L0 2.5 L3.5 -1.5" fill="none" stroke={info.particleColor} strokeWidth="1.6" strokeLinecap="round" />
          ) : theme === 'deathnote' ? (
            <circle cx="0" cy="0" r="2.5" fill={info.particleColor} />
          ) : (
            <path d="M-3.5 1.5 L0 -2.8 L3.5 1.5 Z" fill={info.particleColor} />
          )}
        </g>
      </svg>
    </div>
  );
};

export const AnimeAuraBackdrop: React.FC<{ theme: AnimeThemeId }> = ({ theme }) => {
  const info = ANIME_THEMES.find((t) => t.id === theme) || ANIME_THEMES[0];
  if (theme === 'daylight') return null;

  return (
    <div className={`anime-aura-layer theme-${theme}`} aria-hidden="true">
      <div className="aura-orb aura-orb-1" style={{ background: info.particleColor }} />
      <div className="aura-orb aura-orb-2" style={{ background: info.secondaryParticle }} />
      <div className="anime-crest-watermark" style={{ color: info.particleColor }}>
        {info.crestSvg}
      </div>
      <div className="spark-field">
        {Array.from({ length: 18 }).map((_, i) => (
          <span
            key={i}
            className="energy-spark"
            style={{
              left: `${(i * 5.6 + 2) % 97}%`,
              animationDelay: `${(i * 0.55) % 5.5}s`,
              animationDuration: `${5.8 + (i % 4) * 1.3}s`,
              background: i % 2 === 0 ? info.particleColor : info.secondaryParticle,
            }}
          />
        ))}
      </div>
    </div>
  );
};

export const ThemeIcon: React.FC = () => <Shield size={15} />;
