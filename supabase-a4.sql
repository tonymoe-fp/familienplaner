-- Familienplaner – Schritt A4: kleine Tabelle für App-Informationen
-- (z. B. wann zuletzt gesichert wurde)
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

create table public.meta (
  schluessel  text primary key,
  wert        text not null
);

alter table public.meta enable row level security;
create policy "Familie darf alles" on public.meta
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.meta to authenticated;
