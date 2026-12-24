-- =====================================================================
-- Fantasy CB Vila-seca · Esquema de base de datos (Supabase / Postgres)
-- Ejecutar entero en Supabase > SQL Editor, una sola vez.
-- Después ejecutar 02_functions.sql y 03_seed.sql.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Ajustes del juego (pesos de la fórmula, economía, horas...)
-- ---------------------------------------------------------------------
create table if not exists settings (
  key   text primary key,
  value jsonb not null
);

insert into settings (key, value) values
  ('weights', '{"pt":0.5,"triple":0.5,"tl_fail":-0.5,"tl_per":2,"foul":-0.5,"foul_free":2,"fouled_out":-2,"pm_per10":0,"played":1,"min20":0,"win":2}'),
  ('start_balance', '10'),          -- millones
  ('prize_per_point', '0.06'),      -- millones por punto (60.000 €)
  ('value_base', '1'),              -- millones
  ('value_per_point', '0.8'),       -- millones por punto de media de los últimos partidos
  ('value_games', '5'),             -- partidos que cuentan para el valor
  ('value_min_games', '3'),         -- con menos partidos, los que faltan cuentan como...
  ('value_fill', '3'),              -- ...estos puntos (lo normal en la liga)
  ('value_min', '0.5'),             -- valor mínimo de un jugador
  ('value_max', '10'),              -- valor máximo de un jugador
  ('star_avg', '7.5'),              -- media a partir de la cual es estrella
  ('initial_max_value', '25'),      -- valor máximo del quinteto inicial
  ('empty_slot', '-4'),             -- puntos por hueco vacío
  ('market_size', '7'),
  ('market_hour', '12'),            -- hora de renovación del mercado (España)
  ('lock_hours', '12'),             -- horas antes del primer partido
  ('admins', '["admin fantasy"]')   -- cuenta solo de administración: no juega ni puntúa
on conflict (key) do nothing;

-- Primera semana de la liga fantasy (Marc, 21/12): los partidos de antes no son jornada fantasy,
-- pero cuentan para la media y el valor de los jugadores.
insert into settings (key, value) values ('season_start', '"2027-01-04"') on conflict (key) do nothing;

-- Pujas, ofertas y porra (acordado por los tres el 22/12). Copias: un jugador lo puede tener como mucho
-- uno de cada copies_share participantes (redondeando hacia arriba), y nunca menos de copies_min.
insert into settings (key, value) values
  ('copies_share', '3'), ('copies_min', '2'),
  ('offer_max', '2'),              -- una oferta va de 1 a offer_max veces el valor del jugador
  ('porra_win', '0.2'),            -- millones por acertar quién gana
  ('porra_margin', '0.3'),         -- millones más por acertar la diferencia (con 3 puntos de margen)
  ('porra_range', '3')
on conflict (key) do nothing;

