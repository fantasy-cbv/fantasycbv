-- =====================================================================
-- Fantasy CB Vila-seca · Economía nueva (propuesta de Marc, aprobada el 20/12/2026)
-- Para una base ya creada: ejecutar después de 01 y 02 (01 no cambia ajustes que ya existen).
--   · Valor = 1 M + 0,8 M por punto de media de los últimos 5 partidos, entre 0,5 y 10 M.
--     Con menos de 3 partidos, los que faltan cuentan como 3 puntos.
--   · Saldo inicial 10 M y tope de 25 M para el quinteto inicial.
-- Quien ya tenga equipo conserva su saldo: si hiciera falta empezar de cero, hacerlo a mano.
-- =====================================================================
insert into settings (key, value) values
  ('start_balance', '10'),
  ('value_base', '1'),
  ('value_per_point', '0.8'),
  ('value_games', '5'),
  ('value_min_games', '3'),
  ('value_fill', '3'),
  ('value_min', '0.5'),
  ('value_max', '10'),
  ('initial_max_value', '25')
on conflict (key) do update set value = excluded.value;
