-- =====================================================================
-- Fantasy CB Vila-seca · Pujas, ofertas, ligas privadas, «este finde no juego»,
-- porra, logros, resumen de la jornada, jugador del mes y salón de la fama.
-- Acordado por Marc, Quintana y Pol el 22/12/2026.
-- Ejecutar después de 01 y 02 (las tablas están en 01). Se puede repetir sin problema.
-- =====================================================================

-- Un número como se escribe aquí: 4,5
create or replace function fmt_es(n numeric) returns text
language sql immutable as $$ select replace(trim_scale(round(n, 2))::text, '.', ',') $$;

-- La jornada que viene o que se está jugando (la primera sin terminar)
create or replace function next_round_id() returns int
language sql stable as $$
  select id from rounds_v where status = 'pending' and lock_at is not null
     and (unlock_at is null or unlock_at > now()) order by week_start limit 1
$$;

create or replace function give_achievement(p_id uuid, p_code text, p_round int default null) returns void
language sql security definer set search_path = public as $$
  insert into achievements (participant_id, code, round_id) values (p_id, p_code, p_round) on conflict do nothing
$$;

create or replace function achievements_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'n', n, 'at', at) order by at desc), '[]'::jsonb)
    from (select code, count(*) as n, max(at) as at from achievements where participant_id = p_id group by code) x
$$;

-- ---------------------------------------------------------------------
-- Fichar (pujas ganadas y ofertas aceptadas)
-- ---------------------------------------------------------------------

-- Si el quinteto se ha quedado sin capitán, pasa a serlo el de mejor media
create or replace function fix_captain(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from lineup where participant_id = p_id)
     and not exists (select 1 from lineup where participant_id = p_id and captain) then
    update lineup set captain = true where participant_id = p_id and slot = (
      select l.slot from lineup l join player_stats s on s.id = l.player_id
       where l.participant_id = p_id order by s.avg_points desc, l.slot limit 1);
  end if;
end $$;

-- Mete a un jugador en un quinteto y lo cobra. Devuelve null si ha podido o el motivo si no.
-- p_drop: a quién vende (a su valor) para hacerle sitio; sin él, va a un hueco vacío.
create or replace function sign_player(p_id uuid, p_player int, p_amount numeric, p_drop int,
  p_ts timestamptz, p_kind text) returns text
language plpgsql security definer set search_path = public as $$
declare p participants; v_slot int; v_val numeric := 0; v_old lineup; v_sell boolean := false;
begin
  select * into p from participants where id = p_id for update;
  if not exists (select 1 from players where id = p_player and active) then return 'Ha dejado el club'; end if;
  if p.player_id = p_player then return 'Eres tú'; end if;
  if exists (select 1 from lineup where participant_id = p_id and player_id = p_player) then return 'Ya está en tu quinteto'; end if;

  if p_drop is not null then
    select * into v_old from lineup where participant_id = p_id and player_id = p_drop;
    v_sell := found;
  end if;
  if v_sell then
    if not v_old.initial and v_old.acquired_at >= market_open_ts(market_day(p_ts)) then
      return 'A quien ibas a vender lo fichaste hoy';
    end if;
    v_slot := v_old.slot; v_val := player_value(p_drop);
  else
    -- mejor el hueco de su posición; si no, el primero libre
    select s into v_slot from generate_series(1, 5) s
     where not exists (select 1 from lineup where participant_id = p_id and slot = s)
     order by (s = coalesce((select array_position(array['BASE','ESCOLTA','ALERO','ALA-PIVOT','PIVOT'], position)
                               from players where id = p_player), 0)) desc, s limit 1;
    if v_slot is null then return 'No tenías sitio en el quinteto'; end if;
  end if;
  if p.balance + v_val < p_amount then return 'No te llegaba el saldo'; end if;

  if v_sell then
    delete from lineup where participant_id = p_id and slot = v_slot;
    insert into transactions (participant_id, kind, player_id, amount, at) values (p_id, 'venta', p_drop, v_val, p_ts);
  end if;
  insert into transactions (participant_id, kind, player_id, amount, at) values (p_id, p_kind, p_player, -p_amount, p_ts);
  insert into lineup (participant_id, slot, player_id, acquired_at) values (p_id, v_slot, p_player, p_ts);
  update participants set balance = balance + v_val - p_amount where id = p_id;
  perform fix_captain(p_id);
  perform log_lineup(p_id, p_kind);
  return null;
end $$;

-- Dinero reservado en pujas y ofertas abiertas (descontando lo que cobraría por quien vende en cada una).
-- Así, gane las que gane, siempre le llega.
create or replace function committed(p_id uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(0, amount - coalesce(player_value(drop_player), 0))), 0) from (
    select amount, drop_player from bids where participant_id = p_id and status = 'abierta'
    union all
    select amount, drop_player from offers where buyer = p_id and status = 'abierta' and expires_at > now()) x
$$;

