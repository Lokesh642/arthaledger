import React, { useState } from 'react';
import { Bike, ClipboardPaste, Plus, Users, Utensils, X } from 'lucide-react';
import { api } from '../api/client';
import type {
  CollectionName,
  FriendLedgerItem,
  OtherExpenseItem,
  QuickCommerceOrderItem,
} from '../types/finance';

interface Props {
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onAfterBulk: (msg: string) => void;
}

type QuickMode = 'qc' | 'expense' | 'friend' | 'paste';

export const QuickAddFab: React.FC<Props> = ({ onAdd, onAfterBulk }) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<QuickMode>('qc');
  const today = new Date().toISOString().slice(0, 10);

  const [qc, setQc] = useState({
    platform: 'Swiggy Food' as QuickCommerceOrderItem['platform'],
    title: '',
    category: 'Meals / Restaurant' as QuickCommerceOrderItem['category'],
    amount: '',
  });

  const [exp, setExp] = useState({
    category: 'Fuel' as OtherExpenseItem['category'],
    title: '',
    amount: '',
    odometerKm: '',
  });

  const [fr, setFr] = useState({
    friendName: '',
    direction: 'give' as 'give' | 'owe',
    amount: '',
    reason: '',
  });

  const [pasteText, setPasteText] = useState(
    'Swiggy - Biryani Blues - ₹420\nShell Petrol - ₹750\nLent ₹1200 to Arjun for movie tickets'
  );
  const [parsedItems, setParsedItems] = useState<
    Array<{ target: 'quickCommerceOrders' | 'otherExpenses' | 'friendTransactions'; summary: string; payload: Record<string, unknown> }>
  >([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'qc') {
      await onAdd<Omit<QuickCommerceOrderItem, 'id'>>('quickCommerceOrders', {
        platform: qc.platform,
        title: qc.title.trim(),
        category: qc.category,
        amount: Number(qc.amount) || 0,
        feesAndTip: Math.round((Number(qc.amount) || 0) * 0.06),
        date: today,
        isLateNight: qc.category === 'Late-Night Impulse',
      });
      setQc({ ...qc, title: '', amount: '' });
      setOpen(false);
    } else if (mode === 'expense') {
      await onAdd<Omit<OtherExpenseItem, 'id'>>('otherExpenses', {
        category: exp.category,
        title: exp.title.trim() || exp.category,
        amount: Number(exp.amount) || 0,
        date: today,
        odometerKm: exp.odometerKm ? Number(exp.odometerKm) : undefined,
      });
      setExp({ ...exp, title: '', amount: '', odometerKm: '' });
      setOpen(false);
    } else if (mode === 'friend') {
      await onAdd<Omit<FriendLedgerItem, 'id'>>('friendTransactions', {
        friendName: fr.friendName.trim(),
        direction: fr.direction,
        amount: Number(fr.amount) || 0,
        reason: fr.reason.trim() || 'Shared split',
        date: today,
        status: 'pending',
      });
      setFr({ ...fr, friendName: '', amount: '', reason: '' });
      setOpen(false);
    }
  };

  const handleParseUniversal = async () => {
    const res = await api.parseUniversalStatement(pasteText);
    setParsedItems(res.items);
  };

  const handleImportUniversal = async () => {
    for (const item of parsedItems) {
      await onAdd(item.target, item.payload);
    }
    onAfterBulk(`Imported ${parsedItems.length} entries across tabs`);
    setParsedItems([]);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="quick-fab no-print"
        aria-label="Quick log expense or friend split"
        onClick={() => setOpen(true)}
      >
        <Plus size={24} />
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 10 }}>
              <h3>Quick Log (5-Second Entry)</h3>
              <button type="button" className="icon-btn" onClick={() => setOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="filter-pills" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`filter-pill ${mode === 'qc' ? 'active' : ''}`}
                onClick={() => setMode('qc')}
              >
                <Utensils size={13} /> Swiggy/Zepto
              </button>
              <button
                type="button"
                className={`filter-pill ${mode === 'expense' ? 'active' : ''}`}
                onClick={() => setMode('expense')}
              >
                <Bike size={13} /> Bike/Fuel/Trip
              </button>
              <button
                type="button"
                className={`filter-pill ${mode === 'friend' ? 'active' : ''}`}
                onClick={() => setMode('friend')}
              >
                <Users size={13} /> Friend Split
              </button>
              <button
                type="button"
                className={`filter-pill ${mode === 'paste' ? 'active' : ''}`}
                onClick={() => setMode('paste')}
              >
                <ClipboardPaste size={13} /> Smart Paste
              </button>
            </div>

            {mode === 'paste' ? (
              <div className="modal-form">
                <p className="muted-sm">
                  Paste Swiggy/Zepto receipts, Petrol/Bike SMS, Travel, or Friend splits on separate
                  lines:
                </p>
                <textarea
                  rows={4}
                  className="paste-area"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn-outline-sm" onClick={handleParseUniversal}>
                    Detect Entries
                  </button>
                  {parsedItems.length > 0 && (
                    <button type="button" className="btn-primary-sm" onClick={handleImportUniversal}>
                      Add All {parsedItems.length} Entries
                    </button>
                  )}
                </div>
                {parsedItems.length > 0 && (
                  <div className="compact-list">
                    {parsedItems.map((it, idx) => (
                      <div key={idx} className="compact-item">
                        <span className="muted-sm">{it.summary}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="modal-form">
                {mode === 'qc' && (
                  <>
                    <div className="form-row-2">
                      <label>
                        Platform
                        <select
                          value={qc.platform}
                          onChange={(e) =>
                            setQc({
                              ...qc,
                              platform: e.target.value as QuickCommerceOrderItem['platform'],
                            })
                          }
                        >
                          <option value="Swiggy Food">Swiggy Food</option>
                          <option value="Swiggy Instamart">Swiggy Instamart</option>
                          <option value="Zomato">Zomato</option>
                          <option value="Zepto">Zepto</option>
                        </select>
                      </label>
                      <label>
                        Amount (₹)
                        <input
                          required
                          type="number"
                          step="0.01"
                          inputMode="decimal"
                          min="0.01"
                          value={qc.amount}
                          onChange={(e) => setQc({ ...qc, amount: e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="form-row-2">
                      <label>
                        Order Item
                        <input
                          required
                          placeholder="e.g., Biryani / Milk & Bread"
                          value={qc.title}
                          onChange={(e) => setQc({ ...qc, title: e.target.value })}
                        />
                      </label>
                      <label>
                        Category
                        <select
                          value={qc.category}
                          onChange={(e) =>
                            setQc({
                              ...qc,
                              category: e.target.value as QuickCommerceOrderItem['category'],
                            })
                          }
                        >
                          <option value="Meals / Restaurant">Meals / Restaurant</option>
                          <option value="Groceries & Essentials">Groceries &amp; Essentials</option>
                          <option value="Snacks & Cravings">Snacks &amp; Cravings</option>
                          <option value="Coffee / Beverages">Coffee / Beverages</option>
                          <option value="Late-Night Impulse">Late-Night Impulse</option>
                        </select>
                      </label>
                    </div>
                  </>
                )}

                {mode === 'expense' && (
                  <>
                    <div className="form-row-2">
                      <label>
                        Category
                        <select
                          value={exp.category}
                          onChange={(e) =>
                            setExp({
                              ...exp,
                              category: e.target.value as OtherExpenseItem['category'],
                            })
                          }
                        >
                          <option value="Fuel">Fuel</option>
                          <option value="Bike Maintenance">Bike Maintenance</option>
                          <option value="Rides (Rapido / Ola)">Rides (Rapido / Ola)</option>
                          <option value="Online Shopping">Online Shopping (Amazon/Flipkart/Myntra)</option>
                          <option value="Travel & Commute">Travel &amp; Commute</option>
                          <option value="Trips & Holidays">Trips &amp; Holidays</option>
                          <option value="Utilities & Bills">Utilities &amp; Bills</option>
                          <option value="Shopping & Other">Shopping &amp; Other</option>
                        </select>
                      </label>
                      <label>
                        Amount (₹)
                        <input
                          required
                          type="number"
                          step="0.01"
                          inputMode="decimal"
                          min="0.01"
                          value={exp.amount}
                          onChange={(e) => setExp({ ...exp, amount: e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="form-row-2">
                      <label>
                        Description
                        <input
                          required
                          placeholder="e.g., Shell Petrol / Bike Service"
                          value={exp.title}
                          onChange={(e) => setExp({ ...exp, title: e.target.value })}
                        />
                      </label>
                      <label>
                        Odometer km (Opt.)
                        <input
                          type="number"
                          min="0"
                          placeholder="14500"
                          value={exp.odometerKm}
                          onChange={(e) => setExp({ ...exp, odometerKm: e.target.value })}
                        />
                      </label>
                    </div>
                  </>
                )}

                {mode === 'friend' && (
                  <>
                    <div className="form-row-2">
                      <label>
                        Friend Name
                        <input
                          required
                          placeholder="e.g., Arjun"
                          value={fr.friendName}
                          onChange={(e) => setFr({ ...fr, friendName: e.target.value })}
                        />
                      </label>
                      <label>
                        Direction
                        <select
                          value={fr.direction}
                          onChange={(e) =>
                            setFr({ ...fr, direction: e.target.value as 'give' | 'owe' })
                          }
                        >
                          <option value="give">I Paid / Lent (Get Back)</option>
                          <option value="owe">Friend Paid (Give Back)</option>
                        </select>
                      </label>
                    </div>
                    <div className="form-row-2">
                      <label>
                        Amount (₹)
                        <input
                          required
                          type="number"
                          step="0.01"
                          inputMode="decimal"
                          min="0.01"
                          value={fr.amount}
                          onChange={(e) => setFr({ ...fr, amount: e.target.value })}
                        />
                      </label>
                      <label>
                        Reason
                        <input
                          required
                          placeholder="Dinner / Trip split"
                          value={fr.reason}
                          onChange={(e) => setFr({ ...fr, reason: e.target.value })}
                        />
                      </label>
                    </div>
                  </>
                )}

                <div className="modal-actions">
                  <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Entry
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
