-- Run this once in the Supabase SQL Editor (Project -> SQL Editor -> New Query)
-- to initialize all required tables for the Data Management System.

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
  last_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_users_username_key ON app_users (username);
