-- ==========================================================================
-- Aada Va — WoWSQL (PostgreSQL) Database Schema
-- Paste & run this in WoWSQL Studio → SQL Editor, then enable Data API
-- for these tables (sessions, participants, profiles).
-- ==========================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mobile TEXT UNIQUE NOT NULL,
  neighborhood TEXT NOT NULL DEFAULT 'Triplicane, Chennai',
  member_since TEXT NOT NULL DEFAULT 'Member',
  upi_id TEXT DEFAULT '',
  upi_mobile TEXT DEFAULT '',
  reminders BOOLEAN NOT NULL DEFAULT TRUE,
  default_cash_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  id TEXT PRIMARY KEY,
  sport TEXT NOT NULL CHECK (sport IN ('football', 'badminton', 'pickleball', 'cricket')),
  title TEXT NOT NULL,
  venue_name TEXT NOT NULL,
  venue_location TEXT NOT NULL,
  map_x INTEGER NOT NULL DEFAULT 210,
  map_y INTEGER NOT NULL DEFAULT 110,
  date TEXT NOT NULL,           -- YYYY-MM-DD
  start_time TEXT NOT NULL,     -- HH:MM (24h)
  end_time TEXT NOT NULL,       -- HH:MM (24h)
  total_cost INTEGER NOT NULL CHECK (total_cost > 0),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 2 AND 40),
  allow_cash BOOLEAN NOT NULL DEFAULT TRUE,
  upi_id TEXT DEFAULT '',
  upi_mobile TEXT DEFAULT '',
  qr_data_url TEXT DEFAULT '',
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.participants (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id TEXT,
  name TEXT NOT NULL,
  mobile TEXT DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'pending', 'cash')),
  method TEXT NOT NULL DEFAULT 'upi' CHECK (method IN ('upi', 'cash')),
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_participants_session_id ON public.participants(session_id);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON public.sessions(date);

-- ==========================================================================
-- Row Level Security (RLS)
-- NOTE: In WoWSQL Studio, expose these tables to the Data API / anon role
-- from the Table Editor (SQL Editor blocks manual GRANT statements).
-- NOTE: Because Aada Va uses lightweight Name + Mobile login without
-- password/OAuth tokens, these starter policies allow anon CRUD on the API.
-- Tighten them once you enable WoWSQL Auth!
-- ==========================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_all_profiles" ON public.profiles;
CREATE POLICY "anon_all_profiles" ON public.profiles FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_sessions" ON public.sessions;
CREATE POLICY "anon_all_sessions" ON public.sessions FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_participants" ON public.participants;
CREATE POLICY "anon_all_participants" ON public.participants FOR ALL TO anon USING (true) WITH CHECK (true);
