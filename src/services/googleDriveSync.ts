import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { mergeLedgers } from '../../shared/financeEngine';
import type { Ledger } from '../types/finance';

const DRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.readonly';
const DRIVE_FOLDER_NAME = 'ArthaLedger';
const DRIVE_FILE_NAME = 'arthaledger-ledger.json';
const ANDROID_REDIRECT_URI = 'com.arthaledger.app:/oauth2redirect';

const CONFIG_KEY = 'arthaledger_gdrive_config_v1';
const TOKEN_KEY = 'arthaledger_gdrive_token_v1';

export interface DriveConfig {
  webClientId: string;
  androidClientId: string;
  autoSync: boolean;
}

export interface DriveAuthState {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  userEmail?: string;
  lastSyncedAt?: string;
  driveFileId?: string;
}

export interface SyncOutcome {
  action: 'pulled' | 'pushed' | 'merged' | 'up-to-date';
  ledger: Ledger;
  fileId: string;
  syncedAt: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; expires_in?: number; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

const DELETED_WEB_CLIENT_ID = '36445642679-98n2jocql8d63upk7g22n36risqhha4s.apps.googleusercontent.com';
const DEFAULT_WEB_CLIENT_ID = '36445642679-h54lprtnlnui4mhaub8l237gofn2ovhi.apps.googleusercontent.com';
const DEFAULT_ANDROID_CLIENT_ID = '36445642679-hvsjulu5laf12l7u4jmgill2gqb2epdf.apps.googleusercontent.com';

export function getDriveConfig(): DriveConfig {
  const rawEnvWeb =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GOOGLE_WEB_CLIENT_ID;
  const envWeb =
    rawEnvWeb && rawEnvWeb !== DELETED_WEB_CLIENT_ID ? rawEnvWeb : DEFAULT_WEB_CLIENT_ID;
  const envAndroid =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GOOGLE_ANDROID_CLIENT_ID ||
    DEFAULT_ANDROID_CLIENT_ID;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DriveConfig>;
      const cachedWeb =
        parsed.webClientId && parsed.webClientId !== DELETED_WEB_CLIENT_ID
          ? parsed.webClientId
          : envWeb;
      return {
        webClientId: cachedWeb,
        androidClientId: parsed.androidClientId || envAndroid,
        autoSync: parsed.autoSync !== false,
      };
    }
  } catch {
    // ignore
  }
  return {
    webClientId: envWeb,
    androidClientId: envAndroid,
    autoSync: true,
  };
}

export function saveDriveConfig(config: DriveConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

export function getDriveAuthState(): DriveAuthState | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DriveAuthState;
  } catch {
    return null;
  }
}

export function isDriveSessionActive(): boolean {
  const auth = getDriveAuthState();
  if (!auth) return false;
  if (isNativeAndroid() && auth.refreshToken) return true;
  return Boolean(auth.accessToken) && Date.now() < (Number(auth.expiresAt) || 0);
}

export function isDriveSessionExpired(): boolean {
  const auth = getDriveAuthState();
  if (!auth) return false;
  return !isDriveSessionActive();
}

function saveDriveAuthState(state: DriveAuthState | null): void {
  if (!state) {
    localStorage.removeItem(TOKEN_KEY);
  } else {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(state));
  }
}

export function disconnectDrive(): void {
  saveDriveAuthState(null);
}

// --- Web Google Identity Services ---
let gsiLoadPromise: Promise<void> | null = null;
function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;
  gsiLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Sign-In script'));
    document.head.appendChild(script);
  });
  return gsiLoadPromise;
}

async function signInWeb(webClientId: string, forceConsent = false): Promise<DriveAuthState> {
  if (!webClientId.trim()) {
    throw new Error('Please enter your Google Web OAuth Client ID first.');
  }
  await loadGsiScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client unavailable.');
  }

  const tokenResp = await new Promise<{ access_token: string; expires_in: number }>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: webClientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google sign-in was cancelled'));
          return;
        }
        resolve({
          access_token: resp.access_token,
          expires_in: Number(resp.expires_in) || 3600,
        });
      },
    });
    client.requestAccessToken({ prompt: forceConsent ? 'consent' : '' });
  });

  const email = await fetchUserEmail(tokenResp.access_token);
  const prev = getDriveAuthState();
  const state: DriveAuthState = {
    accessToken: tokenResp.access_token,
    expiresAt: Date.now() + tokenResp.expires_in * 1000 - 30_000,
    userEmail: email,
    driveFileId: prev?.driveFileId,
    lastSyncedAt: prev?.lastSyncedAt,
  };
  saveDriveAuthState(state);
  return state;
}

