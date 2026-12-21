-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > Run

create table if not exists phones (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  number text not null,
  kind text not null check (kind in ('player','npc')),
  name text not null,
  avatar text,
  player_id text,
  wallpaper text,
  created_at timestamptz not null default now(),
  unique (room, number)
);

create table if not exists chats (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  kind text not null check (kind in ('dm','group')),
  name text,
  created_at timestamptz not null default now()
);

create table if not exists chat_members (
  chat_id uuid not null references chats(id) on delete cascade,
  phone_id uuid not null references phones(id) on delete cascade,
  room text not null,
  primary key (chat_id, phone_id)
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  chat_id uuid not null references chats(id) on delete cascade,
  sender_id uuid not null references phones(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists messages_chat_idx on messages (chat_id, created_at);
create index if not exists messages_room_idx on messages (room, created_at);
create index if not exists phones_room_idx on phones (room);

alter table phones replica identity full;
alter table chats replica identity full;
alter table chat_members replica identity full;
alter table messages replica identity full;

alter table phones enable row level security;
alter table chats enable row level security;
alter table chat_members enable row level security;
alter table messages enable row level security;

create policy "open phones" on phones for all to anon using (true) with check (true);
create policy "open chats" on chats for all to anon using (true) with check (true);
create policy "open members" on chat_members for all to anon using (true) with check (true);
create policy "open messages" on messages for all to anon using (true) with check (true);

alter publication supabase_realtime add table phones, chats, chat_members, messages;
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
create table if not exists contacts (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  owner_id uuid not null references phones(id) on delete cascade,
  target_id uuid not null references phones(id) on delete cascade,
  alias text not null,
  unique (owner_id, target_id)
);

create index if not exists contacts_room_idx on contacts (room);

alter table contacts replica identity full;
alter table contacts enable row level security;
create policy "open contacts" on contacts for all to anon using (true) with check (true);
alter publication supabase_realtime add table contacts;

alter table messages add column if not exists game_ts bigint;
