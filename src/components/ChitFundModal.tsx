import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  computeChitEndDate,
  formatINR,
  formatMonthLabel,
} from '../../shared/financeEngine';
import type { ChitFundItem, ChitMonthlyDueItem, CollectionName } from '../types/finance';

function addMonthsYm(startDateIso: string, zeroBasedOffset: number): string {
  const parts = String(startDateIso || '').slice(0, 7).split('-');
  const y = Number(parts[0]) || new Date().getFullYear();
  const m = Number(parts[1]) || new Date().getMonth() + 1;
  const total = y * 12 + (m - 1) + Math.max(0, zeroBasedOffset);
  const resY = Math.floor(total / 12);
  const resM = (total % 12) + 1;
  return `${resY}-${String(resM).padStart(2, '0')}`;
}

function buildChitMonthSlots(
  startDate: string,
  tenureMonths: number,
  existingDues: ChitMonthlyDueItem[] = []
): ChitMonthlyDueItem[] {
  const tenure = Math.max(1, Math.min(120, Math.round(Number(tenureMonths) || 20)));
  const byIdx = new Map<number, ChitMonthlyDueItem>();
  for (const row of existingDues) {
    const idx = Number(row?.monthIndex);
    if (idx >= 1) byIdx.set(idx, row);
  }
  const slots: ChitMonthlyDueItem[] = [];
  for (let i = 1; i <= tenure; i += 1) {
    const prev = byIdx.get(i);
    slots.push({
      monthIndex: i,
      month: addMonthsYm(startDate, i - 1),
      dueAmount: prev ? Number(prev.dueAmount) || 0 : 0,
      isPaid: prev ? Boolean(prev.isPaid) : false,
      note: prev?.note,
    });
  }
  return slots;
}

interface Props {
  open: boolean;
  editItem?: ChitFundItem;
  initialMonthIdx?: number;
  onClose: () => void;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => Promise<void>;
}

