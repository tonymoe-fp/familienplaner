-- Familienplaner – Ausflüge und Veranstaltungstipps
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- 1. Was ist mit einem Veranstaltungstipp passiert? (gemerkt, ausgeblendet, angenommen)
create table public.tipps_status (
  uid           text primary key,                  -- Kennung der Veranstaltung im LipzKidz-Kalender
  status        text not null check (status in ('gemerkt', 'ausgeblendet', 'angenommen')),
  datum         date,                              -- Tag der Veranstaltung (zum späteren Aufräumen)
  geaendert_am  timestamptz not null default now()
);

-- 2. Eigene Ausflugsziele (ohne festen Termin)
create table public.ausflugsziele (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 60),
  beschreibung  text not null default '' check (char_length(beschreibung) <= 200),
  art           text not null default 'draussen' check (art in ('drinnen', 'draussen', 'beides')),
  alter_von     integer check (alter_von between 0 and 18),
  alter_bis     integer check (alter_bis between 0 and 18),
  kosten        text not null default '' check (kosten in ('', 'frei', '€', '€€', '€€€')),
  link          text not null default '' check (link = '' or link ~ '^https?://'),
  zuletzt       date,                              -- wann zuletzt geplant
  erstellt_am   timestamptz not null default now()
);

-- 3. Angenommene Ausflüge – nur diese erscheinen im Kalender des Planers
create table public.ausfluege (
  id            uuid primary key default gen_random_uuid(),
  titel         text not null check (char_length(titel) between 1 and 120),
  datum         date not null,
  start_zeit    text check (start_zeit ~ '^\d{2}:\d{2}$'),   -- leer = ganztägig
  ende_zeit     text check (ende_zeit ~ '^\d{2}:\d{2}$'),
  ort           text not null default '',
  link          text not null default '' check (link = '' or link ~ '^https?://'),
  quelle        text not null default 'eigen' check (quelle in ('lipzkidz', 'ziel', 'eigen')),
  tipp_uid      text,
  ziel_id       uuid references public.ausflugsziele (id) on delete set null,
  erstellt_am   timestamptz not null default now()
);

-- 4. Zugriffsschutz wie überall: nur das Familienkonto
alter table public.tipps_status enable row level security;
alter table public.ausflugsziele enable row level security;
alter table public.ausfluege enable row level security;

create policy "Familie darf alles" on public.tipps_status
  for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.ausflugsziele
  for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.ausfluege
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.tipps_status to authenticated;
grant select, insert, update, delete on public.ausflugsziele to authenticated;
grant select, insert, update, delete on public.ausfluege to authenticated;

-- 5. Live-Abgleich
alter publication supabase_realtime add table public.tipps_status;
alter publication supabase_realtime add table public.ausflugsziele;
alter publication supabase_realtime add table public.ausfluege;

-- 6. Startliste: Leipziger Klassiker für Familien (in der App frei änderbar)
insert into public.ausflugsziele (name, beschreibung, art, alter_von, alter_bis, kosten, link) values
  ('Zoo Leipzig', 'Gondwanaland ist bei Regen die Rettung', 'beides', 0, null, '€€€', 'https://www.zoo-leipzig.de'),
  ('Wildpark Leipzig', 'Hirsche, Wildschweine, Spielplatz – im Auwald, Eintritt frei', 'draussen', 0, null, 'frei', ''),
  ('Rosental', 'Große Wiese, Aussichtshügel mit Blick in die Zoo-Savanne', 'draussen', 0, null, 'frei', ''),
  ('Clara-Zetkin-Park', 'Spielplätze, Teich, im Sommer Tretboote', 'draussen', 0, null, 'frei', ''),
  ('Auwald-Spaziergang mit Picknick', 'Gummistiefel einpacken', 'draussen', 0, null, 'frei', ''),
  ('Parkeisenbahn Auensee', 'Kleine Bahn rund um den See – nur in der Saison (Frühjahr bis Herbst)', 'draussen', 1, null, '€', ''),
  ('Cospudener See', 'Strand, Spielplätze, Rundweg – im Sommer baden', 'draussen', 0, null, 'frei', ''),
  ('agra-Park Markkleeberg', 'Weite Wiesen und Wege, gut mit Laufrad', 'draussen', 0, null, 'frei', ''),
  ('Botanischer Garten', 'Gewächshäuser für Regentage', 'beides', 0, null, '€', ''),
  ('Völkerschlachtdenkmal', 'Viele Stufen, toller Ausblick', 'beides', 5, null, '€', ''),
  ('Belantis', 'Freizeitpark südlich von Leipzig – nur in der Saison', 'draussen', 3, null, '€€€', 'https://www.belantis.de'),
  ('Naturkundemuseum', 'Tiere, Steine, Dinosaurier', 'drinnen', 3, null, '€', ''),
  ('GRASSI Museum für Völkerkunde', 'Oft mit Familienprogramm am Wochenende', 'drinnen', 4, null, '€', ''),
  ('Panometer', 'Riesiges Rundbild – staunen für Groß und Klein', 'drinnen', 5, null, '€€', 'https://www.panometer.de'),
  ('Kinderbibliothek (Stadtbibliothek)', 'Bücher, Spiele, Kuschelecken', 'drinnen', 0, null, 'frei', ''),
  ('Theater der Jungen Welt', 'Kindertheater – Spielplan prüfen', 'drinnen', 3, null, '€€', 'https://www.tdjw.de'),
  ('Puppentheater', 'Kurze Stücke für die Kleinen', 'drinnen', 2, null, '€', ''),
  ('Schwimmbad', 'Spaßbad oder Schwimmhalle mit Kinderbecken', 'drinnen', 0, null, '€€', '');
