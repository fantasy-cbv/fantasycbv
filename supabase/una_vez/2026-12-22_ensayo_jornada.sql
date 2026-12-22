-- =====================================================================
-- ENSAYO DE UNA JORNADA COMPLETA (Marc, 22/12/2026). Se puede ejecutar en la real: NO GUARDA NADA.
-- Todo va dentro de un único bloque que termina con un error a propósito, así que Postgres deshace
-- cada cambio. El resultado del ensayo sale en el texto de ese error:
--   «ENSAYO TERMINADO (no se ha guardado nada): {...}»  → ha ido bien; el JSON dice qué ha pasado.
--   «ENSAYO FALLÓ en <paso>: <motivo>»                    → algo no funciona; también se deshace todo.
--
-- Qué ensaya, con las mismas funciones que usa la web:
--   1. Se registran 3 participantes de ensayo (register: quinteto al azar y 10 M).
--   2. Pujan por el mismo jugador del mercado de hoy, dos con cantidades distintas (place_bid),
--      y se resuelven las pujas como a las 12:00 (resolve_auction).
--   3. Uno cambia el capitán y guarda la plantilla (save_team).
--   4. Los partidos del 19/12 pasan a ser una jornada fantasy y llega su cierre (ensure_snapshots).
--   5. Porra, resultado y actas de los dos partidos (admin_save_manual_stats).
--   6. El administrador puntúa la jornada (admin_score_round): puntos, premio, porra y clasificación.
-- =====================================================================
do $$
declare
  v_step text; v_rep jsonb := '{}'::jsonb;
  t1 uuid; t2 uuid; t3 uuid; p1 uuid; p2 uuid; p3 uuid; v_admin uuid; v_atok uuid;
  v_pl int; v_drop1 int; v_drop2 int; v_round int; v_slots jsonb; m record; v_rows jsonb; r jsonb;
  v_bal_before jsonb;
