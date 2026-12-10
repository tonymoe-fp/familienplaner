-- Familienplaner – Ausflüge in den iPhone-Kalender übernehmen
-- Im Supabase SQL Editor einfügen und auf "Run" klicken.

-- Merkt sich, in welchem Stand (Titel|Tag|Zeit|Ort) ein Ausflug in den iPhone-Kalender übernommen wurde.
-- Leer = noch nicht übernommen. Weicht der Stand ab, zeigt der Planer "seitdem geändert".
alter table public.ausfluege add column im_kalender text;
