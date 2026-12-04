/**
 * Supabase PostgreSQL Adapter Blueprint (Phase 1 Exportable Integration Hook)
 *
 * When SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and DATABASE_URL are configured in server env,
 * this module provides the integration seam to swap LocalFileRepository for live Supabase PostgreSQL.
 * Schema migration is located at: supabase/migrations/001_initial_schema.sql
 */

export interface SupabaseConfig {
  url: string;
  serviceRoleKeyConfigured: boolean;
  databaseUrlConfigured: boolean;
}

export function getSupabaseIntegrationStatus(): SupabaseConfig {
  return {
    url: process.env.SUPABASE_URL || '',
    serviceRoleKeyConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
  };
}
