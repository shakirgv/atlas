-- Atlas: AI assistant (settings, usage accounting, conversations, proposals).
-- Run after 008_background_enrichment.sql. Safe to run twice.
--
-- Until this runs, the rest of the app works as before; the AI features report that this file
-- still has to be run.

-- One row per user. No monthly limit = AI stays off.
create table if not exists public.ai_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  updated_at timestamptz not null default now(),
  monthly_limit_usd numeric(10, 2) check (monthly_limit_usd is null or monthly_limit_usd > 0),
  daily_limit_usd numeric(10, 2) check (daily_limit_usd is null or daily_limit_usd > 0),
  assistant_model text,
  extraction_model text,
  -- { "assistant": true, "booking_parse": true, ... }; a missing key uses the default.
  features jsonb not null default '{}'::jsonb,
  retention text not null default 'forever' check (retention in ('forever', '90', '30'))
);

-- One row per API call. Holds counts and cost only, never prompt or answer text.
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  feature text not null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  web_searches int not null default 0,
  cost_usd numeric(12, 6) not null default 0
);
create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text,
  pinned boolean not null default false,
  source text not null default 'page' check (source in ('page', 'panel'))
);
create index if not exists ai_conversations_user_updated_idx on public.ai_conversations (user_id, updated_at desc);

-- Messages in the Claude API's own shape (role + content blocks), so a conversation replays as stored.
create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  conversation_id uuid not null references public.ai_conversations on delete cascade,
  seq int not null,
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null,
  unique (conversation_id, seq)
);
create index if not exists ai_messages_conversation_idx on public.ai_messages (conversation_id, seq);

-- A change the AI proposed. Nothing is written to Atlas until it is applied.
create table if not exists public.ai_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  conversation_id uuid not null references public.ai_conversations on delete cascade,
  tool_use_id text not null,
  kind text not null,
  title text not null,
  payload jsonb not null,
  base_version text not null,
  status text not null default 'pending' check (status in ('pending', 'applied', 'discarded', 'edited', 'expired', 'undone')),
  result jsonb,
  applied_version text,
  applied_at timestamptz,
  notified boolean not null default false
);
create index if not exists ai_proposals_conversation_idx on public.ai_proposals (conversation_id);

alter table public.ai_settings enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_proposals enable row level security;

drop policy if exists "own rows" on public.ai_settings;
drop policy if exists "own rows" on public.ai_usage;
drop policy if exists "own rows" on public.ai_conversations;
drop policy if exists "own rows" on public.ai_messages;
drop policy if exists "own rows" on public.ai_proposals;
create policy "own rows" on public.ai_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.ai_usage for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.ai_conversations for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.ai_messages for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.ai_proposals for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
