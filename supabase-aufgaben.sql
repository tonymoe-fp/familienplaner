-- Familienplaner – Aufgaben (To-dos) mit Fälligkeit
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

create table public.aufgaben (
  id           uuid primary key default gen_random_uuid(),
  titel        text not null check (char_length(titel) between 1 and 100),
  faellig      date,                                 -- leer = ohne Datum
  erledigt     boolean not null default false,
  erledigt_am  timestamptz,
  erstellt_am  timestamptz not null default now()
);

alter table public.aufgaben enable row level security;
create policy "Familie darf alles" on public.aufgaben
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.aufgaben to authenticated;

-- Live-Abgleich einschalten
alter publication supabase_realtime add table public.aufgaben;