-- Comprueba que puede pujar u ofrecer eso, contando todo lo que ya tiene abierto
create or replace function check_purchase(p participants, p_player int, p_amount numeric, p_drop int) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; v_val numeric; v_holes int; v_used int; v_free numeric;
begin
  if p.is_admin then raise exception 'La cuenta de administrador no juega.'; end if;
  if p.league_id is null then raise exception 'Para jugar, primero entra en una liga o crea la tuya.'; end if;
  select display_name into v_name from players where id = p_player and active;
  if not found then raise exception 'Ese jugador no existe.'; end if;
  if p.player_id = p_player then raise exception 'Nadie puede tenerse a sí mismo: no puedes ficharte.'; end if;
  if exists (select 1 from lineup where participant_id = p.id and player_id = p_player) then
    raise exception 'Ya tienes a %: nadie puede tener dos veces al mismo jugador.', v_name;
  end if;
  v_val := player_value(p_player);
  if p_amount is null or p_amount < v_val then
    raise exception 'Lo mínimo por % es su valor: % M.', v_name, fmt_es(v_val);
  end if;

  if p_drop is not null then
    if not exists (select 1 from lineup where participant_id = p.id and player_id = p_drop) then
      raise exception 'Ese jugador ya no está en tu quinteto: elige a quién vendes.';
    end if;
    if exists (select 1 from bids where participant_id = p.id and status = 'abierta' and drop_player = p_drop)
       or exists (select 1 from offers where buyer = p.id and status = 'abierta' and expires_at > now() and drop_player = p_drop) then
      raise exception 'A % ya lo vendes en otra puja u oferta: elige a otro.', (select display_name from players where id = p_drop);
    end if;
  else
    v_holes := 5 - (select count(*) from lineup where participant_id = p.id);
    v_used := (select count(*) from bids where participant_id = p.id and status = 'abierta' and drop_player is null)
            + (select count(*) from offers where buyer = p.id and status = 'abierta' and expires_at > now() and drop_player is null);
    if v_used >= v_holes then
      raise exception 'No te queda sitio: elige a quién vendes si te lo llevas.';
    end if;
  end if;

  v_free := p.balance - committed(p.id);
  if greatest(0, p_amount - coalesce(player_value(p_drop), 0)) > v_free then
    raise exception 'No te llega: te quedan % M libres contando tus otras pujas y ofertas.', fmt_es(greatest(0, v_free));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Pujas: cerradas, desde el valor del jugador, y se resuelven a las 12:00. Cada liga tiene su mercado:
-- solo se compite con los de la misma liga, y en cada una hay un ganador.
-- ---------------------------------------------------------------------
create or replace function place_bid(p_token uuid, p_player int, p_amount numeric, p_drop int default null) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_day date := market_day(); v_amount numeric := round(p_amount, 2);
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select * into p from participants where id = p.id;
  if p.league_id is null then raise exception 'Para jugar, primero entra en una liga o crea la tuya.'; end if;
  if not exists (select 1 from market_days where day = v_day and league_id = p.league_id and player_id = p_player) then
    raise exception 'Ese jugador no está hoy en el mercado.';
  end if;
  if copies_of(p_player, p.league_id) >= copies_cap(p.league_id) then raise exception 'Ya lo tiene el máximo de gente en tu liga: no quedan copias libres.'; end if;
  -- Si ya había pujado por él, la puja nueva sustituye a la de antes (y cuenta desde ahora en caso de empate)
  update bids set status = 'cambiada', resolved_at = now()
   where participant_id = p.id and player_id = p_player and day = v_day and status = 'abierta';
  perform check_purchase(p, p_player, v_amount, p_drop);
  insert into bids (day, player_id, participant_id, amount, value, drop_player, league_id)
  values (v_day, p_player, p.id, v_amount, player_value(p_player), p_drop, p.league_id);
  return me(p_token);
end $$;

create or replace function cancel_bid(p_token uuid, p_player int) returns json
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  update bids set status = 'retirada', resolved_at = now()
   where participant_id = p.id and player_id = p_player and day = market_day() and status = 'abierta';
  if not found then raise exception 'Esa puja ya no está abierta.'; end if;
  return me(p_token);
end $$;

