create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  phone_id uuid not null references phones(id) on delete cascade,
  title text not null default '',
  body text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists scores (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  game text not null,
  phone_id uuid not null references phones(id) on delete cascade,
  score integer not null,
  created_at timestamptz not null default now(),
  unique (room, game, phone_id)
);

create index if not exists notes_room_idx on notes (room);
create index if not exists scores_room_idx on scores (room);

alter table notes replica identity full;
alter table scores replica identity full;

alter table notes enable row level security;
alter table scores enable row level security;

create policy "open notes" on notes for all to anon using (true) with check (true);
create policy "open scores" on scores for all to anon using (true) with check (true);

alter publication supabase_realtime add table notes, scores;
