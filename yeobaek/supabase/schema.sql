create table public.diary_notes (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page integer not null check (page >= 0),
  x real not null check (x between 0 and 1),
  y real not null check (y between 0 and 1),
  body text not null check (char_length(body) <= 2000)
);
create index diary_notes_owner on public.diary_notes (owner_id);
alter table public.diary_notes enable row level security;
revoke all on public.diary_notes from anon;
grant select, insert, update, delete on public.diary_notes to authenticated;
create policy "Manage own diary notes" on public.diary_notes
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