export const ChitFundModal: React.FC<Props> = ({
  open,
  editItem,
  initialMonthIdx,
  onClose,
  onAdd,
  onUpdate,
}) => {
  const [name, setName] = useState('');
  const [chitAmount, setChitAmount] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tenureMonths, setTenureMonths] = useState('20');
  const [alreadyReceived, setAlreadyReceived] = useState(false);
  const [receivedAmount, setReceivedAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [monthlyDues, setMonthlyDues] = useState<ChitMonthlyDueItem[]>([]);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(1);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const start = editItem?.startDate || todayIso;
    const tenure = Math.max(1, Number(editItem?.tenureMonths) || 20);
    const slots = buildChitMonthSlots(start, tenure, editItem?.monthlyDues || []);

    let defaultIdx = 1;
    if (initialMonthIdx && initialMonthIdx >= 1 && initialMonthIdx <= tenure) {
      defaultIdx = initialMonthIdx;
    } else if (editItem) {
      const nextUnfilled = slots.find((s) => !(Number(s.dueAmount) > 0));
      defaultIdx = nextUnfilled ? nextUnfilled.monthIndex : tenure;
    }

    setName(editItem?.name || '');
    setChitAmount(editItem ? String(editItem.chitAmount) : '');
    setStartDate(start);
    setTenureMonths(String(tenure));
    setAlreadyReceived(Boolean(editItem?.alreadyReceived));
    setReceivedAmount(
      editItem?.alreadyReceived && editItem?.receivedAmount !== undefined
        ? String(editItem.receivedAmount)
        : ''
    );
    setReceivedDate(editItem?.alreadyReceived ? editItem?.receivedDate || '' : '');
    setMonthlyDues(slots);
    setSelectedMonthIdx(defaultIdx);
    setNotes(editItem?.notes || '');
  }, [open, editItem, initialMonthIdx]);

  if (!open) return null;

  const tenureNum = Math.max(1, Math.min(120, Math.round(Number(tenureMonths) || 20)));
  const autoEndDate = computeChitEndDate(startDate, tenureNum);
  const chitAmtNum = Math.max(0, Number(chitAmount) || 0);
  const baseShare = Math.round(chitAmtNum / tenureNum);
  const activeSlot =
    monthlyDues.find((d) => d.monthIndex === selectedMonthIdx) || monthlyDues[0];
  const runningDuesSum = monthlyDues.reduce(
    (sum, d) => sum + (Number(d.dueAmount) > 0 ? Number(d.dueAmount) : 0),
    0
  );
  const enteredCount = monthlyDues.filter((d) => Number(d.dueAmount) > 0).length;
  const receivedNum = alreadyReceived ? Math.max(0, Number(receivedAmount) || 0) : 0;
  const liveProfit = receivedNum - runningDuesSum;
  const liveProfitPct =
    alreadyReceived && runningDuesSum > 0
      ? ((receivedNum - runningDuesSum) / runningDuesSum) * 100
      : 0;
  const todayIso = new Date().toISOString().slice(0, 10);
  const isFutureChit = startDate > todayIso;

  const updateSlot = (
    monthIdx: number,
    patch: Partial<{ dueAmount: number; isPaid: boolean; note: string }>
  ) => {
    setMonthlyDues((prev) =>
      prev.map((row) => (row.monthIndex === monthIdx ? { ...row, ...patch } : row))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedDues = monthlyDues
      .filter((d) => Number(d.dueAmount) > 0 || d.isPaid || (d.note && d.note.trim()))
      .map((d) => ({
        monthIndex: d.monthIndex,
        month: d.month,
        dueAmount: Math.max(0, Number(d.dueAmount) || 0),
        isPaid: Boolean(d.isPaid),
        note: d.note?.trim() || undefined,
      }));

    const payload: Omit<ChitFundItem, 'id'> = {
      name: name.trim() || 'Auction Chit',
      chitAmount: chitAmtNum,
      startDate,
      tenureMonths: tenureNum,
      endDate: autoEndDate,
      alreadyReceived: Boolean(alreadyReceived),
      receivedAmount: alreadyReceived ? Math.max(0, Number(receivedAmount) || 0) : undefined,
      receivedDate: alreadyReceived && receivedDate ? receivedDate : undefined,
      includeInAvailableCash: false,
      monthlyDues: cleanedDues,
      notes: notes.trim() || undefined,
    };

    if (editItem) {
      await onUpdate('chitFunds', editItem.id, payload);
    } else {
      await onAdd('chitFunds', payload);
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={handleSubmit} className="modal-form">
          <h3>{editItem ? 'Edit Chit Fund' : 'Add Chit Fund (Auction / ROSCA)'}</h3>
          <label>
            Custom Chit Name *
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Gokulam 2L Chit · Friends Batch"
            />
          </label>
          <div className="form-row-2">
            <label>
              Fixed Chit Amount (₹) *
              <input
                required
                type="number"
                step="0.01"
                inputMode="decimal"
                min="0"
                value={chitAmount}
                onChange={(e) => setChitAmount(e.target.value)}
                placeholder="e.g., 200000"
              />
            </label>
            <label>
              Tenure (Total Months) *
              <input
                required
                type="number"
                min="1"
                max="120"
                value={tenureMonths}
                onChange={(e) => {
                  const nextTenure = e.target.value;
                  const parsed = Math.max(1, Math.min(120, Math.round(Number(nextTenure) || 20)));
                  const nextSlots = buildChitMonthSlots(startDate, parsed, monthlyDues);
                  setTenureMonths(nextTenure);
                  setMonthlyDues(nextSlots);
                  setSelectedMonthIdx((prev) => Math.min(prev, nextSlots.length));
                }}
                placeholder="e.g., 20"
              />
            </label>
          </div>
          <div className="form-row-2">
            <label>
              Start Date (Calendar) *
              <input
                required
                type="date"
                value={startDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setStartDate(nextStart);
                  setMonthlyDues((prev) => buildChitMonthSlots(nextStart, tenureNum, prev));
                }}
              />
            </label>
            <label>
              End Date (Auto-Calculated)
              <input
                readOnly
                value={
                  autoEndDate
                    ? `${formatMonthLabel(autoEndDate.slice(0, 7))} (${autoEndDate})`
                    : ''
                }
              />
            </label>
          </div>

          <div className="hint-banner">
            Base monthly share: <strong>{formatINR(baseShare)}/mo</strong> ({tenureNum} months).
            {chitAmtNum > 0
              ? ` Standard 5% commission is ${formatINR(Math.round(chitAmtNum * 0.05))}.`
              : ''}{' '}
            Monthly due also counts under Liabilities until the end month.
          </div>

          <div className="chit-box">
            <label className="checkbox-row" style={{ margin: 0 }}>
              <input
                type="checkbox"
                checked={alreadyReceived}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAlreadyReceived(checked);
                  if (!checked) {
                    setReceivedAmount('');
                    setReceivedDate('');
                  }
                }}
              />
              <span>
                <strong>Already received money</strong> (Unlocks Received Amount to compare vs
                running dues)
              </span>
            </label>

            {alreadyReceived && (
              <div className="form-row-2">
                <label>
                  Received Amount (After Reduction &amp; Commission, ₹) *
                  <input
                    required
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    min="0"
                    value={receivedAmount}
                    onChange={(e) => setReceivedAmount(e.target.value)}
                    placeholder="e.g., 167000"
                  />
                </label>
                <label>
                  Received Date (Optional)
                  <input
                    type="date"
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                  />
                </label>
              </div>
            )}
          </div>

          <div className="chit-box">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div>
                <strong style={{ fontSize: 13.5 }}>Monthwise Auction Due Entry</strong>
                <div className="muted-xs">
                  {isFutureChit
                    ? 'Future chit: enter Month 1 due now, then add consecutive months monthwise.'
                    : `Navigate M1..M${tenureNum} to log varying monthly dues — summed as running total through chit end.`}
                </div>
              </div>
              <span className="pill-good tabular">
                {enteredCount}/{tenureNum} mo · Running Total {formatINR(runningDuesSum)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <button
                type="button"
                className="btn-outline-sm"
                disabled={selectedMonthIdx <= 1}
                onClick={() => setSelectedMonthIdx((prev) => Math.max(1, prev - 1))}
              >
                <ChevronLeft size={14} /> Prev
              </button>

              <select
                value={selectedMonthIdx}
                onChange={(e) => setSelectedMonthIdx(Number(e.target.value) || 1)}
                style={{ flex: 1, maxWidth: 260 }}
              >
                {monthlyDues.map((slot) => (
                  <option key={slot.monthIndex} value={slot.monthIndex}>
                    Month {slot.monthIndex} — {formatMonthLabel(slot.month)}
                    {slot.dueAmount > 0 ? ` (${formatINR(slot.dueAmount)})` : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn-outline-sm"
                disabled={selectedMonthIdx >= tenureNum}
                onClick={() => setSelectedMonthIdx((prev) => Math.min(tenureNum, prev + 1))}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>

            {activeSlot && (
              <div className="form-row-2" style={{ alignItems: 'end' }}>
                <label style={{ margin: 0 }}>
                  Month {activeSlot.monthIndex} Due ({formatMonthLabel(activeSlot.month)}, ₹)
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    min="0"
                    value={activeSlot.dueAmount > 0 ? String(activeSlot.dueAmount) : ''}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      updateSlot(activeSlot.monthIndex, {
                        dueAmount: val,
                        isPaid: val > 0 ? true : activeSlot.isPaid,
                      });
                    }}
                    placeholder={
                      baseShare > 0 ? `e.g., ${Math.round(baseShare * 0.935)}` : 'e.g., 9350'
                    }
                  />
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <label className="checkbox-row" style={{ margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(activeSlot.isPaid)}
                      onChange={(e) =>
                        updateSlot(activeSlot.monthIndex, { isPaid: e.target.checked })
                      }
                    />
                    <span>Paid</span>
                  </label>
                  {activeSlot.monthIndex < tenureNum && (
                    <button
                      type="button"
                      className="btn-primary-sm"
                      onClick={() =>
                        setSelectedMonthIdx((prev) => Math.min(tenureNum, prev + 1))
                      }
                    >
                      Next Month ▶
                    </button>
                  )}
                </div>
              </div>
            )}

            {alreadyReceived && runningDuesSum > 0 && (
              <div className="hint-banner">
                Profit / Loss vs Running Total Dues (<strong>{formatINR(runningDuesSum)}</strong>{' '}
                across {enteredCount} mo vs Received <strong>{formatINR(receivedNum)}</strong>):{' '}
                <strong className={liveProfit >= 0 ? 'text-emerald' : 'text-rose'}>
                  {liveProfit >= 0 ? 'Profit +' : 'Loss '}
                  {formatINR(liveProfit)} ({liveProfitPct >= 0 ? '+' : ''}
                  {liveProfitPct.toFixed(2)}%)
                </strong>
              </div>
            )}
          </div>

          <label>
            Notes (Organizer / Auction Terms)
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional: organizer contact, 5% commission terms, auction day..."
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editItem ? 'Update Chit Fund' : 'Save Chit Fund'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
