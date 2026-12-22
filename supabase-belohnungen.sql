-- Familienplaner – Belohnungen für die Kinder (B1)
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.
-- Die Kinder werden über ihren Namen in "Familie" gefunden: Lotte, Freda.

-- 1. Wochenziele pro Kind, z. B. "Lesen": ab 5× 50 ct, ab 7× 1 €
create table public.belohnungs_ziele (
  id           uuid primary key default gen_random_uuid(),
  person       uuid not null references public.personen (id) on delete cascade,
  titel        text not null check (char_length(titel) between 1 and 60),
  symbol       text not null default '⭐' check (char_length(symbol) <= 16),
  stufen       jsonb not null default '[]'::jsonb,       -- [{"anzahl":5,"cent":50},{"anzahl":7,"cent":100}]
  aktiv        boolean not null default true,
  erstellt_am  timestamptz not null default now()
);

-- 2. Haken: höchstens einer pro Ziel und Tag
create table public.belohnungs_haken (
  id           uuid primary key default gen_random_uuid(),
  ziel         uuid not null references public.belohnungs_ziele (id) on delete cascade,
  datum        date not null,
  erstellt_am  timestamptz not null default now(),
  unique (ziel, datum)
);

-- 3. Abgeschlossene Wochen (Montag–Sonntag) werden festgeschrieben,
--    damit spätere Änderungen an einem Ziel das Sparschwein nicht rückwirkend verändern
create table public.belohnungs_verdient (
  id           uuid primary key default gen_random_uuid(),
  person       uuid not null references public.personen (id) on delete cascade,
  ziel         uuid references public.belohnungs_ziele (id) on delete set null,
  titel        text not null default '',
  symbol       text not null default '⭐',
  woche        date not null,                            -- Montag der Woche
  anzahl       integer not null default 0,
  cent         integer not null default 0 check (cent >= 0),
  erstellt_am  timestamptz not null default now(),
  unique (ziel, woche)
);

-- 4. Auszahlungen aus dem Sparschwein
create table public.belohnungs_auszahlungen (
  id           uuid primary key default gen_random_uuid(),
  person       uuid not null references public.personen (id) on delete cascade,
  cent         integer not null check (cent > 0),
  erstellt_am  timestamptz not null default now()
);

alter table public.belohnungs_ziele enable row level security;
alter table public.belohnungs_haken enable row level security;
alter table public.belohnungs_verdient enable row level security;
alter table public.belohnungs_auszahlungen enable row level security;
create policy "Familie darf alles" on public.belohnungs_ziele for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.belohnungs_haken for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.belohnungs_verdient for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.belohnungs_auszahlungen for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.belohnungs_ziele to authenticated;
grant select, insert, update, delete on public.belohnungs_haken to authenticated;
grant select, insert, update, delete on public.belohnungs_verdient to authenticated;
grant select, insert, update, delete on public.belohnungs_auszahlungen to authenticated;
alter publication supabase_realtime add table public.belohnungs_ziele;
alter publication supabase_realtime add table public.belohnungs_haken;
alter publication supabase_realtime add table public.belohnungs_verdient;
alter publication supabase_realtime add table public.belohnungs_auszahlungen;

-- 5. Startziele (in der App jederzeit änderbar)
insert into public.belohnungs_ziele (person, titel, symbol, stufen)
select id, 'Lesen', '📖', '[{"anzahl":5,"cent":50},{"anzahl":7,"cent":100}]'::jsonb
from public.personen where name = 'Lotte' limit 1;

insert into public.belohnungs_ziele (person, titel, symbol, stufen)
select id, 'Im Haushalt helfen', '🧹', '[{"anzahl":5,"cent":50},{"anzahl":7,"cent":100}]'::jsonb
from public.personen where name = 'Freda' limit 1;
