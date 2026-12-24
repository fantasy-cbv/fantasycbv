"""Genera supabase/03_seed.sql a partir de scraper/bh_seed.json."""
import json, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
data = json.loads((root / "scraper" / "bh_seed.json").read_text(encoding="utf-8"))

def q(s):
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"

def b(v):
    return "true" if v else "false"

# Nombres que muestra la app distintos de Basquet Hero (como en el prototipo de Muse)
DISPLAY = {("SF", "25"): "Belén"}
HOME_VENUE = {"SM": "La Pineda - Pavelló Municipal · Av. Amadeu Vives, 27, La Pineda (43481)"}

out = ["-- Datos iniciales generados desde Basquet Hero (18/12/2026). Ejecutar después de 02_functions.sql.",
       "begin;",
       "insert into teams (id, name, short, league, has_pm_min, league_rounds) values",
       "  ('SM','CB Vila-seca','Sénior M','2a Territorial Sènior Masculí · Grup 02 Tarragona', false, 26),",
       "  ('SF','Mi Alcampo CB Vila-seca','Sénior F','1a Territorial Sènior Femení · Grup Únic Tarragona', false, 22),",
       "  ('JF','CB Vila-seca Blau 2010','Júnior F','C.T. Júnior Femení Promoció', false, null)",
       "on conflict (id) do nothing;", ""]

past = {}
for p in data["players"]:
    name = p["n"]
    disp = DISPLAY.get((p["t"], p["d"]), name)
    out.append(f"insert into players (team, dorsal, bh_name, display_name) values ({q(p['t'])}, {q(p['d'])}, {q(name)}, {q(disp)}) on conflict (team, dorsal) do nothing;")
    for g in p["g"]:
        j, home, rival, win, score, pts, tri, tlm, fal, pm, mins, nota = g
        past[(p["t"], j)] = (home, rival, score)
        out.append(
            "insert into games (player_id, team, league_j, played, pts, triples, tl_missed, fouls, plus_minus, minutes, win, home, rival, score, nota, source) "
            f"select id, {q(p['t'])}, {j}, true, {pts}, {tri}, {tlm}, {fal}, {pm}, {mins}, {b(win)}, {b(home)}, {q(rival)}, {q(score)}, {nota if nota else 'null'}, 'bh' "
            f"from players where team = {q(p['t'])} and dorsal = {q(p['d'])} on conflict do nothing;")
out.append("")

for (team, j), (home, rival, score) in sorted(past.items()):
    out.append(f"insert into matches (team, league_j, home, rival, result, venue) values ({q(team)}, {j}, {b(home)}, {q(rival)}, {q(score)}, {q(HOME_VENUE.get(team) if home else None)}) on conflict do nothing;")
out.append("")

for team, j, d, t, home, rival in data["calendar"]:
    out.append(f"insert into matches (team, league_j, round_id, match_date, match_time, home, rival, venue) values ({q(team)}, {j}, round_for_date({q(d)}::date), {q(d)}, {q(t)}, {b(home)}, {q(rival)}, {q(HOME_VENUE.get(team) if home else None)}) on conflict do nothing;")
out.append("insert into matches (team, league_j, home, rival, postponed) values ('SF', 2, false, 'VALLCUERBA PLOMS SALLE', true) on conflict do nothing;")
out.append("")
out.append("-- Primera jornada: bloqueo el viernes 18/12 a las 22:45 (el Júnior juega el sábado a las 10:45)")
out.append("update rounds set lock_override = timestamp '2026-12-18 22:45' at time zone 'Europe/Madrid' where week_start = date '2026-12-14';")
out.append("commit;")

(root / "supabase" / "03_seed.sql").write_text("\n".join(out) + "\n", encoding="utf-8")
print("players", len(data["players"]), "games", sum(len(p["g"]) for p in data["players"]), "past matches", len(past))
