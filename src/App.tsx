import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Cloud,
  CreditCard,
  Download,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Upload,
  Utensils,
  Wallet,
} from 'lucide-react';
import { api } from './api/client';
import { AdvisorTab } from './components/AdvisorTab';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { InvestmentsTab } from './components/InvestmentsTab';
import { LiabilitiesTab } from './components/LiabilitiesTab';
import { OverviewTab } from './components/OverviewTab';
import { QuickCommerceTab } from './components/QuickCommerceTab';
import {
  getDriveAuthState,
  getDriveConfig,
  syncLedgerWithDrive,
} from './services/googleDriveSync';
import type {
  ActiveTab,
  CollectionName,
  FinancialReport,
  Ledger,
  QuickCommerceOrderItem,
  UserProfile,
} from './types/finance';

export function App() {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [incomeInput, setIncomeInput] = useState('');
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [driveConnected, setDriveConnected] = useState(() => Boolean(getDriveAuthState()));
  const [syncingDrive, setSyncingDrive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getLedger();
      setLedger(data.ledger);
      setReport(data.report);
      setIncomeInput(String(data.ledger.profile.monthlyIncome || 0));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const scheduleAutoSync = useCallback((nextLedger: Ledger) => {
    const auth = getDriveAuthState();
    const cfg = getDriveConfig();
    if (!auth || !cfg.autoSync) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(async () => {
      try {
        setSyncingDrive(true);
        const outcome = await syncLedgerWithDrive(nextLedger, 'auto');
        if (outcome.action === 'pulled') {
          const refreshed = await api.replaceLedger(outcome.ledger, false);
          setLedger(refreshed.ledger);
          setReport(refreshed.report);
        }
      } catch {
        // silent background retry on next manual sync
      } finally {
        setSyncingDrive(false);
      }
    }, 1200);
  }, []);

  const handleUpdateProfile = async (patch: Partial<UserProfile>) => {
    const res = await api.updateProfile(patch);
    setLedger(res.ledger);
    setReport(res.report);
    scheduleAutoSync(res.ledger);
    showToast('Profile updated');
  };

  const handleAdd = async <T extends object>(collection: CollectionName, item: T) => {
    const res = await api.addItem(collection, item);
    setLedger(res.ledger);
    setReport(res.report);
    scheduleAutoSync(res.ledger);
    showToast('Added entry');
  };

  const handleUpdate = async <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => {
    const res = await api.updateItem(collection, id, patch);
    setLedger(res.ledger);
    setReport(res.report);
    scheduleAutoSync(res.ledger);
  };

  const handleDelete = async (collection: CollectionName, id: string) => {
    const res = await api.deleteItem(collection, id);
    setLedger(res.ledger);
    setReport(res.report);
    scheduleAutoSync(res.ledger);
    showToast('Removed entry');
  };

  const handleBulkAddQc = async (items: Array<Omit<QuickCommerceOrderItem, 'id'>>) => {
    const res = await api.bulkAddQuickCommerce(items);
    setLedger(res.ledger);
    setReport(res.report);
    scheduleAutoSync(res.ledger);
    showToast(`Imported ${items.length} orders`);
  };

  const handleReset = async (mode: 'sample' | 'empty') => {
    const msg =
      mode === 'empty'
        ? 'Clear all sample entries and start with an empty ledger?'
        : 'Load realistic sample data? This replaces your current entries.';
    if (!window.confirm(msg)) return;
    const res = await api.resetLedger(mode);
    setLedger(res.ledger);
    setReport(res.report);
    setIncomeInput(String(res.ledger.profile.monthlyIncome || 0));
    scheduleAutoSync(res.ledger);
    showToast(mode === 'empty' ? 'Cleared ledger — ready for your data' : 'Loaded sample data');
  };

  const handleExport = () => {
    if (!ledger) return;
    const blob = new Blob([JSON.stringify(ledger, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arthaledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.importLedger(parsed);
      setLedger(res.ledger);
      setReport(res.report);
      showToast('Imported backup successfully');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Invalid JSON file');
    } finally {
      e.target.value = '';
    }
  };

  if (loading && !ledger) {
    return (
      <div className="loading-screen">
        <RefreshCw className="spin" size={26} />
        <p>Loading ArthaLedger...</p>
      </div>
    );
  }

  if (error && !ledger) {
    return (
      <div className="loading-screen">
        <p className="text-rose">{error}</p>
        <button className="btn-primary" onClick={loadData}>
          Retry
        </button>
      </div>
    );
  }

  if (!ledger || !report) return null;

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={18} /> },
    {
      id: 'liabilities',
      label: 'Liabilities & EMIs',
      icon: <CreditCard size={18} />,
      badge:
        report.liabilities.deduplicatedOverlapTotal > 0
          ? `−₹${Math.round(report.liabilities.deduplicatedOverlapTotal / 1000)}k dedup`
          : undefined,
    },
    { id: 'investments', label: 'Savings & Investments', icon: <TrendingUp size={18} /> },
    { id: 'quickcommerce', label: 'Swiggy & Zepto', icon: <Utensils size={18} /> },
    {
      id: 'advisor',
      label: 'Stability Report & Tips',
      icon: <Sparkles size={18} />,
      badge: `${report.stability.score}/100`,
    },
  ];

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside className="sidebar no-print">
        <div className="brand">
          <div className="brand-icon">
            <Wallet size={20} />
          </div>
          <div>
            <div className="brand-name">ArthaLedger</div>
            <div className="brand-sub">Personal Finance OS</div>
          </div>
        </div>

        <nav className="side-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="side-footer">
          <div className="side-score-mini">
            <div className="side-score-top">
              <BarChart3 size={14} />
              <span>Stability Score</span>
            </div>
            <div className="side-score-val">
              <strong>{report.stability.score}</strong>
              <span>/100 · {report.stability.band}</span>
            </div>
          </div>

          <div className="backup-actions">
            <button className="btn-side-ghost" onClick={handleExport}>
              <Download size={14} /> Export JSON
            </button>
            <button className="btn-side-ghost" onClick={() => fileInputRef.current?.click()}>
              <Upload size={14} /> Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar no-print">
          <div>
            <h1 className="page-title">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="topbar-actions">
            {ledger.meta?.isSampleData ? (
              <div className="sample-pill">
                <span>Viewing sample data</span>
                <button className="btn-primary-xs" onClick={() => handleReset('empty')}>
                  Start Fresh
                </button>
              </div>
            ) : (
              <button className="btn-outline-sm" onClick={() => handleReset('sample')}>
                <RotateCcw size={13} /> Load Sample Data
              </button>
            )}
            <button
              className={`btn-outline-sm ${driveConnected ? 'drive-connected-btn' : ''}`}
              onClick={() => setDriveModalOpen(true)}
            >
              <Cloud size={14} className={syncingDrive ? 'spin' : ''} />
              {syncingDrive
                ? 'Syncing...'
                : driveConnected
                ? 'Drive Synced'
                : 'Connect Google Drive'}
            </button>
            <button
              className="btn-outline-sm"
              onClick={() => {
                setIncomeInput(String(ledger.profile.monthlyIncome || 0));
                setIncomeModalOpen(true);
              }}
            >
              Income: ₹{(ledger.profile.monthlyIncome || 0).toLocaleString('en-IN')}
            </button>
          </div>
        </header>

        <main className="content-wrap">
          {activeTab === 'overview' && (
            <OverviewTab
              ledger={ledger}
              report={report}
              onNavigate={setActiveTab}
              onQuickEditIncome={() => {
                setIncomeInput(String(ledger.profile.monthlyIncome || 0));
                setIncomeModalOpen(true);
              }}
            />
          )}
          {activeTab === 'liabilities' && (
            <LiabilitiesTab
              ledger={ledger}
              report={report}
              onAdd={handleAdd}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
            />
          )}
          {activeTab === 'investments' && (
            <InvestmentsTab
              ledger={ledger}
              report={report}
              onUpdateProfile={handleUpdateProfile}
              onAdd={handleAdd}
              onDelete={handleDelete}
            />
          )}
          {activeTab === 'quickcommerce' && (
            <QuickCommerceTab
              ledger={ledger}
              report={report}
              onAdd={handleAdd}
              onBulkAdd={handleBulkAddQc}
              onDelete={handleDelete}
            />
          )}
          {activeTab === 'advisor' && <AdvisorTab report={report} onNavigate={setActiveTab} />}
        </main>
      </div>

      {/* Quick Income Modal */}
      {incomeModalOpen && (
        <div className="modal-backdrop" onClick={() => setIncomeModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <form
              className="modal-form"
              onSubmit={async (e) => {
                e.preventDefault();
                await handleUpdateProfile({ monthlyIncome: Number(incomeInput) || 0 });
                setIncomeModalOpen(false);
              }}
            >
              <h3>Update Monthly Take-Home Income</h3>
              <label>
                Net Monthly Income (₹)
                <input
                  type="number"
                  min="0"
                  required
                  value={incomeInput}
                  onChange={(e) => setIncomeInput(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setIncomeModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Income
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GoogleDriveModal
        open={driveModalOpen}
        ledger={ledger}
        onClose={() => setDriveModalOpen(false)}
        onAuthChanged={() => setDriveConnected(Boolean(getDriveAuthState()))}
        onSyncComplete={async (nextLedger, message) => {
          const res = await api.replaceLedger(nextLedger, false);
          setLedger(res.ledger);
          setReport(res.report);
          setIncomeInput(String(res.ledger.profile.monthlyIncome || 0));
          setDriveConnected(Boolean(getDriveAuthState()));
          showToast(message);
        }}
      />

      {/* Mobile Bottom Navigation (APK & Small Screens) */}
      <nav className="mobile-bottom-nav no-print">
        {navItems.map((item) => (
          <button
            key={item.id}
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>
              {item.id === 'liabilities'
                ? 'Liabilities'
                : item.id === 'investments'
                ? 'Savings'
                : item.id === 'quickcommerce'
                ? 'Swiggy/Zepto'
                : item.id === 'advisor'
                ? 'Report'
                : 'Overview'}
            </span>
          </button>
        ))}
      </nav>

      {toast && <div className="toast no-print">{toast}</div>}
    </div>
  );
}

export default App;
