-- Familienplaner – Routinen und Tagesplan
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- 1. Die Routinen selbst (z. B. "Zähne putzen", morgens, täglich, Lea + Max)
create table public.routinen (
  id           uuid primary key default gen_random_uuid(),
  titel        text not null check (char_length(titel) between 1 and 60),
  symbol       text not null default '⭐',
  tageszeit    text not null default 'morgen' check (tageszeit in ('morgen', 'mittag', 'abend', 'jederzeit')),
  wochentage   integer[] not null default '{1,2,3,4,5,6,7}',   -- 1 = Montag … 7 = Sonntag
  zustaendig   uuid[] not null default '{}',                   -- IDs aus "personen"
  erstellt_am  timestamptz not null default now()
);

-- 2. Wer hat welche Routine an welchem Tag erledigt? (setzt sich so jeden Tag "von selbst" zurück)
create table public.routinen_erledigt (
  routine_id   uuid not null references public.routinen (id) on delete cascade,
  datum        date not null,
  person       text not null default '',                       -- ID der Person
  erledigt_am  timestamptz not null default now(),
  primary key (routine_id, datum, person)
);

-- 3. Zugriffsschutz wie überall: nur das Familienkonto
alter table public.routinen enable row level security;
alter table public.routinen_erledigt enable row level security;

create policy "Familie darf alles" on public.routinen
  for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.routinen_erledigt
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.routinen to authenticated;
grant select, insert, update, delete on public.routinen_erledigt to authenticated;

-- 4. Live-Abgleich
alter publication supabase_realtime add table public.routinen;
alter publication supabase_realtime add table public.routinen_erledigt;
