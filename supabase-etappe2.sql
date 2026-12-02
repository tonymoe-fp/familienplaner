-- Familienplaner – Etappe 2: Tabelle für die Einkaufsliste
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- 1. Tabelle anlegen
create table public.einkauf (
  id           uuid primary key default gen_random_uuid(),
  text         text not null check (char_length(text) between 1 and 100),
  erledigt     boolean not null default false,
  erstellt_am  timestamptz not null default now(),
  erledigt_am  timestamptz
);

-- 2. Zugriffsschutz einschalten: ohne passende Regel darf niemand etwas
alter table public.einkauf enable row level security;

-- 3. Regel: Nur angemeldete Nutzer (unser Familienkonto) dürfen lesen und schreiben
create policy "Familie darf alles"
  on public.einkauf
  for all
  to authenticated
  using (true)
  with check (true);

-- 4. Rechte ausdrücklich vergeben (nur für angemeldete Nutzer)
grant select, insert, update, delete on public.einkauf to authenticated;

-- 5. Live-Abgleich (Realtime) für diese Tabelle einschalten
alter publication supabase_realtime add table public.einkauf;
