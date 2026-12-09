import React from 'react';
import { Anchor, Compass, Feather, Flame, Shield, Skull } from 'lucide-react';
import type { AnimeThemeId } from '../types/finance';

export type { AnimeThemeId };

export interface AnimeThemeInfo {
  id: AnimeThemeId;
  label: string;
  animeRef: string;
  particleColor: string;
  secondaryParticle: string;
  crestSvg: React.ReactNode;
}

export const ANIME_THEMES: AnimeThemeInfo[] = [
  {
    id: 'naruto',
    label: 'Hidden Leaf Chakra',
    animeRef: 'Naruto · Sage & Kurama',
    particleColor: '#38bdf8',
    secondaryParticle: '#fb923c',
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="6 4" />
        <path d="M32 16c9 0 16 7 16 16s-7 16-16 16c-6 0-11-5-11-11 0-4.5 3.5-8 8-8 3 0 5.5 2.5 5.5 5.5S32 40 29 40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'onepiece',
    label: 'Grand Line Gold',
    animeRef: 'One Piece · Gear 5',
    particleColor: '#facc15',
    secondaryParticle: '#f43f5e',
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M12 32h40M32 10v44" stroke="currentColor" strokeWidth="1.8" opacity="0.55" />
        <circle cx="32" cy="32" r="7" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
    ),
  },
  {
    id: 'aot',
    label: 'Survey Corps',
    animeRef: 'Attack on Titan · Wings',
    particleColor: '#10b981',
    secondaryParticle: '#cbd5e1',
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <path d="M32 10l18 8v16c0 12-18 20-18 20S14 46 14 34V18l18-8z" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M20 26c5 3 9 8 12 16 3-8 7-13 12-16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'deathnote',
    label: 'Shinigami Ledger',
    animeRef: 'Death Note · Kira & L',
    particleColor: '#ef4444',
    secondaryParticle: '#e4e4e7',
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <rect x="16" y="12" width="32" height="40" rx="4" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M24 24h16M24 32h16M24 40h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'vinland',
    label: 'True Warrior',
    animeRef: 'Vinland Saga · Aurora',
    particleColor: '#2dd4bf',
    secondaryParticle: '#f59e0b',
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="23" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M18 42l14-24 14 24H18z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'daylight',
    label: 'Daylight Clean',
    animeRef: 'Bright Crisp Mode',
    particleColor: '#059669',
    secondaryParticle: '#4f46e5',
    crestSvg: (
      <svg viewBox="0 0 64 64" className="anime-crest-svg" aria-hidden="true">
        <circle cx="32" cy="32" r="14" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    ),
  },
];

export function getAnimeRank(score: number, userName: string) {
  if (score >= 85) {
    return {
      rank: 'S-Rank',
      title: 'Pirate King / Hokage / True Warrior',
      quote: `${userName}, you've reached the Grand Line summit—debt is conquered and your wealth compounds like a true warrior.`,
      icon: <Anchor size={15} />,
      cls: 'rank-s',
    };
  }
  if (score >= 70) {
    return {
      rank: 'A-Rank',
      title: 'Sage Mode / Yonko Tier',
      quote: `L-level precision, ${userName}! Your salary allocation is sharp—just one tactical push to reach S-Rank.`,
      icon: <Flame size={15} />,
      cls: 'rank-a',
    };
  }
  if (score >= 55) {
    return {
      rank: 'B-Rank',
      title: 'Survey Corps Captain',
      quote: `Dedicate your heart, ${userName}! Holding the line on EMIs and bike/food spend keeps your surplus growing.`,
      icon: <Compass size={15} />,
      cls: 'rank-b',
    };
  }
  if (score >= 40) {
    return {
      rank: 'C-Rank',
      title: 'Chunin / Shinigami Strategist',
      quote: `Like Light and L checking every move, ${userName}—trim high-APR debt and build your 6-month buffer next.`,
      icon: <Feather size={15} />,
      cls: 'rank-c',
    };
  }
  return {
    rank: 'D-Rank',
    title: 'East Blue / Genin Arc',
    quote: `"I have no enemies" except high-interest debt, ${userName}—follow the tactical report below to power up!`,
    icon: <Skull size={15} />,
    cls: 'rank-d',
  };
}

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
        {Array.from({ length: 14 }).map((_, i) => (
          <span
            key={i}
            className="energy-spark"
            style={{
              left: `${(i * 7.2 + 3) % 96}%`,
              animationDelay: `${(i * 0.65) % 5.5}s`,
              animationDuration: `${6.5 + (i % 4) * 1.4}s`,
              background: i % 2 === 0 ? info.particleColor : info.secondaryParticle,
            }}
          />
        ))}
      </div>
    </div>
  );
};

export const ThemeIcon: React.FC = () => <Shield size={15} />;
