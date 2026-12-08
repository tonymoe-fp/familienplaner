-- Familienplaner – Familienmitglieder und Geburtstage
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

create table public.personen (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 40),
  symbol       text not null default '🙂',
  farbe        text not null default '#3d7bfd',
  rolle        text not null default 'erwachsen' check (rolle in ('erwachsen', 'kind')),
  geburtstag   date,                                -- optional
  im_haushalt  boolean not null default true,       -- false = nur für Geburtstage (z. B. Oma)
  erstellt_am  timestamptz not null default now()
);

alter table public.personen enable row level security;
create policy "Familie darf alles" on public.personen
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.personen to authenticated;

alter publication supabase_realtime add table public.personen;
