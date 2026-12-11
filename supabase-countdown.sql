-- Familienplaner – Countdown für besondere Tage
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

create table public.besondere_tage (
  id           uuid primary key default gen_random_uuid(),
  titel        text not null check (char_length(titel) between 1 and 40),
  symbol       text not null default '🎉' check (char_length(symbol) <= 16),
  datum        date not null,
  bis          date,                                   -- optional: mehrtägig, z. B. Urlaub
  jaehrlich    boolean not null default false,         -- jedes Jahr wieder (Weihnachten, Silvester …)
  erstellt_am  timestamptz not null default now(),
  check (bis is null or bis >= datum)
);

alter table public.besondere_tage enable row level security;
create policy "Familie darf alles" on public.besondere_tage
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.besondere_tage to authenticated;
grant select on public.besondere_tage to service_role;
alter publication supabase_realtime add table public.besondere_tage;

-- Startliste (in der App änderbar). Ostern wandert jedes Jahr – daher ohne "jährlich".
insert into public.besondere_tage (titel, symbol, datum, jaehrlich) values
  ('Heiligabend', '🎄', '2026-12-24', true),
  ('Silvester',   '🎆', '2026-12-31', true),
  ('Ostern',      '🐣', '2027-03-28', false);
