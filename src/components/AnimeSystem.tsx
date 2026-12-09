import React from 'react';
import { Flame, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import type { UserProfile } from '../types/finance';

export type AnimeThemeId = NonNullable<UserProfile['animeTheme']>;

export interface AnimeThemeInfo {
  id: AnimeThemeId;
  label: string;
  animeRef: string;
  particleColor: string;
  secondaryParticle: string;
}

export const ANIME_THEMES: AnimeThemeInfo[] = [
  {
    id: 'jjk',
    label: 'Cursed Domain',
    animeRef: 'Jujutsu Kaisen · Dandadan',
    particleColor: '#38bdf8',
    secondaryParticle: '#a855f7',
  },
  {
    id: 'demonslayer',
    label: 'Hinokami Flame',
    animeRef: 'Demon Slayer · Attack on Titan',
    particleColor: '#fb7185',
    secondaryParticle: '#fb923c',
  },
  {
    id: 'onepiece',
    label: 'Grand Line Gold',
    animeRef: 'One Piece · Naruto · MHA',
    particleColor: '#facc15',
    secondaryParticle: '#34d399',
  },
  {
    id: 'deathnote',
    label: 'Shinigami Noir',
    animeRef: 'Death Note · Vinland Saga',
    particleColor: '#ef4444',
    secondaryParticle: '#cbd5e1',
  },
  {
    id: 'daylight',
    label: 'Daylight Clean',
    animeRef: 'Bright Crisp Mode',
    particleColor: '#10b981',
    secondaryParticle: '#6366f1',
  },
];

export function getAnimeRank(score: number, userName: string) {
  if (score >= 85) {
    return {
      rank: 'S-Rank',
      title: 'Hokage / Pirate King Tier',
      quote: `${userName}, your cashflow is in Gojo Domain Expansion—debt is sealed and wealth compounds freely.`,
      icon: <Sparkles size={15} />,
      cls: 'rank-s',
    };
  }
  if (score >= 70) {
    return {
      rank: 'A-Rank',
      title: 'Hashira / Plus Ultra Tier',
      quote: `Total Concentration Breathing, ${userName}! One step away from S-Rank—optimize high-APR debt & SIPs.`,
      icon: <Flame size={15} />,
      cls: 'rank-a',
    };
  }
  if (score >= 55) {
    return {
      rank: 'B-Rank',
      title: 'Survey Corps Captain',
      quote: `Hold the wall, ${userName}—steady discipline on EMIs and Swiggy/Zepto turns your surplus into a powerhouse.`,
      icon: <Swords size={15} />,
      cls: 'rank-b',
    };
  }
  if (score >= 40) {
    return {
      rank: 'C-Rank',
      title: 'Chunin / Rising Slayer',
      quote: `Training Arc active, ${userName}. Lock in your emergency runway and cut impulse orders to go Plus Ultra!`,
      icon: <Zap size={15} />,
      cls: 'rank-c',
    };
  }
  return {
    rank: 'D-Rank',
    title: 'Opening Arc (Power Up!)',
    quote: `"You have no enemies" except high-interest debt, ${userName}—follow the tips below to start your comeback arc.`,
    icon: <Shield size={15} />,
    cls: 'rank-d',
  };
}

export const AnimeAuraBackdrop: React.FC<{ theme: AnimeThemeId }> = ({ theme }) => {
  const info = ANIME_THEMES.find((t) => t.id === theme) || ANIME_THEMES[0];
  if (theme === 'daylight') return null;

  return (
    <div className="anime-aura-layer" aria-hidden="true">
      <div className="aura-orb aura-orb-1" style={{ background: info.particleColor }} />
      <div className="aura-orb aura-orb-2" style={{ background: info.secondaryParticle }} />
      <div className="spark-field">
        {Array.from({ length: 12 }).map((_, i) => (
          <span
            key={i}
            className="energy-spark"
            style={{
              left: `${(i * 8.3 + 4) % 96}%`,
              animationDelay: `${(i * 0.7) % 5}s`,
              animationDuration: `${6 + (i % 4) * 1.5}s`,
              background: i % 2 === 0 ? info.particleColor : info.secondaryParticle,
            }}
          />
        ))}
      </div>
    </div>
  );
};
