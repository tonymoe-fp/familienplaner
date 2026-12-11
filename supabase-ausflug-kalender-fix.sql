-- Familienplaner – Korrektur für "In iPhone-Kalender übernehmen"
-- Im Supabase SQL Editor einfügen und auf "Run" klicken.

-- Die Funktion "ausflug-ics" liest einen einzelnen Ausflug mit dem geheimen Schlüssel (Rolle service_role).
-- Bei neueren Supabase-Projekten bekommen neue Tabellen diese Leserechte nicht mehr automatisch.
grant select on public.ausfluege to service_role;
