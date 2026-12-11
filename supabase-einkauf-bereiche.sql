-- Familienplaner – Einkaufsliste nach Bereichen
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- Von euch korrigierte Bereiche pro Artikel ("milch" -> "kuehl"); gilt für alle Geräte
create table public.einkauf_bereiche (
  schluessel  text primary key check (char_length(schluessel) between 1 and 100),
  bereich     text not null check (bereich in ('obst', 'brot', 'kuehl', 'fleisch', 'vorrat',
                                                'fruehstueck', 'tk', 'getraenke', 'drogerie', 'baby', 'sonstiges'))
);

alter table public.einkauf_bereiche enable row level security;
create policy "Familie darf alles" on public.einkauf_bereiche
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.einkauf_bereiche to authenticated;
alter publication supabase_realtime add table public.einkauf_bereiche;

-- Die eigene Reihenfolge der Bereiche (Ladenroute) speichert die App in der vorhandenen Tabelle "meta".
