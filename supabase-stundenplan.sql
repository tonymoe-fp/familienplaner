-- Familienplaner – Stundenplan, Kita und Kita-Termine (K3)
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.
-- Die Kinder werden über ihren Namen in "Familie" gefunden: Lotte, Freda, Kuno.

-- 1. Stundenplan bzw. Kita-Angaben pro Kind
create table public.stundenplaene (
  person        uuid primary key references public.personen (id) on delete cascade,
  art           text not null check (art in ('schule', 'kita')),
  einrichtung   text not null default '' check (char_length(einrichtung) <= 60),
  gruppe        text not null default '' check (gruppe in ('', 'krippe', 'kindergarten')),
  plan          jsonb not null default '{}'::jsonb,
  geaendert_am  timestamptz not null default now()
);

-- 2. Kita-Termine und Schließtage (aus dem Jahresplan der Kita)
create table public.kita_termine (
  id           uuid primary key default gen_random_uuid(),
  titel        text not null check (char_length(titel) between 1 and 80),
  datum        date not null,
  bis          date,
  schliesstag  boolean not null default false,
  fuer         text not null default 'alle' check (fuer in ('alle', 'krippe', 'kindergarten')),
  hinweis      text not null default '' check (char_length(hinweis) <= 120),
  erstellt_am  timestamptz not null default now(),
  check (bis is null or bis >= datum)
);

alter table public.stundenplaene enable row level security;
alter table public.kita_termine enable row level security;
create policy "Familie darf alles" on public.stundenplaene for all to authenticated using (true) with check (true);
create policy "Familie darf alles" on public.kita_termine for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.stundenplaene to authenticated;
grant select, insert, update, delete on public.kita_termine to authenticated;
alter publication supabase_realtime add table public.stundenplaene;
alter publication supabase_realtime add table public.kita_termine;

-- 3. Lottes Stundenplan (Klasse 1d, vom Foto übernommen)
insert into public.stundenplaene (person, art, einrichtung, plan)
select id, 'schule', 'Kurt-Masur-Schule · 1d', '{
  "stunden": [
    {"von": "07:55", "bis": "08:40"}, {"von": "08:55", "bis": "09:40"}, {"von": "10:10", "bis": "10:55"},
    {"von": "11:05", "bis": "11:50"}, {"von": "12:00", "bis": "12:45"}
  ],
  "pausen": [
    {"titel": "Frühstück", "von": "08:40", "bis": "08:55"},
    {"titel": "Hofpause", "von": "09:40", "bis": "10:00"},
    {"titel": "Mittagessen", "von": "12:50", "bis": "13:25"}
  ],
  "faecher": {
    "1": ["Deutsch", "Mathe + Fördern", "Musik", "MITeinander", ""],
    "2": ["Sport", "Mathe", "Deutsch", "Grundunterricht", "Ethik/Reli"],
    "3": ["Mathe", "Werken/Grundunterricht", "Werken/Grundunterricht", "Deutsch + Fördern", "Sport"],
    "4": ["Sport", "Mathe", "Mathe", "Deutsch", "Kunst"],
    "5": ["Deutsch", "ZUK/Sachunterricht", "ZUK/Sachunterricht", "ZUK/Sachunterricht", ""]
  },
  "danach": {"titel": "Hort", "bis": "16:00"}
}'::jsonb
from public.personen where name = 'Lotte' limit 1;

-- 4. Freda (Kindergarten) und Kuno (Krippe) – Zeiten tragt ihr in der App nach
insert into public.stundenplaene (person, art, einrichtung, gruppe, plan)
select id, 'kita', 'Kita bbw Leipzig', 'kindergarten', '{"tage": {}}'::jsonb
from public.personen where name = 'Freda' limit 1;
insert into public.stundenplaene (person, art, einrichtung, gruppe, plan)
select id, 'kita', 'Kita bbw Leipzig', 'krippe', '{"tage": {}}'::jsonb
from public.personen where name = 'Kuno' limit 1;

-- 5. Kita-Termine aus dem Jahresplan 2026/2027 (ab heute; Vorschul-Termine ohne Bedeutung für euch weggelassen)
insert into public.kita_termine (titel, datum, bis, schliesstag, fuer, hinweis) values
  ('Weihnachtsfeier mit Krippenspiel', '2026-12-16', null, false, 'alle', ''),
  ('Adventsweg', '2026-12-18', null, false, 'alle', ''),
  ('Weihnachten', '2026-12-24', '2027-01-03', true, 'alle', ''),
  ('Adventsweg', '2027-01-05', null, false, 'alle', ''),
  ('Fasching', '2027-02-04', null, false, 'alle', ''),
  ('Pädagogischer Tag', '2027-03-05', null, true, 'alle', ''),
  ('Pädagogischer Tag', '2027-03-08', null, true, 'alle', ''),
  ('Gruppenelternabend', '2027-03-17', null, false, 'kindergarten', ''),
  ('Gruppenelternabend', '2027-03-18', null, false, 'krippe', ''),
  ('Osterweg', '2027-03-22', null, false, 'alle', ''),
  ('Osterweg', '2027-03-25', null, false, 'alle', ''),
  ('Osterweg', '2027-03-30', null, false, 'alle', ''),
  ('Osterfeier', '2027-03-31', null, false, 'alle', ''),
  ('Portfolionachmittag', '2027-04-13', null, false, 'krippe', ''),
  ('Portfolionachmittag', '2027-04-15', null, false, 'kindergarten', ''),
  ('Brückentag nach Himmelfahrt', '2027-05-07', null, true, 'alle', ''),
  ('Sommerfest', '2027-06-04', null, false, 'alle', ''),
  ('Abschlussfest Vorschüler', '2027-06-25', null, false, 'alle', 'alle Kinder bis 15:00 Uhr abholen'),
  ('Sommerschließzeit', '2027-07-26', '2027-07-30', true, 'alle', ''),
  ('Abschlussfest Krippe', '2027-08-27', null, false, 'krippe', ''),
  ('Pädagogischer Tag', '2027-09-24', null, true, 'alle', ''),
  ('Weihnachten', '2027-12-23', '2028-01-03', true, 'alle', '');

-- 6. Sonntags-Erinnerung: Sportsachen für Lotte (als Routine im Tagesplan, abends)
insert into public.routinen (titel, symbol, tageszeit, wochentage, zustaendig)
select 'Sportsachen einpacken', '👟', 'abend', array[7], array[id]
from public.personen where name = 'Lotte' limit 1;
