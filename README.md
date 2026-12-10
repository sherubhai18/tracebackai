# TRACEBACK AI — AI-Powered Lost & Found Recovery Platform

TRACEBACK AI connects lost-item reports with found-item reports using Google Gemini multimodal attribute extraction, deterministic explainable matching, private ownership verification, human admin review, and end-to-end recovery tracking.

## Architecture Overview

- **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS
- **Backend (`backend/`)**: Modular monolith REST API in Node.js + Express + TypeScript (Cloud Run target)
- **Database & Storage (`supabase/`)**: Supabase PostgreSQL (11 core tables + operational tables, strict RLS, private `item-photos` bucket)
- **AI (`backend/src/integrations/gemini/`)**: Server-side Google Gemini integration (`@google/genai`) with strict Zod JSON schema validation

## Project Structure

```text
├── frontend/                   # React + Vite web application (Public, User Portal, Admin Portal)
├── backend/                    # Modular monolith Express API + Gemini + Matching + Verification
├── supabase/
│   ├── migrations/             # Versioned SQL migrations 0001..0011 (tables, RLS, storage)
│   ├── seed.sql                # Synthetic demo seed template
│   └── config.toml             # Supabase local config
├── docs/
│   └── architecture-decisions.md
├── Dockerfile                  # Unified Cloud Run container (API + static SPA)
├── backend/Dockerfile          # Backend-only Cloud Run container
└── .env.example                # Safe environment variable template
```

## Required Environment Variables

Create `backend/.env` and `frontend/.env` from `.env.example` (never commit `.env` files):

### Frontend (`frontend/.env`)
- `VITE_SUPABASE_URL` — Your Supabase project URL (`https://<ref>.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Your Supabase publishable/anon key
- `VITE_API_BASE_URL` — Backend URL (`http://localhost:8080` locally, or empty string `""` when served from the unified Cloud Run container)

### Backend (`backend/.env`)
- `PORT` — `8080` (Cloud Run injects `PORT` automatically)
- `NODE_ENV` — `development` or `production`
- `SUPABASE_URL` — Your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only Supabase service-role key (**never expose in frontend**)
- `GEMINI_API_KEY` — Server-only Google Gemini API key (**never expose in frontend**)
- `GEMINI_MODEL` — Defaults to `gemini-flash-latest`
- `FRONTEND_ORIGIN` — Comma-separated allowed CORS origin(s), e.g. `https://your-frontend.app`
- `STORAGE_BUCKET` — Defaults to `item-photos`

## Database Setup (Supabase)

1. Create a Supabase project.
2. Apply all SQL migrations in numerical order (`0001_extensions_and_enums.sql` through `0012_expand_image_mime_types.sql`) using the Supabase SQL Editor or Supabase CLI (`supabase db push`).
3. Configure **Supabase Auth → URL Configuration**:
   - Add `http://localhost:5173` and your deployed frontend origin to Redirect URLs.
4. Confirm the private storage bucket `item-photos` (`public = false`) was created by `0010_storage_policies.sql`.
5. **Admin Provisioning**: Public registration always creates a `USER` account. To create the initial `ADMIN` account:
   - Sign up normally via the UI (or Supabase Auth Dashboard).
   - Run the following SQL in Supabase SQL Editor:
     ```sql
     update public.profiles
     set role = 'admin'
     where id = '<AUTH_USER_UUID>';
     ```

## Local Development

```bash
# Install dependencies
npm --prefix backend install
npm --prefix frontend install

# Run backend API (http://localhost:8080)
npm run dev:backend

# Run frontend dev server (http://localhost:5173)
npm run dev:frontend
```

## Verification & Testing

```bash
# Backend unit, security, privacy, and workflow tests (Vitest + Supertest)
npm test

# TypeScript checks & production builds
npm run typecheck
npm run build
```

## Google Cloud Run Deployment

### Option A: Unified Container (API + Frontend SPA on one Cloud Run URL)
```bash
gcloud run deploy traceback-ai \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-build-env-vars VITE_SUPABASE_URL=...,VITE_SUPABASE_ANON_KEY=... \
  --set-env-vars SUPABASE_URL=...,SUPABASE_SERVICE_ROLE_KEY=...,GEMINI_API_KEY=...,FRONTEND_ORIGIN=https://your-cloud-run-url
```

### Option B: Backend-Only Cloud Run + Separate Frontend Hosting
```bash
gcloud run deploy traceback-ai-api \
  --source ./backend \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars SUPABASE_URL=...,SUPABASE_SERVICE_ROLE_KEY=...,GEMINI_API_KEY=...,FRONTEND_ORIGIN=https://your-frontend-domain
```
Then deploy `frontend/dist` with `VITE_API_BASE_URL` pointing to the Cloud Run service URL.

## Hackathon Evaluation Checklist

- **Code Quality & Modular Monolith:** Strictly typed TypeScript (`tsc --noEmit` clean across backend and frontend), clean route/service/repository separation, Zod schema validation on every endpoint, and database-backed state-transition guards.
- **Security & Privacy:** Server-side `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` isolation, PostgreSQL Row Level Security, zero browser access to `private_item_clues`, ES256/RS256 JWKS verification, Member-only Google OAuth (`USER` role only; `ADMIN` requires email/password), Helmet headers, CORS origin enforcement, PostgreSQL-backed rate limits, idempotency keys, and append-only audit logs.
- **Efficiency & Performance:** Route- and vendor-level code splitting (`React.lazy`), gzip/brotli asset delivery, immutable asset caching, responsive images, self-hosted `Inter` WOFF2 font, deduplicated `/api/v1/me` session loading, and local asymmetric JWKS verification.
- **Accessibility:** Semantic landmarks (`<header>`, `<nav>`, `<main>`), explicit `alt` attributes, labeled form inputs, WCAG AA contrast across light and lavender surfaces, keyboard focus indicators, and valid touch targets (`>= 32x32px`) without nested interactive elements.
- **Google Services Integration:** Google Gemini API (`@google/genai`, `v1beta`) for schema-validated image attribute extraction, non-leaking verification Q&A, and Recovery Assistant chat; Google OAuth 2.0 for Member sign-in; Google Cloud Run containerization (`Dockerfile`, `backend/Dockerfile`).
- **Testing:** Automated Vitest + Supertest security, matching, state-machine, Gemini schema/fallback validation, and Express entrypoint checks (`npm test`).
