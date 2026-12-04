begin;

create table public.play_meeting_sessions (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null,
  group_name text not null check (btrim(group_name) <> ''),
  starts_at time,
  session_label text check (btrim(session_label) <> ''),
  unique nulls not distinct (meeting_date, group_name, starts_at, session_label)
);

create table public.play_meeting_records (
  record_id bigint primary key references public.game_play_records (id) on delete cascade,
  session_id uuid not null references public.play_meeting_sessions (id) on delete restrict
);

create index on public.play_meeting_records (session_id);

alter table public.play_meeting_sessions enable row level security;
alter table public.play_meeting_records enable row level security;

revoke all on public.play_meeting_sessions, public.play_meeting_records from public, anon, authenticated;
grant select on public.play_meeting_sessions, public.play_meeting_records to anon, authenticated;
grant select, insert, update, delete on public.play_meeting_sessions, public.play_meeting_records to service_role;

create policy read_play_meeting_sessions on public.play_meeting_sessions
  for select to anon, authenticated using (true);
create policy read_play_meeting_records on public.play_meeting_records
  for select to anon, authenticated using (true);

commit;
