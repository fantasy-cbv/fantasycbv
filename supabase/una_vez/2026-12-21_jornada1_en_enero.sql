-- =====================================================================
-- Ejecutar UNA SOLA VEZ en la base real (Marc, 21/12/2026), después de 02_functions.sql.
-- La liga fantasy empieza tras el parón de Navidad: la jornada 1 pasa a ser la semana del
-- 4 de enero de 2027. La del 14/12 deja de ser jornada fantasy: sus partidos (SM J11 y SF J10)
-- siguen contando para la media y el valor de los jugadores, pero no puntúan a nadie.
-- Se borra su foto de quintetos (solo estaba la cuenta de David Quintana). No había puntos
-- repartidos. Todo va en un solo bloque: si algo falla, no cambia nada.
-- =====================================================================
do $$
declare v_old int;
begin
  insert into settings (key, value) values ('season_start', '"2027-01-04"')
    on conflict (key) do update set value = excluded.value;

  for v_old in select id from rounds where week_start < date '2027-01-04' loop
    if exists (select 1 from round_results where round_id = v_old) or
       exists (select 1 from rounds where id = v_old and status = 'scored') then
      raise exception 'La jornada % ya está puntuada: no se cambia nada.', v_old;
    end if;
    update matches set round_id = null where round_id = v_old;
    update games   set round_id = null where round_id = v_old;
    delete from rounds where id = v_old;   -- borra también su foto de quintetos (cascade)
  end loop;
end $$;

-- Comprobación: la primera jornada tiene que ser la del 4 de enero, con el número 1
select id, number, week_start, lock_at from rounds_v order by week_start limit 2;
