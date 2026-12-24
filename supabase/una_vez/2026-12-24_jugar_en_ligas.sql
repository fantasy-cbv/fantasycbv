-- Paso a jugar por ligas privadas (Marc, 24/12). Una sola vez en la base real, después de 01, 02 y 07.
-- Quien ya estaba en una liga conserva su equipo y su saldo. Quien no estaba en ninguna se queda sin equipo:
-- al entrar en la app elige liga y se le reparte uno nuevo. Repetirlo no cambia nada.
do $$
begin
  perform ensure_snapshots();
  perform game_lock();
  -- Todo su dinero de antes cuenta para el equipo que conserva
  update participants set league_joined = created_at where league_id is not null and league_joined > created_at
     and exists (select 1 from transactions t where t.participant_id = participants.id and t.at < participants.league_joined);
  update bids set status = 'anulada', note = 'Entra en una liga para pujar', resolved_at = now()
   where status = 'abierta' and participant_id in (select id from participants where league_id is null);
  update offers o set status = 'anulada', answered_at = now()
   where status = 'abierta' and (select league_id from participants where id = o.buyer)
                 is distinct from (select league_id from participants where id = o.seller);
  delete from lineup where participant_id in (select id from participants where league_id is null);
  update participants set balance = setting_num('start_balance') where league_id is null and not is_admin;
end $$;
select p.name, l.name as liga, p.balance, (select count(*) from lineup x where x.participant_id = p.id) as jugadores
  from participants p left join leagues l on l.id = p.league_id where not p.is_admin order by 1;