create or replace function setting_num(k text) returns numeric
language sql stable as $$ select (value #>> '{}')::numeric from settings where key = k $$;

create or replace function setting_json(k text) returns jsonb
language sql stable as $$ select value from settings where key = k $$;

-- Normaliza nombres: minúsculas, sin acentos, espacios simples
create or replace function norm_name(t text) returns text
language sql immutable as $$
  select lower(trim(regexp_replace(
    translate(coalesce(t,''),
      'ÁÀÄÂáàäâÉÈËÊéèëêÍÌÏÎíìïîÓÒÖÔóòöôÚÙÜÛúùüûÑñÇç·',
      'AAAAaaaaEEEEeeeeIIIIiiiiOOOOooooUUUUuuuuNnCc.'),
    '\s+', ' ', 'g')))
$$;

-- ---------------------------------------------------------------------
-- Equipos, jugadores, partidos y estadísticas
-- ---------------------------------------------------------------------
create table if not exists teams (
  id          text primary key,           -- SM, SF, JF
  name        text not null,
  short       text not null,
  league      text not null,
  has_pm_min  boolean not null default false  -- desde el 22/12 nadie lleva +/- ni minutos (salen de las actas)
);

-- Jornadas que tiene la liga de cada equipo (cada categoría tiene las suyas). Sirve para saber si su
-- calendario está metido hasta el final; sin este número, se da por hecho que aún le quedan partidos.
alter table teams add column if not exists league_rounds int;
update teams set league_rounds = case id when 'SM' then 26 when 'SF' then 22 end
 where league_rounds is null and id in ('SM', 'SF');

create table if not exists players (
  id            serial primary key,
  team          text not null references teams(id),
  dorsal        text not null,
  bh_name       text,                       -- nombre en Basquet Hero
  display_name  text not null,              -- nombre que muestra la app
  position      text check (position in ('BASE','ESCOLTA','ALERO','ALA-PIVOT','PIVOT')),
  status        text not null default 'disponible'
                check (status in ('disponible','duda','lesionado','sancionado')),
  photo         text,                       -- imagen pequeña (data URL JPEG)
  active        boolean not null default true,
  unique (team, dorsal)
);

-- Jornadas fantasy: una por fin de semana (semana que empieza en lunes)
create table if not exists rounds (
  id             serial primary key,
  week_start     date not null unique,
  lock_override  timestamptz,               -- si se quiere fijar el bloqueo a mano
  status         text not null default 'pending' check (status in ('pending','scored')),
  weights        jsonb,                     -- pesos usados al puntuar (congelados)
  scored_at      timestamptz
);

create table if not exists matches (
  id          serial primary key,
  team        text not null references teams(id),
  league_j    int  not null,                -- jornada de su liga
  round_id    int references rounds(id),
  match_date  date,
  match_time  time,
  home        boolean,
  rival       text,
  venue       text,
  result      text,
  postponed   boolean not null default false,
  unique (team, league_j)
);

create table if not exists games (
  id            serial primary key,
  player_id     int not null references players(id) on delete cascade,
  team          text not null references teams(id),
  league_j      int not null,
  round_id      int references rounds(id),  -- null = partido anterior a la app
  played        boolean not null default true,
  pts           int not null default 0,
  triples       int not null default 0,
  tl_missed     int not null default 0,
  fouls         int not null default 0,
  plus_minus    int,                        -- null si no se sabe (Júnior)
  minutes       int,                        -- null si no se sabe (Júnior)
  win           boolean not null default false,
  home          boolean,
  rival         text,
  score         text,
  nota          numeric,                    -- nota de Basquet Hero (informativa)
  adj           numeric not null default 0, -- ajuste manual de un administrador
  adj_reason    text,
  frozen_points numeric,                    -- puntos congelados al puntuar la jornada
  source        text not null default 'bh' check (source in ('bh','manual')),
  updated_at    timestamptz not null default now(),
  unique (player_id, league_j)
);

-- ---------------------------------------------------------------------
-- Participantes, sesiones y plantillas
-- ---------------------------------------------------------------------
create table if not exists participants (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  name_key       text not null unique,
  pin_hash       text not null,
  is_admin       boolean not null default false,
  player_id      int references players(id) on delete set null,
  balance        numeric not null default 20,
  failed_logins  int not null default 0,
  locked_until   timestamptz,
  created_at     timestamptz not null default now()
);

create table if not exists sessions (
  token           uuid primary key default gen_random_uuid(),
  participant_id  uuid not null references participants(id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_seen       timestamptz not null default now()
);

create table if not exists lineup (
  participant_id  uuid not null references participants(id) on delete cascade,
  slot            int  not null check (slot between 1 and 5),
  player_id       int  not null references players(id),
  captain         boolean not null default false,
  acquired_at     timestamptz not null default now(),
  initial         boolean not null default false,
  primary key (participant_id, slot)
);

-- Foto de cada quinteto en el momento del bloqueo de una jornada
create table if not exists round_lineups (
  round_id        int  not null references rounds(id) on delete cascade,
  participant_id  uuid not null references participants(id) on delete cascade,
  slot            int  not null,
  player_id       int  references players(id),
  captain         boolean not null default false,
  primary key (round_id, participant_id, slot)
);

create table if not exists round_snapshots (
  round_id  int primary key references rounds(id) on delete cascade,
  taken_at  timestamptz not null default now()
);

create table if not exists round_results (
  round_id        int  not null references rounds(id) on delete cascade,
  participant_id  uuid not null references participants(id) on delete cascade,
  points          numeric not null,
  empty_slots     int not null,
  money           numeric not null,
  detail          jsonb not null,
  primary key (round_id, participant_id)
);

create table if not exists transactions (
  id              bigserial primary key,
  participant_id  uuid not null references participants(id) on delete cascade,
  kind            text not null,            -- compra, venta, premio
  player_id       int references players(id),
  amount          numeric not null,
  at              timestamptz not null default now()
);

-- Historial de alineaciones: cómo quedó el quinteto (y el saldo) cada vez que cambió.
-- Solo lo ve el administrador, para llevar el control y detectar trampas.
create table if not exists lineup_log (
  id              bigserial primary key,
  participant_id  uuid not null references participants(id) on delete cascade,
  at              timestamptz not null default now(),
  source          text not null,            -- registro, guardado, admin
  slots           jsonb not null,           -- [{"slot":1,"player_id":12,"captain":true}, ...]
  balance         numeric not null
);
create index if not exists lineup_log_participant on lineup_log (participant_id, at desc);

-- Cambios que cada jugador hace en su propia ficha (posición, estado, foto) desde su cuenta.
-- Solo lo ve el administrador: por ejemplo, para ver quién se pone «lesionado» y cuándo.
create table if not exists player_edits (
  id              bigserial primary key,
  player_id       int not null references players(id) on delete cascade,
  participant_id  uuid references participants(id) on delete set null,
  at              timestamptz not null default now(),
  field           text not null,            -- position, status, photo
  old_value       text,                     -- en la foto solo se apunta si había o no
  new_value       text
);
create index if not exists player_edits_player on player_edits (player_id, at desc);

-- ---------------------------------------------------------------------
-- Pujas, ofertas, ligas privadas, porra, logros, votos y salón de la fama (22/12)
-- ---------------------------------------------------------------------

-- «Este finde no juego»: la jornada para la que un jugador ha avisado (o un administrador ha puesto)
-- que no va. Caduca sola al pasar esa jornada.
alter table players add column if not exists away_round int references rounds(id) on delete set null;

-- Se juega dentro de una liga privada, una como máximo por participante: el mercado, las pujas, las ofertas
-- y las copias son de cada liga. La general del club es solo una clasificación con todos (Marc, 24/12).
create table if not exists leagues (
  id          serial primary key,
  name        text not null,
  code        text not null unique,          -- para invitar
  owner       uuid references participants(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table participants add column if not exists league_id int references leagues(id) on delete set null;
alter table participants add column if not exists league_joined timestamptz;

-- Los jugadores que salen a puja cada día en cada liga (se fijan al abrir el mercado)
create table if not exists market_days (
  day        date not null,
  player_id  int  not null references players(id) on delete cascade,
  primary key (day, player_id)
);

-- Todas las pujas, también las cambiadas y las retiradas. day = día de mercado en que se puja;
-- se resuelven al abrir el siguiente (12:00).
create table if not exists bids (
  id              bigserial primary key,
  day             date not null,
  player_id       int  not null references players(id),
  participant_id  uuid not null references participants(id) on delete cascade,
  amount          numeric not null check (amount > 0),
  value           numeric not null,          -- valor del jugador al pujar
  drop_player     int references players(id),-- a quién vende si gana (si no tiene hueco)
  status          text not null default 'abierta'
                  check (status in ('abierta','ganada','perdida','cambiada','retirada','anulada')),
  note            text,                      -- por qué se anuló
  price           numeric,                   -- por cuánto se lo llevó quien ganó
  at              timestamptz not null default now(),
  resolved_at     timestamptz
);
create unique index if not exists bids_open on bids (participant_id, player_id, day) where status = 'abierta';
create index if not exists bids_day on bids (day, player_id);

-- Ofertas de dinero a otro participante por un jugador que tiene
create table if not exists offers (
  id           bigserial primary key,
  player_id    int  not null references players(id),
  buyer        uuid not null references participants(id) on delete cascade,
  seller       uuid not null references participants(id) on delete cascade,
  amount       numeric not null check (amount > 0),
  value        numeric not null,
  drop_player  int references players(id),
  status       text not null default 'abierta'
               check (status in ('abierta','aceptada','rechazada','retirada','caducada','anulada')),
  at           timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '48 hours',
  answered_at  timestamptz
);
create unique index if not exists offers_open on offers (buyer, seller, player_id) where status = 'abierta';

-- De qué liga es cada mercado, cada puja y cada quinteto cerrado (24/12). Los mercados de antes, comunes
-- a todo el club, se borran: el de hoy se vuelve a sortear en cada liga.
do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'market_days' and column_name = 'league_id') then
    delete from market_days where true;
    alter table market_days drop constraint market_days_pkey;
    alter table market_days add column league_id int not null references leagues(id) on delete cascade;
    alter table market_days add primary key (day, league_id, player_id);
    alter table bids add column league_id int references leagues(id) on delete set null;
    update bids b set league_id = p.league_id from participants p where p.id = b.participant_id;
    alter table round_lineups add column league_id int references leagues(id) on delete set null;
    alter table round_results add column league_id int references leagues(id) on delete set null;
  end if;
end $$;

-- Porra: quién gana cada partido y, si se quiere, por cuánto. won/paid se rellenan al puntuar.
create table if not exists picks (
  round_id        int  not null references rounds(id) on delete cascade,
  match_id        int  not null references matches(id) on delete cascade,
  participant_id  uuid not null references participants(id) on delete cascade,
  win             boolean not null,
  margin          int check (margin between 1 and 99),
  at              timestamptz not null default now(),
  hit_win         boolean,
  hit_margin      boolean,
  paid            numeric,
  primary key (match_id, participant_id)
);

create table if not exists achievements (
  participant_id  uuid not null references participants(id) on delete cascade,
  code            text not null,
  round_id        int references rounds(id) on delete cascade,
  at              timestamptz not null default now()
);
create unique index if not exists achievements_one on achievements (participant_id, code, (coalesce(round_id, 0)));

-- Jugador del mes: un voto por cuenta
create table if not exists month_votes (
  month           date not null,             -- día 1 del mes que se vota
  participant_id  uuid not null references participants(id) on delete cascade,
  player_id       int  not null references players(id) on delete cascade,
  at              timestamptz not null default now(),
  primary key (month, participant_id)
);

-- Salón de la fama: los nombres se guardan en texto para que duren aunque se borren las cuentas
create table if not exists hall_of_fame (
  season     text primary key,               -- 2026-27
  closed_at  timestamptz not null default now(),
  data       jsonb not null                  -- ganador, puntos, podio, quinteto y más fichado
);

-- ---------------------------------------------------------------------
-- Cálculos
-- ---------------------------------------------------------------------

-- Fecha y hora de un partido (hora de España; sin hora se toma 10:00)
create or replace function match_ts(d date, t time) returns timestamptz
language sql immutable as $$
  select case when d is null then null
         else (d + coalesce(t, time '10:00')) at time zone 'Europe/Madrid' end
$$;

-- Puntos fantasy de un partido con unos pesos dados
-- Puntuación (estudio de Marc, aprobada con cambios por Quintana y Pol el 21/12):
--   tiros libres: tl_fail por cada tl_per fallados (−0,5 cada 2; 1 fallado no resta);
--   faltas: foul por cada falta a partir de la foul_free + 1 (las 2 primeras no restan);
--   eliminado por 5 faltas: fouled_out (−2); +/-: pm_per10 por cada 10, como mucho ±pm_cap;
--   victoria: win con win_min minutos o más, win_short con menos (sin minutos, como el Júnior: win).
-- Las claves nuevas son opcionales: con los pesos antiguos (jornadas ya puntuadas) da lo mismo que antes.
create or replace function calc_points(
  played boolean, pts int, triples int, tl_missed int, fouls int,
  plus_minus int, minutes int, win boolean, adj numeric, w jsonb
) returns numeric language sql immutable as $$
  select case when not played then 0 else
      pts       * (w->>'pt')::numeric
    + triples   * (w->>'triple')::numeric
    + floor(tl_missed / coalesce((w->>'tl_per')::numeric, 1)) * (w->>'tl_fail')::numeric
    + greatest(fouls - coalesce((w->>'foul_free')::numeric, 0), 0) * (w->>'foul')::numeric
    + case when fouls >= 5 then (w->>'fouled_out')::numeric else 0 end
    + case when plus_minus is null then 0
           else least(coalesce((w->>'pm_cap')::numeric, 1e9), greatest(-coalesce((w->>'pm_cap')::numeric, 1e9),
                  round(plus_minus / 10.0) * (w->>'pm_per10')::numeric)) end
    + (w->>'played')::numeric
    + case when minutes is not null and minutes > 20 then (w->>'min20')::numeric else 0 end
    + case when not win then 0
           when minutes is not null and minutes < coalesce((w->>'win_min')::numeric, 0)
             then coalesce((w->>'win_short')::numeric, (w->>'win')::numeric)
           else (w->>'win')::numeric end
  end + coalesce(adj, 0)
$$;

create or replace function game_points(g games) returns numeric
language sql stable as $$
  select coalesce(g.frozen_points,
    calc_points(g.played, g.pts, g.triples, g.tl_missed, g.fouls,
                g.plus_minus, g.minutes, g.win, g.adj, setting_json('weights')))
$$;

-- Hora a la que toca cerrar una jornada: la puesta a mano o lock_hours antes del primer partido
create or replace function round_lock_ts(p_round int, p_override timestamptz) returns timestamptz
language sql stable as $$
  select coalesce(p_override,
    (select min(match_ts(m.match_date, m.match_time)) from matches m where m.round_id = p_round and not m.postponed)
    - make_interval(hours => setting_num('lock_hours')::int))
$$;

-- Jornadas con número, bloqueo y desbloqueo calculados (arreglos del 24/12, tras simular 3 jornadas):
--   · Una vez hecha la foto, la jornada sigue cerrada aunque se aplace el partido que marcaba el cierre:
--     los quintetos ya se han visto. Solo la reabre un administrador (admin_set_lock).
--   · Una semana sin partidos (por ejemplo, tras teclear mal una fecha) no cuenta para la numeración.
create or replace view rounds_v with (security_invoker = on) as
select r.id, r.week_start, r.status, r.weights, r.scored_at, r.lock_override,
       dense_rank() over (order by r.week_start)::int as number,
       case when s.taken_at < round_lock_ts(r.id, r.lock_override) then s.taken_at
            else round_lock_ts(r.id, r.lock_override) end as lock_at,
       (select (max(m.match_date) + 1)::timestamp at time zone 'Europe/Madrid'
          from matches m where m.round_id = r.id and not m.postponed) as unlock_at
from rounds r left join round_snapshots s on s.round_id = r.id
where r.status = 'scored' or s.round_id is not null or exists (select 1 from matches m where m.round_id = r.id);

-- Valor de mercado (economía de Marc, aprobada el 20/12): sale de la media de los últimos
-- partidos jugados. Con menos de value_min_games partidos, los que faltan cuentan como value_fill
-- puntos. Valor = value_base + value_per_point × media, entre value_min y value_max.
create or replace function value_calc(n int, s numeric) returns numeric
language sql stable as $$
  select least(setting_num('value_max'), greatest(setting_num('value_min'),
    round(setting_num('value_base') + setting_num('value_per_point')
      * (s + setting_num('value_fill') * greatest(setting_num('value_min_games') - n, 0))
      / greatest(n, setting_num('value_min_games')), 1)))
$$;

-- Suma y número de los últimos partidos jugados de un jugador, saltándose los p_skip más recientes
create or replace function recent_points(pid int, p_skip int default 0) returns table (n int, s numeric)
language sql stable as $$
  select count(*)::int, coalesce(sum(x.gp), 0)
    from (select game_points(g) as gp from games g
           where g.player_id = pid and g.played
           order by g.league_j desc
           limit setting_num('value_games')::int offset p_skip) x
$$;

-- Estadísticas de temporada de cada jugador. value_change = cuánto ha cambiado su valor con el
-- último partido (por eso se calcula también sin ese partido).
drop view if exists player_stats cascade;
create view player_stats with (security_invoker = on) as
select a.id, a.total, a.games_played, a.avg_points,
       value_calc(v.n, v.s) as value,
       a.last_points,
       case when a.games_played > 0 then value_calc(v.n, v.s) - value_calc(v0.n, v0.s) else 0 end as value_change
from (select p.id,
             coalesce(sum(game_points(g)) filter (where g.played), 0) as total,
             count(g.id) filter (where g.played)::int as games_played,
             round(coalesce(avg(game_points(g)) filter (where g.played), 0), 2) as avg_points,
             (select game_points(g2) from games g2 where g2.player_id = p.id
               order by g2.league_j desc limit 1) as last_points
        from players p
        left join games g on g.player_id = p.id
       group by p.id) a
cross join lateral recent_points(a.id) v
cross join lateral recent_points(a.id, 1) v0;

create or replace function player_value(pid int) returns numeric
language sql stable as $$ select value from player_stats where id = pid $$;

create or replace function player_avg(pid int) returns numeric
language sql stable as $$ select avg_points from player_stats where id = pid $$;

-- Día de mercado vigente: cambia a las 12:00 (hora de España)
create or replace function market_day(at_ts timestamptz default now()) returns date
language sql stable as $$
  select ((at_ts at time zone 'Europe/Madrid')
          - make_interval(hours => setting_num('market_hour')::int))::date
$$;

create or replace function market_open_ts(d date) returns timestamptz
language sql stable as $$
  select (d + make_interval(hours => setting_num('market_hour')::int)) at time zone 'Europe/Madrid'
$$;

-- Los 7 del mercado de un día, como eran antes de las pujas: los mismos para todos.
-- (Ahora los de cada día y cada liga se fijan en market_days, con ensure_market;
-- esta función sirve para comprobar los fichajes de antes.)
create or replace function market_players(d date default market_day()) returns setof int
language sql stable as $$
  select id from players where active
  order by md5(d::text || ':' || id::text)
  limit setting_num('market_size')::int
$$;

-- Jornada bloqueada ahora mismo (si hay)
create or replace function current_locked_round() returns int
language sql stable as $$
  select id from rounds_v
   where status = 'pending' and lock_at is not null
     and lock_at <= now() and (unlock_at is null or now() < unlock_at)
   order by week_start limit 1
$$;

-- ¿Puede puntuar todavía alguien de este equipo si entra en un quinteto a esa hora? Sí, si le queda algún
-- partido en una jornada que se cierre después. Con el calendario a medias (no está la última jornada de
-- su liga, o hay partidos sin fecha) no se sabe, y se da por hecho que sí. Un aplazado no cuenta hasta que
-- tiene fecha nueva: si no, uno que nunca se juegue los dejaría en el mercado para siempre.
create or replace function team_can_score(p_team text, p_from timestamptz) returns boolean
language sql stable as $$
  select not exists (select 1 from matches m join teams t on t.id = m.team
                      where m.team = p_team and m.league_j >= t.league_rounds)
      or exists (select 1 from matches m where m.team = p_team and m.match_date is null and m.result is null and not m.postponed)
      or exists (select 1 from matches m join rounds_v v on v.id = m.round_id
                  where m.team = p_team and not m.postponed and v.status = 'pending' and v.lock_at >= p_from)
$$;

-- Copias de cada jugador dentro de una liga: cuántos lo tienen y cuántos lo pueden tener como mucho
drop function if exists copies_of(int);
drop function if exists copies_cap();
create or replace function copies_of(pid int, p_league int) returns int
language sql stable as $$
  select count(*)::int from lineup l join participants p on p.id = l.participant_id
   where l.player_id = pid and p.league_id = p_league
$$;

create or replace function copies_cap(p_league int) returns int
language sql stable as $$
  select greatest(setting_num('copies_min'),
                  ceil((select count(*) from participants where league_id = p_league) / setting_num('copies_share')))::int
$$;

-- Los cambios de dinero y de quintetos van de uno en uno, para que dos a la vez no se pisen
create or replace function game_lock() returns void
language sql as $$ select pg_advisory_xact_lock(20261222) $$;

-- Mercado de hoy de una liga: al azar pero fijo, sin los jugadores que en esa liga ya no tienen copias libres
-- ni los de equipos a los que ya no les quedará ningún partido cuando se resuelvan las pujas de hoy
create or replace function ensure_market(p_league int) returns void
language plpgsql security definer set search_path = public as $$
declare v_day date := market_day();
begin
  if exists (select 1 from market_days where day = v_day and league_id = p_league) then return; end if;
  insert into market_days (day, league_id, player_id)
    select v_day, p_league, p.id from players p
     where p.active and copies_of(p.id, p_league) < copies_cap(p_league)
       and p.team in (select t.id from teams t where team_can_score(t.id, market_open_ts(v_day + 1)))
     order by md5(v_day::text || ':' || p_league::text || ':' || p.id::text)
     limit setting_num('market_size')::int
  on conflict do nothing;
end $$;

-- Pone el juego al día, porque nadie lo hace a las horas en punto: resuelve las pujas de los mercados
-- ya cerrados (resolve_auction, en 07) y hace la foto de los quintetos de las jornadas que ya han
-- llegado al bloqueo. Va en el orden en que tocaba cada cosa: lo ganado a las 12:00 del viernes entra
-- en la foto del sábado, y lo ganado después de la foto, no.
create or replace function ensure_snapshots() returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_day date := market_day();
begin
  if not exists (select 1 from leagues l where not exists (select 1 from market_days d where d.day = v_day and d.league_id = l.id))
     and not exists (select 1 from bids where status = 'abierta' and day < v_day)
     and not exists (select 1 from rounds_v v where v.status = 'pending' and v.lock_at <= now()
                       and not exists (select 1 from round_snapshots s where s.round_id = v.id)) then
    return;
  end if;
  perform game_lock();
  for r in
    select x.kind, x.id, x.day from (
      select 'foto' as kind, v.id, null::date as day, v.lock_at as ts from rounds_v v
       where v.status = 'pending' and v.lock_at is not null and v.lock_at <= now()
         and not exists (select 1 from round_snapshots s where s.round_id = v.id)
      union all
      select 'a_pujas', null, b.day, market_open_ts(b.day + 1)
        from (select distinct day from bids where status = 'abierta' and day < v_day) b) x
    order by x.ts, x.kind
  loop
    if r.kind = 'a_pujas' then
      perform resolve_auction(r.day);
      continue;
    end if;
    -- Quien todavía no está en ninguna liga no tiene equipo ni juega esa jornada
    insert into round_lineups (round_id, participant_id, slot, player_id, captain, league_id)
      select r.id, p.id, s.slot, l.player_id, coalesce(l.captain, false), p.league_id
        from participants p
        cross join generate_series(1,5) as s(slot)
        left join lineup l on l.participant_id = p.id and l.slot = s.slot
       where not p.is_admin and p.league_id is not null
    on conflict do nothing;
    insert into round_snapshots (round_id) values (r.id) on conflict do nothing;
  end loop;

  perform ensure_market(l.id) from leagues l;
end $$;

-- ---------------------------------------------------------------------
-- Seguridad: nadie escribe directamente en las tablas.
-- Todo pasa por funciones que comprueban las reglas.
-- ---------------------------------------------------------------------
alter table settings        enable row level security;
alter table teams           enable row level security;
alter table players         enable row level security;
alter table rounds          enable row level security;
alter table matches         enable row level security;
alter table games           enable row level security;
alter table participants    enable row level security;
alter table sessions        enable row level security;
alter table lineup          enable row level security;
alter table round_lineups   enable row level security;
alter table round_snapshots enable row level security;
alter table round_results   enable row level security;
alter table transactions    enable row level security;
alter table lineup_log      enable row level security;
alter table player_edits    enable row level security;
alter table leagues         enable row level security;
alter table market_days     enable row level security;
alter table bids            enable row level security;
alter table offers          enable row level security;
alter table picks           enable row level security;
alter table achievements    enable row level security;
alter table month_votes     enable row level security;
alter table hall_of_fame    enable row level security;

-- Lectura pública de lo que no es privado
drop policy if exists "lectura" on settings;
create policy "lectura" on settings      for select using (key <> 'admins');
drop policy if exists "lectura" on teams;
create policy "lectura" on teams         for select using (true);
drop policy if exists "lectura" on players;
create policy "lectura" on players       for select using (true);
drop policy if exists "lectura" on rounds;
create policy "lectura" on rounds        for select using (true);
drop policy if exists "lectura" on matches;
create policy "lectura" on matches       for select using (true);
drop policy if exists "lectura" on games;
create policy "lectura" on games         for select using (true);
drop policy if exists "lectura" on round_results;
create policy "lectura" on round_results for select using (true);
drop policy if exists "lectura" on round_snapshots;
create policy "lectura" on round_snapshots for select using (true);

revoke all on all tables in schema public from anon, authenticated;
grant select on settings, teams, players, rounds, matches, games,
                round_results, round_snapshots, rounds_v, player_stats
  to anon, authenticated;
