-- =====================================================================
-- LIGA DE EJEMPLO — SOLO PARA LA BASE DE PRUEBAS (fantasy-cbv-pruebas). NUNCA EN LA REAL.
-- (Marc, 22/12) Sirve para ver con datos la clasificación, el resumen, el quinteto ideal,
-- los logros, la porra, las ligas, el jugador del mes, el salón de la fama y las imágenes
-- para WhatsApp antes de que empiece la liga de verdad.
--
-- Qué hace:
--   1. Crea 12 participantes inventados (con PIN al azar: nadie entra con ellos).
--   2. Convierte los partidos ya jugados (jornadas 1 a 10 de cada liga) en 10 jornadas
--      fantasy entre octubre y diciembre de 2026, con fechas inventadas.
--   3. Pone quintetos que cambian un poco cada jornada, la porra, y puntúa las 10 jornadas
--      con admin_score_round (premios, logros y porra como en la real).
--   4. Crea una liga privada, votos del jugador del mes de octubre y noviembre, cierra la
--      temporada en el salón de la fama y marca a dos jugadores con «no juega».
--
-- Antes, una sola vez y SOLO en la base de pruebas:
--     insert into settings (key, value) values ('es_pruebas', 'true') on conflict do nothing;
-- Sin esa marca el script se niega a hacer nada. Si ya se cargó, tampoco hace nada.
-- Va después de 01, 02, 05, 06 y 07.
-- =====================================================================
do $$
declare
  v_names text[] := array['Laia Ferré', 'Jordi Puig', 'Núria Sans', 'Àlex Vidal', 'Marta Roca', 'Oriol Mas',
                          'Clara Font', 'Pau Serra', 'Iván López', 'Sara Gil', 'Biel Soler', 'Aina Costa'];
  v_n text; v_tok uuid; v_admin uuid; r record; p record; m record;
  v_ids int[]; v_new int; v_cap int; v_league int; v_next int; i int;
