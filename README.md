# TGMSC & CCC Cybersecurity Labs

**Learn. Practice. Investigate. Defend.**

Phase 1 full-stack cybersecurity education platform built with React, TypeScript, Tailwind CSS, and a modular Node.js Express backend prepared for Supabase PostgreSQL.

## Architecture Overview

- **Frontend (`src/`)**: Role-scoped portals for **Student**, **Instructor**, **Administrator**, and **Super Administrator**, plus an interactive **Case Investigation Centre** and **Demonstration Lab Workspace**.
- **Backend (`server.ts`, `server/`)**: Express REST API enforcing server-side authentication (`crypto.scrypt` password hashing + server-verified session tokens), role-based authorization middleware, input validation, and audit logging.
- **Modular Persistence (`server/db/`)**:
  - `repository.ts`: Unified typed data-access interface.
  - `localStore.ts`: Active Phase 1 server-persisted store (`.data/db.json`) preloaded with clearly badged fictional demonstration data.
  - `supabaseAdapter.ts`: Ready-to-wire Supabase / PostgreSQL adapter and SQL migration in `supabase/migrations/001_initial_schema.sql`.
- **Lab Provider (`server/labs/labProvider.ts`)**: Abstract lab provisioning contract backed in Phase 1 by `DemoLabProvider` (clearly labelled simulated sessions and terminal commands—no real VMs or external networks are connected).

## Local Setup

The application lives in the `cybertech/` folder (the Netlify base directory).

1. Install dependencies:
   ```bash
   cd cybertech
   npm install
   ```
2. Copy `.env.example` to `.env` and configure any desired secrets (never expose server secrets with `VITE_`):
   ```bash
   cp .env.example .env
   ```
3. Run the full-stack development server on port `3000`:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## First-Run Super Administrator Provisioning

No administrator passwords are hardcoded in the source code.

- When running for the first time without `ADMIN_BOOTSTRAP_SECRET` set, open the Sign In dialog or **Claim Super Admin** banner to register the initial Super Administrator account. Once claimed, that bootstrap endpoint permanently locks.
- Alternatively, set `ADMIN_BOOTSTRAP_SECRET` in your environment before booting and supply it during Super Admin setup.
- For immediate exploration, use the **Demonstration Role Preview** switcher on the landing screen or login modal; demo accounts are clearly marked as synthetic preview profiles.

## Connecting Supabase PostgreSQL

1. Create a Supabase project and run `supabase/migrations/001_initial_schema.sql` in the SQL Editor.
2. Add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL` to your server environment variables.
3. Update `server/db/repository.ts` to instantiate `SupabaseRepository` when those server environment variables are detected.