begin
  begin
    -- 1. Registro
    v_step := '1. registro';
    t1 := (register('Ensayo Uno', '1111', 0) ->> 'token')::uuid;
    t2 := (register('Ensayo Dos', '2222', 0) ->> 'token')::uuid;
    t3 := (register('Ensayo Tres', '3333', 0) ->> 'token')::uuid;
    select participant_id into p1 from sessions where token = t1;
    select participant_id into p2 from sessions where token = t2;
    select participant_id into p3 from sessions where token = t3;
    if (select count(*) from lineup where participant_id in (p1, p2, p3) and player_id is not null) <> 15 then
      raise exception 'No han recibido 5 jugadores cada uno.';
    end if;
    v_rep := v_rep || jsonb_build_object('1_registro', (select jsonb_agg(jsonb_build_object('nombre', name, 'saldo', balance,
              'valor_quinteto', (select round(sum(player_value(l.player_id)), 2) from lineup l where l.participant_id = pa.id)))
              from participants pa where id in (p1, p2, p3)));

    -- 2. Pujas: Uno y Dos por el mismo jugador del mercado de hoy; gana el que más pone
    v_step := '2. pujas';
    select md.player_id into v_pl from market_days md
     where md.day = market_day()
       and not exists (select 1 from lineup l where l.player_id = md.player_id and l.participant_id in (p1, p2))
       and copies_of(md.player_id) < copies_cap()
     order by player_value(md.player_id) limit 1;
    if v_pl is null then raise exception 'No hay ningún jugador en el mercado de hoy por el que puedan pujar.'; end if;
    select player_id into v_drop1 from lineup where participant_id = p1 and player_id is not null order by slot desc limit 1;
    select player_id into v_drop2 from lineup where participant_id = p2 and player_id is not null order by slot desc limit 1;
    perform place_bid(t1, v_pl, player_value(v_pl) + 0.5, v_drop1);
    perform place_bid(t2, v_pl, player_value(v_pl) + 0.2, v_drop2);
    perform resolve_auction(market_day());
    v_rep := v_rep || jsonb_build_object('2_pujas', jsonb_build_object(
      'jugador', (select display_name from players where id = v_pl), 'valor', player_value(v_pl),
      'pujas', (select jsonb_agg(jsonb_build_object('quien', pa.name, 'puja', b.amount, 'estado', b.status, 'nota', b.note) order by b.amount desc)
                 from bids b join participants pa on pa.id = b.participant_id where b.player_id = v_pl and b.participant_id in (p1, p2)),
      'Uno_lo_tiene', exists (select 1 from lineup where participant_id = p1 and player_id = v_pl),
      'Uno_vendio_al_otro', not exists (select 1 from lineup where participant_id = p1 and player_id = v_drop1),
      'Dos_no_cambia', exists (select 1 from lineup where participant_id = p2 and player_id = v_drop2),
      'saldos', (select jsonb_object_agg(name, balance) from participants where id in (p1, p2))));
    if not exists (select 1 from lineup where participant_id = p1 and player_id = v_pl) then
      raise exception 'La puja más alta no se ha llevado al jugador.';
    end if;

    -- 3. Tres cambia el capitán al jugador de su primer hueco y guarda
    v_step := '3. guardar plantilla';
    select jsonb_agg(jsonb_build_object('slot', slot, 'player_id', player_id, 'captain', slot = 1) order by slot)
      into v_slots from lineup where participant_id = p3;
    perform save_team(t3, v_slots);
    v_rep := v_rep || jsonb_build_object('3_plantilla', jsonb_build_object(
      'capitan_en_hueco_1', (select captain from lineup where participant_id = p3 and slot = 1)));

    -- 4. Los partidos del 19/12 forman una jornada; ya pasó su cierre, así que se hace la foto
    v_step := '4. cierre de la jornada';
    update settings set value = '"2026-12-14"' where key = 'season_start';
    update matches set round_id = round_for_date(match_date) where match_date between date '2026-12-14' and date '2026-12-20';
    select id into v_round from rounds where week_start = date '2026-12-14';
    if v_round is null then raise exception 'No se ha creado la jornada de la semana del 14/12.'; end if;
    perform ensure_snapshots();
    if (select count(distinct participant_id) from round_lineups where round_id = v_round and participant_id in (p1, p2, p3)) <> 3 then
      raise exception 'La foto del cierre no tiene a los 3 participantes de ensayo.';
    end if;
    v_rep := v_rep || jsonb_build_object('4_cierre', jsonb_build_object(
      'jornada', (select jsonb_build_object('numero', number, 'cierre', lock_at, 'estado', status) from rounds_v where id = v_round),
      'quintetos_en_la_foto', (select count(distinct participant_id) from round_lineups where round_id = v_round),
      'capitan_de_Tres', (select slot from round_lineups where round_id = v_round and participant_id = p3 and captain)));

    -- 5. Porra (hecha antes del cierre), resultado y actas
    v_step := '5. porra, resultados y actas';
    for m in select id, team, league_j from matches where round_id = v_round loop
      insert into picks (round_id, match_id, participant_id, win, margin) values
        (v_round, m.id, p1, true, 10), (v_round, m.id, p2, false, null), (v_round, m.id, p3, true, null)
      on conflict do nothing;
      update matches set result = case when m.team = 'SM' then '72-62' else '48-55' end where id = m.id;
    end loop;
    select id into v_admin from participants where is_admin limit 1;
    if v_admin is null then raise exception 'No hay cuenta de administrador.'; end if;
    insert into sessions (participant_id) values (v_admin) returning token into v_atok;
    for m in select id, team, league_j from matches where round_id = v_round loop
      select jsonb_agg(jsonb_build_object('player_id', id, 'played', true,
               'pts', 2 + (id * 7) % 15, 'triples', (id * 3) % 3, 'tl_missed', id % 4, 'fouls', (id * 5) % 6))
        into v_rows from players where team = m.team and active;
      perform admin_save_manual_stats(v_atok, m.team, m.league_j, m.team = 'SM', v_rows);
    end loop;
    v_rep := v_rep || jsonb_build_object('5_actas', (select jsonb_object_agg(team, n) from
      (select g.team, count(*) as n from games g where g.round_id = v_round group by g.team) x));

    -- 6. Puntuar
    v_step := '6. puntuar la jornada';
    select jsonb_object_agg(name, balance) into v_bal_before from participants where id in (p1, p2, p3);
    perform admin_score_round(v_atok, v_round);
    v_rep := v_rep || jsonb_build_object('6_puntuacion', jsonb_build_object(
      'estado', (select status from rounds_v where id = v_round),
      'saldo_antes', v_bal_before,
      'resultados', (select jsonb_agg(jsonb_build_object('quien', pa.name, 'puntos', rr.points, 'premio_M', rr.money,
                       'porra_M', (select coalesce(sum(paid), 0) from picks k where k.round_id = v_round and k.participant_id = pa.id),
                       'saldo_despues', pa.balance) order by rr.points desc)
                     from round_results rr join participants pa on pa.id = rr.participant_id
                    where rr.round_id = v_round and pa.id in (p1, p2, p3)),
      'puntos_de_un_jugador', (select jsonb_build_object('jugador', pl.display_name, 'pts', g.pts, 'triples', g.triples,
                       'tl_fallados', g.tl_missed, 'faltas', g.fouls, 'victoria', g.win, 'puntos_fantasy', g.frozen_points)
                     from games g join players pl on pl.id = g.player_id where g.round_id = v_round order by g.id limit 1),
      'en_la_clasificacion', (select count(*) from json_array_elements(get_ranking()) e
                               where e->>'name' in ('Ensayo Uno', 'Ensayo Dos', 'Ensayo Tres')),
      'logros', (select jsonb_agg(distinct a.code) from achievements a where a.participant_id in (p1, p2, p3))));
  exception when others then
    raise exception 'ENSAYO FALLÓ en %: % (no se ha guardado nada)', v_step, sqlerrm;
  end;
  raise exception 'ENSAYO TERMINADO (no se ha guardado nada): %', v_rep::text;
end $$;
