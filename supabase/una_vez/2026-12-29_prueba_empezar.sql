-- =====================================================================
-- PRUEBA INTERNA con el partido del 29/12 (Quintana, 29/12/2026): SF J2 en Reus, 21:00.
-- Convierte esta semana en una jornada de verdad para Marc, Quintana y Pol, con el cierre hoy a las 20:30
-- (el normal, 12 horas antes, ya habría pasado). Mientras dura, es la jornada 1 y las demás suben un número.
-- Antes guarda en el esquema «respaldo» (no se ve desde la web) quintetos, saldos, movimientos, pujas,
-- ofertas y logros. Para dejarlo todo como estaba: 2026-12-29_prueba_terminar.sql, ANTES del 4/1/2027.
-- Todo en un bloque: si algo no cuadra, no cambia nada.
-- =====================================================================
do $$
declare v_round int; v_lock timestamptz := timestamp '2026-12-29 20:30' at time zone 'Europe/Madrid'; t text;
begin
  if now() >= v_lock then raise exception 'Ya ha pasado la hora del cierre de la prueba.'; end if;
  if exists (select 1 from information_schema.schemata where schema_name = 'respaldo') then
    raise exception 'La prueba ya está empezada.';
  end if;
  if exists (select 1 from rounds where status = 'scored') or exists (select 1 from round_snapshots) then
    raise exception 'Ya hay jornadas cerradas o puntuadas: no se empieza la prueba.';
  end if;
  if exists (select 1 from participants where not is_admin
              and name_key not in (norm_name('Marc Biesa'), norm_name('David Quintana'), norm_name('Pol Roldan'))) then
    raise exception 'Hay cuentas que no son las tres de la prueba: no se empieza.';
  end if;
  perform ensure_snapshots();   -- las pujas pendientes, antes de la copia
  perform game_lock();

  create schema respaldo;
  revoke all on schema respaldo from public;
  create table respaldo.participants as select id, balance, league_id, league_joined from participants where not is_admin;
  foreach t in array array['lineup', 'lineup_log', 'transactions', 'bids', 'offers', 'achievements'] loop
    execute format('create table respaldo.%I as table public.%I', t, t);
  end loop;
  create table respaldo.settings as select key, value from settings where key = 'season_start';

  update settings set value = '"2026-12-28"' where key = 'season_start';
  v_round := round_for_date(date '2026-12-29');
  update matches set round_id = v_round
   where team = 'SF' and league_j = 2 and match_date = date '2026-12-29' and not postponed;
  if not found then raise exception 'No está el partido SF J2 del 29/12.'; end if;
  update rounds set lock_override = v_lock where id = v_round;
end $$;

-- Comprobación: jornada 1 con el cierre a las 20:30, y las cuentas guardadas
select number as jornada, to_char(lock_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI') as cierre,
       (select count(*) from rounds_v) as jornadas, (select count(*) from respaldo.participants) as cuentas_guardadas,
       (select count(*) from respaldo.lineup) as jugadores_guardados
  from rounds_v where week_start = date '2026-12-28';
