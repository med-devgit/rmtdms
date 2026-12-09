-- Run this in the Supabase SQL Editor (Project -> SQL Editor -> New Query).
-- Safe to re-run on an existing database (all statements are idempotent).

CREATE TABLE IF NOT EXISTS contact_records (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price NUMERIC NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  customer TEXT NOT NULL,
  email TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS contact_batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  owner TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  year INTEGER,
  accent TEXT NOT NULL,
  records JSONB NOT NULL DEFAULT '[]'::jsonb,
  hidden_columns JSONB NOT NULL DEFAULT '[]'::jsonb,
  groups JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS score_batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  source_contact_batch_id TEXT,
  scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  deadlines JSONB NOT NULL DEFAULT '{}'::jsonb,
  completion_dates JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TEXT NOT NULL,
  year INTEGER
);

CREATE TABLE IF NOT EXISTS quiz_batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  source_contact_batch_id TEXT,
  results JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TEXT NOT NULL,
  year INTEGER
);

CREATE TABLE IF NOT EXISTS statistics_batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  source_contact_batch_id TEXT NOT NULL,
  groups JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TEXT NOT NULL,
  year INTEGER
);

CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active',
  department TEXT NOT NULL DEFAULT 'Operations',
  password_hash TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  token_version INTEGER NOT NULL DEFAULT 1,
  last_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS app_users_username_key ON app_users (username);

-- Distributed login rate-limiting table (works across Vercel serverless instances)
CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  reset_at TIMESTAMPTZ NOT NULL
);

-- Security audit trail table
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor_id TEXT,
  actor_username TEXT,
  ip_address TEXT,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs (created_at DESC);

-- Enable Row Level Security (RLS) with NO public policies.
-- This blocks Supabase's public PostgREST Data API (anon/authenticated keys)
-- while allowing your Express backend (postgres role via DATABASE_URL) full access.
ALTER TABLE public.contact_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statistics_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
