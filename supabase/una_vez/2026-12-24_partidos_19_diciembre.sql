-- =====================================================================
-- Ejecutar UNA VEZ en la base real (Quintana, 24/12/2026). Se puede repetir: deja lo mismo.
-- Resultado y estadísticas de los dos partidos sénior del 19/12, leídos de Basquet Hero:
--   SM J11: 72-64 contra CB Constantí Black      SF J10: 46-51 en Cunit
-- Son anteriores a la jornada 1: solo cuentan para la media y el valor de los jugadores.
-- Cada jugador se busca por su nombre de Basquet Hero y no por el dorsal, porque allí Paula Ruiz
-- sale ahora con el 24 y en la base tiene el 12. Todo en un bloque: si algo falla, no cambia nada.
-- =====================================================================
do $$
declare g record; m matches; v_pid int; v_n int := 0;
begin
  perform ensure_snapshots();   -- las pujas pendientes se resuelven con los valores de antes
  perform game_lock();
  update matches set result = '72-64' where team = 'SM' and league_j = 11 and match_date = date '2026-12-19';
  if not found then raise exception 'No está el partido SM J11 del 19/12.'; end if;
  update matches set result = '46-51' where team = 'SF' and league_j = 10 and match_date = date '2026-12-19';
  if not found then raise exception 'No está el partido SF J10 del 19/12.'; end if;

  for g in select * from (values
    -- equipo, J, nombre, puntos, triples, tiros libres fallados, faltas, +/-, minutos, nota
    ('SM', 11, 'Pol Roldan', 26, 5, 0, 3, 9, 30, 9.1),
    ('SM', 11, 'Álvaro Hernández', 7, 2, 1, 2, 5, 35, 6.9),
    ('SM', 11, 'Tom Diaz', 8, 0, 1, 1, 3, 26, 7.2),
    ('SM', 11, 'Pau Barba', 9, 1, 0, 2, 9, 19, 7.8),
    ('SM', 11, 'David Quintana', 5, 1, 0, 1, -1, 16, 6.9),
    ('SM', 11, 'Bryan Alvarez', 5, 0, 1, 4, 11, 26, 6.8),
    ('SM', 11, 'Pau Martinez', 3, 0, 1, 2, -5, 18, 6.3),
    ('SM', 11, 'Renzo Andres', 3, 0, 3, 0, 6, 14, 6.6),
    ('SM', 11, 'Jairo Alvarez', 6, 0, 0, 0, 6, 12, 7.6),
    ('SM', 11, 'Marc Biesa', 0, 0, 0, 0, -3, 5, 5.8),
    ('SF', 10, 'Paula Ruiz', 19, 5, 4, 3, -4, 34, 8.1),
    ('SF', 10, 'Laia Garcia', 13, 3, 0, 2, -2, 36, 7.6),
    ('SF', 10, 'Edurne Molina', 2, 0, 2, 1, -12, 16, 5.8),
    ('SF', 10, 'Gemma Martinez', 4, 0, 1, 4, 5, 25, 6.5),
    ('SF', 10, 'Martina Fuentes', 0, 0, 0, 2, -5, 24, 5.8),
    ('SF', 10, 'Sara Bayarri', 6, 0, 2, 4, 8, 25, 6.9),
    ('SF', 10, 'Judit Fernández', 2, 0, 0, 1, -10, 26, 6),
    ('SF', 10, 'Lidia Garcia', 0, 0, 0, 2, -5, 13, 5.7)
  ) as t(team, j, nombre, pts, triples, tl, faltas, pm, minutos, nota) loop
    select * into m from matches where team = g.team and league_j = g.j;
    select id into strict v_pid from players where team = g.team and bh_name = g.nombre;
    insert into games (player_id, team, league_j, round_id, played, pts, triples, tl_missed, fouls,
                       plus_minus, minutes, win, home, rival, score, nota, source)
    values (v_pid, g.team, g.j, m.round_id, true, g.pts, g.triples, g.tl, g.faltas,
            g.pm, g.minutos, result_win(m.result), m.home, m.rival, m.result, g.nota, 'bh')
    on conflict (player_id, league_j) do update set
      played = true, round_id = excluded.round_id, pts = excluded.pts, triples = excluded.triples,
      tl_missed = excluded.tl_missed, fouls = excluded.fouls, plus_minus = excluded.plus_minus,
      minutes = excluded.minutes, win = excluded.win, home = excluded.home, rival = excluded.rival,
      score = excluded.score, nota = excluded.nota, updated_at = now()
    where games.source = 'bh' and games.frozen_points is null;
    v_n := v_n + 1;
  end loop;

  -- Los puntos de los jugadores tienen que sumar lo que marcó el equipo
  if v_n <> 18
     or (select sum(pts) from games where team = 'SM' and league_j = 11) is distinct from 72
     or (select sum(pts) from games where team = 'SF' and league_j = 10) is distinct from 46 then
    raise exception 'Las estadísticas no cuadran con el resultado: no se cambia nada.';
  end if;
end $$;

-- Comprobación: 182 filas, 28 jugadores y 10 + 8 de estos dos partidos
select (select count(*) from games) as filas, (select count(*) from players) as jugadores,
       (select count(*) from games where team = 'SM' and league_j = 11) as masculino,
       (select count(*) from games where team = 'SF' and league_j = 10) as femenino,
       to_regproc('admin_participant_detail') is not null and to_regproc('find_players_for_name') is not null as funciones;
