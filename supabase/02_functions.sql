-- =====================================================================
-- Fantasy CB Vila-seca · Funciones del juego
-- Ejecutar después de 01_schema.sql.
-- Todas las reglas se comprueban aquí, en el servidor.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilidades internas (no accesibles desde la web)
-- ---------------------------------------------------------------------
create or replace function auth(p_token uuid) returns participants
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  select pa.* into p from sessions s join participants pa on pa.id = s.participant_id
   where s.token = p_token;
  if not found then
    raise exception 'SESION: Tu sesión ha caducado. Vuelve a entrar con tu nombre y tu PIN.';
  end if;
  update sessions set last_seen = now() where token = p_token;
  return p;
end $$;

create or replace function require_admin(p_token uuid) returns participants
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  p := auth(p_token);
  if not p.is_admin then raise exception 'Solo los administradores pueden hacer esto.'; end if;
  return p;
end $$;

-- Jornada fantasy (fin de semana) a la que pertenece una fecha
create or replace function round_for_date(d date) returns int
language plpgsql security definer set search_path = public as $$
declare v_week date; v_id int;
begin
  if d is null then return null; end if;
  -- Antes del inicio de la liga fantasy no hay jornada (los partidos cuentan solo para las estadísticas)
  if d < coalesce((setting_json('season_start') #>> '{}')::date, d) then return null; end if;
  v_week := d - (extract(isodow from d)::int - 1);
  insert into rounds (week_start) values (v_week) on conflict (week_start) do nothing;
  select id into v_id from rounds where week_start = v_week;
  return v_id;
end $$;

-- Reparte 5 jugadores al azar a un participante
create or replace function draw_initial_team(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_self  int;
  v_star  numeric := setting_num('star_avg');
  v_max   numeric := setting_num('initial_max_value');
  v_pos   text[]  := array['BASE','ESCOLTA','ALERO','ALA-PIVOT','PIVOT'];
  v_ids   int[];
  v_total numeric;
  v_bypos boolean;
  v_try   int := 0;
  v_cap   int;
  v_league int := (select league_id from participants where id = p_id);
  v_copies int := copies_cap(v_league);
  i       int;
begin
  select player_id into v_self from participants where id = p_id;

  -- Elegibles: sin estrellas, sin lesionados ni sancionados, con al menos 2 partidos, no él mismo y de un
  -- equipo al que le queden partidos
  create temp table if not exists _elig (id int, position text, value numeric, avgp numeric) on commit drop;
  delete from _elig where true;  -- Supabase no deja hacer DELETE sin WHERE desde la web
  insert into _elig
    select p.id, p.position, s.value, s.avg_points
      from players p join player_stats s on s.id = p.id
     where p.active and p.status not in ('lesionado','sancionado')
       and s.avg_points < v_star and s.games_played >= 2
       and p.id is distinct from v_self
       and p.away_round is distinct from next_round_id()
       and p.team in (select t.id from teams t where team_can_score(t.id, now()))
       -- con copias libres en su liga, dejando una para quien gane la puja de hoy
       and copies_of(p.id, v_league) + (exists (select 1 from market_days m where m.day = market_day() and m.league_id = v_league
                                           and m.player_id = p.id))::int < v_copies;
  -- Si no quedan bastantes, se reparte sin mirar las copias ni los partidos: nadie se queda sin equipo al entrar
  if (select count(*) from _elig) < 5 then
    insert into _elig
      select p.id, p.position, s.value, s.avg_points
        from players p join player_stats s on s.id = p.id
       where p.active and p.status not in ('lesionado','sancionado')
         and s.avg_points < v_star and s.games_played >= 2
         and p.id is distinct from v_self
         and not exists (select 1 from _elig e where e.id = p.id);
  end if;

  -- El azar depende de la persona, no del momento: salir y volver a entrar no sirve para buscar un reparto mejor
  v_bypos := (select count(distinct position) from _elig where position is not null) = 5;

  loop
    v_try := v_try + 1;
    if v_bypos then
      v_ids := array(
        select (select e.id from _elig e where e.position = t.pos order by md5(p_id::text || v_try || ':' || e.id) limit 1)
          from unnest(v_pos) with ordinality as t(pos, ord) order by t.ord);
    else
      v_ids := array(select id from _elig order by md5(p_id::text || v_try || ':' || id) limit 5);
    end if;
    select coalesce(sum(value), 0) into v_total from _elig where id = any(v_ids);
    exit when v_total <= v_max or v_try >= 200;
  end loop;

  if v_total > v_max then
    v_ids := array(select id from _elig order by value limit 5);
  end if;

  delete from lineup where participant_id = p_id;
  for i in 1 .. coalesce(array_length(v_ids, 1), 0) loop
    if v_ids[i] is not null then
      insert into lineup (participant_id, slot, player_id, initial) values (p_id, i, v_ids[i], true);
    end if;
  end loop;

  select l.slot into v_cap from lineup l join player_stats s on s.id = l.player_id
   where l.participant_id = p_id order by s.avg_points desc limit 1;
  update lineup set captain = (slot = v_cap) where participant_id = p_id;
end $$;

-- Empieza a jugar en la liga en la que acaba de entrar: saldo inicial y equipo nuevo.
-- Si entra con la jornada en juego, su quinteto cuenta para esa jornada, salvo que ya tuviera la foto
-- hecha con el equipo de otra liga: en cada jornada puntúa un solo equipo.
create or replace function start_team(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_round int; v_league int := (select league_id from participants where id = p_id);
begin
  update participants set balance = setting_num('start_balance') where id = p_id;
  perform ensure_market(v_league);
  perform draw_initial_team(p_id);
  perform log_lineup(p_id, 'registro');
  v_round := current_locked_round();
  if v_round is not null and exists (select 1 from round_snapshots where round_id = v_round) then
    insert into round_lineups (round_id, participant_id, slot, player_id, captain, league_id)
      select v_round, p_id, s.slot, l.player_id, coalesce(l.captain, false), v_league
        from generate_series(1,5) as s(slot)
        left join lineup l on l.participant_id = p_id and l.slot = s.slot
    on conflict do nothing;
  end if;
end $$;

-- Movimientos de dinero del equipo de ahora: al cambiar de liga se empieza de cero
create or replace function team_since(p participants) returns timestamptz
language sql stable as $$
  select case when p.league_id is null then 'infinity'::timestamptz else coalesce(p.league_joined, '-infinity'::timestamptz) end
$$;

-- ---------------------------------------------------------------------
-- Enlace participante ↔ jugador del club
-- ---------------------------------------------------------------------
create extension if not exists fuzzystrmatch with schema extensions;

-- Dos palabras (ya sin acentos ni mayúsculas) «son la misma» si son iguales o, en palabras
-- de 4 letras o más, si solo cambia una letra (Martines/Martinez, Marc/Mark).
-- En las cortas no, para no confundir nombres como Pau y Pol.
create or replace function word_close(x text, y text) returns boolean
language sql immutable set search_path = public, extensions as $$
  select x = y or (least(length(x), length(y)) >= 4 and levenshtein(x, y) <= 1)
$$;

-- Parecido entre un nombre escrito (w) y el de un jugador (a), ya normalizados y en palabras:
-- 4 = idéntico; 3 = mismo nombre y algún apellido (con una letra de margen);
-- 2 = ha escrito una sola palabra y es uno de sus apellidos («Quintana», «Barba»);
-- 1 = mismo nombre y el apellido escrito a medias («Marc Bi» → Marc Biesa; Marc, 22/12); 0 = no es él.
-- Si escribe nombre y apellido, coincidir solo en uno de los dos no cuenta (Pau Garcia ≠ Laia Garcia).
create or replace function name_score(a text[], w text[]) returns int
language sql immutable set search_path = public, extensions as $$
  select case
    when a = w then 4
    when cardinality(a) > 1 and cardinality(w) > 1 and word_close(a[1], w[1])
         and exists (select 1 from unnest(a[2:]) x, unnest(w[2:]) y where word_close(x, y)) then 3
    when cardinality(a) > 1 and cardinality(w) = 1 and length(w[1]) >= 3
         and exists (select 1 from unnest(a[2:]) x where word_close(x, w[1])) then 2
    when cardinality(a) > 1 and cardinality(w) > 1 and word_close(a[1], w[1])
         and exists (select 1 from unnest(a[2:]) x, unnest(w[2:]) y
                      where length(y) >= 2 and left(x, length(y)) = y) then 1
    else 0 end
$$;

-- Jugadores del club que podrían ser quien se registra con este nombre
-- (solo los que aún no tienen cuenta enlazada). La web pregunta «¿Eres tú?».
create or replace function find_players_for_name(p_name text) returns json
language sql stable security definer set search_path = public as $$
  with q as (select regexp_split_to_array(norm_name(p_name), ' ') as w),
  c as (
    select p.id, p.team, p.dorsal, p.display_name,
           greatest(name_score(regexp_split_to_array(norm_name(p.display_name), ' '), q.w),
                    name_score(regexp_split_to_array(norm_name(coalesce(p.bh_name, p.display_name)), ' '), q.w)) as score
      from players p cross join q
     where p.active and norm_name(p_name) <> ''
       and not exists (select 1 from participants pa where pa.player_id = p.id))
  select coalesce(json_agg(json_build_object('id', id, 'team', team, 'dorsal', dorsal,
                                             'display_name', display_name, 'score', score)
                           order by score desc, display_name), '[]'::json)
    from (select * from c where score > 0 order by score desc, display_name limit 6) t
$$;

-- ---------------------------------------------------------------------
-- Registro, entrada y estado del participante
-- p_player_id: null = enlazar solo si el nombre es idéntico; 0 = no es jugador del club;
-- otro número = el jugador que ha elegido en «¿Eres tú?».
-- ---------------------------------------------------------------------
drop function if exists register(text, text);
create or replace function register(p_name text, p_pin text, p_player_id int default null) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_name   text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_key    text;
  v_words  text[];
  v_player int;
  v_id     uuid;
  v_token  uuid;
  v_admin  boolean;
begin
  if coalesce(p_pin, '') !~ '^\d{4}$' then
    raise exception 'El PIN tiene que tener 4 cifras.';
  end if;

  -- Si ha elegido su ficha en «¿Eres tú?», la cuenta se queda con el nombre completo del jugador
  -- (aunque haya escrito solo el apellido o con alguna falta).
  if p_player_id > 0 then
    select id, display_name into v_player, v_name from players where id = p_player_id and active;
    if not found then raise exception 'Ese jugador no existe.'; end if;
    if exists (select 1 from participants where player_id = p_player_id) then
      raise exception 'Ese jugador ya tiene una cuenta enlazada. Si eres tú, avisa a un administrador.';
    end if;
  end if;

  v_key := norm_name(v_name);
  v_words := regexp_split_to_array(v_key, ' ');
  if coalesce(array_length(v_words, 1), 0) < 2 or length(v_words[1]) < 2 or length(v_words[2]) < 2 then
    raise exception 'Escribe tu nombre y tu primer apellido (por ejemplo, Pol Roldan).';
  end if;
  if exists (select 1 from participants where name_key = v_key) then
    raise exception 'Ya hay alguien apuntado con ese nombre. Si eres tú, entra con tu PIN.';
  end if;

  perform ensure_snapshots();
  perform game_lock();

  if p_player_id is null then
    select id into v_player from players
     where active and (norm_name(display_name) = v_key or norm_name(bh_name) = v_key)
       and not exists (select 1 from participants pa where pa.player_id = players.id)
     limit 1;
  end if;

  v_admin := v_key in (select jsonb_array_elements_text(setting_json('admins')));

  insert into participants (name, name_key, pin_hash, is_admin, player_id, balance)
  values (v_name, v_key,
          crypt(p_pin, gen_salt('bf')),
          v_admin,
          case when v_admin then null else v_player end, setting_num('start_balance'))
  returning id into v_id;

  -- El equipo se reparte al entrar en una liga (create_league y join_league, en 07)
  insert into sessions (participant_id) values (v_id) returning token into v_token;
  return json_build_object('token', v_token);
end $$;

-- Devuelve {error} en vez de fallar para que se guarde el contador de intentos
create or replace function login(p_name text, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare p participants; v_token uuid;
begin
  select * into p from participants where name_key = norm_name(p_name);
  if not found then
    return json_build_object('error', 'No hay nadie apuntado con ese nombre. Si es tu primera vez, pulsa «Soy nuevo».');
  end if;
  if p.locked_until is not null and p.locked_until > now() then
    return json_build_object('error', 'Demasiados intentos fallidos. Prueba otra vez dentro de 15 minutos o pide a un administrador que te cambie el PIN.');
  end if;
  if p.pin_hash <> crypt(coalesce(p_pin, ''), p.pin_hash) then
    update participants
       set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
           locked_until  = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else null end
     where id = p.id;
    return json_build_object('error', 'PIN incorrecto.');
  end if;
  update participants set failed_logins = 0, locked_until = null where id = p.id;
  insert into sessions (participant_id) values (p.id) returning token into v_token;
  return json_build_object('token', v_token);
end $$;

create or replace function logout(p_token uuid) returns void
language sql security definer set search_path = public as $$
  delete from sessions where token = p_token
$$;

create or replace function me(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_day date;
begin
  p := auth(p_token);
  perform ensure_snapshots();
  select * into p from participants where id = p.id;  -- al ponerse al día ha podido ganar una puja
  v_day := market_day();
  return (jsonb_build_object(
    'id', p.id, 'name', p.name, 'is_admin', p.is_admin,
    'player_id', p.player_id, 'balance', p.balance,
    'lineup', coalesce((
      select json_agg(json_build_object(
               'slot', l.slot, 'player_id', l.player_id, 'captain', l.captain,
               'sell_locked', (not l.initial and l.acquired_at >= market_open_ts(v_day)))
             order by l.slot)
        from lineup l where l.participant_id = p.id), '[]'::json),
    'market', coalesce((select json_agg(m.player_id order by md5(v_day::text || ':' || m.player_id::text))
                          from market_days m join players pl on pl.id = m.player_id
                         where m.day = v_day and m.league_id = p.league_id and pl.active), '[]'::json),
    'market_day', v_day,
    'next_market', market_open_ts(v_day + 1),
    'locked_round', current_locked_round(),
    -- El quinteto que puntúa en la jornada en juego (la foto hecha al cerrarse)
    'locked_lineup', coalesce((
      select json_agg(json_build_object('slot', rl.slot, 'player_id', rl.player_id, 'captain', rl.captain) order by rl.slot)
        from round_lineups rl where rl.participant_id = p.id and rl.round_id = current_locked_round()), '[]'::json),
    -- Jugadores que tenía y que han dejado el club en las últimas 2 semanas (se le vendieron solos)
    'retired_sales', coalesce((
      select json_agg(json_build_object('player_id', t.player_id, 'amount', t.amount, 'at', t.at) order by t.at desc)
        from transactions t where t.participant_id = p.id and t.kind = 'baja' and t.at >= team_since(p) and t.at > now() - interval '14 days'), '[]'::json),
    'server_time', now()
  ) || me_extra(p.id))::json;   -- pujas, ofertas, liga, porra, logros y voto (07)
end $$;

-- ---------------------------------------------------------------------
-- Guardar plantilla: ventas, posiciones y capitán en un solo paso. Desde el 22/12 no se ficha
-- aquí: los fichajes van por pujas (place_bid) o por ofertas (make_offer), en 07.
-- p_slots = [{"slot":1,"player_id":12,"captain":true}, ... 5 elementos]
-- ---------------------------------------------------------------------
create or replace function save_team(p_token uuid, p_slots jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare
  p        participants;
  v_day    date := market_day();
  v_open   timestamptz;
  v_ids    int[];
  v_bal    numeric;
  v_old    record;
  v_pid    int;
  v_val    numeric;
  v_oldj   jsonb;
begin
  p := auth(p_token);
  -- Con una jornada en juego también se puede cambiar la plantilla: antes de tocar nada se
  -- asegura la foto de esa jornada, que es la que puntúa. Lo que se guarde aquí vale para la siguiente.
  perform ensure_snapshots();
  perform game_lock();
  select * into p from participants where id = p.id;
  v_open := market_open_ts(v_day);
  if p.league_id is null then raise exception 'Para jugar, primero entra en una liga o crea la tuya.'; end if;

  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) <> 5 then
    raise exception 'Plantilla no válida.';
  end if;
  if (select count(distinct (e->>'slot')::int) from jsonb_array_elements(p_slots) e
       where (e->>'slot')::int between 1 and 5) <> 5 then
    raise exception 'Plantilla no válida.';
  end if;

  v_ids := array(select (e->>'player_id')::int from jsonb_array_elements(p_slots) e
                  where coalesce(e->>'player_id', '') <> '');
  if cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x) then
    raise exception 'Un jugador no puede estar dos veces en el quinteto.';
  end if;
  if cardinality(v_ids) > 0 and (select count(*) from jsonb_array_elements(p_slots) e
       where coalesce(e->>'player_id','') <> '' and coalesce((e->>'captain')::boolean, false)) <> 1 then
    raise exception 'Elige un capitán entre tus jugadores.';
  end if;
  if p.player_id is not null and p.player_id = any(v_ids) then
    raise exception 'Nadie puede tenerse a sí mismo: no puedes ficharte.';
  end if;

  v_bal := p.balance;

  -- Nadie nuevo por aquí. También pasa si la app estaba abierta mientras se resolvían las pujas.
  foreach v_pid in array v_ids loop
    if not exists (select 1 from lineup where participant_id = p.id and player_id = v_pid) then
      raise exception 'Tu quinteto ha cambiado mientras tenías la app abierta. Revísalo y vuelve a guardar.';
    end if;
  end loop;

  -- Ventas: los que estaban y ya no están
  for v_old in select l.*, pl.display_name from lineup l join players pl on pl.id = l.player_id
                where l.participant_id = p.id and not (l.player_id = any(v_ids)) loop
    if not v_old.initial and v_old.acquired_at >= v_open then
      raise exception 'No puedes vender a % hasta que abra el próximo mercado (12:00).', v_old.display_name;
    end if;
    v_val := player_value(v_old.player_id);
    v_bal := v_bal + v_val;
    insert into transactions (participant_id, kind, player_id, amount) values (p.id, 'venta', v_old.player_id, v_val);
  end loop;

  -- Guardar manteniendo la fecha de fichaje de los que siguen
  select jsonb_object_agg(player_id::text, jsonb_build_object('acq', acquired_at, 'ini', initial))
    into v_oldj from lineup where participant_id = p.id;
  v_oldj := coalesce(v_oldj, '{}'::jsonb);

  delete from lineup where participant_id = p.id;
  insert into lineup (participant_id, slot, player_id, captain, acquired_at, initial)
    select p.id, (e->>'slot')::int, (e->>'player_id')::int,
           coalesce((e->>'captain')::boolean, false),
           coalesce((v_oldj -> (e->>'player_id') ->> 'acq')::timestamptz, now()),
           coalesce((v_oldj -> (e->>'player_id') ->> 'ini')::boolean, false)
      from jsonb_array_elements(p_slots) e
     where coalesce(e->>'player_id', '') <> '';

  update participants set balance = v_bal where id = p.id;
  perform log_lineup(p.id, 'guardado');
  return me(p_token);
end $$;

-- ---------------------------------------------------------------------
-- Clasificación y quintetos de los demás. Desde el 29/12 (Quintana) también se ve el que tienen guardado ahora
-- ---------------------------------------------------------------------
-- p_league null = la general: todo el club, con todos sus puntos. Si no, los de esa liga privada, con los
-- puntos hechos en ella.
create or replace function ranking_json(p_league int) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(r order by r.total desc, r.name), '[]'::json) from (
    select p.id, p.name, p.player_id,
           coalesce((select sum(points) from round_results rr where rr.participant_id = p.id
                        and (p_league is null or rr.league_id = p_league)), 0) as total,
           (select rr.points from round_results rr join rounds ro on ro.id = rr.round_id
             where rr.participant_id = p.id and (p_league is null or rr.league_id = p_league) order by ro.week_start desc limit 1) as last,
           coalesce((select sum(player_value(l.player_id)) from lineup l where l.participant_id = p.id), 0) as team_value
      from participants p
     where not p.is_admin and case when p_league is null then p.league_id is not null or exists (select 1 from round_results x where x.participant_id = p.id)
                                      else p.league_id = p_league end) r
$$;

create or replace function get_ranking() returns json
language sql stable security definer set search_path = public as $$ select ranking_json(null) $$;

create or replace function get_participant(p_id uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_round int; v_name text; v_league int;
begin
  select name, league_id into v_name, v_league from participants where id = p_id;
  if not found then raise exception 'Participante no encontrado.'; end if;
  select rl.round_id into v_round from round_lineups rl join rounds r on r.id = rl.round_id
   where rl.participant_id = p_id order by r.week_start desc limit 1;
  return json_build_object(
    'name', v_name,
    'league_id', v_league,   -- las ofertas son solo entre los de una misma liga
    'round_id', v_round,
    'lineup', coalesce((select json_agg(json_build_object('slot', slot, 'player_id', player_id, 'captain', captain) order by slot)
                 from round_lineups where round_id = v_round and participant_id = p_id), '[]'::json),
    -- Su quinteto guardado ahora mismo, con los huecos: por estos jugadores se le pueden hacer ofertas
    'now', (select json_agg(json_build_object('slot', s.slot, 'player_id', l.player_id, 'captain', coalesce(l.captain, false)) order by s.slot)
              from generate_series(1, 5) as s(slot)
              left join lineup l on l.participant_id = p_id and l.slot = s.slot),
    'achievements', achievements_json(p_id));
end $$;

-- ---------------------------------------------------------------------
-- Panel de administrador
-- ---------------------------------------------------------------------
create or replace function admin_save_player(p_token uuid, p_id int, p_display text,
  p_position text, p_status text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  update players set display_name = coalesce(nullif(trim(p_display), ''), display_name),
                     position = nullif(p_position, ''),
                     status = coalesce(nullif(p_status, ''), status),
                     active = coalesce(p_active, active)
   where id = p_id;
end $$;

-- Dar de baja a un jugador que ha dejado el club (o recuperarlo).
-- No se borra: sus partidos y los puntos ya repartidos se quedan. Deja de salir en el mercado,
-- en Jugadores y en el reparto inicial, y quien lo tenga en el quinteto lo vende solo a su valor.
create or replace function admin_retire_player(p_token uuid, p_id int, p_retire boolean) returns json
language plpgsql security definer set search_path = public as $$
declare r record; v_val numeric; v_n int := 0;
begin
  perform require_admin(p_token);
  perform ensure_snapshots();   -- la jornada en juego puntúa con la foto hecha al cerrarse
  if not exists (select 1 from players where id = p_id) then raise exception 'Ese jugador no existe.'; end if;
  if not coalesce(p_retire, false) then
    update players set active = true where id = p_id;
    return json_build_object('sold', 0);
  end if;
  perform game_lock();
  update players set active = false where id = p_id;
  update bids set status = 'anulada', note = 'Ha dejado el club', resolved_at = now() where player_id = p_id and status = 'abierta';
  update offers set status = 'anulada', answered_at = now() where player_id = p_id and status = 'abierta';
  v_val := player_value(p_id);
  for r in select participant_id, captain from lineup where player_id = p_id loop
    delete from lineup where participant_id = r.participant_id and player_id = p_id;
    update participants set balance = balance + v_val where id = r.participant_id;
    insert into transactions (participant_id, kind, player_id, amount) values (r.participant_id, 'baja', p_id, v_val);
    perform fix_captain(r.participant_id);   -- si era el capitán, pasa al de mejor media (07)
    perform log_lineup(r.participant_id, 'baja');
    v_n := v_n + 1;
  end loop;
  return json_build_object('sold', v_n, 'value', v_val);
end $$;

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

create or replace function admin_add_player(p_token uuid, p_team text, p_dorsal text,
  p_name text, p_position text) returns int
language plpgsql security definer set search_path = public as $$
declare v_id int; v_old players;
begin
  perform require_admin(p_token);
  if coalesce(trim(p_dorsal), '') = '' or coalesce(trim(p_name), '') = '' then raise exception 'Escribe el dorsal y el nombre.'; end if;
  select * into v_old from players where team = p_team and dorsal = trim(p_dorsal);
  if found then
    raise exception 'El dorsal % de ese equipo ya es de %.', trim(p_dorsal), v_old.display_name || case when v_old.active then '' else ', que está de baja' end;
  end if;
  insert into players (team, dorsal, bh_name, display_name, position)
  values (p_team, trim(p_dorsal), null, trim(p_name), nullif(p_position, ''))
  returning id into v_id;
  return v_id;
end $$;

-- Un resultado como se escribe aquí («68-73», primero nuestros puntos): ¿se ha ganado? null si no hay resultado
create or replace function result_win(p_result text) returns boolean
language sql immutable as $$
  select case when p_result ~ '^\s*\d+\s*-\s*\d+\s*$'
              then split_part(p_result, '-', 1)::int > split_part(p_result, '-', 2)::int end
$$;

-- Crea o edita un partido del calendario y lo asigna a su jornada fantasy.
-- Si ya tiene acta, el resultado, el rival y la victoria pasan también a las estadísticas de los jugadores.
create or replace function admin_save_match(p_token uuid, p_id int, p_team text, p_league_j int,
  p_date date, p_time time, p_home boolean, p_rival text, p_venue text, p_result text,
  p_postponed boolean) returns int
language plpgsql security definer set search_path = public as $$
declare v_id int; v_round int; v_old matches; v_dup matches; v_frozen boolean;
begin
  perform require_admin(p_token);
  perform ensure_snapshots();   -- las pujas y el cierre que ya tocaban van antes que el cambio
  if coalesce(p_league_j, 0) < 1 then raise exception 'Escribe el número de jornada de su liga.'; end if;
  if p_result is not null and result_win(p_result) is null then
    raise exception 'El resultado se escribe así: 68-73, primero nuestros puntos.';
  end if;
  select * into v_dup from matches where team = p_team and league_j = p_league_j and id is distinct from p_id;
  if found then
    raise exception 'Ese equipo ya tiene la J% en el calendario (contra %). Búscala en la lista y pulsa «Editar».', p_league_j, coalesce(v_dup.rival, 'rival por confirmar');
  end if;
  v_round := case when coalesce(p_postponed, false) then null else round_for_date(p_date) end;
  if p_id is null then
    insert into matches (team, league_j, round_id, match_date, match_time, home, rival, venue, result, postponed)
    values (p_team, p_league_j, v_round, p_date, p_time, p_home, p_rival, p_venue, p_result, coalesce(p_postponed, false))
    returning id into v_id;
  else
    select * into v_old from matches where id = p_id;
    if not found then raise exception 'Ese partido ya no existe.'; end if;
    v_frozen := exists (select 1 from games where team = v_old.team and league_j = v_old.league_j and frozen_points is not null);
    if v_frozen and (v_old.team <> p_team or v_old.league_j <> p_league_j or v_old.round_id is distinct from v_round) then
      raise exception 'Ese partido ya está puntuado: no se puede cambiar de equipo ni de jornada.';
    end if;
    if v_old.team <> p_team and exists (select 1 from games where team = v_old.team and league_j = v_old.league_j) then
      raise exception 'Ese partido ya tiene acta: no se le puede cambiar el equipo.';
    end if;
    update games set league_j = p_league_j where team = v_old.team and league_j = v_old.league_j and v_old.league_j <> p_league_j;
    update matches set team = p_team, league_j = p_league_j, round_id = v_round,
      match_date = p_date, match_time = p_time, home = p_home, rival = p_rival,
      venue = p_venue, result = p_result, postponed = coalesce(p_postponed, false)
     where id = p_id returning id into v_id;
  end if;
  -- Las estadísticas de ese partido pasan a su jornada, con su resultado (si no está ya puntuada)
  update games g set round_id = v_round, home = p_home, rival = p_rival,
         score = coalesce(p_result, g.score), win = coalesce(result_win(p_result), g.win)
   where g.team = p_team and g.league_j = p_league_j and g.frozen_points is null;
  return v_id;
end $$;

-- Borra un partido y las estadísticas que tuviera: si no, seguirían dando puntos
create or replace function admin_delete_match(p_token uuid, p_id int) returns void
language plpgsql security definer set search_path = public as $$
declare v_m matches;
begin
  perform require_admin(p_token);
  perform ensure_snapshots();
  select * into v_m from matches where id = p_id;
  if exists (select 1 from games where team = v_m.team and league_j = v_m.league_j and frozen_points is not null) then
    raise exception 'Ese partido ya está puntuado y no se puede borrar.';
  end if;
  delete from games where team = v_m.team and league_j = v_m.league_j;
  delete from matches where id = p_id;
end $$;

-- Una casilla del acta: vacía cuenta como 0
create or replace function stat_num(e jsonb, k text) returns int
language sql immutable as $$ select coalesce(nullif(trim(e->>k), '')::int, 0) $$;

-- Estadísticas metidas a mano (Júnior, o corregir cualquier partido)
-- p_rows = [{"player_id":1,"played":true,"pts":10,"triples":1,"tl_missed":2,"fouls":3}, ...]
create or replace function admin_save_manual_stats(p_token uuid, p_team text, p_league_j int,
  p_win boolean, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_m matches; v_has boolean; e jsonb; v_win boolean;
begin
  perform require_admin(p_token);
  perform ensure_snapshots();   -- las pujas de las 12:00 se resuelven con los valores de antes del acta
  select * into v_m from matches where team = p_team and league_j = p_league_j;
  if not found then raise exception 'Primero crea el partido en el calendario.'; end if;
  if exists (select 1 from games where team = p_team and league_j = p_league_j and frozen_points is not null) then
    raise exception 'Ese partido ya está puntuado: su acta no se puede cambiar.';
  end if;
  v_win := coalesce(result_win(v_m.result), p_win, false);   -- si hay resultado, manda el resultado
  for e in select * from jsonb_array_elements(p_rows) loop
    continue when not coalesce((e->>'played')::boolean, false);
    if least(stat_num(e, 'pts'), stat_num(e, 'triples'), stat_num(e, 'tl_missed'), stat_num(e, 'fouls')) < 0
       or stat_num(e, 'fouls') > 5 or stat_num(e, 'triples') * 3 > stat_num(e, 'pts') then
      raise exception 'Revisa los datos de %: las faltas son como mucho 5 y los triples no pueden sumar más que sus puntos.',
        (select display_name from players where id = (e->>'player_id')::int);
    end if;
  end loop;
  select has_pm_min into v_has from teams where id = p_team;
  for e in select * from jsonb_array_elements(p_rows) loop
    if not coalesce((e->>'played')::boolean, false) then
      delete from games where player_id = (e->>'player_id')::int and league_j = p_league_j
                          and frozen_points is null;
      continue;
    end if;
    insert into games (player_id, team, league_j, round_id, played, pts, triples, tl_missed, fouls,
                       plus_minus, minutes, win, home, rival, score, source)
    values ((e->>'player_id')::int, p_team, p_league_j, v_m.round_id, true,
            stat_num(e, 'pts'), stat_num(e, 'triples'), stat_num(e, 'tl_missed'), stat_num(e, 'fouls'),
            case when v_has then nullif(e->>'plus_minus','')::int end,
            case when v_has then nullif(e->>'minutes','')::int end,
            v_win, v_m.home, v_m.rival, v_m.result, 'manual')
    on conflict (player_id, league_j) do update set
      played = true, pts = excluded.pts, triples = excluded.triples, tl_missed = excluded.tl_missed,
      fouls = excluded.fouls, plus_minus = excluded.plus_minus, minutes = excluded.minutes,
      win = excluded.win, home = excluded.home, rival = excluded.rival, score = excluded.score,
      round_id = excluded.round_id, source = 'manual', updated_at = now()
    where games.frozen_points is null;
  end loop;
end $$;

-- Ajuste manual de puntos de un partido, con motivo visible para todos
create or replace function admin_adjust_game(p_token uuid, p_game int, p_adj numeric, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  if coalesce(p_adj, 0) <> 0 and coalesce(trim(p_reason), '') = '' then
    raise exception 'Escribe el motivo del ajuste: lo verá todo el mundo.';
  end if;
  update games set adj = coalesce(p_adj, 0), adj_reason = nullif(trim(p_reason), ''), updated_at = now()
   where id = p_game and frozen_points is null;
  if not found then raise exception 'Ese partido ya está puntuado y no se puede cambiar.'; end if;
end $$;

-- Cambia la hora de cierre (null = automática). Si la jornada ya estaba cerrada y la hora nueva aún no ha
-- llegado, se vuelve a abrir: se borra la foto de los quintetos y se hará otra a esa hora.
create or replace function admin_set_lock(p_token uuid, p_round int, p_lock timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  perform ensure_snapshots();
  perform game_lock();
  if exists (select 1 from rounds where id = p_round and status = 'scored') then
    raise exception 'Esa jornada ya está puntuada.';
  end if;
  update rounds set lock_override = p_lock where id = p_round;
  if round_lock_ts(p_round, p_lock) > now() then
    delete from round_lineups where round_id = p_round;
    delete from round_snapshots where round_id = p_round;
  end if;
end $$;

-- Puntúa una jornada: paga el premio y suma los puntos a la clasificación
create or replace function admin_score_round(p_token uuid, p_round int) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_r      rounds_v;
  v_w      jsonb := setting_json('weights');
  v_prize  numeric := setting_num('prize_per_point');
  v_empty  numeric := setting_num('empty_slot');
  v_part   uuid;
  v_league int;
  v_detail jsonb;
  v_total  numeric;
  v_nempty int;
  v_money  numeric;
  v_count  int := 0;
begin
  perform require_admin(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select * into v_r from rounds_v where id = p_round;
  if not found then raise exception 'Jornada no encontrada.'; end if;
  if v_r.status = 'scored' then raise exception 'Esta jornada ya está puntuada.'; end if;
  if not exists (select 1 from round_snapshots where round_id = p_round) then
    raise exception 'La jornada todavía no ha llegado a la hora de bloqueo.';
  end if;

  update games set frozen_points = calc_points(played, pts, triples, tl_missed, fouls,
                                               plus_minus, minutes, win, adj, v_w)
   where round_id = p_round;

  for v_part, v_league in select distinct participant_id, league_id from round_lineups where round_id = p_round loop
    select coalesce(jsonb_agg(jsonb_build_object(
             'slot', rl.slot, 'player_id', rl.player_id, 'captain', rl.captain,
             'points', coalesce(pp.pts, 0),
             'played', pp.pts is not null) order by rl.slot), '[]'::jsonb),
           coalesce(sum(case when rl.player_id is null then 0
                        else coalesce(pp.pts, 0) * case when rl.captain then 2 else 1 end end), 0),
           count(*) filter (where rl.player_id is null)
      into v_detail, v_total, v_nempty
      from round_lineups rl
      left join lateral (select sum(g.frozen_points) as pts from games g
                          where g.round_id = p_round and g.player_id = rl.player_id) pp on true
     where rl.round_id = p_round and rl.participant_id = v_part;

    v_total := v_total + v_nempty * v_empty;
    -- El premio es para el equipo que jugó: si después ha cambiado de liga, suma los puntos pero no cobra
    v_money := case when exists (select 1 from participants where id = v_part and league_id = v_league)
                    then round(v_total * v_prize, 3) else 0 end;

    insert into round_results (round_id, participant_id, points, empty_slots, money, detail, league_id)
    values (p_round, v_part, v_total, v_nempty, v_money, v_detail, v_league);
    update participants set balance = greatest(0, balance + v_money) where id = v_part;
    insert into transactions (participant_id, kind, amount) values (v_part, 'premio', v_money);
    v_count := v_count + 1;
  end loop;

  update rounds set status = 'scored', weights = v_w, scored_at = now() where id = p_round;
  perform pay_picks(p_round);      -- porra
  perform award_round(p_round);    -- logros
  return json_build_object('participants', v_count);
end $$;

create or replace function admin_set_setting(p_token uuid, p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  if p_key not in ('weights','start_balance','prize_per_point','value_base','value_per_point',
                   'value_min','value_max','value_games','value_min_games','value_fill',
                   'star_avg','initial_max_value','empty_slot','market_size',
                   'market_hour','lock_hours','copies_share','copies_min','offer_max',
                   'porra_win','porra_margin','porra_range') then
    raise exception 'Ajuste no permitido.';
  end if;
  update settings set value = p_value where key = p_key;
end $$;

-- ---------------------------------------------------------------------
-- Datos que pone cada jugador en su propia ficha (encargo de Marc, 20/12)
-- Solo la ficha enlazada a su cuenta, nunca la de otro. Se apunta cada cambio en player_edits.
-- p_field: position (BASE, ESCOLTA, ALERO, ALA-PIVOT, PIVOT o null), status (disponible, duda,
-- lesionado, sancionado) o photo (data URL pequeña, o null para quitarla). Todos pueden subir la suya;
-- la de un menor (Júnior, cadetes) solo sale si la sube él mismo (decisión de Marc, 22/12).
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Control de participantes (panel de administrador)
-- ---------------------------------------------------------------------

-- Apunta en el historial cómo ha quedado el quinteto de un participante y su saldo
create or replace function log_lineup(p_id uuid, p_source text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into lineup_log (participant_id, source, slots, balance)
  select p_id, p_source,
         coalesce((select jsonb_agg(jsonb_build_object('slot', l.slot, 'player_id', l.player_id, 'captain', l.captain)
                                    order by l.slot)
                     from lineup l where l.participant_id = p_id), '[]'::jsonb),
         pa.balance
    from participants pa where pa.id = p_id;
end $$;

-- Señales de alerta de un participante: [{"code": ..., "text": ...}]. No prueban nada por sí
-- solas; sirven para saber a quién mirar con más calma.
create or replace function participant_flags(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p       participants;
  v_flags jsonb := '[]'::jsonb;
  v_exp   numeric;
  v_n     int;
  v_txt   text;
begin
  select * into p from participants where id = p_id;
  if not found or p.is_admin then return v_flags; end if;

  -- Saldo: el saldo inicial más todos sus movimientos tiene que dar su saldo actual.
  -- Puede tener menos (el saldo nunca baja de 0 al cobrar un premio negativo), pero nunca más.
  v_exp := setting_num('start_balance') + coalesce((select sum(amount) from transactions where participant_id = p_id and at >= team_since(p)), 0);
  if p.balance > v_exp + 0.001 then
    v_flags := v_flags || jsonb_build_object('code', 'saldo', 'text',
      format('Tiene %s M más de lo que sale de sus movimientos.', replace(round(p.balance - v_exp, 2)::text, '.', ',')));
  end if;

  -- Tenerse a sí mismo
  if p.player_id is not null and exists (select 1 from lineup where participant_id = p_id and player_id = p.player_id) then
    v_flags := v_flags || jsonb_build_object('code', 'se_tiene', 'text', 'Se tiene a sí mismo en el quinteto.');
  end if;

  -- Jugador repetido en el quinteto
  if exists (select 1 from lineup where participant_id = p_id group by player_id having count(*) > 1) then
    v_flags := v_flags || jsonb_build_object('code', 'repetido', 'text', 'Tiene un jugador repetido en el quinteto.');
  end if;

  -- Fichajes de jugadores que no estaban en el mercado de ese día
  select count(*) into v_n from transactions t
   where t.participant_id = p_id and t.kind = 'compra'
     and not (t.player_id in (select market_players(market_day(t.at))))
     and exists (select 1 from players pl where pl.id = t.player_id and pl.active);  -- una baja posterior cambia el mercado de días pasados
  if v_n > 0 then
    v_flags := v_flags || jsonb_build_object('code', 'fuera_mercado', 'text',
      format(case when v_n = 1 then '%s fichaje de un jugador que no sale' else '%s fichajes de jugadores que no salen' end || ' en el mercado de ese día. Puede deberse a que después se activó o desactivó algún jugador; compruébalo.', v_n));
  end if;

  -- Vender en el mismo mercado a alguien recién fichado (las reglas no lo dejan)
  select count(*) into v_n from transactions v
   where v.participant_id = p_id and v.kind in ('venta','oferta_venta')
     and exists (select 1 from transactions c where c.participant_id = p_id and c.kind in ('compra','puja','oferta_compra')
                    and c.player_id = v.player_id and c.at < v.at and market_day(c.at) = market_day(v.at));
  if v_n > 0 then
    v_flags := v_flags || jsonb_build_object('code', 'venta_mismo_dia', 'text',
      format(case when v_n = 1 then '%s venta' else '%s ventas' end || ' de un jugador fichado ese mismo día.', v_n));
  end if;

  -- Tratos repetidos con la misma persona, o muy por encima del valor: ¿se pasan dinero?
  select count(*) into v_n from (select 1 from offers o where o.status = 'aceptada' and p_id in (o.buyer, o.seller)
     group by least(o.buyer, o.seller), greatest(o.buyer, o.seller) having count(*) >= 3) x;
  if v_n > 0 then
    v_flags := v_flags || jsonb_build_object('code', 'tratos', 'text', 'Ha cerrado 3 o más ofertas con la misma persona.');
  end if;
  select count(*) into v_n from offers o where o.status = 'aceptada' and p_id in (o.buyer, o.seller) and o.amount >= 1.7 * o.value;
  if v_n > 0 then
    v_flags := v_flags || jsonb_build_object('code', 'oferta_alta', 'text',
      format(case when v_n = 1 then '%s oferta cerrada' else '%s ofertas cerradas' end || ' muy por encima del valor del jugador.', v_n));
  end if;

  -- PIN incorrecto varias veces
  if p.locked_until is not null and p.locked_until > now() then
    v_flags := v_flags || jsonb_build_object('code', 'bloqueado', 'text', 'Cuenta bloqueada 15 minutos por intentos fallidos de PIN.');
  elsif p.failed_logins >= 3 then
    v_flags := v_flags || jsonb_build_object('code', 'intentos', 'text',
      format('%s intentos seguidos con el PIN incorrecto.', p.failed_logins));
  end if;

  -- Muchas sesiones distintas en una semana: ¿cuenta compartida?
  select count(*) into v_n from sessions where participant_id = p_id and last_seen > now() - interval '7 days';
  if v_n >= 4 then
    v_flags := v_flags || jsonb_build_object('code', 'sesiones', 'text',
      format('Ha entrado desde %s sesiones distintas esta semana. ¿Comparte la cuenta?', v_n));
  end if;

  -- Muchos guardados en 24 horas
  select count(*) into v_n from lineup_log where participant_id = p_id and source = 'guardado' and at > now() - interval '24 hours';
  if v_n >= 15 then
    v_txt := format('Ha guardado la plantilla %s veces en las últimas 24 horas.', v_n);
    v_flags := v_flags || jsonb_build_object('code', 'muchos_cambios', 'text', v_txt);
  end if;

  return v_flags;
end $$;

create or replace function admin_list_participants(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  return coalesce((select json_agg(x order by x.is_admin desc, x.name) from (
    select pa.id, pa.name, pa.is_admin, pa.player_id, pa.balance, pa.created_at,
           (select lg.name from leagues lg where lg.id = pa.league_id) as league,
           (select max(s.last_seen) from sessions s where s.participant_id = pa.id) as last_seen,
           coalesce((select sum(player_value(l.player_id)) from lineup l where l.participant_id = pa.id), 0) as team_value,
           coalesce((select sum(rr.points) from round_results rr where rr.participant_id = pa.id), 0) as total,
           (select count(*) from transactions t where t.participant_id = pa.id and t.kind in ('compra','venta','puja','oferta_compra','oferta_venta')) as moves,
           (select count(*) from lineup_log g where g.participant_id = pa.id and g.source = 'guardado') as saves,
           case when pa.league_id is null then 0 else 5 - (select count(*) from lineup l where l.participant_id = pa.id) end as empty_slots,
           participant_flags(pa.id) as flags
      from participants pa) x), '[]'::json);
end $$;

-- Todo lo de un participante: alineación, dinero, movimientos, historial, jornadas y sesiones
create or replace function admin_participant_detail(p_token uuid, p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p participants; v_start numeric := setting_num('start_balance');
begin
  perform require_admin(p_token);
  select * into p from participants where id = p_id;
  if not found then raise exception 'Participante no encontrado.'; end if;
  return json_build_object(
    'id', p.id, 'name', p.name, 'is_admin', p.is_admin, 'player_id', p.player_id,
    'balance', p.balance, 'created_at', p.created_at,
    'league', (select name from leagues where id = p.league_id),
    'failed_logins', p.failed_logins, 'locked_until', p.locked_until,
    'money', (select json_build_object(
        'start', v_start,
        'bought', coalesce(-sum(amount) filter (where kind in ('compra','puja','oferta_compra')), 0),
        'sold', coalesce(sum(amount) filter (where kind in ('venta','baja','oferta_venta')), 0),
        'prizes', coalesce(sum(amount) filter (where kind = 'premio'), 0),
        'porra', coalesce(sum(amount) filter (where kind = 'porra'), 0),
        'expected', v_start + coalesce(sum(amount), 0))
      from transactions where participant_id = p_id and at >= team_since(p)),
    'lineup', coalesce((select json_agg(json_build_object(
        'slot', l.slot, 'player_id', l.player_id, 'captain', l.captain,
        'acquired_at', l.acquired_at, 'initial', l.initial, 'value', player_value(l.player_id)) order by l.slot)
      from lineup l where l.participant_id = p_id), '[]'::json),
    'transactions', coalesce((select json_agg(json_build_object(
        'kind', t.kind, 'player_id', t.player_id, 'amount', t.amount, 'at', t.at) order by t.at desc, t.id desc)
      from transactions t where t.participant_id = p_id), '[]'::json),
    'log', coalesce((select json_agg(json_build_object(
        'at', g.at, 'source', g.source, 'slots', g.slots, 'balance', g.balance) order by g.at desc, g.id desc)
      from (select * from lineup_log where participant_id = p_id order by at desc, id desc limit 200) g), '[]'::json),
    'rounds', coalesce((select json_agg(json_build_object(
        'round_id', r.id, 'week_start', r.week_start,
        'lineup', (select json_agg(json_build_object('slot', rl.slot, 'player_id', rl.player_id, 'captain', rl.captain) order by rl.slot)
                     from round_lineups rl where rl.round_id = r.id and rl.participant_id = p_id),
        'points', rr.points, 'money', rr.money, 'empty_slots', rr.empty_slots) order by r.week_start desc)
      from rounds r left join round_results rr on rr.round_id = r.id and rr.participant_id = p_id
     where exists (select 1 from round_lineups rl where rl.round_id = r.id and rl.participant_id = p_id)), '[]'::json),
    'player_edits', coalesce((select json_agg(json_build_object(
        'at', e.at, 'field', e.field, 'old_value', e.old_value, 'new_value', e.new_value) order by e.at desc)
      from (select * from player_edits where participant_id = p_id order by at desc limit 50) e), '[]'::json),
    'sessions', coalesce((select json_agg(json_build_object('created_at', s.created_at, 'last_seen', s.last_seen) order by s.last_seen desc)
      from (select * from sessions where participant_id = p_id order by last_seen desc limit 20) s), '[]'::json),
    'flags', participant_flags(p_id)
  );
end $$;

create or replace function admin_reset_pin(p_token uuid, p_id uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform require_admin(p_token);
  if coalesce(p_pin, '') !~ '^\d{4}$' then raise exception 'El PIN tiene que tener 4 cifras.'; end if;
  update participants set pin_hash = crypt(p_pin, gen_salt('bf')), failed_logins = 0, locked_until = null
   where id = p_id;
  delete from sessions where participant_id = p_id;
end $$;

-- Vincula a un participante con su ficha de jugador (regla «nadie puede tenerse a sí mismo»)
create or replace function admin_link_player(p_token uuid, p_id uuid, p_player int) returns void
language plpgsql security definer set search_path = public as $$
declare v_val numeric; v_other text;
begin
  perform require_admin(p_token);
  perform ensure_snapshots();
  perform game_lock();
  select name into v_other from participants where player_id = p_player and id <> p_id limit 1;
  if found then raise exception 'Esa ficha ya es de la cuenta de %. Quítasela antes a esa cuenta.', v_other; end if;
  update participants set player_id = p_player where id = p_id;
  update bids set status = 'anulada', note = 'Eres tú', resolved_at = now()
   where participant_id = p_id and player_id = p_player and status = 'abierta';
  if p_player is not null and exists (select 1 from lineup where participant_id = p_id and player_id = p_player) then
    v_val := player_value(p_player);
    delete from lineup where participant_id = p_id and player_id = p_player;
    update participants set balance = balance + v_val where id = p_id;
    insert into transactions (participant_id, kind, player_id, amount) values (p_id, 'venta', p_player, v_val);
    perform fix_captain(p_id);   -- si era el capitán, pasa a serlo el de mejor media (07)
    perform log_lineup(p_id, 'admin');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Importación semanal desde Basquet Hero (solo con la clave de servicio)
-- p_rows = [{"team":"SM","dorsal":"61","name":"David Quintana","league_j":10,
--            "home":true,"rival":"AD TORREFORTA","win":false,"score":"68-73",
--            "pts":5,"triples":1,"tl_missed":0,"fouls":2,"pm":-3,"minutes":21,"nota":6.7}, ...]
-- ---------------------------------------------------------------------
create or replace function import_bh(p_rows jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare e jsonb; v_pid int; v_round int; v_n int := 0;
begin
  for e in select * from jsonb_array_elements(p_rows) loop
    insert into players (team, dorsal, bh_name, display_name)
    values (e->>'team', e->>'dorsal', e->>'name', e->>'name')
    on conflict (team, dorsal) do update set bh_name = excluded.bh_name
    returning id into v_pid;

    insert into matches (team, league_j, home, rival, result)
    values (e->>'team', (e->>'league_j')::int, (e->>'home')::boolean, e->>'rival', e->>'score')
    on conflict (team, league_j) do update set
      result = excluded.result,
      rival  = coalesce(matches.rival, excluded.rival),
      home   = coalesce(matches.home, excluded.home);

    select round_id into v_round from matches
     where team = e->>'team' and league_j = (e->>'league_j')::int;

    insert into games (player_id, team, league_j, round_id, played, pts, triples, tl_missed, fouls,
                       plus_minus, minutes, win, home, rival, score, nota, source)
    values (v_pid, e->>'team', (e->>'league_j')::int, v_round, true,
            (e->>'pts')::int, (e->>'triples')::int, (e->>'tl_missed')::int, (e->>'fouls')::int,
            (e->>'pm')::int, (e->>'minutes')::int, (e->>'win')::boolean,
            (e->>'home')::boolean, e->>'rival', e->>'score', nullif(e->>'nota','')::numeric, 'bh')
    on conflict (player_id, league_j) do update set
      round_id = excluded.round_id, pts = excluded.pts, triples = excluded.triples,
      tl_missed = excluded.tl_missed, fouls = excluded.fouls, plus_minus = excluded.plus_minus,
      minutes = excluded.minutes, win = excluded.win, home = excluded.home,
      rival = excluded.rival, score = excluded.score, nota = excluded.nota, updated_at = now()
    where games.source = 'bh' and games.frozen_points is null;
    v_n := v_n + 1;
  end loop;
  return json_build_object('rows', v_n);
end $$;

-- Últimos cambios que han hecho los jugadores en su ficha (para el panel)
create or replace function admin_player_edits(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform require_admin(p_token);
  return coalesce((select json_agg(json_build_object(
      'at', e.at, 'player_id', e.player_id, 'participant', pa.name,
      'field', e.field, 'old_value', e.old_value, 'new_value', e.new_value) order by e.at desc)
    from (select * from player_edits order by at desc limit 100) e
    left join participants pa on pa.id = e.participant_id), '[]'::json);
end $$;

-- ---------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------
revoke execute on function auth(uuid), require_admin(uuid), draw_initial_team(uuid), start_team(uuid), ensure_market(int),
  round_for_date(date), ensure_snapshots(), import_bh(jsonb),
  log_lineup(uuid, text), participant_flags(uuid)
  from public, anon, authenticated;
grant execute on function import_bh(jsonb) to service_role;

grant execute on function register(text, text, int), find_players_for_name(text),
  login(text, text), logout(uuid), me(uuid),
  save_team(uuid, jsonb), get_ranking(), get_participant(uuid),
  admin_save_player(uuid, int, text, text, text, boolean), admin_set_photo(uuid, int, text),
  admin_add_player(uuid, text, text, text, text), admin_retire_player(uuid, int, boolean),
  admin_save_match(uuid, int, text, int, date, time, boolean, text, text, text, boolean),
  admin_delete_match(uuid, int), admin_save_manual_stats(uuid, text, int, boolean, jsonb),
  admin_adjust_game(uuid, int, numeric, text), admin_set_lock(uuid, int, timestamptz),
  admin_score_round(uuid, int), admin_set_setting(uuid, text, jsonb),
  admin_list_participants(uuid), admin_participant_detail(uuid, uuid), admin_reset_pin(uuid, uuid, text),
  admin_link_player(uuid, uuid, int), set_my_player_info(uuid, text, text), admin_player_edits(uuid)
  to anon, authenticated;
