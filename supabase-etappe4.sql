-- Familienplaner – Etappe 4: Essensplan fürs Wochenende
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- 1. Sammlung der Lieblingsgerichte
create table public.gerichte (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 60),
  erstellt_am  timestamptz not null default now()
);
-- Jedes Gericht nur einmal (Groß-/Kleinschreibung egal)
create unique index gerichte_name_eindeutig on public.gerichte (lower(name));

-- 2. Der Plan: pro Tag und Mahlzeit genau ein Eintrag
create table public.essensplan (
  datum         date not null,
  mahlzeit      text not null check (mahlzeit in ('mittag', 'abend')),
  gericht       text not null check (char_length(gericht) between 1 and 60),
  geaendert_am  timestamptz not null default now(),
  primary key (datum, mahlzeit)
);

-- 3. Zugriffsschutz wie bei der Einkaufsliste: nur das Familienkonto
alter table public.gerichte   enable row level security;
alter table public.essensplan enable row level security;

create policy "Familie darf alles" on public.gerichte
  for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.essensplan
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.gerichte   to authenticated;
grant select, insert, update, delete on public.essensplan to authenticated;

-- 4. Live-Abgleich einschalten
alter publication supabase_realtime add table public.gerichte;
alter publication supabase_realtime add table public.essensplan;

-- 5. OPTIONAL: Startliste mit Gerichten, damit "Würfeln" sofort etwas vorschlägt.
--    Passt die Liste gern an – oder löscht diesen Block, wenn ihr bei null starten wollt.
--    Einzelne Gerichte könnt ihr später in der App wieder entfernen.
insert into public.gerichte (name) values
  ('Spaghetti Bolognese'),
  ('Pfannkuchen'),
  ('Fischstäbchen mit Kartoffelpüree'),
  ('Gemüselasagne'),
  ('Kartoffelsuppe'),
  ('Hähnchen mit Reis und Gemüse'),
  ('Pizza selbst belegt'),
  ('Linsensuppe'),
  ('Kaiserschmarrn'),
  ('Brotzeit')
on conflict do nothing;
