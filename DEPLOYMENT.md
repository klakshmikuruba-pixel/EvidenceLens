# EvidenceLens — Deployment & Operations Guide

This guide documents everything required to build, configure, deploy, and verify **EvidenceLens** in a production environment while preserving Firebase Authentication, Cloud Firestore security rules, and server-side API protections.

---

## 1. Environment Variables

Configure environment variables through your hosting platform's Secrets / Environment Variables manager. **Never commit real API keys or credentials to Git.** See `.env.example` for the clean template.

### Required for Core App Functionality

| Variable / File | Scope | Purpose |
| :--- | :--- | :--- |
| `firebase-applet-config.json` | Client & Server | Public Firebase Web SDK configuration (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`). Contains public client identifiers only—never service-account private keys. |
| `NODE_ENV` | Server | Set to `production` so Express serves the built `dist/` bundle instead of mounting Vite dev middleware. |
| `PORT` | Server | HTTP listening port (defaults to `3000`; Cloud Run and PaaS hosts inject `PORT` automatically). |

### Optional Enhancements (Graceful Fallback When Unset)

| Variable | Scope | Purpose | Behavior When Unset |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server only | Enables optional AI-assisted resume parsing refinement, skill gap coaching, and roadmap task tailoring on PII-redacted / non-PII data. | Deterministic resume parser, deterministic skill-gap matcher, and job-grounded roadmap generation work fully; UI honestly reports AI as unconfigured. |
| `ADZUNA_APP_ID` & `ADZUNA_APP_KEY` | Server only | Enables live Adzuna India listings in Job & Company Discovery. | Direct ATS boards (Greenhouse & Lever), Remotive, and Arbeitnow remain live; Adzuna India honestly displays `not_configured`. |
| `YOUTUBE_API_KEY` | Server only | Enables live YouTube Data API v3 tutorial cards in Learning Resources. | Official documentation & open-curriculum links plus direct YouTube search links remain available; UI honestly reports YouTube API as unconfigured. |
| `APP_URL` | Server | Public URL of the deployed service (injected automatically on AI Studio / Cloud Run). | Used for reference metadata only. |
| `ALLOWED_ORIGINS` | Server | Optional comma-separated list of exact allowed browser origins (e.g., `https://app.yourdomain.com`) if hosting frontend and API on separate origins. Wildcards (`*`) are ignored. | Same-origin mode (default when Express serves `dist/`). |
| `FIREBASE_PROJECT_ID` | Server | Optional override for Firebase ID token audience/issuer verification. | Automatically reads `projectId` from `firebase-applet-config.json`. |

---

## 2. Firebase Configuration

EvidenceLens relies on **Firebase Authentication** and **Cloud Firestore** (named database configured in `firebase-applet-config.json`).

### 2.1 Authentication Setup
1. In the Firebase Console for your project, verify **Authentication → Sign-in method** has:
   - **Email/Password** enabled (required for sign-up, email verification, and password reset).
   - **Google** enabled (for "Continue with Google" sign-in).
2. Under **Authentication → Settings → Authorized domains**, add every production domain where EvidenceLens will be served (e.g., your Cloud Run service domain or custom domain). Without this, Google Sign-In popups and auth action links will fail with `auth/unauthorized-domain`.
3. Under **Authentication → Templates**, confirm that Email Address Verification and Password Reset templates use valid sender details and redirect/action URLs allowed by your domain.

### 2.2 Cloud Firestore & Security Rules
- Database ID is read from `firebase-applet-config.json` (`firestoreDatabaseId`).
- All user data is strictly isolated under `users/{uid}` and its 7 user-owned subcollections:
  - `resumes`, `evidence`, `savedJobs`, `applications`, `roadmaps`, `activity`, and `privacyPreferences`.
- Security rules live in `firestore.rules` and enforce:
  - Global default-deny catch-all (`match /{document=**} { allow read, write: if false; }`).
  - Email-verified owner isolation (`request.auth != null && request.auth.token.email_verified == true && request.auth.uid == uid`).
  - Strict field allowlists, string/list bounds, immutable ownership/timestamp fields, and parent profile existence checks.
- Before deploying any future rule edit, validate locally:
  ```bash
  npx eslint firestore.rules
  npx tsx --test firestore.rules.test.ts
  ```
- Deploy rules to your target Firestore database only after review:
  ```bash
  firebase deploy --only firestore:rules
  ```

---

## 3. Backend Hosting Requirements

EvidenceLens runs as a single Node.js + Express server (`server.ts`) that handles both `/api/*` endpoints and static SPA delivery (`dist/`) in production:

- **Runtime**: **Node.js 22.18+** (verified on `v22.23.5`, which executes `node server.ts` natively with built-in TypeScript type stripping). If hosting on Node 20, run with `tsx server.ts` instead.
- **Start Command**:
  ```bash
  NODE_ENV=production npm start
  ```
  (`npm start` runs `node server.ts`).
- **Network Access**: Outbound HTTPS (`443`) must be permitted for:
  - Google Firebase public X.509 signing certificates (`www.googleapis.com`)
  - Live job providers (`boards-api.greenhouse.io`, `api.lever.co`, `remotive.com`, `www.arbeitnow.com`, and optionally `api.adzuna.com`)
  - Optional Gemini API (`generativelanguage.googleapis.com`) and YouTube Data API v3 (`www.googleapis.com`)
- **Memory & Request Limits**:
  - Resume uploads use in-memory `multer` parsing capped at **5 MB** (`MAX_RESUME_BYTES`). Raw uploaded files are never written to disk or Firebase Storage.
  - JSON payloads are capped at **1 MB**.
  - Recommended container memory: **512 MB – 1 GB**.
- **Security Headers**: Express disables `X-Powered-By` and sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

---

## 4. Frontend Build Configuration

- Built with **Vite + React + TypeScript + Tailwind CSS v4**.
- Build command:
  ```bash
  npm run build
  ```
  Outputs static assets to `dist/`.
- Type-checking command:
  ```bash
  npm run lint
  ```
  Runs `tsc --noEmit`.
- In production (`NODE_ENV=production`), `server.ts` serves `dist/` via `express.static` and routes all non-`/api/*` SPA paths to `dist/index.html`, while unknown `/api/*` paths return a structured `404` JSON response (`API_NOT_FOUND`).
- **Secret Hygiene**: `vite.config.ts` does not expose `GEMINI_API_KEY`, `ADZUNA_*`, or `YOUTUBE_API_KEY` into the frontend bundle. All external AI and provider calls happen strictly on the server behind Firebase ID token verification.

---

## 5. Step-by-Step Deployment Instructions

> **Note:** Do not execute public infrastructure changes until you have reviewed configuration and approved deployment.

1. **Install dependencies** (clean install):
   ```bash
   npm ci
   ```
2. **Verify TypeScript, tests, and security rules**:
   ```bash
   npm run lint
   npx eslint firestore.rules
   npx tsx --test firestore.rules.test.ts $(find src server -name '*.test.ts' | sort)
   ```
3. **Build the production frontend bundle**:
   ```bash
   npm run build
   ```
4. **Configure production secrets / environment variables** on your target host (e.g., Google Cloud Run, Render, Fly.io, Railway):
   - Set `NODE_ENV=production`.
   - Set optional secrets (`GEMINI_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `YOUTUBE_API_KEY`) as encrypted runtime secrets if desired.
   - Confirm `firebase-applet-config.json` targets the intended Firebase project and Firestore database.
5. **Deploy the container / service** exposing `PORT` (default `3000`) and running `npm start`.
6. **Add the live production domain** to **Firebase Console → Authentication → Settings → Authorized domains**.
7. **Ensure `firestore.rules` is deployed** to the production Firestore database.

---

## 6. Post-Deployment Verification Checklist

Run these checks immediately after deploying to verify everything works end to end:

1. **Health Check**:
   - `GET https://<your-domain>/api/health` returns `200 OK` with `{ "ok": true, "service": "evidencelens-api", ... }` and accurate `aiConfigured`, `adzunaConfigured`, and `youtubeConfigured` flags.
2. **API Auth & Hardening Check**:
   - `GET https://<your-domain>/api/privacy/summary` without an `Authorization` header returns `401` (`AUTH_REQUIRED`).
   - `GET https://<your-domain>/api/does-not-exist` returns `404` JSON (`API_NOT_FOUND`), not HTML.
   - Response headers include `X-Content-Type-Options: nosniff` and no `X-Powered-By`.
3. **Public Pages & SPA Routing**:
   - Load `/`, `/how-it-works`, `/students`, `/colleges`, `/privacy`, `/terms`, `/login`, and `/signup` directly (including hard refresh) and confirm zero console errors and responsive layout on desktop and mobile.
4. **Protected Route Guard**:
   - Visit `/dashboard`, `/jobs`, `/applications`, and `/settings/privacy` while logged out and confirm clean redirect to `/login?reason=auth_required&next=...`.
5. **Verified Account End-to-End Flow**:
   - Sign in with a verified account (test Email/Password and Google Sign-In on the live authorized domain).
   - Confirm `/dashboard` loads real counts from Firestore (no fabricated numbers).
   - Upload a test PDF/DOCX on `/resume-upload`, inspect PII redaction preview, and save to Evidence Profile.
   - Search live jobs on `/jobs`, save a job, view `/jobs/:jobId/gaps`, create a roadmap, update a task, and submit new evidence.
   - Create an application from `/saved-jobs`, update its status/notes on `/applications/:applicationId`, and verify dashboard metrics update immediately.
   - Review `/settings/privacy` to verify live record counts and privacy preference persistence.
