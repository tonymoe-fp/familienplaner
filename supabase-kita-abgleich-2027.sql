-- Familienplaner – Kita-Termine abgleichen mit dem Aushang "Kommende Termine" (Stand Dezember 2026)
-- Im Supabase SQL Editor einfügen und auf "Run" klicken. Mehrfaches Ausführen schadet nicht.

-- 1. Verschobene Termine korrigieren
update public.kita_termine set titel = 'Abschluss Adventsweg', datum = '2027-01-06'
 where datum = '2027-01-05' and titel = 'Adventsweg';
update public.kita_termine set titel = 'Faschingsfeier', datum = '2027-02-05'
 where datum = '2027-02-04' and titel = 'Fasching';

-- 2. Genauere Bezeichnungen und Uhrzeiten übernehmen
update public.kita_termine set titel = 'Morgenkreis zur Osterzeit (Teil 1)' where datum = '2027-03-22' and titel = 'Osterweg';
update public.kita_termine set titel = 'Mittagskreis zur Osterzeit (Teil 2)' where datum = '2027-03-25' and titel = 'Osterweg';
update public.kita_termine set titel = 'Mittagskreis zur Osterzeit (Teil 3)' where datum = '2027-03-30' and titel = 'Osterweg';
update public.kita_termine set titel = 'Gesamtpädagogischer Tag aller BBW-Kitas' where datum = '2027-03-05' and titel = 'Pädagogischer Tag';
update public.kita_termine set hinweis = '17:00–18:30 Uhr' where datum in ('2027-03-17', '2027-03-18') and titel = 'Gruppenelternabend' and hinweis = '';

-- 3. Fehlende Termine ergänzen
insert into public.kita_termine (titel, datum, bis, schliesstag, fuer, hinweis)
select v.titel, v.datum::date, null, false, v.fuer, v.hinweis
from (values
  ('Projektbeginn Winterprojekt', '2027-01-10', 'alle', 'Datum laut Aushang (Sonntag?)'),
  ('Zuckertütenfest',             '2027-06-24', 'alle', '')
) as v(titel, datum, fuer, hinweis)
where not exists (select 1 from public.kita_termine k where k.datum = v.datum::date and k.titel = v.titel);