-- Resuelve las pujas de un día, liga por liga. La más alta se lo lleva; con empate, quien pujó antes. Si a quien
-- ganaba no le llega o no tiene sitio, pasa a la siguiente. Quien pierde no paga nada.
create or replace function resolve_auction(p_day date) returns void
language plpgsql security definer set search_path = public as $$
declare v_ts timestamptz := market_open_ts(p_day + 1); v_pl int; v_lg int; b bids; v_price numeric; v_err text;
begin
  for v_pl, v_lg in select distinct player_id, league_id from bids where day = p_day and status = 'abierta' order by 1, 2 loop
    v_price := null;
    -- Solo pasa si alguien se ha apuntado hoy y le ha tocado la última copia
    if v_lg is null or copies_of(v_pl, v_lg) >= copies_cap(v_lg) then
      update bids set status = 'anulada', note = 'No quedaban copias libres', resolved_at = v_ts
       where day = p_day and player_id = v_pl and league_id is not distinct from v_lg and status = 'abierta';
      continue;
    end if;
    for b in select * from bids where day = p_day and player_id = v_pl and league_id is not distinct from v_lg and status = 'abierta' order by amount desc, at, id loop
      exit when v_price is not null;
      v_err := sign_player(b.participant_id, v_pl, b.amount, b.drop_player, v_ts, 'puja');
      if v_err is null then
        v_price := b.amount;
        update bids set status = 'ganada', price = b.amount, resolved_at = v_ts where id = b.id;
        perform give_achievement(b.participant_id, 'primera_puja');
      else
        update bids set status = 'anulada', note = v_err, resolved_at = v_ts where id = b.id;
      end if;
    end loop;
    update bids set status = 'perdida', price = v_price, resolved_at = v_ts
     where day = p_day and player_id = v_pl and league_id is not distinct from v_lg and status = 'abierta';
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Ofertas entre participantes de una misma liga. Solo por jugadores que se le vieron en el último quinteto cerrado:
-- así ofrecer no sirve para averiguar el quinteto que está preparando.
-- ---------------------------------------------------------------------
create or replace function make_offer(p_token uuid, p_seller uuid, p_player int, p_amount numeric, p_drop int default null) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_amount numeric := round(p_amount, 2); v_round int; v_val numeric; v_drop lineup;
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select * into p from participants where id = p.id;
  if p_seller = p.id then raise exception 'No puedes hacerte una oferta a ti mismo.'; end if;
  if not exists (select 1 from participants where id = p_seller and league_id = p.league_id) then
    raise exception 'Solo puedes hacer ofertas a gente de tu liga.';
  end if;
  select rl.round_id into v_round from round_lineups rl join rounds r on r.id = rl.round_id
   where rl.participant_id = p_seller and rl.league_id = p.league_id order by r.week_start desc limit 1;
  if not exists (select 1 from round_lineups where round_id = v_round and participant_id = p_seller and player_id = p_player) then
    raise exception 'Solo puedes ofrecer por jugadores de su último quinteto cerrado.';
  end if;
  update offers set status = 'retirada', answered_at = now()
   where buyer = p.id and seller = p_seller and player_id = p_player and status = 'abierta';
  perform check_purchase(p, p_player, v_amount, p_drop);
  v_val := player_value(p_player);
  if v_amount > round(v_val * setting_num('offer_max'), 2) then
    raise exception 'Lo máximo que se puede ofrecer es % M (% veces su valor).', fmt_es(v_val * setting_num('offer_max')), fmt_es(setting_num('offer_max'));
  end if;
  if p_drop is not null then
    select * into v_drop from lineup where participant_id = p.id and player_id = p_drop;
    if not v_drop.initial and v_drop.acquired_at >= market_open_ts(market_day()) then
      raise exception 'A ese jugador lo has fichado hoy: no lo puedes vender hasta el próximo mercado.';
    end if;
  end if;
  insert into offers (player_id, buyer, seller, amount, value, drop_player)
  values (p_player, p.id, p_seller, v_amount, v_val, p_drop);
  return me(p_token);
end $$;

