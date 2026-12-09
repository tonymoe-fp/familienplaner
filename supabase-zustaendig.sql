-- Familienplaner – Zuständigkeit für Aufgaben
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.

-- Liste der zuständigen Personen (IDs aus der Tabelle "personen"); leer = niemand Bestimmtes
alter table public.aufgaben
  add column zustaendig uuid[] not null default '{}';
