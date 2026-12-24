-- Empezar de cero (Marc, 24/12): se borran las cuentas de prueba de Marc, Quintana y Pol para que todos se
-- registren de nuevo con el juego por ligas. Una sola vez en la base real, después de 01, 02 y 07.
-- Con cada cuenta se va lo suyo: sesión, quinteto, saldo, movimientos, pujas, ofertas, porra y logros.
-- Se conservan la cuenta de administrador, las fichas de los jugadores, el calendario, las estadísticas y los ajustes.
-- No hace nada si ya hay una jornada fantasy puntuada, o si hay alguna cuenta que no sea una de esas tres.
do $$
begin
  if exists (select 1 from rounds where status = 'scored') or exists (select 1 from round_results) then
    raise exception 'Ya hay jornadas puntuadas: no se reinicia nada.';
  end if;
  if exists (select 1 from participants where not is_admin
              and name_key not in (norm_name('Marc Biesa'), norm_name('David Quintana'), norm_name('Pol Roldan'))) then
    raise exception 'Hay cuentas que no son las tres de prueba: no se reinicia nada.';
  end if;
  perform game_lock();
  delete from participants where not is_admin;
  delete from leagues where true;
  delete from market_days where true;
end $$;
select (select count(*) from participants where not is_admin) as cuentas,
       (select count(*) from participants where is_admin) as administrador,
       (select count(*) from leagues) as ligas, (select count(*) from bids) as pujas,
       (select count(*) from players) as jugadores, (select count(*) from matches) as partidos,
       (select count(*) from games) as estadisticas,
       (select count(*) from rounds_v where number is not null) as jornadas,
       to_regproc('admin_participant_detail') is not null and to_regproc('find_players_for_name') is not null
         and to_regproc('start_team') is not null and to_regproc('set_general') is null as funciones;
