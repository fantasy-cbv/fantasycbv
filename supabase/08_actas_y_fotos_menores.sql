-- =====================================================================
-- Fantasy CB Vila-seca · Decisión de Marc (22/12/2026)
--   1. Nadie lleva +/- ni minutos: las estadísticas salen de las actas que manda el club
--      y solo los sénior salen en Basquet Hero. Victoria: +2 siempre.
--   2. Fotos de menores (Júnior y cadetes, todo lo que no es SM ni SF): solo salen si las
--      sube el propio jugador desde su cuenta. El administrador ya no puede subirlas (sí quitarlas).
-- Para una base ya creada: ejecutar después de 01 a 07. Las jornadas ya puntuadas no cambian.
-- =====================================================================
insert into settings (key, value) values ('weights', '{"pt":0.5,"triple":0.5,"tl_fail":-0.5,"tl_per":2,"foul":-0.5,"foul_free":2,"fouled_out":-2,"pm_per10":0,"played":1,"min20":0,"win":2}')
on conflict (key) do update set value = excluded.value;

update teams set has_pm_min = false;
alter table teams alter column has_pm_min set default false;

create or replace function admin_set_photo(p_token uuid, p_id int, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  -- Menores (todo lo que no es sénior): su foto solo la sube el propio jugador. Quitarla sí se puede.
  if p_photo is not null and exists (select 1 from players where id = p_id and team not in ('SM','SF')) then
    raise exception 'La foto de un jugador menor de edad solo la puede subir él mismo desde su cuenta.';
  end if;
  if p_photo is not null and (length(p_photo) > 150000 or p_photo !~ '^data:image/(jpeg|png|webp);base64,') then
    raise exception 'La foto no es válida o es demasiado grande.';
  end if;
  update players set photo = p_photo where id = p_id;
end $$;

create or replace function set_my_player_info(p_token uuid, p_field text, p_value text) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; pl players; v_old text; v_new text;
begin
  p := auth(p_token);
  if p.player_id is null then raise exception 'Tu cuenta no está enlazada con ninguna ficha de jugador.'; end if;
  select * into pl from players where id = p.player_id;
  if not found then raise exception 'No encontramos tu ficha de jugador.'; end if;
  v_new := nullif(trim(p_value), '');

  if p_field = 'position' then
    if v_new is not null and v_new not in ('BASE','ESCOLTA','ALERO','ALA-PIVOT','PIVOT') then
      raise exception 'Esa posición no existe.';
    end if;
    v_old := pl.position;
    update players set position = v_new where id = pl.id;
  elsif p_field = 'status' then
    if v_new is null or v_new not in ('disponible','duda','lesionado','sancionado') then
      raise exception 'Ese estado no existe.';
    end if;
    v_old := pl.status;
    update players set status = v_new where id = pl.id;
  elsif p_field = 'photo' then
    if v_new is not null and (length(v_new) > 150000 or v_new !~ '^data:image/(jpeg|png|webp);base64,') then
      raise exception 'La foto no es válida o es demasiado grande.';
    end if;
    v_old := case when pl.photo is null then 'sin foto' else 'con foto' end;
    update players set photo = v_new where id = pl.id;
    v_new := case when v_new is null then 'sin foto' else 'foto nueva' end;
  else
    raise exception 'Dato no permitido.';
  end if;

  if v_old is distinct from v_new or p_field = 'photo' then
    insert into player_edits (player_id, participant_id, field, old_value, new_value)
    values (pl.id, p.id, p_field, v_old, v_new);
  end if;
  return (select row_to_json(x) from (select id, position, status, photo is not null as has_photo from players where id = pl.id) x);
end $$;
