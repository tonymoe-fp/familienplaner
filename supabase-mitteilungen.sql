-- Familienplaner – Mitteilungen aufs iPhone (W5)
-- Im Supabase SQL Editor komplett einfügen und einmal auf "Run" klicken.
-- Ihr müsst nichts von Hand eintragen: Schlüssel, Zeitplan-Token und Projekt-Link legt die
-- Funktion "kalender" beim ersten Einschalten auf einem iPhone selbst an.

-- 1. Abos: ein Eintrag pro Gerät, das Mitteilungen bekommt (die App liest und schreibt hier)
create table public.push_abos (
  endpoint        text primary key,                 -- Zustelladresse bei Apple (pro Gerät)
  p256dh          text not null,                    -- öffentlicher Schlüssel des Geräts
  auth            text not null,                    -- Geheimnis des Geräts für die Verschlüsselung
  person          uuid references public.personen (id) on delete set null,   -- Aufgaben nur für diese Person
  abend           boolean not null default true,    -- Abend-Vorschau 20:00
  aufgaben        boolean not null default true,    -- Aufgaben 6:30
  geraet          text not null default '',
  erstellt_am     timestamptz not null default now(),
  zuletzt_status  integer,
  zuletzt_am      timestamptz
);
alter table public.push_abos enable row level security;
create policy "Familie darf alles" on public.push_abos for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.push_abos to authenticated;
grant select, insert, update, delete on public.push_abos to service_role;

-- 2. Was wurde heute schon verschickt? (nur für die Funktion, nicht für die App)
create table public.push_gesendet (
  endpoint  text not null,
  art       text not null,
  datum     date not null,
  primary key (endpoint, art, datum)
);
alter table public.push_gesendet enable row level security;   -- keine Regel = App hat keinen Zugriff
revoke all on public.push_gesendet from anon, authenticated;
grant select, insert, delete on public.push_gesendet to service_role;

-- 3. Schlüssel des Absenders + Zeitplan-Token (nur für die Funktion – der private Schlüssel
--    verlässt die Datenbank nie und ist für die App unsichtbar)
create table public.push_schluessel (
  id           integer primary key check (id = 1),
  oeffentlich  text not null,
  privat_jwk   jsonb not null,
  cron_token   text not null,
  projekt_url  text not null
);
alter table public.push_schluessel enable row level security;
revoke all on public.push_schluessel from anon, authenticated;
grant select, insert on public.push_schluessel to service_role;

-- 4. Leserechte der Funktion für die Inhalte der Mitteilungen
grant select on public.personen, public.aufgaben, public.ausfluege, public.kita_termine, public.stundenplaene to service_role;

-- 5. Zeitplan: alle 5 Minuten die Funktion fragen, ob etwas fällig ist (6:30 Aufgaben, 20:00 Abend-Vorschau).
--    Läuft erst los, wenn das erste iPhone Mitteilungen eingeschaltet hat (dann gibt es Token und Link).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'familienplaner-mitteilungen',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select projekt_url from public.push_schluessel where id = 1) || '/functions/v1/kalender',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-token', (select cron_token from public.push_schluessel where id = 1)
    ),
    body := '{"art": "mitteilungen-lauf"}'::jsonb
  )
  where exists (select 1 from public.push_schluessel where id = 1);
  $$
);
