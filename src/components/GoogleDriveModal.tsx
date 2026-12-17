import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  DownloadCloud,
  HelpCircle,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import {
  connectGoogleDrive,
  disconnectDrive,
  getDriveAuthState,
  getDriveConfig,
  isDriveSessionActive,
  isDriveSessionExpired,
  isNativeAndroid,
  saveDriveConfig,
  syncLedgerWithDrive,
} from '../services/googleDriveSync';
import type { Ledger } from '../types/finance';

interface Props {
  open: boolean;
  ledger: Ledger;
  onClose: () => void;
  onSyncComplete: (nextLedger: Ledger, message: string) => Promise<void>;
  onAuthChanged: () => void;
}

export const GoogleDriveModal: React.FC<Props> = ({
  open,
  ledger,
  onClose,
  onSyncComplete,
  onAuthChanged,
}) => {
  const [config, setConfig] = useState(() => getDriveConfig());
  const [auth, setAuth] = useState(() => getDriveAuthState());
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(!config.webClientId && !config.androidClientId);

  useEffect(() => {
    if (!open) return;
    setAuth(getDriveAuthState());
    setConfig(getDriveConfig());
    setErrorMsg(null);
    setStatusMsg(null);
  }, [open]);

  if (!open) return null;

  const native = isNativeAndroid();
  const sessionActive = isDriveSessionActive();
  const sessionExpired = isDriveSessionExpired();

  const handleSaveConfig = () => {
    saveDriveConfig(config);
    setStatusMsg('Saved Google OAuth settings locally.');
    setErrorMsg(null);
  };

  const handleConnect = async () => {
    try {
      setBusy(true);
      setErrorMsg(null);
      saveDriveConfig(config);
      const nextAuth = await connectGoogleDrive(true);
      setAuth(nextAuth);
      onAuthChanged();
      const outcome = await syncLedgerWithDrive(ledger, 'auto');
      setAuth(getDriveAuthState());
      await onSyncComplete(
        outcome.ledger,
        outcome.action === 'pulled'
          ? 'Connected & pulled latest ledger from Google Drive'
          : outcome.action === 'pushed'
          ? 'Connected & backed up ledger to Google Drive'
          : 'Connected — Google Drive is up to date'
      );
      setStatusMsg('Connected and synced!');
    } catch (err) {
      setAuth(getDriveAuthState());
      onAuthChanged();
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect Google Drive');
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async (direction: 'auto' | 'push' | 'pull') => {
    try {
      setBusy(true);
      setErrorMsg(null);
      const outcome = await syncLedgerWithDrive(ledger, direction);
      setAuth(getDriveAuthState());
      onAuthChanged();
      const msg =
        outcome.action === 'pulled'
          ? 'Pulled latest ledger from Google Drive'
          : outcome.action === 'pushed'
          ? 'Uploaded local ledger to Google Drive'
          : 'Already up to date with Google Drive';
      await onSyncComplete(outcome.ledger, msg);
      setStatusMsg(msg);
    } catch (err) {
      setAuth(getDriveAuthState());
      onAuthChanged();
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive sync failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = () => {
    disconnectDrive();
    setAuth(null);
    onAuthChanged();
    setStatusMsg('Disconnected Google Drive. Local data remains saved on this device.');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 580 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-form">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div className="title-with-icon">
              <Cloud size={20} className="icon-emerald" />
              <div>
                <h3>Google Drive Sync (PC ↔ Mobile APK)</h3>
                <p className="muted-sm">
                  Stores <code>ArthaLedger/arthaledger-ledger.json</code> directly in your own
                  Google Drive — zero server cost.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn-outline-sm"
              onClick={() => setShowSetupGuide(!showSetupGuide)}
            >
              <HelpCircle size={14} /> {showSetupGuide ? 'Hide Guide' : 'Setup Guide'}
            </button>
          </div>

          {/* Connection Status Box */}
          <div className="drive-status-box">
            {auth ? (
              <div className="drive-connected-row">
                <div>
                  {sessionActive ? (
                    <div className="pill-good">
                      <CheckCircle2 size={13} /> Connected {auth.userEmail ? `(${auth.userEmail})` : ''}
                    </div>
                  ) : (
                    <div className="pill-warn">
                      <AlertTriangle size={13} /> Session Expired {auth.userEmail ? `(${auth.userEmail})` : ''}
                    </div>
                  )}
                  <div className="muted-xs" style={{ marginTop: 6 }}>
                    Last synced:{' '}
                    {auth.lastSyncedAt
                      ? new Date(auth.lastSyncedAt).toLocaleString()
                      : 'Not synced yet'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {!sessionActive && (
                    <button
                      type="button"
                      className="btn-primary-sm"
                      disabled={busy}
                      onClick={handleConnect}
                    >
                      <Cloud size={13} /> Reconnect Google
                    </button>
                  )}
                  <button type="button" className="btn-outline-sm" onClick={handleDisconnect}>
                    <CloudOff size={13} /> Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <div className="drive-connected-row">
                <span className="muted-sm">
                  Not connected yet. Data is currently stored offline on this device.
                </span>
              </div>
            )}
          </div>

          {auth && sessionActive && (
            <div className="drive-sync-actions">
              <button
                type="button"
                className="btn-primary-sm"
                disabled={busy}
                onClick={() => handleSync('auto')}
              >
                <RefreshCw size={14} className={busy ? 'spin' : ''} /> Smart Two-Way Sync
              </button>
              <button
                type="button"
                className="btn-outline-sm"
                disabled={busy}
                onClick={() => handleSync('push')}
              >
                <UploadCloud size={14} /> Push Local → Drive
              </button>
              <button
                type="button"
                className="btn-outline-sm"
                disabled={busy}
                onClick={() => handleSync('pull')}
              >
                <DownloadCloud size={14} /> Pull Drive → Local
              </button>
            </div>
          )}

          {/* Client ID Configuration */}
          <div className="drive-config-box">
            <label>
              Google Web OAuth Client ID (for PC Webpage)
              <input
                placeholder="123456789-xxxx.apps.googleusercontent.com"
                value={config.webClientId}
                onChange={(e) => setConfig({ ...config, webClientId: e.target.value })}
              />
            </label>
            <label>
              Google Android OAuth Client ID (for Mobile APK)
              <input
                placeholder="123456789-yyyy.apps.googleusercontent.com"
                value={config.androidClientId}
                onChange={(e) => setConfig({ ...config, androidClientId: e.target.value })}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={config.autoSync}
                onChange={(e) => setConfig({ ...config, autoSync: e.target.checked })}
              />
              <span>Auto-sync changes to Google Drive when connected</span>
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-outline-sm" onClick={handleSaveConfig}>
                Save IDs
              </button>
              {(!auth || sessionExpired) && (
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={busy}
                  onClick={handleConnect}
                >
                  <Cloud size={14} />{' '}
                  {sessionExpired
                    ? native
                      ? 'Reconnect Google Drive (APK)'
                      : 'Reconnect Google Drive (Web)'
                    : native
                    ? 'Connect Google Drive (APK)'
                    : 'Connect Google Drive (Web)'}
                </button>
              )}
            </div>
          </div>

          {showSetupGuide && (
            <div className="setup-guide-box">
              <strong>One-Time Free Google Cloud OAuth Setup (3 minutes):</strong>
              <ol>
                <li>
                  Open Google Cloud Console → Create a free project → Enable{' '}
                  <strong>Google Drive API</strong> and <strong>Gmail API</strong>.
                </li>
                <li>
                  Configure <strong>OAuth consent screen</strong> (External → Testing → add your
                  Gmail as a Test User, scopes <code>.../auth/drive.file</code> and{' '}
                  <code>.../auth/gmail.readonly</code>).
                </li>
                <li>
                  For <strong>PC Webpage</strong>: Create <em>OAuth client ID → Web application</em>{' '}
                  and add your free hosting URL (e.g. <code>https://&lt;user&gt;.github.io</code>{' '}
                  or <code>http://localhost:5173</code>) under <em>Authorized JavaScript origins</em>.
                </li>
                <li>
                  For <strong>Mobile APK</strong>: Create <em>OAuth client ID → Android</em> with
                  package name <code>com.arthaledger.app</code>, your APK SHA-1, and enable{' '}
                  <strong>Custom URI scheme</strong> (<code>com.arthaledger.app:/oauth2redirect</code>).
                </li>
              </ol>
            </div>
          )}

          {errorMsg && (
            <div className="inline-alert warning">
              <span style={{ flex: 1 }}>{errorMsg}</span>
              {/expired|reconnect|401|token/i.test(errorMsg) && (
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={busy}
                  onClick={handleConnect}
                >
                  Reconnect Now
                </button>
              )}
            </div>
          )}
          {statusMsg && !errorMsg && (
            <div className="pill-good" style={{ alignSelf: 'flex-start' }}>
              {statusMsg}
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
