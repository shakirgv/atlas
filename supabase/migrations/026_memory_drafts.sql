-- Memory drafts: a memory saved as a draft stays on the Memories page under Drafts until it is
-- published. Drafts are left out of the timeline, gallery, map, Dashboard, stats, journal and shares.
-- Run after 025_memories.sql. Safe to run more than once. Every existing memory stays published.
begin;

alter table public.memories
  add column if not exists is_draft boolean not null default false;

create index if not exists memories_user_draft_idx on public.memories (user_id) where is_draft;

commit;

notify pgrst, 'reload schema';
