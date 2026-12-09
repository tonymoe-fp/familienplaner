-- Familienplaner – Essensplan-Ausbau: Familientage und Zutaten
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- 1. Zutaten je Lieblingsgericht (ohne Mengen)
alter table public.gerichte
  add column zutaten text[] not null default '{}';

-- 2. Eigene Festlegungen für Familientage
--    aktiv = true  -> zusätzlicher Familientag (Urlaub, Brückentag …)
--    aktiv = false -> automatischer Familientag fällt aus (z. B. Wochenende auswärts)
create table public.essenstage (
  datum  date primary key,
  aktiv  boolean not null
);

alter table public.essenstage enable row level security;
create policy "Familie darf alles" on public.essenstage
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.essenstage to authenticated;

alter publication supabase_realtime add table public.essenstage;
