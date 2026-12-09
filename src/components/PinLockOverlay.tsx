import React, { useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`arthaledger-pin:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface Props {
  expectedHash: string;
  userName: string;
  onUnlock: () => void;
}

export const PinLockOverlay: React.FC<Props> = ({ expectedHash, userName, onUnlock }) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState(false);

  const pushDigit = async (d: string) => {
    if (digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    setError(false);

    if (next.length === 4) {
      const hashed = await hashPin(next);
      if (hashed === expectedHash) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => setDigits(''), 420);
      }
    }
  };

  return (
    <div className="pin-lock-screen">
      <div className="pin-lock-card">
        <div className="pin-lock-icon">
          {error ? <Lock size={26} className="icon-rose" /> : <ShieldCheck size={26} className="icon-emerald" />}
        </div>
        <h2>Welcome back, {userName}</h2>
        <p className="muted-sm">Enter your 4-digit ArthaLedger PIN</p>

        <div className={`pin-dots ${error ? 'shake' : ''}`}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`pin-dot ${i < digits.length ? 'filled' : ''}`} />
          ))}
        </div>

        {error && <div className="text-rose" style={{ fontSize: '0.8rem' }}>Incorrect PIN</div>}

        <div className="pin-pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((key, idx) =>
            key === '' ? (
              <div key={idx} />
            ) : key === 'del' ? (
              <button
                key={idx}
                type="button"
                className="pin-key"
                onClick={() => setDigits(digits.slice(0, -1))}
              >
                <Delete size={18} />
              </button>
            ) : (
              <button
                key={idx}
                type="button"
                className="pin-key"
                onClick={() => pushDigit(key)}
              >
                {key}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
