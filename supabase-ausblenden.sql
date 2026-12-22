-- Familienplaner – Schultermine ausblenden
-- Im Supabase SQL Editor einfügen und auf "Run" klicken.

create table public.termine_ausgeblendet (
  id           uuid primary key default gen_random_uuid(),
  quelle       text not null default 'schule' check (quelle in ('schule')),
  titel        text not null check (char_length(titel) between 1 and 200),
  datum        date,                                -- leer = alle Termine mit diesem Titel
  erstellt_am  timestamptz not null default now()
);

alter table public.termine_ausgeblendet enable row level security;
create policy "Familie darf alles" on public.termine_ausgeblendet for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.termine_ausgeblendet to authenticated;
grant select on public.termine_ausgeblendet to service_role;          -- für die Abend-Vorschau
alter publication supabase_realtime add table public.termine_ausgeblendet;
