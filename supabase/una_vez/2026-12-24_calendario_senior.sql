-- =====================================================================
-- Ejecutar UNA VEZ en la base real (Marc, 24/12/2026). Se puede repetir: deja lo mismo.
-- Calendario oficial de los dos sénior desde el 24/12, copiado a mano por Marc de la web de la
-- FCBQ. Añade el femenino J12 a J22, pone fecha al aplazado (J2) y corrige los cambios:
--   SF J11: domingo 17/1 (antes sábado 16/1)      SM J14: domingo 24/1 (antes sábado 23/1)
--   SM J18: domingo 21/2 (antes sábado 20/2)      SM J24: domingo 18/4 (antes sábado 17/4)
--   SM J23: 10/4 a las 20:15 en Torreforta (antes 17:45 en casa)
-- No toca los partidos jugados ni las estadísticas. Todo en un bloque: si algo falla, no cambia nada.
-- =====================================================================
do $$
declare m record; v_casa text := 'La Pineda - Pavelló Municipal · Av. Amadeu Vives, 27, La Pineda (43481)';
begin
  for m in select * from (values
    ('SF',  2, date '2026-12-29', time '21:00', false, 'VALLCUERBA PLOMS SALLE',            'Reus - Pavelló Joan Sirolla · Av. Maria Fortuny, 5'),
    ('SF', 11, date '2027-01-17', time '19:45', true,  'MANYANET REUS B',                   null),
    ('SF', 12, date '2027-01-23', time '17:15', false, 'CB ÀGUILES',                        'Santa Coloma de Queralt - Pavelló Municipal · Francesc Macià, s/n'),
    ('SF', 13, date '2027-01-31', time '19:45', true,  'VALLCUERBA PLOMS SALLE',            null),
    ('SF', 14, date '2027-02-07', time '12:30', false, 'COFRAN 95 - C.B. CAMBRILS',         'Cambrils - Pavelló Municipal · Plaça de l''Ajuntament, 1'),
    ('SF', 15, date '2027-02-13', time '20:00', true,  'CB TARRAGONA B',                    null),
    ('SF', 16, date '2027-02-27', time '19:00', false, 'BÀSQUET L''ARBOÇ LILA',             'L''Arboç - Pavelló Municipal · Plaça Catalunya, s/n'),
    ('SF', 17, date '2027-03-06', time '20:00', true,  'AD TORREFORTA',                     null),
    ('SF', 18, date '2027-03-13', time '19:00', false, 'BFC GYM SF CB AMPOSTA',             'Amposta - Pavelló 4 · C/ França, 23-27'),
    ('SF', 19, date '2027-04-03', time '17:30', false, 'CB LA SELVA TRANSPAIS',             'La Selva del Camp - Pavelló Municipal · Camí de l''Horta, 39'),
    ('SF', 20, date '2027-04-18', time '17:45', false, 'REUS DEPORTIU B',                   'Reus - Pavelló Reus Deportiu · C/ Antoni Gaudí, 66'),
    ('SF', 21, date '2027-04-24', time '20:00', true,  'RESTAURANT LA MARINA BÀSQUET CUNIT', null),
    ('SF', 22, date '2027-05-08', time '16:00', false, 'MANYANET REUS B',                   'Reus - Pavelló Col·legi Pare Manyanet · Pare Manyanet, 25'),
    ('SM', 12, date '2027-01-09', time '19:30', false, 'CB ALCOVER',                        'Alcover - Pavelló Municipal d''Esports · Rodes, s/n'),
    ('SM', 13, date '2027-01-16', time '17:45', true,  'BÀSQUET L''ARBOÇ GROC',             null),
    ('SM', 14, date '2027-01-24', time '18:00', false, 'EL CARME BÀSQUET',                  'Tarragona - AYR La Nave · Polígon Industrial Francolí, parcel·la 27, nau 7'),
    ('SM', 15, date '2027-01-30', time '17:45', true,  'AB SALLE TARRAGONA SM BLAU',        null),
    ('SM', 16, date '2027-02-06', time '19:00', false, 'CBALCANAR.COM',                     'Alcanar - Pavelló Municipal · Plaça Lluís Companys, s/n'),
    ('SM', 17, date '2027-02-13', time '17:45', true,  'BÀSQUET ROCABRUNA',                 null),
    ('SM', 18, date '2027-02-21', time '11:30', false, 'LESTONNAC CBT',                     'Tarragona - AYR La Nave · Polígon Industrial Francolí, parcel·la 27, nau 7'),
    ('SM', 19, date '2027-02-27', time '17:45', true,  'PLOMS SALLE REUS NEGRE',            null),
    ('SM', 21, date '2027-03-13', time '17:45', true,  'BFC GYM SM CB AMPOSTA',             null),
    ('SM', 23, date '2027-04-10', time '20:15', false, 'AD TORREFORTA',                     'Tarragona - Casal Riu Clar · Prolongació C/ Segarra, s/n'),
    ('SM', 24, date '2027-04-18', time '16:00', false, 'CB CONSTANTÍ BLACK',                'Constantí - Pavelló Municipal · Onze de Setembre, s/n'),
    ('SM', 25, date '2027-04-24', time '17:45', true,  'CB ALCOVER',                        null),
    ('SM', 26, date '2027-05-08', time '19:30', false, 'BÀSQUET L''ARBOÇ GROC',             'L''Arboç - Pavelló Municipal · Plaça Catalunya, s/n')
  ) as t(team, j, d, h, casa, rival, pista) loop
    if exists (select 1 from games where team = m.team and league_j = m.j) then
      raise exception 'El partido % J% ya tiene acta: no se cambia nada.', m.team, m.j;
    end if;
    insert into matches (team, league_j, round_id, match_date, match_time, home, rival, venue, postponed)
    values (m.team, m.j, round_for_date(m.d), m.d, m.h, m.casa, m.rival, coalesce(m.pista, v_casa), false)
    on conflict (team, league_j) do update set round_id = excluded.round_id, match_date = excluded.match_date,
      match_time = excluded.match_time, home = excluded.home, rival = excluded.rival,
      venue = excluded.venue, postponed = false;
  end loop;
end $$;

-- Comprobación: 15 jornadas fantasy, 12 partidos del femenino y 13 del masculino a partir del 4 de enero
select (select count(*) from rounds_v where number is not null) as jornadas,
       count(*) filter (where team = 'SF') as femenino, count(*) filter (where team = 'SM') as masculino,
       to_regproc('admin_participant_detail') is not null and to_regproc('find_players_for_name') is not null as funciones
  from matches where round_id is not null;