// --- Android Capacitor Chrome Custom Tabs + PKCE ---
function base64UrlEncode(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateCodeVerifier(): string {
  const bytes = new Uint8Array(48);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

async function signInAndroidPkce(androidClientId: string): Promise<DriveAuthState> {
  if (!androidClientId.trim()) {
    throw new Error('Please enter your Google Android OAuth Client ID first.');
  }

  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const stateToken = base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)));

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', androidClientId.trim());
  authUrl.searchParams.set('redirect_uri', ANDROID_REDIRECT_URI);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', DRIVE_SCOPE);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', stateToken);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');

  const code = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        handlePromise.then((h) => h.remove());
        reject(new Error('Google Sign-In timed out waiting for browser redirect.'));
      }
    }, 180_000);

    const handlePromise = CapApp.addListener('appUrlOpen', async ({ url }) => {
      if (!url.startsWith(ANDROID_REDIRECT_URI)) return;
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      (await handlePromise).remove();
      try {
        await Browser.close();
      } catch {
        // ignore if already closed
      }
      const parsed = new URL(url);
      const err = parsed.searchParams.get('error');
      const returnedState = parsed.searchParams.get('state');
      const authCode = parsed.searchParams.get('code');
      if (err) {
        reject(new Error(`Google OAuth error: ${err}`));
        return;
      }
      if (returnedState !== stateToken || !authCode) {
        reject(new Error('Invalid OAuth callback state or missing authorization code.'));
        return;
      }
      resolve(authCode);
    });

    Browser.open({ url: authUrl.toString() }).catch(async (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        (await handlePromise).remove();
        reject(err);
      }
    });
  });

  const body = new URLSearchParams({
    client_id: androidClientId.trim(),
    code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: ANDROID_REDIRECT_URI,
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error_description || tokenJson.error || 'Token exchange failed');
  }

  const email = await fetchUserEmail(tokenJson.access_token);
  const prev = getDriveAuthState();
  const nextState: DriveAuthState = {
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token || prev?.refreshToken,
    expiresAt: Date.now() + (Number(tokenJson.expires_in) || 3600) * 1000 - 30_000,
    userEmail: email,
    driveFileId: prev?.driveFileId,
    lastSyncedAt: prev?.lastSyncedAt,
  };
  saveDriveAuthState(nextState);
  return nextState;
}

async function refreshAndroidToken(auth: DriveAuthState, androidClientId: string): Promise<DriveAuthState | null> {
  if (!auth.refreshToken || !androidClientId) return null;
  try {
    const body = new URLSearchParams({
      client_id: androidClientId.trim(),
      grant_type: 'refresh_token',
      refresh_token: auth.refreshToken,
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      if (res.status === 400 || res.status === 401) {
        // Refresh token revoked/expired (e.g., 7-day Testing cap) -> mark session expired cleanly
        saveDriveAuthState({
          ...auth,
          accessToken: '',
          refreshToken: undefined,
          expiresAt: 0,
        });
      }
      return null;
    }
    const updated: DriveAuthState = {
      ...auth,
      accessToken: json.access_token,
      refreshToken: json.refresh_token || auth.refreshToken,
      expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000 - 30_000,
    };
    saveDriveAuthState(updated);
    return updated;
  } catch {
    return null;
  }
}

export async function connectGoogleDrive(forceConsent = false): Promise<DriveAuthState> {
  const cfg = getDriveConfig();
  if (isNativeAndroid()) {
    return signInAndroidPkce(cfg.androidClientId);
  }
  return signInWeb(cfg.webClientId, forceConsent);
}

export async function ensureValidAccessToken(): Promise<DriveAuthState> {
  const auth = getDriveAuthState();
  if (!auth) {
    throw new Error('Not connected to Google');
  }
  if (auth.accessToken && Date.now() < auth.expiresAt) {
    return auth;
  }
  const cfg = getDriveConfig();
  if (isNativeAndroid() && auth.refreshToken) {
    const refreshed = await refreshAndroidToken(auth, cfg.androidClientId);
    if (refreshed) return refreshed;
  }
  if (!isNativeAndroid() && cfg.webClientId) {
    try {
      return await signInWeb(cfg.webClientId, false);
    } catch {
      saveDriveAuthState({ ...auth, accessToken: '', expiresAt: 0 });
      throw new Error('Google session expired. Please reconnect.');
    }
  }
  saveDriveAuthState({ ...auth, accessToken: '', refreshToken: undefined, expiresAt: 0 });
  throw new Error('Google session expired. Please reconnect.');
}

async function fetchUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const data = await res.json();
    return data.email;
  } catch {
    return undefined;
  }
}

// --- Google Drive File REST Helpers ---
async function findOrCreateFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!searchRes.ok) {
    throw new Error('Failed to query Google Drive folder');
  }
  const searchJson = await searchRes.json();
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error('Failed to create ArthaLedger folder in Google Drive');
  }
  const created = await createRes.json();
  return created.id;
}

async function findLedgerFile(
  accessToken: string,
  cachedFileId?: string
): Promise<{ id: string; modifiedTime: string } | null> {
  if (cachedFileId) {
    try {
      const fastRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          cachedFileId
        )}?fields=id,name,modifiedTime,trashed`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (fastRes.ok) {
        const meta = await fastRes.json();
        if (meta?.id && !meta.trashed) {
          return { id: meta.id, modifiedTime: meta.modifiedTime };
        }
      }
    } catch {
      // fall through to folder search
    }
  }
  const q = encodeURIComponent(`name = '${DRIVE_FILE_NAME}' and trashed = false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error('Failed to search Google Drive for ledger file');
  }
  const json = await res.json();
  return json.files && json.files.length > 0 ? json.files[0] : null;
}

