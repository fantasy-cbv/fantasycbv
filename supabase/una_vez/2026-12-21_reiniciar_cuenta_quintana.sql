-- =====================================================================
-- Ejecutar UNA SOLA VEZ en la base real (Quintana, 21/12/2026).
-- La cuenta de David Quintana se creó el 20/12 con la economía antigua (20 M de saldo y
-- quinteto inicial de hasta 60 M). La reinicia como si se registrara hoy:
-- 10 M de saldo y un quinteto nuevo al azar con el tope de 25 M.
-- Se conservan el nombre, el PIN, las sesiones y el enlace con su ficha de jugador.
-- Todo va en un solo bloque: si algo falla, no cambia nada.
-- =====================================================================
do $$
declare
  v_id    uuid := '950f0d2e-6380-45ec-85c5-e0e327f90d8b';
  v_round int;
begin
  if not exists (select 1 from participants where id = v_id and name = 'David Quintana' and not is_admin) then
    raise exception 'No se encuentra la cuenta de David Quintana: no se ha cambiado nada.';
  end if;
  if exists (select 1 from round_results where participant_id = v_id) then
    raise exception 'La cuenta ya tiene jornadas puntuadas: no se reinicia.';
  end if;

  delete from transactions where participant_id = v_id;
  delete from lineup_log   where participant_id = v_id;
  delete from round_lineups where participant_id = v_id;
  update participants set balance = setting_num('start_balance') where id = v_id;

  perform draw_initial_team(v_id);
  perform log_lineup(v_id, 'admin');

  -- Igual que en register: si hay una jornada cerrada, su quinteto nuevo cuenta para ella
  v_round := current_locked_round();
  if v_round is not null and exists (select 1 from round_snapshots where round_id = v_round) then
    insert into round_lineups (round_id, participant_id, slot, player_id, captain)
      select v_round, v_id, s.slot, l.player_id, coalesce(l.captain, false)
        from generate_series(1,5) as s(slot)
        left join lineup l on l.participant_id = v_id and l.slot = s.slot
    on conflict do nothing;
  end if;
end $$;
