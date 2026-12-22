-- Borra la segunda cuenta de prueba de Marc, «Marc Biesa» (22/12), para que se vuelva a registrar.
-- Se borra todo lo que cuelga de ella (sesiones, quinteto, pujas, ofertas, porra, movimientos,
-- alineaciones, logros y votos) por las claves con «on delete cascade».
-- Si llegó a enlazar una ficha de jugador, se deshacen sus cambios de posición, estado y foto.
-- Las ligas que creó y en las que no queda nadie más también se borran.
do $$
declare
  v participants;
  n int;
begin
  select count(*) into n from participants where name_key = norm_name('Marc Biesa') and not is_admin;
  if n <> 1 then raise exception 'Se esperaba una sola cuenta «Marc Biesa» y hay %', n; end if;
  select * into v from participants where name_key = norm_name('Marc Biesa') and not is_admin;

  -- Deshacer lo que cambió en su ficha (de lo más nuevo a lo más viejo)
  if v.player_id is not null then
    -- Cada campo vuelve a lo que había antes de su primer cambio (aunque fuera vacío)
    update players pl set position = (select e.old_value from player_edits e where e.player_id = pl.id and e.participant_id = v.id and e.field = 'position' order by e.at asc limit 1)
      where pl.id = v.player_id and exists (select 1 from player_edits e where e.player_id = pl.id and e.participant_id = v.id and e.field = 'position');
    update players pl set status = coalesce((select e.old_value from player_edits e where e.player_id = pl.id and e.participant_id = v.id and e.field = 'status' order by e.at asc limit 1), 'disponible')
      where pl.id = v.player_id and exists (select 1 from player_edits e where e.player_id = pl.id and e.participant_id = v.id and e.field = 'status');
    -- La foto: si antes no había, se quita
    if exists (select 1 from player_edits e where e.player_id = v.player_id and e.participant_id = v.id and e.field = 'photo') then
      update players set photo = null where id = v.player_id;
    end if;
    delete from player_edits where participant_id = v.id;
  end if;

  -- Ligas suyas sin nadie más
  delete from leagues l where l.owner = v.id
    and not exists (select 1 from participants p where p.league_id = l.id and p.id <> v.id);

  delete from participants where id = v.id;
  raise notice 'Cuenta borrada: % (ficha %)', v.name, coalesce(v.player_id::text, 'ninguna');
end $$;

select count(*) as participantes, string_agg(name, ', ') as quienes, (select coalesce(position, 'sin posicion') || ' ' || status || case when photo is null then ' sin foto' else ' con foto' end from players where id = 12) as ficha_12 from participants;
