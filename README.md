# ArthaLedger — PC Web + Android APK with Google Drive Sync

A **100% client-side, zero-server-cost** personal finance app that runs as:
- **PC Webpage** (hosted free on GitHub Pages / Cloudflare Pages / Netlify / Vercel)
- **Android Mobile App (APK)** built with Capacitor (`com.arthaledger.app`)
- **Shared Google Drive Storage** (`ArthaLedger/arthaledger-ledger.json` in your own Google Drive)

## Core Features
- **Liabilities with Smart CC/EMI Deduplication**: Loans, Product EMIs, Credit Card Bills (automatically subtracts linked Product EMIs included inside card statements so nothing is double-counted), Rent, and Insurance Premiums (normalized to monthly equivalents).
- **Savings & Investments**: Liquid savings/emergency runway accounts, Mutual Funds/SIP, Stocks, FD/RD, PPF/EPF/NPS, Gold/SGB, and Asset Allocation charts.
- **Swiggy & Zepto Expense Tracker**: Log Swiggy Food, Swiggy Instamart, and Zepto orders, delivery fees, and late-night impulse orders + Smart Paste / CSV Importer.
- **Financial Stability Score, Suggestions & Simulator**: 0–100 score, personalized tips citing your actual figures, and an interactive "What-If" stability simulator.

---

## Free Setup: PC Webpage + Android APK + Google Drive Sync

### 1. Free PC Webpage Hosting + Free Cloud APK Build (GitHub)
1. Push this folder to a **GitHub repository** (private or public).
2. In your GitHub repo:
   - Go to **Settings → Pages → Source** and choose **GitHub Actions**.
   - On every push, `.github/workflows/deploy-web-pages.yml` builds and publishes your free webpage at `https://<your-username>.github.io/<repo-name>/`.
   - At the same time, `.github/workflows/build-android-apk.yml` compiles the Android `.apk` on GitHub's free Linux runner. Download **ArthaLedger-Android-APK** (`app-debug.apk`) from the **Actions** tab and install it on your Android phone!
   - *(The APK workflow summary also prints the APK's **SHA-1** fingerprint for step 2 below.)*

*(Alternative free web hosts: drag-and-drop `dist/` to Netlify Drop or connect the repo to Cloudflare Pages / Vercel Hobby — all ₹0/month because there is no backend server.)*

### 2. Google Drive Sync (One-Time Free Google Cloud Setup)
1. Open [Google Cloud Console](https://console.cloud.google.com/) → Create a free project → **APIs & Services → Enable APIs** → Enable **Google Drive API**.
2. Go to **OAuth consent screen** → External → Testing → Add your Gmail address under **Test users**, and add scope `https://www.googleapis.com/auth/drive.file`.
3. Create **two OAuth 2.0 Client IDs** under **Credentials**:
   - **Web application** (for PC Webpage):
     - Add your webpage URL (e.g. `https://<your-username>.github.io` and `http://localhost:5173`) to **Authorized JavaScript origins**.
   - **Android** (for Mobile APK):
     - Package name: `com.arthaledger.app`
     - SHA-1 certificate fingerprint: paste the SHA-1 printed by the APK build workflow (or your keystore SHA-1).
     - Under Advanced settings, enable **Custom URI scheme** (`com.arthaledger.app:/oauth2redirect`).
4. Open ArthaLedger on PC or Mobile → click **Connect Google Drive** → paste your Web Client ID and Android Client ID (or set `VITE_GOOGLE_WEB_CLIENT_ID` / `VITE_GOOGLE_ANDROID_CLIENT_ID` in GitHub Repo Settings → Variables so they're baked into builds automatically).

---

## Local Development

```bash
npm install
npm run dev       # Starts Vite on http://localhost:5173
npm run build     # Builds static dist/
npx cap sync android
npm test          # Runs finance engine & API tests
```
