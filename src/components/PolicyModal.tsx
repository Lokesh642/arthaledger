import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatINR,
  normalizePremiumPolicy,
  parseInsurancePolicyText,
} from '../../shared/financeEngine';
import { parsePolicyDocumentFile } from '../services/policyDocumentParser';
import type {
  CollectionName,
  Ledger,
  PremiumCategory,
  PremiumFrequency,
  PremiumItem,
} from '../types/finance';

interface Props {
  open: boolean;
  editItem?: PremiumItem;
  ledger: Ledger;
  onClose: () => void;
  onAdd: <T extends object>(collection: CollectionName, item: T) => Promise<void>;
  onUpdate: <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => Promise<void>;
}

export const PolicyModal: React.FC<Props> = ({
  open,
  editItem,
  ledger,
  onClose,
  onAdd,
  onUpdate,
}) => {
  const activeLoans = useMemo(
    () => (ledger.loans || []).filter((l) => !l.deletedAt),
    [ledger.loans]
  );

  const [premForm, setPremForm] = useState({
    policyName: '',
    insurerName: '',
    category: 'Health' as PremiumCategory,
    sumInsured: '',
    billedAmount: '',
    frequency: 'annual' as PremiumFrequency,
    startDate: new Date().toISOString().slice(0, 10),
    expiryDate: '',
    nextDueDate: new Date().toISOString().slice(0, 10),
    isAutoRenew: true,
    policyNumber: '',
    nomineeName: '',
    linkedLiabilityOrAsset: '',
    isAssignedToLender: false,
    taxDeductibleAmount: '',
    waitingPeriodNotes: '',
    payoutDate: '',
    expectedPayoutAmount: '',
  });
  const [premDetailsOpen, setPremDetailsOpen] = useState(false);
  const [premValidationError, setPremValidationError] = useState<string | null>(null);
  const [premImportBusy, setPremImportBusy] = useState(false);
  const [premImportNote, setPremImportNote] = useState<string | null>(null);
  const [premLowConfidence, setPremLowConfidence] = useState<string[]>([]);
  const [premPasteOpen, setPremPasteOpen] = useState(false);
  const [premPasteDraft, setPremPasteDraft] = useState('');
  const premFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const it = editItem;
    const norm = it ? normalizePremiumPolicy(it) : null;
    const freq: PremiumFrequency = norm?.frequency || 'annual';
    const todayIso = new Date().toISOString().slice(0, 10);
    setPremForm({
      policyName: it?.policyName || '',
      insurerName: norm?.insurerName || '',
      category: (norm?.category as PremiumCategory) || 'Health',
      sumInsured: norm?.sumInsured ? String(norm.sumInsured) : '',
      billedAmount: norm ? String(norm.billedAmount) : '',
      frequency: freq,
      startDate: norm?.startDate || todayIso,
      expiryDate: norm?.expiryDate || '',
      nextDueDate:
        freq === 'single_one_time' ? '' : norm?.nextDueDate || todayIso,
      isAutoRenew: norm ? norm.isAutoRenew : freq !== 'single_one_time',
      policyNumber: norm?.policyNumber || '',
      nomineeName: norm?.nomineeName || '',
      linkedLiabilityOrAsset: norm?.linkedLiabilityOrAsset || '',
      isAssignedToLender: Boolean(norm?.isAssignedToLender),
      taxDeductibleAmount:
        norm?.taxDeductibleAmount !== undefined ? String(norm.taxDeductibleAmount) : '',
      waitingPeriodNotes: norm?.waitingPeriodNotes || '',
      payoutDate: it?.payoutDate || norm?.expiryDate || '',
      expectedPayoutAmount: it?.expectedPayoutAmount ? String(it.expectedPayoutAmount) : '',
    });
    setPremDetailsOpen(
      Boolean(
        norm &&
          (norm.policyNumber ||
            norm.nomineeName ||
            norm.linkedLiabilityOrAsset ||
            norm.isAssignedToLender ||
            norm.taxDeductibleAmount ||
            norm.waitingPeriodNotes)
      )
    );
    setPremValidationError(null);
    setPremImportNote(null);
    setPremLowConfidence([]);
    setPremPasteOpen(false);
    setPremPasteDraft('');
  }, [open, editItem]);

  if (!open) return null;

  const applyParsedPolicy = (
    parsed: ReturnType<typeof parseInsurancePolicyText>,
    sourceLabel: string
  ) => {
    setPremForm((prev) => ({
      ...prev,
      policyName: parsed.policyName || prev.policyName,
      insurerName: parsed.insurerName || prev.insurerName,
      category: parsed.category || prev.category,
      sumInsured: parsed.sumInsured > 0 ? String(parsed.sumInsured) : prev.sumInsured,
      billedAmount: parsed.billedAmount > 0 ? String(parsed.billedAmount) : prev.billedAmount,
      frequency: parsed.frequency || prev.frequency,
      startDate: parsed.startDate || prev.startDate,
      expiryDate: parsed.expiryDate || prev.expiryDate,
      nextDueDate:
        parsed.frequency === 'single_one_time'
          ? ''
          : parsed.nextDueDate || prev.nextDueDate || '',
      isAutoRenew: parsed.isAutoRenew,
      policyNumber: parsed.policyNumber || prev.policyNumber,
      nomineeName: parsed.nomineeName || prev.nomineeName,
      linkedLiabilityOrAsset: parsed.linkedLiabilityOrAsset || prev.linkedLiabilityOrAsset,
      isAssignedToLender: parsed.isAssignedToLender,
      taxDeductibleAmount:
        parsed.taxDeductibleAmount > 0
          ? String(parsed.taxDeductibleAmount)
          : prev.taxDeductibleAmount,
      waitingPeriodNotes: parsed.waitingPeriodNotes || prev.waitingPeriodNotes,
    }));
    setPremLowConfidence(parsed.lowConfidenceFields || []);
    if (
      parsed.policyNumber ||
      parsed.nomineeName ||
      parsed.linkedLiabilityOrAsset ||
      parsed.isAssignedToLender ||
      parsed.taxDeductibleAmount > 0 ||
      parsed.waitingPeriodNotes ||
      parsed.lowConfidenceFields.includes('nomineeName')
    ) {
      setPremDetailsOpen(true);
    }
    const missingStr =
      parsed.lowConfidenceFields.length > 0
        ? ` Please verify highlighted fields (${parsed.lowConfidenceFields.join(', ')}).`
        : ' All key fields extracted — verify and click Save Policy.';
    setPremImportNote(`Imported from ${sourceLabel}.${missingStr}`);
    setPremValidationError(null);
  };

  const handlePolicyFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPremImportBusy(true);
      setPremImportNote(null);
      const result = await parsePolicyDocumentFile(file, activeLoans);
      if (result.needsManualPaste || !result.parsed) {
        setPremPasteOpen(true);
        setPremImportNote(
          'This file appears to be an image/scanned screenshot. Paste copied OCR text below (e.g. from Google Lens) to auto-fill all fields.'
        );
      } else {
        applyParsedPolicy(result.parsed, file.name);
      }
    } catch (err) {
      setPremPasteOpen(true);
      setPremImportNote(
        err instanceof Error
          ? `Could not auto-read PDF (${err.message}). Paste policy text below instead.`
          : 'Could not read document — paste policy text below.'
      );
    } finally {
      setPremImportBusy(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isSingle = premForm.frequency === 'single_one_time';
    const billed = Number(premForm.billedAmount);
    if (Number.isNaN(billed) || billed < 0) {
      setPremValidationError('Billed amount must be 0 or greater.');
      return;
    }
    if (premForm.startDate && premForm.expiryDate && premForm.expiryDate <= premForm.startDate) {
      setPremValidationError('Policy Expiry Date must be strictly after Start Date.');
      return;
    }
    if (!isSingle && !premForm.nextDueDate) {
      setPremValidationError('Next Due Date is required for recurring policies.');
      return;
    }
    setPremValidationError(null);

    const isEndowment = premForm.category === 'Endowment/ULIP';
    const payload: Omit<PremiumItem, 'id'> = {
      policyName: premForm.policyName.trim(),
      insurerName: premForm.insurerName.trim() || undefined,
      category: premForm.category,
      sumInsured: Number(premForm.sumInsured) || undefined,
      billedAmount: billed,
      amount: billed,
      frequency: premForm.frequency,
      startDate: premForm.startDate || undefined,
      expiryDate: premForm.expiryDate || undefined,
      nextDueDate: isSingle ? null : premForm.nextDueDate || null,
      isAutoRenew: premForm.isAutoRenew,
      policyNumber: premForm.policyNumber.trim() || undefined,
      nomineeName: premForm.nomineeName.trim() || undefined,
      linkedLiabilityOrAsset: premForm.linkedLiabilityOrAsset.trim() || undefined,
      isAssignedToLender: premForm.isAssignedToLender,
      taxDeductibleAmount: premForm.taxDeductibleAmount
        ? Number(premForm.taxDeductibleAmount) || 0
        : undefined,
      waitingPeriodNotes: premForm.waitingPeriodNotes.trim() || undefined,
      payoutDate:
        isEndowment && (premForm.payoutDate || premForm.expiryDate)
          ? premForm.payoutDate || premForm.expiryDate
          : undefined,
      expectedPayoutAmount:
        isEndowment && premForm.expectedPayoutAmount
          ? Number(premForm.expectedPayoutAmount) || 0
          : undefined,
    };
    if (editItem) {
      await onUpdate('premiums', editItem.id, payload);
    } else {
      await onAdd('premiums', payload);
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <h3 style={{ margin: 0 }}>
              {editItem ? 'Edit Insurance / Protection Plan' : 'Add Insurance / Protection Plan'}
            </h3>
            <div className="add-btn-group">
              <button
                type="button"
                className="btn-outline-sm"
                disabled={premImportBusy}
                onClick={() => premFileInputRef.current?.click()}
              >
                {premImportBusy ? 'Reading...' : 'Import from Policy PDF / Screenshot'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: '0.75rem', padding: '5px 8px' }}
                onClick={() => setPremPasteOpen((v) => !v)}
              >
                {premPasteOpen ? 'Hide Text Paste' : 'Paste Policy Text'}
              </button>
              <input
                ref={premFileInputRef}
                type="file"
                accept=".pdf,image/*"
                style={{ display: 'none' }}
                onChange={handlePolicyFilePick}
              />
            </div>
          </div>

          {premImportNote && (
            <div className="pill-neutral" style={{ alignSelf: 'stretch', lineHeight: 1.4 }}>
              {premImportNote}
            </div>
          )}

          {premPasteOpen && (
            <div className="card" style={{ padding: 10 }}>
              <textarea
                rows={3}
                placeholder="Paste text from your policy PDF or screenshot (Sum Insured, Total Premium incl. GST, Start/Expiry dates, Nominee, Master Policyholder)..."
                value={premPasteDraft}
                onChange={(e) => setPremPasteDraft(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={!premPasteDraft.trim()}
                  onClick={() => {
                    const parsed = parseInsurancePolicyText(premPasteDraft, activeLoans);
                    applyParsedPolicy(parsed, 'Pasted Policy Text');
                    setPremPasteOpen(false);
                  }}
                >
                  Auto-Fill Form
                </button>
              </div>
            </div>
          )}

          {premValidationError && (
            <div className="inline-alert warning">{premValidationError}</div>
          )}

          {/* Core Fields */}
          <div className="form-row-2">
            <label className={premLowConfidence.includes('policyName') ? 'field-review' : ''}>
              Policy Name
              <input
                required
                placeholder="e.g., HDFC ERGO Sarv Suraksha Plus"
                value={premForm.policyName}
                onChange={(e) => setPremForm({ ...premForm, policyName: e.target.value })}
              />
            </label>
            <label>
              Insurer Name
              <input
                placeholder="e.g., HDFC ERGO / Star Health / LIC"
                value={premForm.insurerName}
                onChange={(e) => setPremForm({ ...premForm, insurerName: e.target.value })}
              />
            </label>
          </div>

          <div className="form-row-3">
            <label>
              Category
              <select
                value={premForm.category}
                onChange={(e) =>
                  setPremForm({
                    ...premForm,
                    category: e.target.value as PremiumCategory,
                  })
                }
              >
                <option value="Health">Health</option>
                <option value="Term Life">Term Life</option>
                <option value="Motor / Vehicle">Motor / Vehicle</option>
                <option value="Personal Accident">Personal Accident</option>
                <option value="Critical Illness">Critical Illness</option>
                <option value="Loan / Credit Protection">Loan / Credit Protection</option>
                <option value="Cyber / Fraud">Cyber / Fraud</option>
                <option value="Endowment/ULIP">Endowment / ULIP</option>
                <option value="Home / Property">Home / Property</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className={premLowConfidence.includes('sumInsured') ? 'field-review' : ''}>
              Sum Insured (₹)
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                min="0"
                placeholder="e.g., 1000000"
                value={premForm.sumInsured}
                onChange={(e) => setPremForm({ ...premForm, sumInsured: e.target.value })}
              />
            </label>
            <label className={premLowConfidence.includes('billedAmount') ? 'field-review' : ''}>
              Billed Amount incl. GST (₹)
              <input
                required
                type="number"
                step="0.01"
                inputMode="decimal"
                min="0"
                placeholder="Total paid"
                value={premForm.billedAmount}
                onChange={(e) => setPremForm({ ...premForm, billedAmount: e.target.value })}
              />
            </label>
          </div>

          <div className="form-row-3">
            <label>
              Frequency
              <select
                value={premForm.frequency}
                onChange={(e) => {
                  const nextFreq = e.target.value as PremiumFrequency;
                  setPremForm({
                    ...premForm,
                    frequency: nextFreq,
                    nextDueDate: nextFreq === 'single_one_time' ? '' : premForm.nextDueDate,
                    isAutoRenew: nextFreq === 'single_one_time' ? false : premForm.isAutoRenew,
                  });
                }}
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="half_yearly">Half-Yearly</option>
                <option value="annual">Annual</option>
                <option value="multi_year">Multi-Year (Recurring)</option>
                <option value="single_one_time">Single / One-Time (Paid-Up)</option>
              </select>
            </label>
            <label className={premLowConfidence.includes('startDate') ? 'field-review' : ''}>
              Start Date
              <input
                type="date"
                value={premForm.startDate}
                onChange={(e) => setPremForm({ ...premForm, startDate: e.target.value })}
              />
            </label>
            <label className={premLowConfidence.includes('expiryDate') ? 'field-review' : ''}>
              Expiry Date
              <input
                type="date"
                value={premForm.expiryDate}
                onChange={(e) => setPremForm({ ...premForm, expiryDate: e.target.value })}
              />
            </label>
          </div>

          <div className="form-row-2">
            {premForm.frequency !== 'single_one_time' && (
              <label className={premLowConfidence.includes('nextDueDate') ? 'field-review' : ''}>
                Next Due Date
                <input
                  required
                  type="date"
                  value={premForm.nextDueDate}
                  onChange={(e) => setPremForm({ ...premForm, nextDueDate: e.target.value })}
                />
              </label>
            )}
            <label className="checkbox-row" style={{ alignSelf: 'flex-end', paddingBottom: 6 }}>
              <input
                type="checkbox"
                checked={premForm.isAutoRenew}
                onChange={(e) => setPremForm({ ...premForm, isAutoRenew: e.target.checked })}
              />
              <span>
                {premForm.frequency === 'single_one_time'
                  ? 'Renewable upon expiry (30/15/7-day alert)'
                  : 'Auto-renews upon expiry'}
              </span>
            </label>
          </div>

          {Number(premForm.billedAmount) > 0 && (() => {
            const preview = normalizePremiumPolicy({
              policyName: premForm.policyName || 'Policy',
              category: premForm.category,
              billedAmount: Number(premForm.billedAmount) || 0,
              frequency: premForm.frequency,
              startDate: premForm.startDate,
              expiryDate: premForm.expiryDate,
              nextDueDate: premForm.frequency === 'single_one_time' ? null : premForm.nextDueDate,
              isAutoRenew: premForm.isAutoRenew,
            });
            return (
              <div className="pill-good tabular" style={{ alignSelf: 'flex-start' }}>
                Status: {preview.policyStatus} · Effective Cost{' '}
                {formatINR(preview.amortizedAnnualCost)}/yr · Monthly Outflow{' '}
                {formatINR(preview.monthlyCashOutflow)}/mo
              </div>
            );
          })()}

          {premForm.category === 'Endowment/ULIP' && (
            <>
              <div className="form-row-2">
                <label>
                  Payout / Maturity Date
                  <input
                    type="date"
                    value={premForm.payoutDate}
                    onChange={(e) => setPremForm({ ...premForm, payoutDate: e.target.value })}
                  />
                </label>
                <label>
                  Expected Payout (₹)
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    min="0"
                    placeholder="e.g., 500000"
                    value={premForm.expectedPayoutAmount}
                    onChange={(e) =>
                      setPremForm({ ...premForm, expectedPayoutAmount: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="pill-good" style={{ alignSelf: 'flex-start' }}>
                Accrued Endowment value reflects under Wealth &amp; Net Worth (locked until maturity).
              </div>
            </>
          )}

          {/* Collapsible Optional Details */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: '0.82rem', padding: '4px 0' }}
              onClick={() => setPremDetailsOpen((v) => !v)}
            >
              {premDetailsOpen
                ? '▾ Hide Additional Details (Policy No., Nominee, Lender Link, 80D)'
                : '▸ Add Additional Details (Policy No., Nominee, Lender Link, 80D, Notes)'}
            </button>

            {premDetailsOpen && (
              <div className="modal-form" style={{ marginTop: 8, gap: 10 }}>
                <div className="form-row-2">
                  <label className={premLowConfidence.includes('policyNumber') ? 'field-review' : ''}>
                    Policy / Certificate No.
                    <input
                      placeholder="e.g., 29502054123400"
                      value={premForm.policyNumber}
                      onChange={(e) => setPremForm({ ...premForm, policyNumber: e.target.value })}
                    />
                  </label>
                  <label className={premLowConfidence.includes('nomineeName') ? 'field-review' : ''}>
                    Nominee Name
                    <input
                      placeholder="e.g., Priya Kumar"
                      value={premForm.nomineeName}
                      onChange={(e) => setPremForm({ ...premForm, nomineeName: e.target.value })}
                    />
                  </label>
                </div>

                <div className="form-row-2">
                  <label>
                    Linked Loan or Vehicle (Optional)
                    <input
                      list="policy-loan-asset-options"
                      placeholder="e.g., HDFC Personal Loan / Bike TN-01"
                      value={premForm.linkedLiabilityOrAsset}
                      onChange={(e) =>
                        setPremForm({ ...premForm, linkedLiabilityOrAsset: e.target.value })
                      }
                    />
                    <datalist id="policy-loan-asset-options">
                      {activeLoans.map((l) => (
                        <option key={l.id} value={l.name} />
                      ))}
                    </datalist>
                  </label>
                  <label>
                    Eligible 80D / 80C Tax Amount (₹)
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      min="0"
                      placeholder="Leave blank if same as billed"
                      value={premForm.taxDeductibleAmount}
                      onChange={(e) =>
                        setPremForm({ ...premForm, taxDeductibleAmount: e.target.value })
                      }
                    />
                  </label>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={premForm.isAssignedToLender}
                    onChange={(e) =>
                      setPremForm({ ...premForm, isAssignedToLender: e.target.checked })
                    }
                  />
                  <span>Assigned to Lender (payout settles bank/lender balance first)</span>
                </label>

                <label>
                  Waiting Periods, Deductibles &amp; Exclusions
                  <textarea
                    rows={2}
                    placeholder="e.g., 2-year PED waiting period, 10% co-pay, ₹25k deductible"
                    value={premForm.waitingPeriodNotes}
                    onChange={(e) =>
                      setPremForm({ ...premForm, waitingPeriodNotes: e.target.value })
                    }
                  />
                </label>
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editItem ? 'Update Policy' : 'Save Policy'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