async function downloadFileJson(accessToken: string, fileId: string): Promise<Ledger> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Failed to download ledger from Google Drive');
  }
  return (await res.json()) as Ledger;
}

async function uploadFileJson(
  accessToken: string,
  ledger: Ledger,
  existingFileId?: string
): Promise<{ id: string; modifiedTime: string }> {
  const metadata: Record<string, unknown> = {
    name: DRIVE_FILE_NAME,
    mimeType: 'application/json',
  };
  if (!existingFileId) {
    const folderId = await findOrCreateFolder(accessToken);
    metadata.parents = [folderId];
  }

  const boundary = '-------arthaledger314159265';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(ledger, null, 2)}\r\n` +
    `--${boundary}--`;

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,modifiedTime`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime`;

  const res = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary="${boundary}"`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive upload failed: ${errText}`);
  }
  return await res.json();
}

export async function syncLedgerWithDrive(
  localLedger: Ledger,
  direction: 'auto' | 'push' | 'pull' = 'auto'
): Promise<SyncOutcome> {
  const auth = await ensureValidAccessToken();
  const remoteFile = await findLedgerFile(auth.accessToken, auth.driveFileId);
  const nowIso = new Date().toISOString();

  if (!remoteFile) {
    if (direction === 'pull') {
      throw new Error('No ArthaLedger file found in Google Drive yet.');
    }
    const uploaded = await uploadFileJson(auth.accessToken, localLedger);
    saveDriveAuthState({ ...auth, driveFileId: uploaded.id, lastSyncedAt: nowIso });
    return { action: 'pushed', ledger: localLedger, fileId: uploaded.id, syncedAt: nowIso };
  }

  const remoteLedger = await downloadFileJson(auth.accessToken, remoteFile.id);
  const localTs = Date.parse(localLedger.meta?.updatedAt || '') || 0;
  const remoteTs = Date.parse(remoteLedger.meta?.updatedAt || remoteFile.modifiedTime || '') || 0;

  const localIsUntouchedSample = Boolean(localLedger.meta?.isSampleData);
  const remoteHasRealData = !remoteLedger.meta?.isSampleData;

  if (direction === 'pull' || (direction === 'auto' && localIsUntouchedSample && remoteHasRealData)) {
    saveDriveAuthState({ ...auth, driveFileId: remoteFile.id, lastSyncedAt: nowIso });
    return { action: 'pulled', ledger: remoteLedger, fileId: remoteFile.id, syncedAt: nowIso };
  }

  if (direction === 'push') {
    const uploaded = await uploadFileJson(auth.accessToken, localLedger, remoteFile.id);
    saveDriveAuthState({ ...auth, driveFileId: uploaded.id, lastSyncedAt: nowIso });
    return { action: 'pushed', ledger: localLedger, fileId: uploaded.id, syncedAt: nowIso };
  }

  // Smart item-level two-way merge for 'auto'
  const merged = mergeLedgers(localLedger, remoteLedger) as Ledger;
  const localStr = JSON.stringify(localLedger);
  const remoteStr = JSON.stringify(remoteLedger);
  const mergedStr = JSON.stringify(merged);

  if (mergedStr !== remoteStr) {
    const uploaded = await uploadFileJson(auth.accessToken, merged, remoteFile.id);
    saveDriveAuthState({ ...auth, driveFileId: uploaded.id, lastSyncedAt: nowIso });
    return {
      action: mergedStr !== localStr ? 'merged' : 'pushed',
      ledger: merged,
      fileId: uploaded.id,
      syncedAt: nowIso,
    };
  }

  if (mergedStr !== localStr || remoteTs > localTs + 1000) {
    saveDriveAuthState({ ...auth, driveFileId: remoteFile.id, lastSyncedAt: nowIso });
    return { action: 'pulled', ledger: merged, fileId: remoteFile.id, syncedAt: nowIso };
  }

  saveDriveAuthState({ ...auth, driveFileId: remoteFile.id, lastSyncedAt: nowIso });
  return { action: 'up-to-date', ledger: localLedger, fileId: remoteFile.id, syncedAt: nowIso };
}

/**
 * Silent background sync on app startup or foreground resume without prompting login popups.
 */
export async function trySilentSync(localLedger: Ledger): Promise<SyncOutcome | null> {
  const auth = getDriveAuthState();
  const cfg = getDriveConfig();
  if (!auth || !cfg.autoSync) return null;
  if (Date.now() >= auth.expiresAt && !(isNativeAndroid() && auth.refreshToken)) {
    return null;
  }
  try {
    return await syncLedgerWithDrive(localLedger, 'auto');
  } catch {
    return null;
  }
}
