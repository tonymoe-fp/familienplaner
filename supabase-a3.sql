-- Familienplaner – Schritt A3: häufige Artikel
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- 1. Tabelle: wie oft wurde welcher Artikel eingetragen?
create table public.artikel (
  schluessel    text primary key,               -- Name in Kleinbuchstaben ("milch")
  name          text not null check (char_length(name) between 1 and 100),
  anzahl        integer not null default 1,
  zuletzt       timestamptz not null default now(),
  ausgeblendet  boolean not null default false  -- per "Bearbeiten" aus der Schnellauswahl entfernt
);

alter table public.artikel enable row level security;
create policy "Familie darf alles" on public.artikel
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.artikel to authenticated;

-- 2. Funktion zum Mitzählen: neu anlegen oder Zähler um 1 erhöhen
create or replace function public.artikel_merken(p_name text)
returns void
language sql
security invoker                                 -- läuft mit den Rechten des Familienkontos
as $$
  insert into public.artikel (schluessel, name)
  values (lower(trim(p_name)), trim(p_name))
  on conflict (schluessel) do update
    set anzahl = public.artikel.anzahl + 1,
        zuletzt = now(),
        name = excluded.name;
$$;

revoke execute on function public.artikel_merken(text) from public, anon;
grant execute on function public.artikel_merken(text) to authenticated;

-- 3. Startwerte aus der aktuellen Einkaufsliste übernehmen (damit es nicht leer beginnt)
insert into public.artikel (schluessel, name)
select distinct on (lower(trim(text))) lower(trim(text)), trim(text)
from public.einkauf
on conflict do nothing;
