-- Familienplaner – Ausblenden für alle Kalendertermine freischalten (v1.18.1)
-- Im Supabase SQL Editor einfügen und auf "Run" klicken.
alter table public.termine_ausgeblendet drop constraint if exists termine_ausgeblendet_quelle_check;
alter table public.termine_ausgeblendet add constraint termine_ausgeblendet_quelle_check
  check (quelle in ('familie', 'schule', 'feiertag'));
