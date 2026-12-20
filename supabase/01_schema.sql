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
  ('weights', '{"pt":0.5,"triple":0.5,"tl_fail":-0.5,"tl_per":2,"foul":-0.5,"foul_free":2,"fouled_out":-2,"pm_per10":1,"pm_cap":2,"played":1,"min20":1,"win":2,"win_min":10,"win_short":1}'),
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
  has_pm_min  boolean not null default true   -- false: sin +/- ni minutos (Júnior)
);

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

-- Jornadas con número, bloqueo y desbloqueo calculados
create or replace view rounds_v with (security_invoker = on) as
select r.id, r.week_start, r.status, r.weights, r.scored_at, r.lock_override,
       dense_rank() over (order by r.week_start)::int as number,
       coalesce(r.lock_override,
         (select min(match_ts(m.match_date, m.match_time)) from matches m
           where m.round_id = r.id and not m.postponed)
         - make_interval(hours => setting_num('lock_hours')::int)) as lock_at,
       (select (max(m.match_date) + 1)::timestamp at time zone 'Europe/Madrid'
          from matches m where m.round_id = r.id and not m.postponed) as unlock_at
from rounds r;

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

-- Los 7 del mercado de un día: mismos para todos, al azar pero fijos por día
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

-- Hace la foto de los quintetos de las jornadas que ya han llegado al bloqueo
create or replace function ensure_snapshots() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from rounds_v
            where status = 'pending' and lock_at is not null and lock_at <= now()
              and not exists (select 1 from round_snapshots s where s.round_id = rounds_v.id)
            order by week_start
  loop
    insert into round_lineups (round_id, participant_id, slot, player_id, captain)
      select r.id, p.id, s.slot, l.player_id, coalesce(l.captain, false)
        from participants p
        cross join generate_series(1,5) as s(slot)
        left join lineup l on l.participant_id = p.id and l.slot = s.slot
       where not p.is_admin
    on conflict do nothing;
    insert into round_snapshots (round_id) values (r.id) on conflict do nothing;
  end loop;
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