begin
  if not exists (select 1 from settings where key = 'es_pruebas') then
    raise exception 'Esto solo se ejecuta en la base de pruebas (falta settings.es_pruebas).';
  end if;
  if exists (select 1 from rounds where week_start = date '2026-10-05') then
    raise notice 'La liga de ejemplo ya está cargada: no se hace nada.';
    return;
  end if;
  perform setseed(0.27);

  -- La temporada de ejemplo empieza en octubre
  update settings set value = '"2026-10-01"' where key = 'season_start';

  -- Fuera la jornada del 14/12 (sin estadísticas en esta base)
  for r in select id from rounds where week_start = date '2026-12-14' loop
    update matches set round_id = null where round_id = r.id;
    update games set round_id = null where round_id = r.id;
    update players set away_round = null where away_round = r.id;
    delete from rounds where id = r.id;
  end loop;

  -- 1. Participantes inventados, antes de crear las jornadas (si no, la foto del cierre no los tendría)
  foreach v_n in array v_names loop
    if not exists (select 1 from participants where name_key = norm_name(v_n)) then
      perform register(v_n, lpad((floor(random() * 10000))::int::text, 4, '0'), 0);
    end if;
  end loop;

  -- Dos ligas privadas: 5 en una y 7 en la otra
  for i in 1..2 loop
    insert into leagues (name, code, owner)
      select x.n, x.c, (select id from participants where name_key = norm_name(x.o))
        from (select (array['Los del vestuario', 'La grada'])[i] n, (array['VSC24K', 'GRADA7'])[i] c, (array['Laia Ferré', 'Núria Sans'])[i] o) x
      returning id into v_league;
    for p in select id from participants where not is_admin and league_id is null
              and (i = 2 or name_key in (select norm_name(x) from unnest(array['Laia Ferré', 'Jordi Puig', 'Oriol Mas', 'Clara Font', 'Biel Soler']) x)) loop
      update participants set league_id = v_league, league_joined = now() where id = p.id;
      perform start_team(p.id);
    end loop;
  end loop;

  -- 2. Partidos ya jugados → 10 jornadas, del 5/10 al 7/12 (sábado; el SM a las 18:00 y el SF a las 16:30)
  for m in select * from matches where match_date is null and league_j <= 10 and result is not null loop
    update matches set match_date = date '2026-10-05' + (m.league_j - 1) * 7 + 5,
                       match_time = case when m.team = 'SF' then time '16:30' else time '18:00' end
     where id = m.id;
    update matches set round_id = round_for_date(match_date) where id = m.id;
    update games g set round_id = mm.round_id from matches mm
     where mm.id = m.id and g.team = mm.team and g.league_j = mm.league_j;
  end loop;

  -- 3. Quintetos de cada jornada (un tercio de cambios cada vez) y porra
  for r in select id from rounds where week_start between date '2026-10-05' and date '2026-12-07' order by week_start loop
    for p in select id, player_id, league_id from participants where not is_admin loop
      v_ids := array(select player_id from lineup where participant_id = p.id and player_id is not null order by slot);
      for i in 1..5 loop
        if i > coalesce(array_length(v_ids, 1), 0) or random() < 0.33 then
          select id into v_new from players
           where active and team in ('SM', 'SF') and not (id = any(v_ids)) and id is distinct from p.player_id
           order by random() limit 1;
          v_ids[i] := v_new;
        end if;
      end loop;
      -- Capitán: la mitad de las veces el de mejor media, si no uno al azar
      if random() < 0.5 then
        select s into v_cap from generate_series(1, 5) s order by player_avg(v_ids[s]) desc nulls last limit 1;
      else
        v_cap := 1 + floor(random() * 5)::int;
      end if;
      insert into round_lineups (round_id, participant_id, slot, player_id, captain, league_id)
        select r.id, p.id, s, v_ids[s], s = v_cap, p.league_id from generate_series(1, 5) s
      on conflict do nothing;
      for m in select id, result from matches where round_id = r.id and result is not null loop
        if random() < 0.7 then
          insert into picks (round_id, match_id, participant_id, win, margin)
          values (r.id, m.id, p.id, random() < 0.55, case when random() < 0.6 then 1 + floor(random() * 20)::int end)
          on conflict do nothing;
        end if;
      end loop;
    end loop;
    insert into round_snapshots (round_id) values (r.id) on conflict do nothing;
  end loop;

  -- Puntuar como lo haría el administrador
  select id into v_admin from participants where is_admin limit 1;
  if v_admin is null then raise exception 'No hay cuenta de administrador en esta base.'; end if;
  insert into sessions (participant_id) values (v_admin) returning token into v_tok;
  for r in select id from rounds where week_start between date '2026-10-05' and date '2026-12-07' order by week_start loop
    perform admin_score_round(v_tok, r.id);
  end loop;

  -- 4. Votos y temporada
  -- Jugador del mes: cada uno vota a alguno de los 5 mejores de ese mes
  for m in select d::date as month from unnest(array[date '2026-10-01', date '2026-11-01']) d loop
    for p in select id from participants where not is_admin loop
      insert into month_votes (month, participant_id, player_id)
        select m.month, p.id, x.player_id from (select mp.player_id from month_players(m.month) mp
                                                  join players pl on pl.id = mp.player_id and pl.active
                                                 order by mp.avg_points desc limit 5) x
         order by random() limit 1
      on conflict do nothing;
    end loop;
  end loop;

  -- Salón de la fama con la temporada de ejemplo
  perform admin_close_season(v_tok);
  delete from sessions where token = v_tok;

  -- Dos que no juegan la próxima jornada, para el recordatorio del cierre
  select id into v_next from rounds_v where status = 'pending' and lock_at > now() order by lock_at limit 1;
  if v_next is not null then
    update players set away_round = v_next
     where id in (select id from players where active and team = 'SM' order by random() limit 2);
  end if;

  raise notice 'Liga de ejemplo cargada.';
end $$;

select number, week_start, status from rounds_v order by week_start limit 12;