create or replace function cancel_offer(p_token uuid, p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  perform game_lock();
  update offers set status = 'retirada', answered_at = now() where id = p_id and buyer = p.id and status = 'abierta';
  if not found then raise exception 'Esa oferta ya no está abierta.'; end if;
  return me(p_token);
end $$;

create or replace function answer_offer(p_token uuid, p_id bigint, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; o offers; l lineup; v_err text;
begin
  p := auth(p_token);
  perform ensure_snapshots();   -- con la jornada en juego, el cambio vale para la siguiente
  perform game_lock();
  select * into o from offers where id = p_id and seller = p.id and status = 'abierta' and expires_at > now();
  if not found then raise exception 'Esa oferta ya no está abierta.'; end if;
  if not coalesce(p_accept, false) then
    update offers set status = 'rechazada', answered_at = now() where id = o.id;
    return me(p_token);
  end if;

  select * into l from lineup where participant_id = p.id and player_id = o.player_id;
  if not found then raise exception 'Ya no tienes a ese jugador.'; end if;
  if not l.initial and l.acquired_at >= market_open_ts(market_day()) then
    raise exception 'Lo has fichado hoy: podrás venderlo cuando abra el próximo mercado (12:00).';
  end if;
  delete from lineup where participant_id = p.id and slot = l.slot;
  update participants set balance = balance + o.amount where id = p.id;
  insert into transactions (participant_id, kind, player_id, amount) values (p.id, 'oferta_venta', o.player_id, o.amount);
  perform fix_captain(p.id);
  perform log_lineup(p.id, 'oferta_venta');

  v_err := sign_player(o.buyer, o.player_id, o.amount, o.drop_player, now(), 'oferta_compra');
  if v_err is not null then   -- deshace también la venta
    raise exception 'Quien te la hizo ya no puede cumplirla (le falta saldo o sitio). Puedes rechazarla.';
  end if;
  update offers set status = 'aceptada', answered_at = now() where id = o.id;
  -- Las demás ofertas que tenía por ese jugador ya no valen
  update offers set status = 'anulada', answered_at = now() where seller = p.id and player_id = o.player_id and status = 'abierta';
  perform give_achievement(p.id, 'trato');
  perform give_achievement(o.buyer, 'trato');
  return me(p_token);
end $$;

-- ---------------------------------------------------------------------
-- Ligas privadas: una como máximo por participante, y hace falta para jugar. Al entrar se reparte el equipo
-- (start_team, en 02). La general del club no es una liga: es la clasificación de todos.
-- ---------------------------------------------------------------------
create or replace function create_league(p_token uuid, p_name text) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'); v_code text; v_id int;
  v_abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sin letras que se confundan
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select * into p from participants where id = p.id;
  if p.is_admin then raise exception 'La cuenta de administrador no juega.'; end if;
  if p.league_id is not null then raise exception 'Ya estás en una liga privada. Solo se puede estar en una.'; end if;
  if length(v_name) not between 3 and 30 then raise exception 'El nombre de la liga tiene que tener entre 3 y 30 letras.'; end if;
  loop
    v_code := (select string_agg(substr(v_abc, 1 + floor(random() * length(v_abc))::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from leagues where code = v_code);
  end loop;
  insert into leagues (name, code, owner) values (v_name, v_code, p.id) returning id into v_id;
  update participants set league_id = v_id, league_joined = now() where id = p.id;
  perform start_team(p.id);
  return me(p_token);
end $$;

create or replace function join_league(p_token uuid, p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_id int;
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select * into p from participants where id = p.id;
  if p.is_admin then raise exception 'La cuenta de administrador no juega.'; end if;
  select id into v_id from leagues where code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if not found then raise exception 'No hay ninguna liga con ese código.'; end if;
  if p.league_id = v_id then raise exception 'Ya estás en esa liga.'; end if;
  if p.league_id is not null then raise exception 'Ya estás en una liga privada. Sal de ella antes de entrar en otra.'; end if;
  update participants set league_id = v_id, league_joined = now() where id = p.id;
  perform start_team(p.id);
  return me(p_token);
end $$;

-- Saca a alguien de su liga: se queda sin equipo hasta que entre en otra, donde empieza de cero. Sus puntos
-- siguen en la general. Antes hay que llamar a ensure_snapshots(), por si hay una foto pendiente.
-- Si era quien la creó, pasa al más antiguo; si no queda nadie, la liga desaparece.
create or replace function drop_from_league(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_l int;
begin
  select league_id into v_l from participants where id = p_id;
  update bids set status = 'anulada', note = 'Has salido de la liga', resolved_at = now() where participant_id = p_id and status = 'abierta';
  update offers set status = 'anulada', answered_at = now() where p_id in (buyer, seller) and status = 'abierta';
  delete from lineup where participant_id = p_id;
  update participants set league_id = null, league_joined = null, balance = setting_num('start_balance') where id = p_id;
  perform log_lineup(p_id, 'salida');
  if not exists (select 1 from participants where league_id = v_l) then
    delete from leagues where id = v_l;
  else
    update leagues set owner = (select id from participants where league_id = v_l order by league_joined, name limit 1)
     where id = v_l and (owner = p_id or owner is null);
  end if;
end $$;

create or replace function leave_league(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select * into p from participants where id = p.id;
  if p.league_id is null then raise exception 'No estás en ninguna liga privada.'; end if;
  perform drop_from_league(p.id);
  return me(p_token);
end $$;

create or replace function kick_from_league(p_token uuid, p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  perform ensure_snapshots();
  perform game_lock();
  if p_id = p.id or not exists (select 1 from leagues l join participants x on x.league_id = l.id where l.owner = p.id and x.id = p_id) then
    raise exception 'Solo quien creó la liga puede sacar a alguien.';
  end if;
  perform drop_from_league(p_id);
  return me(p_token);
end $$;

drop function if exists set_general(uuid, boolean);   -- la general ya no se elige: están todos
alter table participants drop column if exists in_general;

-- La clasificación de mi liga privada (solo la ven sus miembros)
create or replace function get_my_league(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  if p.league_id is null then return '[]'::json; end if;
  return ranking_json(p.league_id);
end $$;

create or replace function admin_leagues(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  return coalesce((select json_agg(json_build_object('id', l.id, 'name', l.name, 'code', l.code, 'created_at', l.created_at,
      'owner', (select name from participants where id = l.owner),
      'members', (select coalesce(json_agg(name order by name), '[]'::json) from participants where league_id = l.id)) order by l.name)
    from leagues l), '[]'::json);
end $$;

create or replace function admin_delete_league(p_token uuid, p_id int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  perform ensure_snapshots();
  perform game_lock();
  perform drop_from_league(id) from participants where league_id = p_id;
  delete from leagues where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- «Este finde no juego» y disponibilidad desde el panel
-- ---------------------------------------------------------------------
create or replace function set_away(p_player int, p_away boolean, p_by uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_round int := next_round_id(); v_old boolean; v_num text;
begin
  if v_round is null then raise exception 'No hay ninguna jornada próxima en el calendario.'; end if;
  select away_round is not distinct from v_round, (select number::text from rounds_v where id = v_round)
    into v_old, v_num from players where id = p_player;
  if not found then raise exception 'Ese jugador no existe.'; end if;
  if v_old = p_away then return; end if;
  update players set away_round = case when p_away then v_round end where id = p_player;
  insert into player_edits (player_id, participant_id, field, old_value, new_value)
  values (p_player, p_by, 'away', case when v_old then 'No juega la jornada ' || v_num else 'Juega la jornada ' || v_num end,
                                  case when p_away then 'No juega la jornada ' || v_num else 'Juega la jornada ' || v_num end);
end $$;

create or replace function set_my_away(p_token uuid, p_away boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  if p.player_id is null then raise exception 'Tu cuenta no está enlazada con ninguna ficha de jugador.'; end if;
  perform set_away(p.player_id, coalesce(p_away, false), p.id);
end $$;

-- p_status o p_away en null = no lo toca
create or replace function admin_set_availability(p_token uuid, p_player int, p_status text, p_away boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p participants; v_old text;
begin
  p := require_admin(p_token);
  if p_status is not null then
    if p_status not in ('disponible','duda','lesionado','sancionado') then raise exception 'Ese estado no existe.'; end if;
    select status into v_old from players where id = p_player;
    if v_old is distinct from p_status then
      update players set status = p_status where id = p_player;
      insert into player_edits (player_id, participant_id, field, old_value, new_value)
      values (p_player, p.id, 'status', v_old, p_status);
    end if;
  end if;
  if p_away is not null then perform set_away(p_player, p_away, p.id); end if;
end $$;

-- ---------------------------------------------------------------------
-- Porra: hasta el cierre de la jornada. p_win null = quitar el pronóstico.
-- ---------------------------------------------------------------------
create or replace function save_pick(p_token uuid, p_match int, p_win boolean, p_margin int default null) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_round int;
begin
  p := auth(p_token);
  if p.is_admin then raise exception 'La cuenta de administrador no juega.'; end if;
  if p.league_id is null then raise exception 'Para jugar, primero entra en una liga o crea la tuya.'; end if;
  select m.round_id into v_round from matches m join rounds_v r on r.id = m.round_id
   where m.id = p_match and not m.postponed and r.status = 'pending' and r.lock_at > now();
  if not found then raise exception 'La porra de ese partido ya está cerrada.'; end if;
  if p_win is null then
    delete from picks where match_id = p_match and participant_id = p.id;
  else
    if p_margin is not null and p_margin not between 1 and 99 then raise exception 'La diferencia tiene que ser entre 1 y 99 puntos.'; end if;
    insert into picks (round_id, match_id, participant_id, win, margin) values (v_round, p_match, p.id, p_win, p_margin)
    on conflict (match_id, participant_id) do update set
      round_id = excluded.round_id, win = excluded.win, margin = excluded.margin, at = now();
  end if;
  return me(p_token);
end $$;

-- Al puntuar la jornada. El resultado lleva siempre primero nuestros puntos (68-73 = perdimos de 5).
-- Un partido sin resultado o aplazado no paga ni cuenta.
create or replace function pay_picks(p_round int) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_diff int; v_win boolean; v_mar boolean; v_paid numeric;
begin
  for r in select k.*, m.result, exists (select 1 from participants p where p.id = k.participant_id and k.at >= team_since(p)) as same_team
             from picks k join matches m on m.id = k.match_id
            where m.round_id = p_round and not m.postponed and k.paid is null
              and m.result ~ '^\s*\d+\s*-\s*\d+\s*$' loop
    v_diff := split_part(r.result, '-', 1)::int - split_part(r.result, '-', 2)::int;
    v_win := (v_diff > 0) = r.win and v_diff <> 0;
    v_mar := v_win and r.margin is not null and abs(r.margin - abs(v_diff)) <= setting_num('porra_range');
    v_paid := case when v_win then setting_num('porra_win') else 0 end + case when v_mar then setting_num('porra_margin') else 0 end;
    if not r.same_team then v_paid := 0; end if;   -- la hizo con el equipo de otra liga
    update picks set hit_win = v_win, hit_margin = v_mar, paid = v_paid where match_id = r.match_id and participant_id = r.participant_id;
    if v_paid > 0 then
      update participants set balance = balance + v_paid where id = r.participant_id;
      insert into transactions (participant_id, kind, amount) values (r.participant_id, 'porra', v_paid);
    end if;
    if v_win and r.margin = abs(v_diff) then perform give_achievement(r.participant_id, 'porra_exacta', p_round); end if;
  end loop;
  -- Pleno: acertó quién ganaba en todos los partidos de la jornada (si hubo 2 o más)
  perform give_achievement(x.participant_id, 'porra_pleno', p_round)
    from (select k.participant_id from picks k join matches m on m.id = k.match_id
           where m.round_id = p_round and k.hit_win group by k.participant_id
          having count(*) >= 2 and count(*) = (select count(*) from matches where round_id = p_round and not postponed
                                                  and result ~ '^\s*\d+\s*-\s*\d+\s*$')) x;
end $$;

-- ---------------------------------------------------------------------
-- Quinteto ideal, logros y resumen de una jornada puntuada
-- ---------------------------------------------------------------------
create or replace function ideal_five(p_round int) returns table (player_id int, points numeric)
language sql stable security definer set search_path = public as $$
  select g.player_id, sum(g.frozen_points) from games g
   where g.round_id = p_round and g.played group by g.player_id order by 2 desc, 1 limit 5
$$;

create or replace function award_round(p_round int) returns void
language plpgsql security definer set search_path = public as $$
declare v_week date := (select week_start from rounds where id = p_round); v_last int[];
begin
  -- Mejor de la jornada (si empatan, todos)
  perform give_achievement(participant_id, 'mejor_jornada', p_round) from round_results
   where round_id = p_round and points > 0 and points = (select max(points) from round_results where round_id = p_round);
  perform give_achievement(participant_id, 'cien') from round_results group by participant_id having sum(points) >= 100;
  -- Quinteto ideal: 3 de los 5, o los 5
  perform give_achievement(x.participant_id, case when x.n = 5 then 'ideal' else 'casi_ideal' end, p_round)
    from (select rl.participant_id, count(*) as n from round_lineups rl
           where rl.round_id = p_round and rl.player_id in (select i.player_id from ideal_five(p_round) i)
           group by 1 having count(*) >= 3) x;
  -- Capitán acertado 3 jornadas seguidas: en cada una, el que más puntos hizo de su quinteto
  v_last := array(select id from rounds where status = 'scored' and week_start <= v_week order by week_start desc limit 3);
  if cardinality(v_last) = 3 then
    perform give_achievement(rr.participant_id, 'capitan', p_round) from round_results rr
     where rr.round_id = any(v_last)
       and not exists (select 1 from achievements a where a.participant_id = rr.participant_id and a.code = 'capitan' and a.round_id = any(v_last))
       and exists (select 1 from jsonb_array_elements(rr.detail) c where (c->>'captain')::boolean and (c->>'points')::numeric > 0
              and (c->>'points')::numeric = (select max((d->>'points')::numeric) from jsonb_array_elements(rr.detail) d))
     group by rr.participant_id having count(*) = 3;
  end if;
end $$;

-- Jugador de la jornada, quinteto ideal, quién más ha sumado y quién más ha subido y bajado en la general
create or replace function round_summary(p_round int) returns json
language sql stable security definer set search_path = public as $$
  with r as (select id, number, week_start from rounds_v where id = p_round and status = 'scored'),
  t as (
    select pa.id, pa.name,
           coalesce(sum(rr.points) filter (where ro.week_start <= r.week_start), 0) as after,
           coalesce(sum(rr.points) filter (where ro.week_start < r.week_start), 0) as before,
           max(rr.points) filter (where ro.id = r.id) as pts
      from r cross join participants pa
      left join round_results rr on rr.participant_id = pa.id left join rounds ro on ro.id = rr.round_id
     where not pa.is_admin group by pa.id, pa.name),
  k as (select *, rank() over (order by before desc) - rank() over (order by after desc) as moved from t),
  first_round as (select not exists (select 1 from round_results rr join rounds ro on ro.id = rr.round_id, r where ro.week_start < r.week_start) as yes)
  select json_build_object('round_id', r.id, 'number', r.number,
    'ideal', (select coalesce(json_agg(json_build_object('player_id', player_id, 'points', points)), '[]'::json) from ideal_five(r.id)),
    'ideal_total', (select coalesce(sum(points) + greatest(max(points), 0), 0) from ideal_five(r.id)),   -- el mejor, de capitán
    'top', (select json_build_object('name', name, 'points', pts) from k where pts is not null order by pts desc, name limit 1),
    'up', (select json_build_object('name', name, 'moved', moved) from k where moved > 0 and not (select yes from first_round) order by moved desc, pts desc nulls last limit 1),
    'down', (select json_build_object('name', name, 'moved', -moved) from k where moved < 0 and not (select yes from first_round) order by moved, pts nulls first limit 1),
    'average', (select round(avg(pts), 1) from k where pts is not null), 'players', (select count(*) from k where pts is not null))
  from r
$$;

-- ¿Cuántos te tienen?: del último quinteto cerrado de cada uno, sin decir quién
create or replace function get_ownership() returns json
language sql stable security definer set search_path = public as $$
  with r as (select s.round_id as id, (select number from rounds_v where id = s.round_id) as number
               from round_snapshots s join rounds ro on ro.id = s.round_id order by ro.week_start desc limit 1)
  select json_build_object('round_id', r.id, 'number', r.number,
    'total', (select count(distinct participant_id) from round_lineups where round_id = r.id),
    'players', (select coalesce(json_object_agg(player_id, json_build_array(n, c)), '{}'::json)
                  from (select player_id, count(*) as n, count(*) filter (where captain) as c
                          from round_lineups where round_id = r.id and player_id is not null group by 1) x))
  from r
$$;

-- ---------------------------------------------------------------------
-- Jugador del mes: del día 1 al 7 se vota el del mes anterior, un voto por cuenta
-- ---------------------------------------------------------------------
create or replace function vote_month() returns date
language sql stable as $$
  select case when extract(day from d) <= 7 and m >= date_trunc('month', (setting_json('season_start') #>> '{}')::date)::date then m end
    from (select d, (date_trunc('month', d) - interval '1 month')::date as m
            from (select (now() at time zone 'Europe/Madrid')::date as d) x) y
$$;

-- Media de cada jugador en los partidos de un mes
create or replace function month_players(p_month date) returns table (player_id int, avg_points numeric, games int)
language sql stable security definer set search_path = public as $$
  select g.player_id, round(avg(game_points(g)), 2), count(*)::int
    from games g join matches m on m.team = g.team and m.league_j = g.league_j
   where g.played and m.match_date >= p_month and m.match_date < p_month + interval '1 month' group by g.player_id
$$;

create or replace function vote_player(p_token uuid, p_player int) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_m date := vote_month();
begin
  p := auth(p_token);
  if p.is_admin then raise exception 'La cuenta de administrador no juega.'; end if;
  if v_m is null then raise exception 'Ahora no hay ninguna votación abierta. Se vota del día 1 al 7 de cada mes.'; end if;
  if p.player_id = p_player then raise exception 'No puedes votarte a ti mismo.'; end if;
  if not exists (select 1 from month_players(v_m) mp join players pl on pl.id = mp.player_id and pl.active where mp.player_id = p_player) then
    raise exception 'Ese jugador no jugó ningún partido ese mes.';
  end if;
  insert into month_votes (month, participant_id, player_id) values (v_m, p.id, p_player)
  on conflict (month, participant_id) do update set player_id = excluded.player_id, at = now();
  return me(p_token);
end $$;

-- Salón de la fama: temporadas cerradas y jugadores del mes (las votaciones ya terminadas).
-- Con empate a votos, gana quien tuvo mejor media ese mes.
create or replace function get_hall() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'seasons', (select coalesce(json_agg(json_build_object('season', season, 'data', data) order by season desc), '[]'::json) from hall_of_fame),
    'months', (select coalesce(json_agg(json_build_object('month', month, 'player_id', player_id, 'votes', n, 'total', total) order by month desc), '[]'::json)
      from (select v.month, v.player_id, count(*) as n, sum(count(*)) over (partition by v.month) as total,
                   row_number() over (partition by v.month order by count(*) desc,
                     (select mp.avg_points from month_players(v.month) mp where mp.player_id = v.player_id) desc nulls last, v.player_id) as pos
              from month_votes v where v.month is distinct from vote_month() group by v.month, v.player_id) x where pos = 1))
$$;

-- Cierra la temporada: guarda ganador, podio, quinteto y el jugador más fichado. No borra ni reinicia nada.
create or replace function admin_close_season(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare v_start date := (setting_json('season_start') #>> '{}')::date; v_y int; v_season text; v_rank jsonb; v_win uuid; v_round int; v_data jsonb;
begin
  perform require_admin(p_token);
  if not exists (select 1 from rounds where status = 'scored') then raise exception 'Todavía no hay ninguna jornada puntuada.'; end if;
  v_y := extract(year from v_start)::int - case when extract(month from v_start) < 7 then 1 else 0 end;
  v_season := v_y || '-' || lpad(((v_y + 1) % 100)::text, 2, '0');
  v_rank := ranking_json(null)::jsonb;
  if jsonb_array_length(v_rank) = 0 then raise exception 'No hay nadie en la clasificación general.'; end if;
  v_win := (v_rank->0->>'id')::uuid;
  select rl.round_id into v_round from round_lineups rl join rounds r on r.id = rl.round_id
   where rl.participant_id = v_win order by r.week_start desc limit 1;
  v_data := jsonb_build_object(
    'podium', (select jsonb_agg(jsonb_build_object('name', e->>'name', 'points', (e->>'total')::numeric) order by o)
                 from jsonb_array_elements(v_rank) with ordinality x(e, o) where o <= 3),
    'lineup', (select jsonb_agg(jsonb_build_object('name', p.display_name, 'captain', rl.captain) order by rl.slot)
                 from round_lineups rl join players p on p.id = rl.player_id where rl.round_id = v_round and rl.participant_id = v_win),
    'most_signed', (select jsonb_build_object('name', p.display_name, 'times', count(*)) from transactions t join players p on p.id = t.player_id
                     where t.kind in ('compra','puja','oferta_compra') group by p.id, p.display_name order by count(*) desc, p.display_name limit 1));
  insert into hall_of_fame (season, data) values (v_season, v_data)
  on conflict (season) do update set data = excluded.data, closed_at = now();
  return json_build_object('season', v_season);
end $$;

-- ---------------------------------------------------------------------
-- Panel: todas las pujas y ofertas. En las que siguen abiertas no se ve la cantidad,
-- porque quien lleva el panel también juega: se ve al resolverse.
-- ---------------------------------------------------------------------
create or replace function admin_market_log(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  perform ensure_snapshots();
  return json_build_object(
    'bids', (select coalesce(json_agg(json_build_object('at', b.at, 'day', b.day, 'player_id', b.player_id,
        'who_id', b.participant_id, 'who', pa.name, 'league', (select name from leagues where id = b.league_id), 'amount', case when b.status <> 'abierta' and b.day < market_day() then b.amount end,
        'value', b.value, 'status', b.status, 'note', b.note) order by b.id desc), '[]'::json)
      from (select * from bids order by id desc limit 300) b join participants pa on pa.id = b.participant_id),
    'offers', (select coalesce(json_agg(json_build_object('at', o.at, 'player_id', o.player_id, 'buyer', x.name, 'seller', y.name,
        'buyer_id', o.buyer, 'amount', o.amount, 'value', o.value, 'answered_at', o.answered_at,
        'status', case when o.status = 'abierta' and o.expires_at <= now() then 'caducada' else o.status end) order by o.id desc), '[]'::json)
      from (select * from offers order by id desc limit 300) o join participants x on x.id = o.buyer join participants y on y.id = o.seller));
end $$;

-- ---------------------------------------------------------------------
-- Lo nuevo que lleva la respuesta de me()
-- ---------------------------------------------------------------------
create or replace function me_extra(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p participants; v_day date := market_day();
begin
  select * into p from participants where id = p_id;
  return jsonb_build_object(
    'free', p.balance - committed(p_id),       -- saldo sin contar lo reservado en pujas y ofertas
    'market_left', (select coalesce(jsonb_object_agg(player_id, greatest(0, copies_cap(league_id) - copies_of(player_id, league_id))), '{}')
                      from market_days where day = v_day and league_id = p.league_id),
    -- Cuánta gente de su liga ha pujado hoy por cada jugador: ni quién ni cuánto (Quintana, 29/12)
    'market_bids', (select coalesce(jsonb_object_agg(player_id, n), '{}')
                      from (select player_id, count(distinct participant_id) as n from bids
                             where day = v_day and league_id = p.league_id and status = 'abierta' group by player_id) x),
    'copies_cap', case when p.league_id is not null then copies_cap(p.league_id) end,   -- en su liga
    'bids', (select coalesce(jsonb_agg(jsonb_build_object('player_id', player_id, 'amount', amount, 'drop', drop_player) order by id), '[]')
               from bids where participant_id = p_id and status = 'abierta'),
    'bid_results', (select coalesce(jsonb_agg(jsonb_build_object('player_id', player_id, 'amount', amount, 'status', status,
                       'price', price, 'note', note, 'drop', drop_player, 'at', resolved_at) order by resolved_at desc, id), '[]')
               from bids where participant_id = p_id and status in ('ganada','perdida','anulada') and league_id = p.league_id and day >= v_day - 2),
    'offers_in', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'player_id', o.player_id, 'amount', o.amount,
                       'who', b.name, 'expires_at', o.expires_at) order by o.id), '[]')
               from offers o join participants b on b.id = o.buyer
              where o.seller = p_id and o.status = 'abierta' and o.expires_at > now()
                and exists (select 1 from lineup l where l.participant_id = p_id and l.player_id = o.player_id)),
    'offers_out', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'player_id', o.player_id, 'amount', o.amount, 'who', s.name, 'drop', o.drop_player,
                       'expires_at', o.expires_at, 'status', case when o.status = 'abierta' and o.expires_at <= now() then 'caducada' else o.status end) order by o.id desc), '[]')
               from offers o join participants s on s.id = o.seller
              where o.buyer = p_id and o.status <> 'retirada' and coalesce(o.answered_at, o.expires_at) > now() - interval '3 days'),
    'league', (select jsonb_build_object('id', l.id, 'name', l.name, 'code', l.code, 'mine', l.owner = p_id) from leagues l where l.id = p.league_id),
    'picks', (select coalesce(jsonb_agg(jsonb_build_object('match_id', match_id, 'win', win, 'margin', margin,
                       'hit_win', hit_win, 'hit_margin', hit_margin, 'paid', paid)), '[]') from picks where participant_id = p_id),
    'achievements', achievements_json(p_id),
    'vote_month', vote_month(),
    'my_vote', (select player_id from month_votes where participant_id = p_id and month = vote_month())
  );
end $$;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function game_lock(), give_achievement(uuid, text, int), achievements_json(uuid), fix_captain(uuid),
  sign_player(uuid, int, numeric, int, timestamptz, text), committed(uuid), check_purchase(participants, int, numeric, int),
  resolve_auction(date), drop_from_league(uuid), set_away(int, boolean, uuid), pay_picks(int), award_round(int),
  me_extra(uuid), ranking_json(int), ensure_snapshots()
  from public, anon, authenticated;

grant execute on function place_bid(uuid, int, numeric, int), cancel_bid(uuid, int),
  make_offer(uuid, uuid, int, numeric, int), cancel_offer(uuid, bigint), answer_offer(uuid, bigint, boolean),
  create_league(uuid, text), join_league(uuid, text), leave_league(uuid), kick_from_league(uuid, uuid),
  get_my_league(uuid), admin_leagues(uuid), admin_delete_league(uuid, int),
  set_my_away(uuid, boolean), admin_set_availability(uuid, int, text, boolean),
  save_pick(uuid, int, boolean, int), round_summary(int), get_ownership(),
  vote_player(uuid, int), get_hall(), admin_close_season(uuid), admin_market_log(uuid)
  to anon, authenticated;
