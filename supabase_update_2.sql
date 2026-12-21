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
