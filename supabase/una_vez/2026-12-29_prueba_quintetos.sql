-- =====================================================================
-- PRUEBA INTERNA del 29/12 (pedido por Quintana): los tres participantes, con 5 jugadoras del Sénior Femenino,
-- para probar la jornada entera con el partido de hoy. Solo cambia los quintetos: ni saldos, ni pujas, ni ofertas.
-- Conserva al capitán de cada uno si sigue en su equipo. 2026-12-29_prueba_terminar.sql lo deshace.
-- Todo en un bloque: si algo no cuadra, no cambia nada.
-- =====================================================================
do $$
declare x record; v_id uuid; v_cap int; n int;
begin
  perform ensure_snapshots();
  perform game_lock();
  if to_regclass('respaldo.lineup') is null then raise exception 'No hay ninguna prueba empezada.'; end if;
  if exists (select 1 from round_snapshots s join rounds r on r.id = s.round_id where r.week_start = date '2026-12-28')
     or now() >= (select lock_at from rounds_v where week_start = date '2026-12-28') then
    raise exception 'La jornada ya se ha cerrado: no se cambian los quintetos.';
  end if;

  for x in select * from (values
      ('David Quintana', array['18','5','89','16','22']),   -- Martina, Claudia, Noa, Irene, Montsant
      ('Marc Biesa',     array['00','25','75','22','10']),  -- Laia, Belén, Lidia, Montsant, Sara
      ('Pol Roldan',     array['12','8','83','18','93'])    -- Paula, Gemma, Edurne, Martina, Judit
    ) as t(nombre, dorsales) loop
    select id into strict v_id from participants where name = x.nombre and not is_admin and league_id is not null;
    select player_id into v_cap from lineup where participant_id = v_id and captain;
    delete from lineup where participant_id = v_id;
    insert into lineup (participant_id, slot, player_id, captain, initial)
      select v_id, d.slot, p.id, p.id is not distinct from v_cap, true
        from unnest(x.dorsales) with ordinality as d(dorsal, slot)
        join players p on p.team = 'SF' and p.dorsal = d.dorsal and p.active and p.status = 'disponible' and p.away_round is null;
    get diagnostics n = row_count;
    if n <> 5 then raise exception 'A % le faltan jugadoras disponibles.', x.nombre; end if;
    perform fix_captain(v_id);
    perform log_lineup(v_id, 'admin');
  end loop;

  if exists (select 1 from lineup l join participants p on p.id = l.participant_id where p.player_id = l.player_id) then
    raise exception 'Nadie puede tenerse a sí mismo.';
  end if;
  if exists (select 1 from lineup l join participants p on p.id = l.participant_id
              group by p.league_id, l.player_id having count(*) > copies_cap(p.league_id)) then
    raise exception 'Una jugadora estaría en más equipos de los permitidos.';
  end if;
end $$;

-- Comprobación: tres equipos de 5, con un capitán cada uno
select p.name, count(*) as jugadoras, bool_and(x.team = 'SF') as todas_sf, sum(player_value(x.id)) as valor,
       max(x.display_name) filter (where l.captain) as capitana, p.balance as saldo
  from lineup l join participants p on p.id = l.participant_id join players x on x.id = l.player_id
 group by p.id order by p.name;
