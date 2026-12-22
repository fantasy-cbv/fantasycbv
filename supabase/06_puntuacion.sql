-- =====================================================================
-- Fantasy CB Vila-seca · Puntuación nueva (estudio de Marc, aprobado con cambios por
-- Quintana y Pol el 21/12/2026). Para una base ya creada: ejecutar después de 01 y 02
-- (01 trae la función calc_points nueva, pero no cambia ajustes que ya existen).
--   · Tiros libres fallados: −0,5 por cada 2 (1 fallado no resta; 3, −0,5; 4, −1).
--   · Faltas: −0,5 cada una a partir de la 3.ª. Eliminado por 5 faltas: −2 (como antes).
--   · +/-: +1 por cada 10, como mucho +2 o −2.
--   · Victoria: +2 con 10 minutos o más, +1 con menos. Sin minutos (Júnior): +2.
--   · Cambio de Marc (22/12): sin +/- ni minutos para nadie (pm_per10 y min20 a 0; victoria siempre +2).
--   · Estrella: media de 7,5 o más (antes 6,5), porque las medias suben.
-- Las jornadas ya puntuadas no cambian: guardan sus puntos y la fórmula con que se puntuaron.
-- =====================================================================
insert into settings (key, value) values
  ('weights', '{"pt":0.5,"triple":0.5,"tl_fail":-0.5,"tl_per":2,"foul":-0.5,"foul_free":2,"fouled_out":-2,"pm_per10":0,"played":1,"min20":0,"win":2}'),
  ('star_avg', '7.5')
on conflict (key) do update set value = excluded.value;
