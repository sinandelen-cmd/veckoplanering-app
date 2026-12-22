-- Egna läromedel per lärare. Syns i läromedelssökningen vid skapande av kurs.
-- Körs inte i produktion förrän det godkänts.
create table if not exists public.laromedel (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  subject text not null default '',
  school text not null default '' check (school in ('', 'Grundskola', 'Gymnasiet')),
  publisher text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, school, subject, title)
);
alter table public.laromedel enable row level security;
revoke all on public.laromedel from anon;
revoke update, delete on public.laromedel from authenticated;
grant select, insert on public.laromedel to authenticated;
drop policy if exists "read own laromedel" on public.laromedel;
create policy "read own laromedel" on public.laromedel for select to authenticated using (user_id = auth.uid());
drop policy if exists "add own laromedel" on public.laromedel;
create policy "add own laromedel" on public.laromedel for insert to authenticated with check (user_id = auth.uid());
