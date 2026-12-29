-- =====================================================================
-- FIN DE LA PRUEBA INTERNA del 29/12 (Quintana). Deshace 2026-12-29_prueba_empezar.sql, esté o no puntuada.
-- Borra la jornada de prueba (foto, puntos, porra y logros), devuelve quintetos, saldos, movimientos, pujas
-- y ofertas a como estaban al empezar y deja la liga empezando el 4/1/2027. Se pierde lo que se haya
-- fichado o vendido durante la prueba. El resultado y las estadísticas del partido se quedan: son reales
-- y cuentan para la media y el valor. Todo en un bloque: si algo no cuadra, no cambia nada.
-- =====================================================================
do $$
declare v_round int; t text;
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'respaldo') then
    raise exception 'No hay ninguna prueba empezada.';
  end if;
  if exists (select 1 from rounds where status = 'scored' and week_start <> date '2026-12-28') then
    raise exception 'Ya hay otra jornada puntuada: no se deshace la prueba.';
  end if;
  if exists (select 1 from respaldo.participants r left join participants p on p.id = r.id left join leagues l on l.id = r.league_id
              where p.id is null or (r.league_id is not null and l.id is null)) then
    raise exception 'Falta una de las cuentas o su liga: no se deshace la prueba.';
  end if;
  perform game_lock();
  select id into v_round from rounds where week_start = date '2026-12-28';

  update games set frozen_points = null, round_id = null where round_id = v_round;
  update matches set round_id = null where round_id = v_round;
  delete from rounds where id = v_round;      -- con ella se van la foto, los resultados, la porra y sus logros
  delete from month_votes where month = date '2026-12-01';

  update participants p set balance = r.balance, league_id = r.league_id, league_joined = r.league_joined
    from respaldo.participants r where r.id = p.id;
  foreach t in array array['lineup', 'lineup_log', 'transactions', 'bids', 'offers', 'achievements'] loop
    execute format('delete from public.%I where %s in (select id from respaldo.participants)', t,
                   case t when 'offers' then 'buyer' else 'participant_id' end);
    execute format('insert into public.%I select * from respaldo.%I where %s in (select id from respaldo.participants)', t, t,
                   case t when 'offers' then 'buyer' else 'participant_id' end);
  end loop;
  update settings s set value = r.value from respaldo.settings r where r.key = s.key;
  drop schema respaldo cascade;
end $$;

-- Comprobación: 15 jornadas, la 1 es la del 4 de enero, y nada puntuado
select (select count(*) from rounds_v) as jornadas, (select min(week_start) from rounds_v) as primera,
       (select count(*) from round_results) as puntuados, (select value #>> '{}' from settings where key = 'season_start') as inicio,
       (select result from matches where team = 'SF' and league_j = 2) as resultado,
       (select count(*) from games where team = 'SF' and league_j = 2) as estadisticas,
       to_regproc('admin_participant_detail') is not null and to_regproc('find_players_for_name') is not null as funciones;
