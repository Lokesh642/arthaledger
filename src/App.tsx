import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  BarChart3,
  Bell,
  Bike,
  Cloud,
  CreditCard,
  Download,
  LayoutDashboard,
  Lock,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Undo2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { api } from './api/client';
import { AdvisorTab } from './components/AdvisorTab';
import { ANIME_THEMES, AnimeAuraBackdrop, type AnimeThemeId } from './components/AnimeSystem';
import { ExpensesTab } from './components/ExpensesTab';
import { FriendsTab } from './components/FriendsTab';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { InvestmentsTab } from './components/InvestmentsTab';
import { LiabilitiesTab } from './components/LiabilitiesTab';
import { OverviewTab } from './components/OverviewTab';
import { hashPin, PinLockOverlay } from './components/PinLockOverlay';
import { QuickAddFab } from './components/QuickAddFab';
import {
  getDriveAuthState,
  getDriveConfig,
  isDriveSessionActive,
  isDriveSessionExpired,
  syncLedgerWithDrive,
  trySilentSync,
} from './services/googleDriveSync';
import { getUndoSnapshotInfo } from './services/localLedgerStore';
import { fetchLiveMetalRates } from './services/metalPriceSync';
import { restoreMobileKeyboard } from './services/smsReceiptSync';
import { syncDueDateNotifications } from './services/notifications';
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
  const [unlocked, setUnlocked] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>('');

  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [salaryInput, setSalaryInput] = useState('');
  const [otherIncomeInput, setOtherIncomeInput] = useState('0');
  const [nameInput, setNameInput] = useState('Loki');
  const [themeInput, setThemeInput] = useState<AnimeThemeId>('naruto');
  const [pinInput, setPinInput] = useState('');
  const [clearPin, setClearPin] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(true);

  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [driveConnected, setDriveConnected] = useState(() => isDriveSessionActive());
  const [driveExpired, setDriveExpired] = useState(() => isDriveSessionExpired());
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [pullDistance, setPullDistance] = useState(0);
  const [hasUndo, setHasUndo] = useState(() => Boolean(getUndoSnapshotInfo()));

  const refreshDriveFlags = useCallback(() => {
    setDriveConnected(isDriveSessionActive());
    setDriveExpired(isDriveSessionExpired());
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncTimerRef = useRef<number | null>(null);
  const ledgerRef = useRef<Ledger | null>(null);
  const selectedMonthRef = useRef<string>('');
  const syncInFlightRef = useRef(false);
  const pendingDriveLedgerRef = useRef<Ledger | null>(null);
  const pullStartYRef = useRef<number | null>(null);
  const pullStartXRef = useRef<number | null>(null);

  useEffect(() => {
    ledgerRef.current = ledger;
  }, [ledger]);

  useEffect(() => {
    selectedMonthRef.current = selectedMonth;
    api.setActiveReportMonth(selectedMonth || undefined);
  }, [selectedMonth]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3400);
  }, []);

  const refreshUndoFlag = () => setHasUndo(Boolean(getUndoSnapshotInfo()));

  const syncProfileDrafts = (l: Ledger) => {
    setSalaryInput(String(l.profile.monthlySalary ?? l.profile.monthlyIncome ?? 0));
    setOtherIncomeInput(String(l.profile.otherMonthlyIncome ?? 0));
    setNameInput(l.profile.userName || 'Loki');
    const theme = l.profile.animeTheme;
    const valid = ANIME_THEMES.some((t) => t.id === theme) ? (theme as AnimeThemeId) : 'naruto';
    setThemeInput(valid);
    setPinInput('');
    setClearPin(false);
    setNotifEnabled(l.profile.notificationsEnabled !== false);
  };

  const runSilentSync = useCallback(
    async (baseLedger: Ledger) => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      try {
        setSyncingDrive(true);
        const outcome = await trySilentSync(baseLedger);
        if (outcome && (outcome.action === 'pulled' || outcome.action === 'merged')) {
          const refreshed = await api.replaceLedger(
            outcome.ledger,
            false,
            'Before Drive Auto-Sync'
          );
          setLedger(refreshed.ledger);
          setReport(refreshed.report);
          syncProfileDrafts(refreshed.ledger);
          refreshUndoFlag();
          showToast(
            outcome.action === 'merged'
              ? 'Merged updates from Google Drive'
              : 'Synced latest data from Google Drive'
          );
        }
        setDriveConnected(isDriveSessionActive());
        setDriveExpired(isDriveSessionExpired());
      } finally {
        syncInFlightRef.current = false;
        setSyncingDrive(false);
      }
    },
    [showToast]
  );

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      api.setActiveReportMonth(selectedMonthRef.current || undefined);
      const data = await api.getLedger(selectedMonthRef.current || undefined);
      setLedger(data.ledger);
      setReport(data.report);
      syncProfileDrafts(data.ledger);
      refreshUndoFlag();
      refreshDriveFlags();
      setError(null);
      if (!data.ledger.profile.securityPinHash) {
        setUnlocked(true);
      }
      // Refresh live gold/silver prices on startup so Home Net Worth matches between APK & Web
      fetchLiveMetalRates(false)
        .then(async () => {
          const updated = await api.getLedger(selectedMonthRef.current || undefined);
          setLedger(updated.ledger);
          setReport(updated.report);
        })
        .catch(() => {
          // keep cached/stored rates silently offline
        });
      runSilentSync(data.ledger);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial data');
    } finally {
      setLoading(false);
    }
  }, [runSilentSync, refreshDriveFlags]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Restore focus & soft keyboard when returning from another app (Point 1)
  useEffect(() => {
    let lastFocused: HTMLElement | null = null;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        const inputType = (target as HTMLInputElement).type;
        if (inputType !== 'checkbox' && inputType !== 'radio' && inputType !== 'file') {
          lastFocused = target;
        }
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.tagName !== 'INPUT' &&
        target.tagName !== 'TEXTAREA' &&
        target.tagName !== 'SELECT'
      ) {
        lastFocused = null;
      }
    };
    const restoreInputFocus = () => {
      if (!lastFocused || !document.body.contains(lastFocused)) return;
      const el = lastFocused;
      window.setTimeout(() => {
        if (document.body.contains(el)) {
          el.focus({ preventScroll: true });
          restoreMobileKeyboard();
        }
      }, 90);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown);
    const onVis = () => {
      if (document.visibilityState === 'visible') restoreInputFocus();
    };
    document.addEventListener('visibilitychange', onVis);

    let capFocusHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) restoreInputFocus();
      }).then((h) => {
        capFocusHandle = h;
      });
    }

    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('visibilitychange', onVis);
      capFocusHandle?.remove();
    };
  }, []);

  // Auto-sync when returning to foreground on Android APK or switching back to browser tab (registered once)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && ledgerRef.current) {
        runSilentSync(ledgerRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    let capHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && ledgerRef.current) {
          runSilentSync(ledgerRef.current);
        }
      }).then((h) => {
        capHandle = h;
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      capHandle?.remove();
    };
  }, [runSilentSync]);

  // Keep Android local due-date notifications synced
  useEffect(() => {
    if (!report || !ledger) return;
    syncDueDateNotifications(report.upcomingDues, ledger.profile.notificationsEnabled !== false);
  }, [report, ledger]);

  const flushDriveQueue = useCallback(async (targetLedger: Ledger) => {
    if (syncInFlightRef.current) {
      pendingDriveLedgerRef.current = targetLedger;
      return;
    }
    syncInFlightRef.current = true;
    try {
      setSyncingDrive(true);
      const outcome = await syncLedgerWithDrive(targetLedger, 'auto');
      if (outcome.action === 'pulled' || outcome.action === 'merged') {
        const refreshed = await api.replaceLedger(outcome.ledger, false);
        setLedger(refreshed.ledger);
        setReport(refreshed.report);
      }
    } catch {
      // silent background retry on next sync
    } finally {
      syncInFlightRef.current = false;
      setSyncingDrive(false);
      const queued = pendingDriveLedgerRef.current;
      pendingDriveLedgerRef.current = null;
      if (queued) {
        flushDriveQueue(queued);
      }
    }
  }, []);

  const scheduleAutoSync = useCallback(
    (nextLedger: Ledger) => {
      const auth = getDriveAuthState();
      const cfg = getDriveConfig();
      if (!auth || !cfg.autoSync) return;
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        flushDriveQueue(nextLedger);
      }, 900);
    },
    [flushDriveQueue]
  );

  const handleRefreshReport = useCallback(async () => {
    const res = await api.getLedger(selectedMonthRef.current || undefined);
    setLedger(res.ledger);
    setReport(res.report);
  }, []);

  const handleGlobalRefresh = useCallback(async () => {
    if (refreshingAll) return;
    setRefreshingAll(true);
    try {
      await fetchLiveMetalRates(true).catch(() => null);
      if (getDriveAuthState() && ledgerRef.current) {
        await runSilentSync(ledgerRef.current).catch(() => null);
      }
      const res = await api.getLedger(selectedMonthRef.current || undefined);
      setLedger(res.ledger);
      setReport(res.report);
      setRefreshNonce((n) => n + 1);
      showToast('All metrics & rates refreshed');
    } catch {
      showToast('Refreshed local metrics');
    } finally {
      setRefreshingAll(false);
    }
  }, [refreshingAll, runSilentSync, showToast]);

  const handlePullTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (incomeModalOpen || driveModalOpen || refreshingAll) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('.modal-backdrop, input, select, textarea')) return;
    const scrollTop = Math.max(window.scrollY || 0, document.documentElement?.scrollTop || 0);
    if (scrollTop <= 2 && e.touches.length === 1) {
      pullStartYRef.current = e.touches[0].clientY;
      pullStartXRef.current = e.touches[0].clientX;
    } else {
      pullStartYRef.current = null;
      pullStartXRef.current = null;
    }
  };

  const handlePullTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pullStartYRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - pullStartYRef.current;
    const dx = Math.abs(e.touches[0].clientX - (pullStartXRef.current ?? e.touches[0].clientX));
    if (dy <= 0 || dx > dy) {
      if (dx > dy) pullStartYRef.current = null;
      setPullDistance(0);
      return;
    }
    setPullDistance(Math.min(80, Math.round(dy * 0.45)));
  };

  const handlePullTouchEnd = () => {
    if (pullStartYRef.current === null) return;
    pullStartYRef.current = null;
    pullStartXRef.current = null;
    if (pullDistance >= 50 && !refreshingAll) {
      setPullDistance(0);
      void handleGlobalRefresh();
      return;
    }
    setPullDistance(0);
  };

  const handleStampCcSync = async (syncedAt: string, scannedCount: number) => {
    const res = await api.stampCcGmailSync(syncedAt, scannedCount);
    applyResponse(res);
  };

  const applyResponse = (res: { ledger: Ledger; report: FinancialReport }, msg?: string) => {
    setLedger(res.ledger);
    setReport(res.report);
    refreshUndoFlag();
    scheduleAutoSync(res.ledger);
    if (msg) showToast(msg);
  };

  const handleUpdateProfile = async (patch: Partial<UserProfile>) => {
    const res = await api.updateProfile(patch);
    applyResponse(res, 'Profile updated');
  };

  const handleAdd = async <T extends object>(collection: CollectionName, item: T) => {
    const res = await api.addItem(collection, item);
    applyResponse(res, 'Saved entry');
  };

  const handleUpdate = async <T extends object>(
    collection: CollectionName,
    id: string,
    patch: Partial<T>
  ) => {
    const res = await api.updateItem(collection, id, patch);
    applyResponse(res, 'Updated entry');
  };

  const handleDelete = async (collection: CollectionName, id: string) => {
    const res = await api.deleteItem(collection, id);
    applyResponse(res, 'Removed entry');
  };

  const handleBulkAddQc = async (items: Array<Omit<QuickCommerceOrderItem, 'id'>>) => {
    const res = await api.bulkAddQuickCommerce(items);
    applyResponse(res, `Imported ${items.length} orders`);
  };

  const handleGmailImport = async (payload: {
    uniqueQuickCommerce: Array<Record<string, unknown>>;
    uniqueOtherExpenses: Array<Record<string, unknown>>;
    skippedDuplicates: number;
    scannedEmails: number;
    totalMatched: number;
    syncedAt: string;
    source?: 'gmail' | 'sms' | 'combined';
    smsTotalMatched?: number;
  }) => {
    const res = await api.bulkImportGmailResults(payload);
    const totalAdded = payload.uniqueQuickCommerce.length + payload.uniqueOtherExpenses.length;
    const label =
      payload.source === 'sms'
        ? 'Mobile SMS'
        : payload.source === 'combined'
        ? 'Gmail + Mobile SMS'
        : 'Gmail';
    applyResponse(
      res,
      `Imported ${totalAdded} ${label} receipts & updated your report (${payload.skippedDuplicates} duplicates skipped)`
    );
  };

  const handleChangeMonth = async (month: string) => {
    setSelectedMonth(month);
    const res = await api.getLedger(month || undefined);
    setLedger(res.ledger);
    setReport(res.report);
  };

  const handleReset = async (mode: 'sample' | 'empty') => {
    const msg =
      mode === 'empty'
        ? 'Clear all sample entries and start with an empty ledger? (Undo will be available)'
        : 'Load realistic sample data? (Undo will be available)';
    if (!window.confirm(msg)) return;
    const res = await api.resetLedger(mode);
    syncProfileDrafts(res.ledger);
    applyResponse(
      res,
      mode === 'empty' ? 'Cleared ledger — ready for your data' : 'Loaded sample data'
    );
  };

  const handleUndoSnapshot = async () => {
    try {
      const res = await api.undoLastSnapshot();
      syncProfileDrafts(res.ledger);
      applyResponse(res, 'Restored previous backup snapshot');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Nothing to undo');
    }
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
      syncProfileDrafts(res.ledger);
      applyResponse(res, 'Imported backup successfully');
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

  const rawTheme = ledger.profile.animeTheme;
  const activeTheme: AnimeThemeId = ANIME_THEMES.some((t) => t.id === rawTheme)
    ? (rawTheme as AnimeThemeId)
    : 'naruto';
  const userName = ledger.profile.userName || 'Loki';

  if (ledger.profile.securityPinHash && !unlocked) {
    return (
      <div className="app-shell" data-theme={activeTheme}>
        <AnimeAuraBackdrop theme={activeTheme} />
        <PinLockOverlay
          expectedHash={ledger.profile.securityPinHash}
          userName={userName}
          onUnlock={() => setUnlocked(true)}
        />
      </div>
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: <LayoutDashboard size={18} /> },
    {
      id: 'liabilities',
      label: 'Liabilities & EMIs',
      shortLabel: 'Debts',
      icon: <CreditCard size={18} />,
      badge:
        report.liabilities.deduplicatedOverlapTotal > 0
          ? `−₹${Math.round(report.liabilities.deduplicatedOverlapTotal / 1000)}k`
          : undefined,
    },
    { id: 'expenses', label: 'Expenses & Delivery', shortLabel: 'Spend', icon: <Bike size={18} /> },
    {
      id: 'friends',
      label: 'Friends (Give & Get)',
      shortLabel: 'Friends',
      icon: <Users size={18} />,
      badge: report.friends.pendingCount > 0 ? `${report.friends.pendingCount}` : undefined,
    },
    {
      id: 'investments',
      label: 'Salary & Wealth',
      shortLabel: 'Wealth',
      icon: <TrendingUp size={18} />,
    },
    {
      id: 'advisor',
      label: 'Stability Report',
      shortLabel: 'Report',
      icon: <Sparkles size={18} />,
      badge: `${report.stability.score}`,
    },
  ];

  return (
    <div className="app-shell" data-theme={activeTheme}>
      <AnimeAuraBackdrop theme={activeTheme} />
      {/* Sidebar */}
      <aside className="sidebar no-print">
        <div className="brand">
          <div className="brand-icon">
            <img src="./app-icon.png" alt="Semmai" className="brand-logo-img" />
          </div>
          <div>
            <div className="brand-name">Semmai</div>
            <div className="brand-sub">செம்மை · Personal Finance OS</div>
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
      <div
        className="main-area"
        onTouchStart={handlePullTouchStart}
        onTouchMove={handlePullTouchMove}
        onTouchEnd={handlePullTouchEnd}
        onTouchCancel={handlePullTouchEnd}
      >
        <header className="topbar no-print">
          <div className="topbar-title-group">
            <h1 className="page-title">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
            <span className="mobile-user-sub">{userName} · Semmai (செம்மை)</span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn-outline-sm"
              onClick={() => void handleGlobalRefresh()}
              disabled={refreshingAll}
              title="Refresh all metrics, live prices & Drive sync"
            >
              <RefreshCw size={14} className={refreshingAll ? 'spin' : ''} />
              {refreshingAll ? 'Refreshing...' : 'Refresh'}
            </button>
            {hasUndo && (
              <button className="btn-outline-sm" onClick={handleUndoSnapshot}>
                <Undo2 size={13} /> Undo
              </button>
            )}
            {ledger.meta?.isSampleData ? (
              <div className="sample-pill">
                <span>Sample data</span>
                <button className="btn-primary-xs" onClick={() => handleReset('empty')}>
                  Start Fresh
                </button>
              </div>
            ) : (
              <button className="btn-outline-sm" onClick={() => handleReset('sample')}>
                <RotateCcw size={13} /> Sample
              </button>
            )}
            <button
              className={`btn-outline-sm ${
                driveConnected ? 'drive-connected-btn' : driveExpired ? 'pill-warn' : ''
              }`}
              onClick={() => setDriveModalOpen(true)}
            >
              <Cloud size={14} className={syncingDrive ? 'spin' : ''} />
              {syncingDrive
                ? 'Syncing...'
                : driveConnected
                ? 'Drive Synced'
                : driveExpired
                ? 'Drive Reconnect'
                : 'Drive Sync'}
            </button>
            <button
              className="btn-outline-sm"
              onClick={() => {
                syncProfileDrafts(ledger);
                setIncomeModalOpen(true);
              }}
            >
              <User size={14} /> {userName} · ₹{report.cashflow.monthlyIncome.toLocaleString('en-IN')}
            </button>
          </div>
        </header>

        {(pullDistance > 6 || refreshingAll) && (
          <div
            className="pull-refresh-banner no-print"
            style={{
              height: refreshingAll ? 36 : Math.max(24, pullDistance * 0.6),
              opacity: 1,
            }}
          >
            <RefreshCw size={14} className={refreshingAll || pullDistance >= 50 ? 'spin' : ''} />
            <span>
              {refreshingAll
                ? 'Refreshing all metrics & live rates...'
                : pullDistance >= 50
                ? 'Release to refresh page'
                : 'Pull down to refresh'}
            </span>
          </div>
        )}

        <main className="content-wrap" key={refreshNonce}>
          {activeTab === 'overview' && (
            <OverviewTab
              ledger={ledger}
              report={report}
              selectedMonth={selectedMonth}
              driveExpired={driveExpired}
              onChangeMonth={handleChangeMonth}
              onNavigate={setActiveTab}
              onQuickEditIncome={() => {
                syncProfileDrafts(ledger);
                setIncomeModalOpen(true);
              }}
              onOpenDriveSync={() => setDriveModalOpen(true)}
            />
          )}
          {activeTab === 'liabilities' && (
            <LiabilitiesTab
              ledger={ledger}
              report={report}
              onAdd={handleAdd}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
              onStampCcSync={handleStampCcSync}
              onDriveAuthChanged={refreshDriveFlags}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'expenses' && (
            <ExpensesTab
              ledger={ledger}
              report={report}
              onUpdateProfile={handleUpdateProfile}
              onAdd={handleAdd}
              onUpdate={handleUpdate}
              onBulkAddQc={handleBulkAddQc}
              onGmailImport={handleGmailImport}
              onDelete={handleDelete}
            />
          )}
          {activeTab === 'friends' && (
            <FriendsTab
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
              onUpdate={handleUpdate}
              onDelete={handleDelete}
              onRefreshReport={handleRefreshReport}
            />
          )}
          {activeTab === 'advisor' && <AdvisorTab report={report} onNavigate={setActiveTab} />}
        </main>
      </div>

      {/* Quick Profile, Salary, Security PIN & Anime Theme Modal */}
      {incomeModalOpen && (
        <div className="modal-backdrop" onClick={() => setIncomeModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <form
              className="modal-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const sal = Number(salaryInput) || 0;
                const oth = Number(otherIncomeInput) || 0;
                const patch: Partial<UserProfile> = {
                  userName: nameInput.trim() || 'Loki',
                  animeTheme: themeInput,
                  monthlySalary: sal,
                  otherMonthlyIncome: oth,
                  monthlyIncome: sal + oth,
                  notificationsEnabled: notifEnabled,
                };
                if (clearPin) {
                  patch.securityPinHash = '';
                } else if (/^\d{4}$/.test(pinInput)) {
                  patch.securityPinHash = await hashPin(pinInput);
                  setUnlocked(true);
                }
                await handleUpdateProfile(patch);
                setIncomeModalOpen(false);
              }}
            >
              <h3>Profile, Salary, Security &amp; Anime Aura</h3>
              <label>
                Your Name
                <input
                  required
                  placeholder="Loki"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                />
              </label>
              <div className="form-row-2">
                <label>
                  Monthly Take-Home Salary (₹)
                  <input
                    type="number"
                    min="0"
                    required
                    value={salaryInput}
                    onChange={(e) => setSalaryInput(e.target.value)}
                  />
                </label>
                <label>
                  Other Income (₹)
                  <input
                    type="number"
                    min="0"
                    value={otherIncomeInput}
                    onChange={(e) => setOtherIncomeInput(e.target.value)}
                  />
                </label>
              </div>

              <div className="form-row-2">
                <label>
                  <span>
                    <Lock size={12} style={{ verticalAlign: 'middle' }} /> 4-Digit App PIN (
                    {ledger.profile.securityPinHash ? 'Set' : 'Off'})
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder={ledger.profile.securityPinHash ? '•••• (leave blank)' : 'e.g. 1234'}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  />
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 6 }}>
                  {ledger.profile.securityPinHash && (
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={clearPin}
                        onChange={(e) => setClearPin(e.target.checked)}
                      />
                      <span>Remove PIN lock</span>
                    </label>
                  )}
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={notifEnabled}
                      onChange={(e) => setNotifEnabled(e.target.checked)}
                    />
                    <span>
                      <Bell size={12} style={{ verticalAlign: 'middle' }} /> Bill reminders
                    </span>
                  </label>
                </div>
              </div>

              <div className="theme-picker-block">
                <span className="theme-picker-label">
                  <Palette size={14} /> Anime Visual Aura
                </span>
                <div className="theme-grid">
                  {ANIME_THEMES.map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      className={`theme-chip ${themeInput === t.id ? 'active' : ''}`}
                      onClick={() => setThemeInput(t.id)}
                    >
                      <span
                        className="theme-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${t.particleColor}, ${t.secondaryParticle})`,
                        }}
                      />
                      <div>
                        <div className="theme-chip-title">{t.label}</div>
                        <div className="theme-chip-sub">{t.animeRef}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setIncomeModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Profile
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
        onAuthChanged={refreshDriveFlags}
        onSyncComplete={async (nextLedger, message) => {
          const res = await api.replaceLedger(nextLedger, false, 'Before Manual Drive Sync');
          setLedger(res.ledger);
          setReport(res.report);
          syncProfileDrafts(res.ledger);
          refreshUndoFlag();
          refreshDriveFlags();
          showToast(message);
        }}
      />

      <QuickAddFab onAdd={handleAdd} onAfterBulk={(msg) => showToast(msg)} />

      {/* Mobile Bottom Navigation (APK & Small Screens) */}
      <nav className="mobile-bottom-nav no-print">
        {navItems.map((item) => (
          <button
            key={item.id}
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>{item.shortLabel}</span>
          </button>
        ))}
      </nav>

      {toast && <div className="toast no-print">{toast}</div>}
    </div>
  );
}

export default App;
