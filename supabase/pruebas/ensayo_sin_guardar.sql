-- ENSAYO COMPLETO QUE NO GUARDA NADA (Marc, 24/12). Se puede pasar en la base real antes de que haya gente jugando.
-- Registra a 14 personas inventadas en 3 ligas, puja, cierra y puntúa la primera jornada, hace una oferta, cambia a
-- alguien de liga y borra una liga. Al final SIEMPRE lanza un error a propósito («ENSAYO: ...») y Postgres lo deshace todo.
-- Mientras dura (unos segundos) nadie más puede guardar.
do $$
declare
  v_names text[] := array['Zz Uno','Zz Dos','Zz Tres','Zz Cuatro','Zz Cinco','Zz Seis','Zz Siete','Zz Ocho','Zz Nueve','Zz Diez','Zz Once','Zz Doce','Zz Trece','Zz Catorce'];
  t uuid[] := '{}'; ids uuid[] := '{}'; v json; v_code text[] := '{}'; v_adm uuid; v_r int; v_pl int; v_drop int; v_n int; v_num numeric; v_l1 int; v_off bigint;
  f text[] := '{}'; ok int := 0; i int; r record;
begin
  for i in 1..14 loop
    v := register(v_names[i], '7319', 0); t := t || (v->>'token')::uuid;
    ids := ids || (select participant_id from sessions where token = t[i]);
  end loop;
  begin perform place_bid(t[1], (select min(id) from players), 9, null); f := f || 'puja sin liga'::text; exception when others then ok := ok + 1; end;
  -- 3 ligas: 7, 4 y 3 personas
  foreach i in array array[1, 8, 12] loop
    v := create_league(t[i], 'Zz liga ' || i); v_code := v_code || (v->'league'->>'code');
  end loop;
  for i in 2..14 loop
    if i in (8, 12) then continue; end if;
    v := join_league(t[i], v_code[case when i < 8 then 1 when i < 12 then 2 else 3 end]);
  end loop;
  for i in 1..14 loop
    v := me(t[i]);
    if json_array_length(v->'lineup') = 5 and json_array_length(v->'market') = 7 and (v->>'balance')::numeric = 10 then ok := ok + 1; else f := f || ('reparto ' || i); end if;
  end loop;
  select league_id into v_l1 from participants where id = ids[1];
  if copies_cap(v_l1) = 3 then ok := ok + 1; else f := f || 'tope de 7 personas'::text; end if;

  -- Dos pujan por el mismo en su liga: gana la más alta
  select m.player_id into v_pl from market_days m where m.league_id = v_l1 and m.day = market_day()
     and not exists (select 1 from lineup where participant_id in (ids[1], ids[2]) and player_id = m.player_id) order by player_value(m.player_id) limit 1;
  select player_value(v_pl) into v_num;
  select player_id into v_drop from lineup where participant_id = ids[1] and slot = 1; perform place_bid(t[1], v_pl, v_num + 0.5, v_drop);
  select player_id into v_drop from lineup where participant_id = ids[2] and slot = 1; perform place_bid(t[2], v_pl, v_num + 1, v_drop);
  update participants set league_joined = league_joined - interval '1 day' where id = any(ids);
  update transactions set at = at - interval '1 day' where participant_id = any(ids);
  update bids set day = day - 1 where participant_id = any(ids);
  update market_days set day = day - 1 where day = market_day();
  perform ensure_snapshots();
  if (select status from bids where participant_id = ids[2]) = 'ganada' and (select status from bids where participant_id = ids[1]) = 'perdida' then ok := ok + 1; else f := f || 'resolver pujas'::text; end if;

  -- Porra, cierre y puntos de la primera jornada
  select id into v_r from rounds_v where status = 'pending' and lock_at is not null order by week_start limit 1;
  for r in select id from matches where round_id = v_r loop perform save_pick(t[3], r.id, true, 10); end loop;
  update rounds set lock_override = now() - interval '1 minute' where id = v_r;
  perform ensure_snapshots();
  select count(distinct participant_id) into v_n from round_lineups where round_id = v_r;
  if v_n = 14 then ok := ok + 1; else f := f || ('foto del cierre: ' || v_n); end if;

  -- Oferta dentro de la liga, y a otra liga (tiene que fallar)
  select l.player_id into v_pl from lineup l where l.participant_id = ids[4] and l.initial
     and not exists (select 1 from lineup x where x.participant_id = ids[5] and x.player_id = l.player_id) order by player_value(l.player_id) limit 1;
  select player_id into v_drop from lineup where participant_id = ids[5] order by player_value(player_id) desc limit 1;
  if v_pl is not null then
    perform make_offer(t[5], ids[4], v_pl, player_value(v_pl), v_drop);
    select id into v_off from offers where buyer = ids[5]; perform answer_offer(t[4], v_off::int, true);
    if exists (select 1 from lineup where participant_id = ids[5] and player_id = v_pl) then ok := ok + 1; else f := f || 'oferta'::text; end if;
  end if;
  begin perform make_offer(t[5], ids[9], (select player_id from lineup where participant_id = ids[9] limit 1), 9, v_drop); f := f || 'oferta entre ligas'::text;
  exception when others then if sqlerrm like '%de tu liga%' then ok := ok + 1; else f := f || ('oferta entre ligas: ' || sqlerrm); end if; end;

  -- Nadie pasa del tope. Se mira antes de que se vaya alguien: si la liga encoge, el tope baja, pero no se quita a nadie su jugador
  select count(*) into v_n from (select 1 from lineup l join participants p on p.id = l.participant_id group by p.league_id, l.player_id having count(*) > copies_cap(p.league_id)) q;
  if v_n = 0 then ok := ok + 1; else f := f || 'copias por encima del tope'::text; end if;

  -- Cambia de liga con la jornada en juego, y se puntúa
  perform leave_league(t[6]); perform join_league(t[6], v_code[2]);
  update matches set result = '70-60' where round_id = v_r;
  insert into games (player_id, team, league_j, round_id, played, pts, triples, tl_missed, fouls, win, home, rival, score, source)
    select p.id, p.team, m.league_j, v_r, true, (p.id * 7) % 20, 1, 1, 3, true, m.home, m.rival, '70-60', 'manual'
      from matches m join players p on p.team = m.team where m.round_id = v_r on conflict do nothing;
  insert into sessions (participant_id) select id from participants where is_admin limit 1 returning token into v_adm;
  perform admin_score_round(v_adm, v_r);
  if (select count(*) from round_results where round_id = v_r) = 14 then ok := ok + 1; else f := f || 'puntuar'::text; end if;
  if json_array_length(get_ranking()) = 14 and json_array_length(get_my_league(t[1])) = 6 then ok := ok + 1; else f := f || 'clasificaciones'::text; end if;
  if (select balance from participants where id = ids[6]) = 10 then ok := ok + 1; else f := f || 'premio tras cambiar de liga'::text; end if;
  if exists (select 1 from transactions where participant_id = ids[3] and amount > 0) then ok := ok + 1; else f := f || 'premio y porra'::text; end if;
  perform round_summary(v_r), admin_list_participants(v_adm), admin_leagues(v_adm), admin_market_log(v_adm), admin_participant_detail(v_adm, ids[1]), get_participant(ids[2]);
  perform admin_delete_league(v_adm, (select league_id from participants where id = ids[12]));
  if not exists (select 1 from lineup where participant_id in (ids[12], ids[13], ids[14])) then ok := ok + 1; else f := f || 'borrar liga'::text; end if;

  -- Las cuentas cuadran
  for i in 1..14 loop
    for r in select e->>'code' c, e->>'text' x from json_array_elements(to_json(participant_flags(ids[i]))) e where e->>'code' in ('saldo', 'repetido', 'se_tiene') loop f := f || (v_names[i] || ': ' || r.x); end loop;
  end loop;
  raise exception 'ENSAYO: % bien, % fallos % (no se ha guardado nada)', ok, coalesce(array_length(f, 1), 0), f;
end $$;
