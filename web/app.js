/* Quinteto CB Vila-seca · web
   Todo el estado vive en el servidor (Supabase). Aquí solo se muestra y se prepara
   el borrador de la plantilla, que no cuenta hasta pulsar «Guardar plantilla». */
(() => {
  'use strict';

  // ------------------------------------------------------------------
  // Utilidades
  // ------------------------------------------------------------------
  const CFG = window.FANTASY_CONFIG || {};
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Aviso fijo cuando la web usa la base de datos de pruebas
  if (CFG.PRUEBAS) {
    const b = document.createElement('div');
    b.textContent = 'MODO PRUEBAS · no es la liga real';
    b.className = 'testbar';
    document.body.classList.add('is-test');
    document.body.prepend(b);
  }
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  };
  const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
  const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
  const fmtN = (v) => nf1.format(Number(v) || 0);
  const fmtM = (v) => `${nf1.format(Number(v) || 0)} M`;
  const fmtEur = (m) => `${nf0.format(Math.round((Number(m) || 0) * 1e6))} €`;
  const fmtSigned = (v) => { v = Number(v) || 0; return v > 0 ? `+${fmtN(v)}` : v < 0 ? `−${fmtN(-v)}` : '0'; };
  const dtf = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const df = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' });
  const fmtTs = (ts) => {
    if (!ts) return '—';
    const p = Object.fromEntries(dtf.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
    return `${p.weekday} ${p.day} de ${p.month} a las ${p.hour}:${p.minute}`;
  };
  const fmtDay = (d) => d ? df.format(new Date(`${d}T12:00:00Z`)) : 'Fecha por confirmar';
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const POS = ['BASE', 'ESCOLTA', 'ALERO', 'ALA-PIVOT', 'PIVOT'];
  const POS_LABEL = { BASE: 'Base', ESCOLTA: 'Escolta', ALERO: 'Alero', 'ALA-PIVOT': 'Ala-pívot', PIVOT: 'Pívot' };
  const STATUS_LABEL = { disponible: 'Disponible', duda: 'En duda', lesionado: 'Lesionado', sancionado: 'Sancionado' };
  // Media pista reglamentaria (15 × 14 m) vista desde el centro del campo: el aro queda al fondo.
  // proj() pasa de metros (x a lo ancho, y desde la línea de fondo) al dibujo de 100 × 120.
  const proj = (x, y) => {
    const s = 1 / (1 + 0.62 * (1 - y / 14)), far = 1 / 1.62;
    return [50 + (x - 7.5) * 6.3 * s, 22 + 94 * (s - far) / (1 - far), s];
  };
  const SPOTS = [[7.5, 12.1], [2.2, 8.3], [12.8, 8.3], [3.3, 2.9], [11.7, 2.9]]; // metros: base, escolta, alero, ala-pívot, pívot
  const COURT_LINES = (() => {
    const line = (pts) => 'M' + pts.map(([x, y]) => proj(x, y).slice(0, 2).map((n) => n.toFixed(2)).join(' ')).join('L');
    const arc = (cx, cy, r, a, b) => Array.from({ length: 33 }, (_, i) => { const k = (a + (b - a) * i / 32) * Math.PI / 180; return [cx + r * Math.cos(k), cy + r * Math.sin(k)]; });
    const edge = Math.acos(6.6 / 6.75) * 180 / Math.PI;
    return {
      floor: line([[0, 0], [15, 0], [15, 14], [0, 14]]) + 'Z',
      key: line([[5.05, 0], [5.05, 5.8], [9.95, 5.8], [9.95, 0]]) + 'Z',
      circle: line(arc(7.5, 5.8, 1.8, 0, 180)),
      three: line([[14.1, 0], ...arc(7.5, 1.575, 6.75, edge, 180 - edge), [0.9, 0]]),
      noCharge: line(arc(7.5, 1.575, 1.25, 0, 180)),
      mid: line(arc(7.5, 14, 1.8, 180, 360)),
    };
  })();

  const app = $('#app');
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  if (!CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes('TU-PROYECTO') || !window.supabase) {
    app.innerHTML = `<div class="card"><h2>Falta configurar la app</h2><p>Abre <b>config.js</b> y pega la dirección y la clave «anon» de vuestro proyecto de Supabase.</p></div>`;
    return;
  }
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: false } });

  // ------------------------------------------------------------------
  // Estado
  // ------------------------------------------------------------------
  const S = {
    token: store.get('fcbv_token'),
    me: null,
    players: new Map(), stats: new Map(), teams: new Map(),
    games: [], gamesBy: new Map(), matches: [], rounds: [], results: [], snapshots: new Set(),
    settings: {},
    ranking: null, league: null, rank: 'general',   // clasificación general, la de mi liga y cuál se mira
    own: null, hall: null, sum: {}, porra: null,    // ¿cuántos te tienen?, salón de la fama, resúmenes y porra sin guardar
    draft: null,
    seeing: 'next',       // con jornada en juego: 'next' (el que se prepara) o 'now' (el que puntúa)
    sel: null,            // hueco seleccionado en la pista para intercambiar
    flt: { team: 'all', q: '', sort: 'avg' },
    loginMode: 'login',
    admin: { sec: 'inicio', sort: {}, sel: null, detail: null, round: null, participants: null, edits: null, partQ: '', plQ: '', plTeam: '', plPending: false, manual: { team: 'JF', match: null } },
  };

  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, args);
    if (error) {
      const msg = error.message || 'Ha habido un error.';
      if (msg.startsWith('SESION:')) { await logout(true); throw new Error(msg.slice(7).trim()); }
      throw new Error(msg);
    }
    return data;
  }

  // Supabase devuelve como mucho 1.000 filas por petición: las tablas que crecen cada jornada se piden por partes
  async function allRows(table, ...order) {
    const data = [];
    for (;;) {
      let q = sb.from(table).select('*');
      order.forEach((col) => { q = q.order(col); });
      const r = await q.range(data.length, data.length + 999);
      if (r.error) return r;
      data.push(...r.data);
      if (r.data.length < 1000) return { data };
    }
  }

  async function loadPublic() {
    const q = await Promise.all([
      sb.from('players').select('*'), sb.from('player_stats').select('*'), allRows('games', 'id'),
      sb.from('matches').select('*'), sb.from('rounds_v').select('*'), sb.from('settings').select('*'),
      sb.from('teams').select('*'), allRows('round_results', 'round_id', 'participant_id'), sb.from('round_snapshots').select('round_id'),
      sb.rpc('get_ownership'), sb.rpc('get_hall'),
    ]);
    const err = q.find((r) => r.error);
    if (err) throw new Error(err.error.message);
    const [pl, st, ga, ma, ro, se, te, rr, sn, ow, ha] = q.map((r) => r.data);
    S.players = new Map(pl.map((p) => [p.id, p]));
    S.stats = new Map(st.map((s) => [s.id, s]));
    S.teams = new Map(te.map((t) => [t.id, t]));
    S.games = ga;
    S.gamesBy = new Map();
    for (const g of ga) { if (!S.gamesBy.has(g.player_id)) S.gamesBy.set(g.player_id, []); S.gamesBy.get(g.player_id).push(g); }
    for (const list of S.gamesBy.values()) list.sort((a, b) => b.league_j - a.league_j);
    S.matches = ma;
    S.rounds = ro.sort((a, b) => a.week_start.localeCompare(b.week_start));
    S.settings = Object.fromEntries(se.map((s) => [s.key, s.value]));
    S.results = rr;
    S.snapshots = new Set(sn.map((s) => s.round_id));
    S.own = ow; S.hall = ha;
  }

  async function loadMe() {
    if (!S.token) { S.me = null; return; }
    S.me = await rpc('me', { p_token: S.token });
    initDraft();
  }

  async function logout(silent) {
    if (S.token && !silent) { try { await sb.rpc('logout', { p_token: S.token }); } catch { /* da igual */ } }
    S.token = null; S.me = null; S.draft = null;
    store.set('fcbv_token', null);
    if (!silent) render();
  }

  // ------------------------------------------------------------------
  // Puntos, valores y desglose (misma fórmula que el servidor)
  // ------------------------------------------------------------------
  const W = () => S.settings.weights || {};
  // Todo lo que no es sénior son menores (Júnior y cadetes): su foto solo la sube el propio jugador
  const isMinor = (team) => !!team && team !== 'SM' && team !== 'SF';
  const roundOf = (id) => S.rounds.find((r) => r.id === id);
  // Las claves nuevas de la fórmula (21/12) son opcionales: sin ellas se calcula como antes
  const wNum = (v, d) => (v == null ? d : Number(v));
  const tlPts = (g, w) => Math.floor(g.tl_missed / wNum(w.tl_per, 1)) * w.tl_fail;
  const freeFouls = (w) => wNum(w.foul_free, 0);
  const foulPts = (g, w) => Math.max(g.fouls - freeFouls(w), 0) * w.foul;
  const pmPts = (g, w) => {
    const p = Math.sign(g.plus_minus) * Math.round(Math.abs(g.plus_minus) / 10) * w.pm_per10;
    const cap = wNum(w.pm_cap, Infinity);
    return Math.max(-cap, Math.min(cap, p));
  };
  const shortWin = (g, w) => g.minutes != null && w.win_min != null && g.minutes < Number(w.win_min);
  const winPts = (g, w) => (!g.win ? 0 : shortWin(g, w) ? wNum(w.win_short, w.win) : w.win);
  function calc(g, w) {
    if (!g.played) return 0;
    let p = g.pts * w.pt + g.triples * w.triple + tlPts(g, w) + foulPts(g, w);
    if (g.fouls >= 5) p += w.fouled_out;
    if (g.plus_minus != null) p += pmPts(g, w);
    p += w.played;
    if (g.minutes != null && g.minutes > 20) p += w.min20;
    p += winPts(g, w);
    return p + Number(g.adj || 0);
  }
  const gPoints = (g) => (g.frozen_points != null ? Number(g.frozen_points) : calc(g, W()));
  function breakdown(g) {
    const w = (roundOf(g.round_id) || {}).weights || W();
    const L = [];
    if (!g.played) return [['No jugó', 0]];
    L.push([`${g.pts} puntos anotados`, g.pts * w.pt]);
    L.push([`${g.triples} ${g.triples === 1 ? 'triple' : 'triples'}`, g.triples * w.triple]);
    L.push([`Tiros libres fallados: ${g.tl_missed}${wNum(w.tl_per, 1) > 1 ? ` (resta cada ${fmtN(w.tl_per)})` : ''}`, tlPts(g, w)]);
    L.push([`${g.fouls} ${g.fouls === 1 ? 'falta personal' : 'faltas personales'}${freeFouls(w) && g.fouls ? ` (las ${fmtN(freeFouls(w))} primeras no restan)` : ''}`, foulPts(g, w)]);
    if (g.fouls >= 5) L.push(['Eliminado por 5 faltas', w.fouled_out]);
    if (g.plus_minus != null && Number(w.pm_per10)) L.push([`+/- de ${fmtSigned(g.plus_minus)}${w.pm_cap != null ? ` (como mucho ±${fmtN(w.pm_cap)})` : ''}`, pmPts(g, w)]);
    L.push(['Ha jugado', w.played]);
    if (g.minutes != null && Number(w.min20)) L.push([`${g.minutes} minutos${g.minutes > 20 ? ' (más de 20)' : ''}`, g.minutes > 20 ? w.min20 : 0]);
    L.push([g.win ? (shortWin(g, w) ? `Victoria (menos de ${fmtN(w.win_min)} minutos)` : 'Victoria') : 'Derrota', winPts(g, w)]);
    if (Number(g.adj)) L.push([`Ajuste del administrador: ${g.adj_reason || 'sin motivo'}`, Number(g.adj), 'adj']);
    return L;
  }
  const chipClass = (p) => (p >= 10 ? 'c-blue' : p >= 6 ? 'c-green' : p > 0 ? 'c-orange' : p === 0 ? 'c-gray' : 'c-red');
  const stat = (id) => S.stats.get(id) || { total: 0, avg_points: 0, value: 0, games_played: 0, last_points: null };
  const value = (id) => Number(stat(id).value) || 0;
  const pName = (id) => (S.players.get(id) || {}).display_name || '—';
  const teamShort = (t) => (S.teams.get(t) || {}).short || t;

  const JERSEY = 'M17 4c1 7 4 11 13 11S42 11 43 4l7 2c0 9 2 14 7 17v35c0 2-2 4-4 4H7c-2 0-4-2-4-4V23c5-3 7-8 7-17z';
  function avatar(p, cls = '') {
    if (!p) return `<span class="av empty ${cls}"><svg viewBox="0 0 60 64" aria-hidden="true"><path class="j-body" d="${JERSEY}"/><path class="j-plus" d="M30 30v18M21 39h18"/></svg></span>`;
    if (p.photo && p.photo.startsWith('data:image/')) return `<span class="av photo t-${esc(p.team)} ${cls}"><img src="${esc(p.photo)}" alt=""></span>`;
    return `<span class="av t-${esc(p.team)} ${cls}"><svg viewBox="0 0 60 64" aria-hidden="true"><path class="j-body" d="${JERSEY}"/><path class="j-trim" d="M17 4c1 7 4 11 13 11S42 11 43 4M10 6c0 9-2 14-7 17M50 6c0 9 2 14 7 17"/><text x="30" y="47">${esc(p.dorsal ?? '')}</text></svg></span>`;
  }
  const subline = (p, st, extra = '') => `<div class="sub"><span>${esc(teamShort(p.team))}</span>${extra}<span>Media ${esc(fmtN(st.avg_points))}</span></div>`;
  function chips(pid) {
    const list = (S.gamesBy.get(pid) || []).slice(0, 5);
    if (!list.length) return '<span class="small muted">Sin partidos todavía</span>';
    return `<div class="chips">${list.map((g) => { const p = gPoints(g); return `<span class="chip ${chipClass(p)}" title="J${g.league_j}">${esc(fmtN(p))}</span>`; }).join('')}</div>`;
  }
  function badge(p, r = planRound()) {
    const rest = restText(p.team, r);
    let b = p.status !== 'disponible' ? `<span class="badge ${p.status}">${STATUS_LABEL[p.status]}</span>` : '';
    if (rest) b += `<span class="badge rest">${esc(rest)}</span>`;
    else if (isAway(p)) b += `<span class="badge away">No juega la J${esc(nextRound().number)}</span>`;
    if (S.me && S.me.player_id === p.id) b += '<span class="badge you">Tú</span>';
    return b;
  }

  // ------------------------------------------------------------------
  // Jornadas y bloqueo
  // ------------------------------------------------------------------
  const now = () => Date.now();
  function nextRound() {
    return S.rounds.find((r) => r.status === 'pending' && r.lock_at && (!r.unlock_at || new Date(r.unlock_at).getTime() > now())) || null;
  }
  // Hay una jornada en juego: su quinteto ya está cerrado y los cambios valen para la siguiente
  const isLocked = () => !!(S.me && S.me.locked_round);
  // Solo sale en Mi quinteto (Quintana, 29/12)
  function lockNotice() {
    const r = nextRound();
    if (!r) return '';
    const n = roundAfter(r);
    if (isLocked()) {
      return `<details class="clock is-locked"><summary><span>Jornada ${esc(r.number)} en juego</span><b>Cambias para la ${esc(n ? n.number : 'siguiente')}</b></summary>
        <p>En la jornada ${esc(r.number)} puntúa el quinteto que tenías guardado al cerrarse. Todo lo que fiches, vendas o muevas ahora vale para la siguiente${n ? `, que se cierra el <b>${esc(fmtTs(n.lock_at))}</b>` : ''}.</p></details>`;
    }
    const soon = new Date(r.lock_at).getTime() - now() < 24 * 3.6e6;
    return `<details class="clock${soon ? ' is-locked' : ''}"${soon ? ' open' : ''}><summary><span>La jornada ${esc(r.number)} se cierra en</span><b>${esc(countdown(r.lock_at))}</b></summary>
      <p>Puntúa el quinteto que tengas guardado el <b>${esc(fmtTs(r.lock_at))}</b>${r.lock_override ? '' : `, ${esc(S.settings.lock_hours)} horas antes del primer partido`}. Después podrás seguir haciendo cambios, pero ya valdrán para la jornada siguiente.</p></details>`;
  }
  // Jugadores del quinteto que han dejado el club: se vendieron solos
  function retiredNotice() {
    const r = (S.me && S.me.retired_sales) || [];
    if (!r.length) return '';
    return `<div class="notice warn">${r.map((t) => `<b>${esc(pName(t.player_id))}</b> ha dejado el club: sale de tu quinteto y te hemos devuelto su valor, ${esc(fmtM(t.amount))}.`).join('<br>')}
      ${(S.me.lineup || []).length < 5 ? ' Tienes un hueco libre: si no lo llenas, cada hueco vacío resta 4 puntos.' : ''}</div>`;
  }
  // La jornada para la que vale lo que se guarde ahora
  function planRound() {
    const r = nextRound();
    return r && new Date(r.lock_at).getTime() <= now() ? roundAfter(r) : r;
  }
  // Cada categoría tiene su calendario: en una jornada fantasy (una semana) puede que un equipo no juegue.
  // '' = juega; si no, qué le pasa. Con el calendario sin meter hasta el final no se puede decir que descanse.
  function restText(team, r) {
    if (!r) return '';
    const ms = S.matches.filter((m) => m.team === team);
    if (ms.some((m) => m.round_id === r.id && !m.postponed)) return '';
    const end = new Date(`${r.week_start}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + 6);
    const last = end.toISOString().slice(0, 10), total = (S.teams.get(team) || {}).league_rounds;
    if (ms.some((m) => !m.postponed && m.match_date > last)) return `Descansa la J${r.number}`;
    if (!total || !ms.some((m) => m.league_j >= total)) return `Sin partido en la J${r.number}`;
    return ms.some((m) => !m.result && (m.postponed || !m.match_date)) ? `Sin partido en la J${r.number}` : 'Ya no le quedan partidos';
  }
  // La jornada con partidos que viene después de r
  const roundAfter = (r) => S.rounds.find((x) => r && x.week_start > r.week_start && x.status === 'pending' && x.lock_at) || null;

  // ------------------------------------------------------------------
  // Borrador de plantilla
  // ------------------------------------------------------------------
  function initDraft() {
    const slots = [1, 2, 3, 4, 5].map((slot) => {
      const l = (S.me.lineup || []).find((x) => x.slot === slot);
      return { slot, player_id: l ? l.player_id : null, captain: l ? !!l.captain : false };
    });
    S.draft = { slots };
    S.sel = null;
  }
  const savedIds = () => (S.me.lineup || []).map((l) => l.player_id);
  const draftIds = () => S.draft.slots.filter((s) => s.player_id).map((s) => s.player_id);
  function isDirty() {
    if (!S.me || !S.draft) return false;
    const a = JSON.stringify(S.draft.slots.map((s) => [s.slot, s.player_id, s.player_id ? s.captain : false]));
    const b = JSON.stringify([1, 2, 3, 4, 5].map((slot) => { const l = S.me.lineup.find((x) => x.slot === slot); return [slot, l ? l.player_id : null, l ? !!l.captain : false]; }));
    return a !== b;
  }
  function draftChanges() {
    const saved = savedIds(), now2 = draftIds();
    const sold = saved.filter((id) => !now2.includes(id));
    const bought = now2.filter((id) => !saved.includes(id));
    const bal = Number(S.me.balance) + sold.reduce((s, id) => s + value(id), 0) - bought.reduce((s, id) => s + value(id), 0);
    return { sold, bought, bal };
  }
  const sellLocked = (pid) => { const l = (S.me.lineup || []).find((x) => x.player_id === pid); return !!(l && l.sell_locked); };
  function ensureCaptain() {
    const filled = S.draft.slots.filter((s) => s.player_id);
    if (filled.length && !filled.some((s) => s.captain)) {
      const best = filled.slice().sort((a, b) => Number(stat(b.player_id).avg_points) - Number(stat(a.player_id).avg_points))[0];
      best.captain = true;
      return best.player_id;
    }
    return null;
  }
  function draftSell(pid) {
    if (sellLocked(pid)) return toast('Lo has fichado hoy: podrás venderlo cuando abra el próximo mercado (12:00).');
    const s = S.draft.slots.find((x) => x.player_id === pid);
    if (!s) return;
    const wasCap = s.captain;
    s.player_id = null; s.captain = false;
    const nc = wasCap ? ensureCaptain() : null;
    toast(`${pName(pid)} sale de tu quinteto.${nc ? ` Nuevo capitán: ${pName(nc)}.` : ''} Guarda la plantilla para confirmarlo.`);
    afterDraftChange();
  }
  function draftCaptain(pid) {
    S.draft.slots.forEach((s) => { s.captain = s.player_id === pid; });
    afterDraftChange();
  }
  function draftTap(slot) {
    if (S.sel == null) { S.sel = slot; return refreshTeam(); }
    if (S.sel === slot) { S.sel = null; return refreshTeam(); }
    const from = S.sel;
    const a = S.draft.slots.find((s) => s.slot === S.sel), b = S.draft.slots.find((s) => s.slot === slot);
    [a.player_id, b.player_id] = [b.player_id, a.player_id];
    [a.captain, b.captain] = [b.captain, a.captain];
    S.sel = null;
    swapSpots(from, slot);
  }
  function afterDraftChange() { closeSheet(); refreshTeam(); }

  // Pone al día «Mi quinteto» cambiando solo lo que es distinto, sin volver a pintar la pantalla (Quintana, 2/1):
  // repintarla entera hacía parpadear la página cada vez que se tocaba a un jugador.
  function refreshTeam() {
    const court = $('#app .court');
    if (view() !== 'quinteto' || !court) return render();
    const t = document.createElement('template');
    t.innerHTML = viewQuinteto();
    const top = court.getBoundingClientRect().top;
    app.classList.remove('enter');
    // Las fichas de abajo siguen el orden de la pista: se mueven las que ya están
    const cards = [...t.content.querySelectorAll('.pcard .info')].map((x) => $(`#app .pcard .info[data-player="${x.dataset.player}"]`)).filter(Boolean).map((x) => x.parentNode);
    cards.forEach((c, i) => { if (i && cards[i - 1].nextElementSibling !== c) cards[i - 1].after(c); });
    patchKids(app, t.content);
    bindView('quinteto');
    updateSavebar();
    // Si ha aparecido o desaparecido un aviso encima, la pista no se mueve de donde se estaba mirando
    const d = court.isConnected ? court.getBoundingClientRect().top - top : 0;
    if (Math.abs(d) >= 1) window.scrollBy({ top: d, behavior: 'instant' });
  }
  const patchKey = (n) => (n.nodeType !== 1 ? n.nodeName : `${n.nodeName}.${(n.getAttribute('class') || '').split(' ')[0]}${n.classList.contains('pcard') ? n.querySelector('.info').dataset.player : ''}`);
  function patchKids(a, b) {
    const old = [...a.childNodes];
    let i = 0;
    [...b.childNodes].forEach((n) => {
      const k = patchKey(n), j = old.findIndex((o, x) => x >= i && patchKey(o) === k);
      if (j < 0) { a.insertBefore(n, old[i] || null); return; }
      while (i < j) old[i++].remove();
      patchNode(old[i++], n);
    });
    while (i < old.length) old[i++].remove();
  }
  function patchNode(a, b) {
    if (a.isEqualNode(b)) return;
    if (a.nodeType !== 1) { a.nodeValue = b.nodeValue; return; }
    [...a.attributes].forEach((x) => { if (!b.hasAttribute(x.name) && x.name !== 'open') a.removeAttribute(x.name); });
    [...b.attributes].forEach((x) => { if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value); });
    patchKids(a, b);
  }

  // Los dos jugadores viajan de un sitio al otro a la vez, cada uno por su lado para no atravesarse,
  // y crecen o encogen según se acercan o se alejan. Si se tocan otros a medio viaje, sigue desde donde están.
  const SWAP_MS = 520;
  function swapSpots(from, to) {
    const spot = (n) => $(`#app .court [data-slot="${n}"]`);
    const els = [spot(from), spot(to)], court = $('#app .court');
    if (!els[0] || !els[1]) return refreshTeam();
    const where = () => { const c = court.getBoundingClientRect(); return els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, k: getComputedStyle(el).getPropertyValue('--k').trim() }; }); };
    const a = where(), focus = document.activeElement;
    els.forEach((el) => { if (el.getAnimations) el.getAnimations().forEach((x) => { if (x.id === 'swap') x.cancel(); }); });
    // Se intercambian los propios jugadores (con su foto), no lo que llevan escrito
    court.classList.remove('intro');
    const mark = document.createComment(''); els[0].before(mark); els[1].before(els[0]); mark.replaceWith(els[1]);
    refreshTeam();
    if (els.includes(focus)) focus.focus({ preventScroll: true });
    if (!els[0].animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const b = where(), W = court.clientWidth;
    els.forEach((el, n) => {
      const dx = a[n].x - b[n].x, dy = a[n].y - b[n].y, dist = Math.hypot(dx, dy);
      if (dist < 1) return;
      // Curva suave hacia un lado, sin salirse de la pista
      const nx = dy / dist, ny = -dx / dist, mid = (a[n].x + b[n].x) / 2;
      const room = nx < 0 ? mid - Math.min(0, a[n].x, b[n].x) : Math.max(W - b[n].w, a[n].x, b[n].x) - mid;
      const h = Math.min(30, dist * 0.18, Math.abs(nx) > 0.01 ? Math.max(0, room) / Math.abs(nx) : 30);
      const path = Array.from({ length: 25 }, (_, i) => { const t = i / 24, c = Math.sin(Math.PI * t) * h; return { translate: `${(dx * (1 - t) + nx * c).toFixed(2)}px ${(dy * (1 - t) + ny * c).toFixed(2)}px` }; });
      const opt = { duration: SWAP_MS, easing: 'cubic-bezier(.45, 0, .15, 1)', id: 'swap' };
      el.classList.add('moving'); if (!n) el.classList.add('lead');
      el.animate([{ '--k': a[n].k }, { '--k': b[n].k }], opt);
      el.animate(path, opt).onfinish = () => el.classList.remove('moving', 'lead');
    });
  }

  function updateSavebar() {
    const bar = $('#savebar');
    const show = !!(S.me && isDirty());
    bar.hidden = !show;
    if (show) {
      const { bal } = draftChanges();
      $('#savebar-msg').textContent = `Cambios sin guardar · saldo ${fmtM(bal)}`;
    }
  }

  function confirmSave() {
    const { sold, bal } = draftChanges();
    const cap = S.draft.slots.find((s) => s.player_id && s.captain);
    const oldCap = (S.me.lineup || []).find((l) => l.captain);
    const lines = [];
    sold.forEach((id) => lines.push(`<li><span>Vendes a ${esc(pName(id))}</span><span>+${esc(fmtM(value(id)))}</span></li>`));
    if (cap && (!oldCap || oldCap.player_id !== cap.player_id)) lines.push(`<li><span>Nuevo capitán: ${esc(pName(cap.player_id))}</span><span>×2</span></li>`);
    if (!lines.length) lines.push('<li><span>Cambios de posición</span><span></span></li>');
    const empties = S.draft.slots.filter((s) => !s.player_id).length;
    const drops = empties ? [...S.me.bids, ...S.me.offers_out.filter((o) => o.status === 'abierta')].filter((b) => b.drop && draftIds().includes(b.drop)) : [];
    openSheet(`
      <h2>¿Guardar la plantilla?</h2>
      ${isLocked() ? `<p class="small muted">La jornada ${esc((roundOf(S.me.locked_round) || {}).number)} ya está en juego y puntúa con el quinteto de antes. Estos cambios valen para la siguiente.</p>` : ''}
      <ul class="bd">${lines.join('')}<li class="tot"><span>Saldo final</span><span>${esc(fmtM(bal))}</span></li></ul>
      ${empties ? `<p class="notice warn">${empties === 1 ? 'Te queda 1 posición vacía' : `Te quedan ${empties} posiciones vacías`}. Cada una resta ${esc(Math.abs(S.settings.empty_slot))} puntos en la jornada.</p>` : ''}
      ${drops.map((b) => `<p class="notice warn">Si te llevas a ${esc(pName(b.player_id))}, venderás a <b>${esc(pName(b.drop))}</b> aunque ahora tengas hueco. Si no quieres, cambia esa ${b.who ? 'oferta' : 'puja'}.</p>`).join('')}
      ${bal < 0 ? '<p class="err">No tienes saldo suficiente.</p>' : ''}
      <div class="row end"><button class="btn ghost" data-close>Seguir editando</button>
      <button class="btn primary" id="do-save" ${bal < 0 ? 'disabled' : ''}>Guardar plantilla</button></div>`);
    $('#do-save').onclick = async (e) => {
      e.target.disabled = true;
      try {
        S.me = await rpc('save_team', { p_token: S.token, p_slots: S.draft.slots });
        initDraft();
        await loadPublic();
        S.ranking = null;
        closeSheet(); render(); toast('Plantilla guardada.');
      } catch (err) {
        // Si mientras tanto ha ganado una puja, se enseña el quinteto nuevo
        try { applyMe(await rpc('me', { p_token: S.token })); closeSheet(); render(); } catch { e.target.disabled = false; }
        toast(err.message);
      }
    };
  }

  // ------------------------------------------------------------------
  // Pujas y ofertas (22/12): se ficha pujando en el mercado o con una oferta a otro participante
  // ------------------------------------------------------------------
  const nf2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
  const fmtM2 = (v) => `${nf2.format(Math.floor((Number(v) || 0) * 100 + 1e-6) / 100)} M`;
  const parseNum = (t) => { const n = Number(String(t).trim().replace(',', '.')); return Number.isFinite(n) && String(t).trim() ? n : null; };
  const isAway = (p) => !!(p && p.away_round && nextRound() && p.away_round === nextRound().id);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  // Sustituye el estado propio. Si el quinteto guardado ha cambiado, el borrador ya no vale.
  function applyMe(me) {
    const same = JSON.stringify((S.me.lineup || []).map((l) => [l.slot, l.player_id, l.captain])) === JSON.stringify((me.lineup || []).map((l) => [l.slot, l.player_id, l.captain]));
    const keep = same && isDirty() ? S.draft : null;
    S.me = me;
    if (keep) S.draft = keep; else initDraft();
  }
  // Acción del participante: el servidor devuelve su estado nuevo
  async function act(fn, args, ok, reload) {
    applyMe(await rpc(fn, { p_token: S.token, ...args }));
    if (reload) await loadPublic();
    S.ranking = null; S.league = null;
    closeSheet(); render(); if (ok) toast(ok);
  }
  const myBid = (pid) => ((S.me && S.me.bids) || []).find((b) => b.player_id === pid);

  // Ventana para pujar (o, con seller, para hacer una oferta)
  function bidSheet(pid, seller) {
    const me = S.me, p = S.players.get(pid), v = value(pid);
    const old = seller ? me.offers_out.find((o) => o.status === 'abierta' && o.player_id === pid && o.who === seller.name) : myBid(pid);
    const back = old ? Math.max(0, Number(old.amount) - (old.drop ? value(old.drop) : 0)) : 0;
    const free = Number(me.free) + back;
    const open = [...me.bids, ...me.offers_out.filter((o) => o.status === 'abierta')].filter((x) => x !== old);
    // Un hueco vale para varias pujas y ofertas a la vez: se lo queda la primera que salga (Quintana, 29/12)
    const holes = 5 - me.lineup.length, wait = open.filter((x) => !x.drop), shared = holes > 0 && wait.length >= holes;
    const drops = me.lineup.filter((l) => !open.some((x) => x.drop === l.player_id) && !(seller && l.sell_locked));
    const max = seller ? v * Number(S.settings.offer_max || 2) : Infinity;
    const sel = (old && old.drop) || (holes > 0 ? '' : null);
    openSheet(`<div class="phead">${avatar(p)}<div><h2>${seller ? 'Oferta' : 'Pujar'} por ${esc(p.display_name)}${badge(p)}</h2>
        <div class="sub"><span>Vale ${esc(fmtM(v))}</span><span>Te quedan ${esc(fmtM2(free))} libres</span></div></div></div>
      <p class="small muted">${seller ? `Se lo ofreces a ${esc(seller.name)}, que tiene 48 horas para aceptar o rechazar. Entre ${esc(fmtM(v))} y ${esc(fmtM(max))}.` : 'Los demás ven cuánta gente puja, pero no quién ni cuánto. A las 12:00 se lo lleva la más alta de tu liga; si empatáis, quien pujó antes. Si pierdes, no pagas nada.'}</p>
      <label for="bid-a">${seller ? '¿Cuánto ofreces?' : '¿Cuánto pujas?'} (en millones)</label>
      <input id="bid-a" class="bid-amount" type="text" inputmode="decimal" autocomplete="off" value="${esc(nf2.format(old ? old.amount : v).replace(/\./g, ''))}">
      <div class="bid-steps" role="group" aria-label="Subir o bajar la cantidad">
        ${[-1, -0.5, -0.1].map((x) => `<button type="button" class="btn ghost minus" data-add="${x}" aria-label="Restar ${esc(nf2.format(-x))} M">−${esc(nf2.format(-x))}</button>`).join('')}
        ${[0.1, 0.5, 1].map((x) => `<button type="button" class="btn ghost plus" data-add="${x}" aria-label="Sumar ${esc(nf2.format(x))} M">+${esc(nf2.format(x))}</button>`).join('')}</div>
      <label for="bid-d">${holes > 0 ? 'Si te lo llevas, ¿a quién vendes?' : 'Tienes el quinteto lleno: si te lo llevas, ¿a quién vendes?'}</label>
      <select id="bid-d">${sel === null ? '<option value="none" selected>Elige a alguien…</option>' : ''}${holes > 0 ? `<option value="" ${sel === '' ? 'selected' : ''}>A nadie: tengo hueco</option>` : ''}
        ${drops.map((l) => `<option value="${l.player_id}" ${sel === l.player_id ? 'selected' : ''}>${esc(pName(l.player_id))} (cobras ${esc(fmtM(value(l.player_id)))})</option>`).join('')}</select>
      ${shared ? `<p class="notice warn" id="bid-h">${holes === 1 ? 'Ese hueco también lo espera' : 'Esos huecos también los espera'} lo que tienes abierto por ${wait.map((x) => `<b>${esc(pName(x.player_id))}</b>`).join(', ')}. Se lo queda quien salga primero; lo que ya no quepa no sale adelante y no lo pagas.</p>` : ''}
      <p class="small" id="bid-t"></p><p class="err" id="bid-e" hidden></p>
      <div class="row end">${old ? `<button class="btn line" id="bid-x">Retirar</button>` : ''}<button class="btn primary" id="bid-ok">${old ? 'Cambiar' : seller ? 'Enviar oferta' : 'Pujar'}</button></div>`);
    const inp = $('#bid-a'), dr = $('#bid-d'), ok = $('#bid-ok');
    const check = () => {
      const a = parseNum(inp.value), d = dr.value === 'none' ? null : dr.value === '' ? 0 : Number(dr.value);
      const got = d ? value(d) : 0;
      let e = '';
      if (a == null) e = 'Escribe una cantidad, por ejemplo 4,5.';
      else if (a < v) e = `Lo mínimo es su valor: ${fmtM(v)}.`;
      else if (a > max + 1e-9) e = `Lo máximo que se puede ofrecer es ${fmtM(max)}.`;
      else if (d != null && Math.max(0, a - got) > free + 1e-9) e = `No te llega: como mucho puedes poner ${fmtM2(free + got)}.`;
      $('#bid-e').textContent = e; $('#bid-e').hidden = !e;
      $('#bid-t').textContent = e ? '' : d == null ? 'Elige a quién vendes para poder pujar.' : `Si sale bien, tu saldo pasa de ${fmtM2(me.balance)} a ${fmtM2(Number(me.balance) + got - a)}${open.length ? ', sin contar tus otras pujas y ofertas' : ''}.`;
      // Sin elegir a quién vende el botón no se apaga: al tocarlo se le dice qué falta (en el móvil,
      // tocar un botón apagado no hacía nada y el doble toque acababa en zoom)
      ok.disabled = !!e;
      dr.classList.toggle('need', d == null);
      if ($('#bid-h')) $('#bid-h').hidden = !!d;
      // No se puede bajar de su valor ni pasar del máximo de una oferta
      $$('[data-add]').forEach((b) => { const x = Number(b.dataset.add); b.disabled = a != null && (x < 0 ? a <= v + 1e-9 : a >= max - 1e-9); });
      return { a, d };
    };
    inp.oninput = check; dr.onchange = check; check();
    $$('[data-add]').forEach((b) => { b.onclick = () => {
      const n = Math.round(100 * Math.min(max, Math.max(v, (parseNum(inp.value) || v) + Number(b.dataset.add)))) / 100;
      inp.value = nf2.format(n).replace(/\./g, ''); check(); }; });
    const send = async (fn) => { $$('#sheet-body button').forEach((b) => { b.disabled = true; }); try { await fn(); } catch (x) { if (!$('#bid-e')) return; $('#bid-e').textContent = x.message; $('#bid-e').hidden = false; $$('#sheet-body button').forEach((b) => { b.disabled = false; }); } };
    ok.onclick = () => { const { a, d } = check(); if (ok.disabled) return;
      if (d == null) { $('#bid-e').textContent = 'Elige a quién vendes si te lo llevas: tienes el quinteto lleno.'; $('#bid-e').hidden = false; dr.focus(); return; }
      send(() => (seller ? act('make_offer', { p_seller: seller.id, p_player: pid, p_amount: a, p_drop: d || null }, `Oferta enviada a ${seller.name}.`)
        : act('place_bid', { p_player: pid, p_amount: a, p_drop: d || null }, `Puja por ${p.display_name}: ${fmtM2(a)}. Se resuelve a las 12:00.`))); };
    if (old) $('#bid-x').onclick = () => send(() => (seller ? act('cancel_offer', { p_id: old.id }, 'Oferta retirada.') : act('cancel_bid', { p_player: pid }, 'Puja retirada.')));
  }

  // Cómo acabaron las pujas de los últimos días
  function bidResultsHtml() {
    const r = S.me.bid_results || [];
    if (!r.length) return '';
    const line = (b) => {
      const n = `<b>${esc(pName(b.player_id))}</b>`;
      if (b.status === 'ganada') return `<li class="pos"><span>${n}: te lo has llevado</span><span>${esc(fmtM2(b.amount))}</span></li>`;
      if (b.status === 'perdida') return `<li><span>${n}: se lo llevó otro${b.price ? ` por ${esc(fmtM2(b.price))}` : ''}</span><span class="muted">tú, ${esc(fmtM2(b.amount))}</span></li>`;
      return `<li><span>${n}: puja anulada. ${esc(b.note || '')}</span><span class="muted">${esc(fmtM2(b.amount))}</span></li>`;
    };
    return `<div class="card"><h3>Tus últimas pujas</h3><ul class="bd">${r.map(line).join('')}</ul></div>`;
  }
  function offersHtml() {
    const me = S.me, st = { abierta: 'esperando respuesta', aceptada: 'aceptada', rechazada: 'rechazada', caducada: 'caducada', anulada: 'ya no vale' };
    const inn = me.offers_in.map((o) => `<div class="offer"><p><b>${esc(o.who)}</b> te ofrece <b>${esc(fmtM2(o.amount))}</b> por <b>${esc(pName(o.player_id))}</b>, que vale ${esc(fmtM(value(o.player_id)))}. Caduca en ${esc(countdown(o.expires_at))}.</p>
      <div class="row end"><button class="btn line small" data-offer-no="${o.id}">Rechazar</button><button class="btn primary small" data-offer-yes="${o.id}">Aceptar</button></div></div>`).join('');
    const out = me.offers_out.map((o) => `<li class="${o.status === 'aceptada' ? 'pos' : ''}"><span>${esc(pName(o.player_id))}, a ${esc(o.who)}: ${st[o.status]}</span><span>${esc(fmtM2(o.amount))}${o.status === 'abierta' ? ` <button class="link" data-offer-x="${o.id}">Retirar</button>` : ''}</span></li>`).join('');
    return (inn ? `<div class="card gold"><h3>${me.offers_in.length === 1 ? 'Tienes una oferta' : `Tienes ${me.offers_in.length} ofertas`}</h3>${inn}</div>` : '')
      + (out ? `<div class="card"><h3>Ofertas que has hecho</h3><ul class="bd">${out}</ul></div>` : '');
  }
  // La tarjeta de la oferta va debajo de la pista: arriba, una línea lleva hasta ella
  function offerMini() {
    const l = S.me.offers_in; if (!l.length) return '';
    return `<button class="todo-mini" id="offer-open"><span class="todo-dot">${l.length}</span><span>${l.length === 1 ? `${esc(l[0].who)} te ofrece ${esc(fmtM2(l[0].amount))} por ${esc(pName(l[0].player_id))}` : 'Tienes ofertas sin contestar'}</span><span class="todo-go" aria-hidden="true">›</span></button>`;
  }
  function bindOffers() {
    const go = $('#offer-open'); if (go) go.onclick = () => $('.offer').closest('.card').scrollIntoView({ behavior: 'smooth', block: 'center' });
    const run = (b, fn, id, args, ok) => { b.onclick = async () => {
      if (fn === 'answer_offer' && isDirty()) return toast('Antes guarda o descarta los cambios de tu plantilla.');
      if (args.p_accept && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Pulsa otra vez para venderlo'; return; }
      b.disabled = true;
      try { await act(fn, { p_id: id, ...args }, ok); } catch (e) { b.disabled = false; toast(e.message); } }; };
    $$('[data-offer-yes]').forEach((b) => run(b, 'answer_offer', Number(b.dataset.offerYes), { p_accept: true }, 'Trato hecho. Tienes un hueco: búscale sustituto en el mercado.'));
    $$('[data-offer-no]').forEach((b) => run(b, 'answer_offer', Number(b.dataset.offerNo), { p_accept: false }, 'Oferta rechazada.'));
    $$('[data-offer-x]').forEach((b) => run(b, 'cancel_offer', Number(b.dataset.offerX), {}, 'Oferta retirada.'));
  }

  // ------------------------------------------------------------------
  // Logros, ¿cuántos te tienen? y precio
  // ------------------------------------------------------------------
  const ACH = {
    mejor_jornada: ['Mejor de la jornada', 'El que más puntos hizo'], ideal: ['Quinteto ideal', 'Los 5 mejores de la jornada'],
    casi_ideal: ['Casi ideal', '3 o más del quinteto ideal'], capitan: ['Buen ojo', 'Capitán acertado 3 jornadas seguidas'],
    cien: ['Club de los 100', '100 puntos en la temporada'], porra_pleno: ['Pleno en la porra', 'Todos los ganadores de la jornada'],
    porra_exacta: ['Al milímetro', 'Diferencia exacta en la porra'], primera_puja: ['Primer martillazo', 'Ganar una puja'], trato: ['Trato hecho', 'Cerrar una oferta'],
  };
  function achHtml(list, all) {
    const got = new Map((list || []).map((a) => [a.code, a.n]));
    const codes = Object.keys(ACH).filter((c) => all || got.has(c)).sort((a, b) => got.has(b) - got.has(a));
    return codes.length ? `<ul class="achs">${codes.map((c) => `<li class="${got.has(c) ? 'on' : ''}"><b>${esc(ACH[c][0])}${got.get(c) > 1 ? ` ×${esc(got.get(c))}` : ''}</b><span>${esc(ACH[c][1])}</span></li>`).join('')}</ul>` : '<p class="small muted">Todavía ninguno.</p>';
  }
  const own = (pid) => { const o = S.own; if (!o || !Number(o.total)) return null; const [n, c] = (o.players || {})[pid] || [0, 0]; return { n, c, pct: Math.round(100 * n / o.total), total: o.total, number: o.number }; };
  function ownHtml(pid) {
    const o = own(pid); if (!o) return '<p class="small muted">Cuántos lo tienen se verá cuando se cierre la primera jornada.</p>';
    return `<p class="own"><b>${o.pct} %</b> <span>${o.n ? `Lo ${o.n === 1 ? 'tenía' : 'tenían'} ${o.n} de ${esc(o.total)} al cerrarse la jornada ${esc(o.number)}${o.c ? `, ${plural(o.c, 'como capitán', 'de ellos como capitán')}` : ', nadie como capitán'}.` : `No lo tenía nadie al cerrarse la jornada ${esc(o.number)}.`}</span></p>`;
  }
  // Valor después de cada partido, con la misma fórmula que el servidor (value_calc)
  function priceSeries(pid) {
    const s = S.settings, num = (k) => Number(s[k]);
    const gs = (S.gamesBy.get(pid) || []).filter((g) => g.played).slice().reverse();
    return gs.map((g, i) => {
      const last = gs.slice(Math.max(0, i + 1 - num('value_games')), i + 1);
      const sum = last.reduce((t, x) => t + gPoints(x), 0) + num('value_fill') * Math.max(num('value_min_games') - last.length, 0);
      const v = num('value_base') + num('value_per_point') * sum / Math.max(last.length, num('value_min_games'));
      return { j: g.league_j, rival: g.rival, v: Math.min(num('value_max'), Math.max(num('value_min'), Math.round(v * 10 + 1e-9) / 10)) };
    });
  }
  function priceChart(pid) {
    const d = priceSeries(pid); if (d.length < 2) return '';
    const vs = d.map((x) => x.v), step = Math.max(...vs) - Math.min(...vs) > 4 ? 2 : 1;
    const lo = Math.floor(Math.min(...vs) / step) * step, hi = Math.max(lo + step, Math.ceil(Math.max(...vs) / step) * step);
    const X = (i) => 34 + i * 276 / (d.length - 1), Y = (v) => 112 - (v - lo) / (hi - lo) * 96;
    const ticks = []; for (let t = lo; t <= hi; t += step) ticks.push(t);
    const e = d.length - 1;
    return `<h3>Su precio, partido a partido</h3><div class="price" data-price="${pid}"><p class="price-tip" aria-live="polite">Ahora vale <b>${esc(fmtM(vs[e]))}</b></p>
      <svg viewBox="0 0 330 136" role="img" aria-label="Precio después de cada partido: ${d.map((x) => `J${x.j} ${fmtM(x.v)}`).join(', ')}">
      ${ticks.map((t) => `<line class="grid" x1="34" x2="318" y1="${Y(t)}" y2="${Y(t)}"/><text class="ax" x="28" y="${Y(t) + 4}" text-anchor="end">${esc(fmtN(t))}</text>`).join('')}
      <text class="ax" x="34" y="131">J${esc(d[0].j)}</text><text class="ax" x="${X(e)}" y="131" text-anchor="end">J${esc(d[e].j)}</text>
      <line class="cross" x1="${X(e)}" x2="${X(e)}" y1="16" y2="112"/><path class="line" d="M${d.map((x, i) => `${X(i).toFixed(1)} ${Y(x.v).toFixed(1)}`).join('L')}"/>
      <circle class="dot" r="5" cx="${X(e)}" cy="${Y(vs[e])}"/></svg></div>`;
  }
  function bindPrice() {
    const box = $('[data-price]'); if (!box) return;
    const d = priceSeries(Number(box.dataset.price)), svg = $('svg', box), n = d.length - 1;
    const cy = (v) => { const p = $('.line', box).getAttribute('d').slice(1).split('L').map((t) => Number(t.split(' ')[1])); return p[v]; };
    const show = (ev) => {
      const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * 330;
      const i = Math.max(0, Math.min(n, Math.round((x - 34) / 276 * n))), px = 34 + i * 276 / n;
      $('.cross', box).setAttribute('x1', px); $('.cross', box).setAttribute('x2', px); $('.dot', box).setAttribute('cx', px); $('.dot', box).setAttribute('cy', cy(i));
      $('.price-tip', box).innerHTML = `${i === n ? 'Ahora vale' : `Tras la J${esc(d[i].j)}${d[i].rival ? ` (${esc(d[i].rival)})` : ''} valía`} <b>${esc(fmtM(d[i].v))}</b>`;
    };
    svg.onpointermove = show; svg.onpointerdown = show;
  }

  // ------------------------------------------------------------------
  // Porra
  // ------------------------------------------------------------------
  const pickOf = (mid) => ((S.me && S.me.picks) || []).find((k) => k.match_id === mid);
  const pickText = (k) => `${k.win ? 'Ganamos' : 'Perdemos'}${k.margin ? ` de ${k.margin}` : ''}`;
  function porraHtml(m) {
    if (!S.me || S.me.is_admin || m.postponed) return '';
    const r = roundOf(m.round_id), k = pickOf(m.id);
    if (r && r.status === 'pending' && r.lock_at && new Date(r.lock_at).getTime() > now()) {
      const d = (S.porra && S.porra[m.id]) || { win: k ? k.win : null, margin: k && k.margin ? k.margin : '' };
      return `<div class="porra" data-porra="${m.id}"><div class="seg"><button type="button" data-w="1" class="${d.win === true ? 'on' : ''}" aria-pressed="${d.win === true}">Ganamos</button><button type="button" data-w="0" class="${d.win === false ? 'on' : ''}" aria-pressed="${d.win === false}">Perdemos</button></div>
        <label>de <input type="number" min="1" max="99" inputmode="numeric" placeholder="?" value="${esc(d.margin)}" aria-label="Diferencia de puntos (opcional)"> puntos</label></div>`;
    }
    if (!k) return '';
    return `<p class="porra-res small">Tu porra: <b>${esc(pickText(k))}</b>${k.paid == null ? '' : Number(k.paid) > 0 ? ` · <b class="pos-t">acertaste${k.hit_margin ? ' también la diferencia' : ''}: +${esc(fmtM2(k.paid))}</b>` : ' · no acertaste'}</p>`;
  }
  function bindPorra() {
    const boxes = $$('[data-porra]'); if (!boxes.length) return;
    S.porra = S.porra || {};
    const cur = (b) => { const k = pickOf(Number(b.dataset.porra)); return S.porra[b.dataset.porra] || { win: k ? k.win : null, margin: k && k.margin ? k.margin : '' }; };
    // Puede haber dos botones: el de la jornada y el de «Próximas jornadas» (con una en juego solo está este)
    const saves = $$('[data-porra-save]');
    const mark = () => { const none = !Object.values(S.porra).some((d) => d.win != null); saves.forEach((x) => { x.disabled = none; }); };
    boxes.forEach((b) => {
      $$('[data-w]', b).forEach((x) => { x.onclick = () => { const w = x.dataset.w === '1'; S.porra[b.dataset.porra] = { ...cur(b), win: w }; $$('[data-w]', b).forEach((y) => { y.classList.toggle('on', y === x); y.setAttribute('aria-pressed', y === x); }); mark(); }; });
      $('input', b).oninput = (e) => { S.porra[b.dataset.porra] = { ...cur(b), margin: e.target.value }; mark(); };
    });
    mark();
    const save = async (e) => {
      e.target.disabled = true;
      try {
        let me;
        for (const [id, d] of Object.entries(S.porra)) if (d.win != null) me = await rpc('save_pick', { p_token: S.token, p_match: Number(id), p_win: d.win, p_margin: Number(d.margin) > 0 ? Math.round(Number(d.margin)) : null });
        S.porra = null; if (me) applyMe(me); render(); toast('Porra guardada. La puedes cambiar hasta el cierre.');
      } catch (x) { e.target.disabled = false; toast(x.message); }
    };
    saves.forEach((x) => { x.onclick = save; });
  }

  // ------------------------------------------------------------------
  // Compartir y descargar
  // ------------------------------------------------------------------
  const appUrl = () => location.origin + location.pathname;
  async function shareText(text) {
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

  // ------------------------------------------------------------------
  // Resumen de la jornada e imagen para compartir
  // ------------------------------------------------------------------
  const lastScored = () => [...S.rounds].reverse().find((r) => r.status === 'scored') || null;
  function summaryOf(rid) {
    if (!S.sum[rid]) { S.sum[rid] = { loading: true }; rpc('round_summary', { p_round: rid }).then((x) => { S.sum[rid] = x || { loading: true }; render(); }).catch(() => { delete S.sum[rid]; }); }
    return S.sum[rid].loading ? null : S.sum[rid];
  }
  // Pestaña «Jornada» (Marc, 22/12): el resumen de cada jornada puntuada, para todos. Las imágenes para
  // WhatsApp solo se crean en el panel del administrador.
  function viewJornada() {
    const scored = S.rounds.filter((r) => r.status === 'scored');
    const head = `<h1>Jornada</h1>${S.me && !S.me.is_admin ? subNav([['partidos', 'Partidos y porra'], ['jornada', 'Resultados']], 'jornada') : ''}`;
    if (!scored.length) return `${head}<div class="card empty"><h2>Todavía no se ha jugado ninguna jornada</h2><p class="muted">Cuando se puntúe la primera, aquí verás el quinteto ideal, el jugador de la jornada y cómo te ha ido.</p></div>${voteHtml()}${hallHtml()}`;
    const rid = scored.some((r) => r.id === S.jr) ? S.jr : scored[scored.length - 1].id;
    const s = summaryOf(rid), r = roundOf(rid);
    const pick = scored.length > 1 ? `<div class="filters jr-pick" role="group" aria-label="Elegir jornada">${[...scored].reverse().map((x) => `<button data-jr="${x.id}" class="${x.id === rid ? 'on' : ''}" aria-pressed="${x.id === rid}">Jornada ${esc(x.number)}</button>`).join('')}</div>` : '';
    if (!s) return `${head}${pick}<p class="loading">Cargando…</p>`;
    const mine = S.me && !S.me.is_admin ? S.results.find((x) => x.participant_id === S.me.id && x.round_id === rid) : null;
    const star = s.ideal[0];
    const fig = (l, v, x, cls = '') => v ? `<div class="fig ${cls}"><span>${l}</span><b>${esc(v)}</b><em>${esc(x)}</em></div>` : '';
    return `${head}${pick}
      <div class="jr-top">
        ${star ? `<button class="star" data-player="${star.player_id}">${avatar(S.players.get(star.player_id))}<span class="star-txt"><span>Jugador de la jornada ${esc(s.number)}</span><b>${esc(pName(star.player_id))}</b><em>${esc(fmtN(star.points))} puntos</em></span></button>` : ''}
        <div class="figs">${fig('Más puntos', s.top && s.top.name, s.top && `${fmtN(s.top.points)} puntos`)}${fig('Quien más sube', s.up && s.up.name, s.up && `▲ ${s.up.moved} puestos`, 'up')}${fig('Quien más baja', s.down && s.down.name, s.down && `▼ ${s.down.moved} puestos`, 'down')}${s.average != null ? `<div class="fig"><span>Media de todos</span><b>${esc(fmtN(s.average))}</b><em>puntos</em></div>` : ''}</div>
      </div>
      <div class="card"><h2>Quinteto ideal</h2><p class="small muted">Los 5 que más puntos hicieron en la jornada ${esc(s.number)}. Con el mejor de capitán suman <b>${esc(fmtN(s.ideal_total))} puntos</b>. Toca a uno para ver su partido.</p>${idealCourt(s)}</div>
      ${mine ? `<div class="card"><h2>Tu jornada</h2>${idealHtml(mine)}${roundResultHtml({ ...mine, round: r })}</div>` : ''}
      ${voteHtml()}${hallHtml()}`;
  }
  // Los 5 mejores de la jornada sobre la pista; el primero, de capitán
  const idealPts = (x, i) => Number(x.points) * (i === 0 && Number(x.points) > 0 ? 2 : 1);
  function idealCourt(s) {
    const slots = s.ideal.map((x, i) => ({ slot: i + 1, player_id: x.player_id, captain: i === 0, pts: idealPts(x, i) }));
    return `<div class="ideal-court">${courtHtml(slots, true, (x) => `${fmtN(x.pts)} puntos`)}</div>`;
  }
  // Tu quinteto frente al ideal (en el desglose de tu última jornada)
  function idealHtml(res) {
    const s = summaryOf(res.round_id); if (!s || !Number(s.ideal_total)) return '';
    const mine = (res.detail || []).map((d) => d.player_id), hit = s.ideal.filter((x) => mine.includes(x.player_id)).length;
    const pct = Math.max(0, Math.min(100, Math.round(100 * res.points / s.ideal_total)));
    return `<div class="vs"><p><b>Frente al ideal:</b> ${esc(fmtN(res.points))} de ${esc(fmtN(s.ideal_total))} puntos (${pct} %). ${hit ? `Tenías a ${hit} de los 5 mejores.` : 'No tenías a ninguno de los 5 mejores.'}</p><div class="meter"><i style="width:${pct}%"></i></div></div>`;
  }
  // Los del Júnior y los cadetes son menores: en la imagen, que sale del club, solo va el nombre de pila
  const pubName = (pid) => { const p = S.players.get(pid) || {}; return isMinor(p.team) ? String(p.display_name).split(' ')[0] : p.display_name || ''; };
  async function summaryImage(s) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d');
    try { await Promise.all(['800 60px Saira', '600 36px Saira', '900 90px Saira'].map((f) => document.fonts.load(f))); } catch { /* con la letra del sistema */ }
    const T = (t, px, py, size, w = 600, col = '#fff', al = 'left', max = 940) => { x.font = `${w} ${size}px Saira, sans-serif`; x.fillStyle = col; x.textAlign = al; let z = size; while (x.measureText(t).width > max && z > 20) { z -= 2; x.font = `${w} ${z}px Saira, sans-serif`; } x.fillText(t, px, py); };
    const box = (px, py, w, h, col) => { x.fillStyle = col; x.beginPath(); x.roundRect(px, py, w, h, [40, 12, 40, 12]); x.fill(); };
    const g = x.createLinearGradient(0, 0, 0, 1350); g.addColorStop(0, '#0b226b'); g.addColorStop(1, '#07164a'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.lineCap = 'round'; for (let i = 0; i < 7; i++) { x.strokeStyle = i % 2 ? '#ffc233' : '#2f86ff'; x.globalAlpha = 0.9 - i * 0.1; x.lineWidth = i % 2 ? 6 : 12; x.beginPath(); x.moveTo(-20, 40 + i * 24); x.quadraticCurveTo(420, 50 + i * 22, 800 - i * 70, 10 + i * 30); x.stroke(); } x.globalAlpha = 1;
    const img = new Image(); img.src = 'escudo.png'; try { await img.decode(); x.fillStyle = '#fff'; x.beginPath(); x.arc(930, 130, 88, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(930, 130, 82, 0, 7); x.clip(); x.drawImage(img, 848, 48, 164, 164); x.restore(); } catch { /* sin escudo */ }
    T('Quinteto CB Vila-seca', 70, 262, 38, 600, '#a9c1f5'); T(`Jornada ${s.number}`, 66, 350, 96, 900);
    const star = s.ideal[0];
    if (star) { box(70, 390, 940, 190, '#ffc233'); T('Jugador de la jornada', 112, 452, 34, 600, '#07164a'); T(pubName(star.player_id), 112, 530, 66, 900, '#07164a', 'left', 620); T(`${fmtN(star.points)}`, 970, 506, 96, 900, '#07164a', 'right', 220); T('puntos', 970, 556, 30, 600, '#07164a', 'right'); }
    box(70, 610, 940, 410, '#143083'); T('Quinteto ideal', 112, 676, 44, 800); T(`${fmtN(s.ideal_total)} puntos`, 970, 676, 40, 800, '#ffc233', 'right');
    s.ideal.forEach((p, i) => { const y = 744 + i * 58; T(`${pubName(p.player_id)}${i === 0 ? '  (capitán ×2)' : ''}`, 112, y, 40, 600, '#fff', 'left', 680); T(fmtN(p.points * (i === 0 && p.points > 0 ? 2 : 1)), 970, y, 40, 800, '#fff', 'right'); });
    const cells = [['Más puntos', s.top && s.top.name, s.top && `${fmtN(s.top.points)} puntos`], ['Quien más sube', s.up && s.up.name, s.up && `▲ ${s.up.moved}`], ['Quien más baja', s.down && s.down.name, s.down && `▼ ${s.down.moved}`]].filter((z) => z[1]);
    const w = (940 - 20 * (cells.length - 1)) / Math.max(1, cells.length);
    cells.forEach(([l, n, v], i) => { const px = 70 + i * (w + 20); box(px, 1050, w, 200, '#143083'); T(l, px + 30, 1104, 30, 600, '#a9c1f5', 'left', w - 50); T(n, px + 30, 1160, 42, 800, '#fff', 'left', w - 50); T(v, px + 30, 1216, 38, 800, '#ffc233', 'left', w - 50); });
    T(appUrl().replace(/^https?:\/\/|\/$/g, ''), 540, 1312, 30, 600, '#a9c1f5', 'center');
    return new Promise((r) => { c.toBlob(r, 'image/png'); });
  }
  // ------------------------------------------------------------------
  // Imágenes para la comunidad de WhatsApp (Marc, 22/12): 1080 × 1350, el formato que mejor se ve en el móvil
  // ------------------------------------------------------------------
  const JERSEY_COL = { SM: ['#2d7ff2', '#ffc233', '#fff'], SF: ['#f1f6ff', '#2d7ff2', '#123a9c'], JF: ['#ffc233', '#fff', '#07164a'] };
  async function poster(draw) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d');
    try { await Promise.all(['800 60px Saira', '600 36px Saira', '900 90px Saira', '500 30px Saira'].map((f) => document.fonts.load(f))); } catch { /* con la letra del sistema */ }
    const K = {
      x,
      T(t, px, py, size, w = 600, col = '#fff', al = 'left', max = 940) { t = String(t ?? ''); x.font = `${w} ${size}px Saira, sans-serif`; x.fillStyle = col; x.textAlign = al; let z = size; while (x.measureText(t).width > max && z > 18) { z -= 2; x.font = `${w} ${z}px Saira, sans-serif`; } x.fillText(t, px, py); },
      box(px, py, w, h, col, r = [40, 12, 40, 12]) { x.fillStyle = col; x.beginPath(); x.roundRect(px, py, w, h, r); x.fill(); },
      async img(src) { const i = new Image(); i.src = src; await i.decode(); return i; },
      // Ficha redonda: la foto si la hay; si no, el color de la camiseta del equipo y el dorsal
      async face(p, cx, cy, r, ring = '#ffc233') {
        const [tela, borde, num] = JERSEY_COL[(p || {}).team] || JERSEY_COL.SM;
        x.save(); x.beginPath(); x.arc(cx, cy, r + 7, 0, 7); x.fillStyle = ring; x.fill(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = tela; x.fill(); x.clip();
        let ok = false;
        if (p && p.photo && p.photo.startsWith('data:image/')) { try { const i = await K.img(p.photo); x.drawImage(i, cx - r, cy - r, 2 * r, 2 * r); ok = true; } catch { /* sin foto */ } }
        if (!ok) { x.strokeStyle = borde; x.lineWidth = r * 0.12; x.beginPath(); x.arc(cx, cy, r * 0.94, 0, 7); x.stroke(); K.T((p && p.dorsal) ?? '', cx, cy + r * 0.32, r * 0.95, 900, num, 'center', r * 1.6); }
        x.restore();
      },
    };
    // Fondo de pabellón, rayas del escudo y escudo
    const g = x.createLinearGradient(0, 0, 0, 1350); g.addColorStop(0, '#0b226b'); g.addColorStop(1, '#07164a'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.lineCap = 'round'; for (let i = 0; i < 7; i++) { x.strokeStyle = i % 2 ? '#ffc233' : '#2f86ff'; x.globalAlpha = 0.9 - i * 0.1; x.lineWidth = i % 2 ? 6 : 12; x.beginPath(); x.moveTo(-20, 40 + i * 24); x.quadraticCurveTo(420, 50 + i * 22, 800 - i * 70, 10 + i * 30); x.stroke(); } x.globalAlpha = 1;
    try { const i = await K.img('escudo.png'); x.fillStyle = '#fff'; x.beginPath(); x.arc(930, 130, 88, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(930, 130, 82, 0, 7); x.clip(); x.drawImage(i, 848, 48, 164, 164); x.restore(); } catch { /* sin escudo */ }
    K.T('Quinteto CB Vila-seca', 70, 262, 38, 600, '#a9c1f5');
    await draw(K);
    K.T(appUrl().replace(/^https?:\/\/|\/$/g, ''), 540, 1312, 30, 600, '#a9c1f5', 'center');
    return new Promise((r) => { c.toBlob(r, 'image/png'); });
  }
  // Quinteto ideal sobre una pista en perspectiva
  const imgIdeal = (s) => poster(async (K) => {
    const { x, T } = K;
    T('Quinteto ideal', 66, 350, 96, 900); T(`Jornada ${s.number}  ·  ${fmtN(s.ideal_total)} puntos`, 70, 410, 40, 700, '#ffc233');
    const fl = x.createLinearGradient(0, 450, 0, 1250); fl.addColorStop(0, '#0c2f8c'); fl.addColorStop(1, '#1b57c4');
    x.fillStyle = fl; x.beginPath(); x.moveTo(190, 450); x.lineTo(890, 450); x.lineTo(1040, 1250); x.lineTo(40, 1250); x.closePath(); x.fill();
    x.fillStyle = '#ffc2338c'; x.beginPath(); x.moveTo(420, 450); x.lineTo(660, 450); x.lineTo(690, 760); x.lineTo(390, 760); x.closePath(); x.fill();
    x.strokeStyle = '#ffffffb0'; x.lineWidth = 5; x.beginPath(); x.moveTo(190, 450); x.lineTo(890, 450); x.lineTo(1040, 1250); x.lineTo(40, 1250); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(420, 450); x.lineTo(390, 760); x.lineTo(690, 760); x.lineTo(660, 450); x.stroke();
    x.beginPath(); x.ellipse(540, 760, 150, 70, 0, 0, Math.PI); x.stroke();
    x.beginPath(); x.moveTo(205, 450); x.lineTo(205, 560); x.ellipse(540, 560, 335, 410, 0, Math.PI, 0, true); x.lineTo(875, 450); x.stroke();
    x.fillStyle = '#ffffffb0'; x.beginPath(); x.ellipse(540, 505, 26, 12, 0, 0, 7); x.lineWidth = 4; x.stroke(); x.lineWidth = 5;
    const spots = [[540, 640], [230, 760], [850, 760], [330, 1060], [750, 1060]];
    for (let i = 0; i < s.ideal.length && i < 5; i++) {
      const it = s.ideal[i], p = S.players.get(it.player_id) || {}, [cx, cy] = spots[i], cap = i === 0;
      await K.face(p, cx, cy, cap ? 92 : 80, cap ? '#ffc233' : '#fff');
      if (cap) { K.box(cx - 74, cy - 160, 148, 46, '#ffc233', [14, 4, 14, 4]); T('Capitán ×2', cx, cy - 127, 28, 800, '#07164a', 'center'); }
      const by = cy + (cap ? 108 : 96);
      K.box(cx - 150, by, 300, 104, '#07164ae6', [22, 6, 22, 6]);
      T(pubName(it.player_id), cx, by + 46, 36, 800, '#fff', 'center', 270);
      T(`${fmtN(idealPts(it, i))} puntos`, cx, by + 88, 30, 700, '#8fd6ff', 'center', 270);
    }
  });
  // Recordatorio del cierre de la jornada
  const imgLock = (r) => poster(async (K) => {
    const { T } = K;
    T('Se cierra la', 70, 350, 64, 800); T(`jornada ${r.number}`, 66, 440, 96, 900, '#ffc233');
    K.box(70, 480, 940, 170, '#ffc233'); T('Cierre del quinteto', 112, 540, 32, 600, '#07164a');
    T(fmtTs(r.lock_at).replace(/^./, (c) => c.toUpperCase()), 112, 612, 52, 900, '#07164a', 'left', 860);
    const ms = S.matches.filter((m) => m.round_id === r.id && !m.postponed).sort((a, b) => `${a.match_date}${a.match_time}`.localeCompare(`${b.match_date}${b.match_time}`)).slice(0, 4);
    const out = [...S.players.values()].filter((p) => p.active && (isAway(p) || ['lesionado', 'sancionado'].includes(p.status))).map((p) => pubName(p.id));
    const bottom = out.length ? 1040 : 1150, h = Math.min(170, Math.floor((bottom - 760) / Math.max(1, ms.length)) - 18);
    T('Partidos que puntúan', 70, 730, 40, 800);
    ms.forEach((m, i) => { const y = 760 + i * (h + 18), big = h >= 140; K.box(70, y, 940, h, '#143083');
      T(`${teamShort(m.team)}  ·  ${m.home ? 'en casa' : 'fuera'}`, 110, y + (big ? 52 : 40), big ? 32 : 28, 600, '#a9c1f5', 'left', 560);
      T(m.rival || 'Rival por confirmar', 110, y + (big ? 112 : 82), big ? 48 : 36, 800, '#fff', 'left', 600);
      T(m.match_date ? fmtDay(m.match_date) : 'Fecha por confirmar', 970, y + (big ? 52 : 40), big ? 32 : 28, 600, '#a9c1f5', 'right', 300);
      T(m.match_time ? m.match_time.slice(0, 5) : '', 970, y + (big ? 118 : 84), big ? 64 : 40, 900, '#ffc233', 'right'); });
    if (out.length) { K.box(70, 1062, 940, 110, '#4a1d2a'); T('No juegan', 110, 1104, 30, 800, '#ff9c9c'); T(out.join(', '), 110, 1150, 32, 600, '#fff', 'left', 860); }
    K.x.strokeStyle = '#ffc233'; K.x.lineWidth = 4; K.x.beginPath(); K.x.roundRect(70, 1194, 940, 76, [30, 10, 30, 10]); K.x.stroke();
    T('Guarda tu quinteto, elige capitán y haz la porra', 540, 1244, 34, 700, '#fff', 'center', 880);
  });
  // Jugador del mes (el más votado)
  const imgMonth = (m) => poster(async (K) => {
    const { T } = K, p = S.players.get(m.player_id) || {};
    T('Jugador de', 70, 350, 64, 800); T(monthName(m.month), 66, 440, 96, 900, '#ffc233');
    await K.face(p, 540, 700, 190);
    K.box(140, 930, 800, 230, '#143083');
    T(pubName(m.player_id), 540, 1020, 72, 900, '#fff', 'center', 740); T(teamShort(p.team), 540, 1070, 34, 600, '#a9c1f5', 'center');
    T(`${m.votes} de ${plural(m.total, 'voto', 'votos')}`, 540, 1130, 42, 800, '#ffc233', 'center');
  });
  // Salón de la fama de una temporada
  const imgHall = (h) => poster(async (K) => {
    const { T } = K, d = h.data || {}, pod = d.podium || [], w = pod[0] || {};
    T('Salón de la fama', 66, 350, 90, 900); T(`Temporada ${h.season}`, 70, 410, 40, 700, '#ffc233');
    K.box(70, 450, 940, 230, '#ffc233'); T('Campeón', 112, 512, 34, 600, '#07164a'); T(w.name, 112, 600, 72, 900, '#07164a', 'left', 620);
    T(fmtN(w.points), 970, 590, 96, 900, '#07164a', 'right', 260); T('puntos', 970, 640, 30, 600, '#07164a', 'right');
    pod.slice(1, 3).forEach((z, i) => { const px = 70 + i * 480; K.box(px, 710, 460, 150, '#143083'); T(`${i + 2}.º`, px + 30, 768, 34, 800, '#ffc233'); T(z.name, px + 30, 822, 40, 800, '#fff', 'left', 260); T(fmtN(z.points), px + 430, 822, 40, 800, '#a9c1f5', 'right', 120); });
    K.box(70, 890, 940, 330, '#143083'); T('Su quinteto', 112, 950, 40, 800);
    (d.lineup || []).slice(0, 5).forEach((z, i) => T(`${z.name}${z.captain ? '  (capitán)' : ''}`, 112, 1006 + i * 46, 34, 600, '#fff', 'left', 840));
    if (d.most_signed) T(`El más fichado: ${d.most_signed.name} (${plural(d.most_signed.times, 'vez', 'veces')})`, 540, 1262, 32, 700, '#ffc233', 'center');
  });
  // Lo que se puede crear ahora mismo y, si no, por qué
  function shareItems() {
    const r = lastScored(), s = r ? summaryOf(r.id) : null, nr = nextRound(), h = S.hall || { seasons: [], months: [] };
    return [
      { k: 'resumen', title: 'Resumen de la jornada', desc: 'Jugador de la jornada, quinteto ideal, quien más puntos ha hecho y quien más sube y baja.', key: s && `r${s.round_id}`, make: () => summaryImage(s), none: r ? 'Cargando el resumen…' : 'Se podrá crear cuando se puntúe la primera jornada.' },
      { k: 'ideal', title: 'Quinteto ideal', desc: 'Los 5 mejores de la última jornada sobre la pista, con sus puntos.', key: s && s.ideal.length && `i${s.round_id}`, make: () => imgIdeal(s), none: r ? 'Cargando el resumen…' : 'Se podrá crear cuando se puntúe la primera jornada.' },
      { k: 'cierre', title: 'Recordatorio del cierre', desc: 'Cuándo se cierra la jornada, qué partidos puntúan y quién no juega.', key: nr && `c${nr.id}${nr.lock_at}${[...S.players.values()].filter(isAway).length}`, make: () => imgLock(nr), none: 'No hay ninguna jornada abierta.' },
      { k: 'mes', title: 'Jugador del mes', desc: 'El más votado por los participantes.', key: h.months[0] && `m${h.months[0].month}${h.months[0].votes}`, make: () => imgMonth(h.months[0]), none: 'Saldrá cuando se vote el primero, el de enero (se vota del 1 al 7 de febrero).' },
      { k: 'fama', title: 'Salón de la fama', desc: 'El campeón de la temporada, el podio, su quinteto y el jugador más fichado.', key: h.seasons[0] && `f${h.seasons[0].season}`, make: () => imgHall(h.seasons[0]), none: 'Se crea al cerrar la temporada desde «Ligas y temporada».' },
    ];
  }
  function admShare() {
    const A = S.admin; A.imgs = A.imgs || {};
    const items = shareItems();
    items.forEach((it) => {
      const cur = A.imgs[it.k];
      if (!it.key || (cur && cur.key === it.key)) return;
      A.imgs[it.k] = { key: it.key, loading: true };
      it.make().then((blob) => { A.imgs[it.k] = { key: it.key, blob, url: URL.createObjectURL(blob) }; })
        .catch(() => { A.imgs[it.k] = { key: it.key, error: true }; })
        .finally(() => { if (view() === 'admin' && A.sec === 'share') render(); });
    });
    const card = (it) => { const im = it.key && A.imgs[it.k];
      return `<div class="card share-card"><h3>${esc(it.title)}</h3><p class="small muted">${esc(it.desc)}</p>
        <div class="share-prev">${!it.key ? `<p class="muted">${esc(it.none)}</p>` : !im || im.loading ? '<p class="loading">Creando la imagen…</p>' : im.error ? '<p class="muted">No se ha podido crear.</p>' : `<img src="${im.url}" alt="${esc(it.title)}">`}</div>
        ${im && im.blob ? `<div class="row"><button class="btn primary small" data-img-copy="${it.k}">Copiar</button><button class="btn line small" data-img-dl="${it.k}">Descargar</button></div>` : ''}</div>`; };
    return `<h1>Imágenes para WhatsApp</h1><p class="lead">Para la comunidad de Quinteto CB Vila-seca. «Copiar» y pégala en WhatsApp Web con Ctrl+V, o descárgala y mándala desde el móvil. Se rehacen solas cuando cambian los datos.</p>
      <div class="share-grid">${items.map(card).join('')}</div>`;
  }
  function bindShare() {
    const A = S.admin, im = (k) => (A.imgs || {})[k];
    $$('[data-img-dl]').forEach((b) => { b.onclick = () => { const k = b.dataset.imgDl; download(im(k).blob, `quinteto-${k}.png`); }; });
    $$('[data-img-copy]').forEach((b) => { b.onclick = async () => {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': im(b.dataset.imgCopy).blob })]); toast('Imagen copiada. Pégala en WhatsApp con Ctrl+V.'); }
      catch { toast('Este navegador no deja copiar imágenes: usa «Descargar».'); }
    }; });
  }

  // ------------------------------------------------------------------
  // Jugador del mes y salón de la fama
  // ------------------------------------------------------------------
  const monthName = (d) => new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  function voteHtml() {
    const m = S.me && !S.me.is_admin && S.me.vote_month; if (!m) return '';
    const v = S.me.my_vote;
    return `<div class="card gold"><h3>¿Quién fue el jugador de ${esc(monthName(m))}?</h3><p class="small">${v ? `Has votado a <b>${esc(pName(v))}</b>. Puedes cambiarlo hasta el día 7.` : 'Un voto por cuenta, hasta el día 7. No te puedes votar a ti mismo.'}</p><button class="btn ${v ? 'line' : 'primary'} block" id="vote-open">${v ? 'Cambiar mi voto' : 'Votar'}</button></div>`;
  }
  function voteSheet() {
    const m = S.me.vote_month, by = new Map();
    S.matches.filter((x) => (x.match_date || '').slice(0, 7) === m.slice(0, 7)).forEach((x) => S.games.forEach((g) => { if (g.played && g.team === x.team && g.league_j === x.league_j) by.set(g.player_id, [...(by.get(g.player_id) || []), gPoints(g)]); }));
    const list = [...by].map(([id, p]) => ({ id, n: p.length, avg: p.reduce((a, b) => a + b, 0) / p.length })).filter((x) => x.id !== S.me.player_id && (S.players.get(x.id) || {}).active).sort((a, b) => b.avg - a.avg);
    openSheet(`<h2>Jugador de ${esc(monthName(m))}</h2><p class="small muted">Ordenados por su media de ese mes.</p><div class="coinc-list">${list.map((x) => `<button class="coinc-card${S.me.my_vote === x.id ? ' on' : ''}" data-vote="${x.id}">${avatar(S.players.get(x.id), 'sm')}<span class="coinc-txt"><b>${esc(pName(x.id))}</b><span>Media ${esc(fmtN(x.avg))} en ${plural(x.n, 'partido', 'partidos')}</span></span><span class="coinc-check"></span></button>`).join('') || '<p class="muted">Nadie jugó ese mes.</p>'}</div>`);
    $$('[data-vote]').forEach((b) => { b.onclick = () => act('vote_player', { p_player: Number(b.dataset.vote) }, `Voto guardado: ${pName(Number(b.dataset.vote))}.`).catch((e) => toast(e.message)); });
  }
  function hallHtml() {
    const h = S.hall || { seasons: [], months: [] };
    const sea = h.seasons.map(({ season, data: d }) => { const pod = d.podium || [], w = pod[0] || {}; return `<div class="fame"><span class="fame-season">Temporada ${esc(season)}</span>
      <div class="fame-win"><span>Campeón</span><b>${esc(w.name)}</b><em>${esc(fmtN(w.points))} puntos</em></div>
      ${pod.length > 1 ? `<div class="fame-pod">${pod.slice(1).map((x, i) => `<div class="m${i + 2}"><span>${i + 2}.º</span><b>${esc(x.name)}</b><em>${esc(fmtN(x.points))}</em></div>`).join('')}</div>` : ''}
      ${(d.lineup || []).length ? `<p class="fame-five"><span>Su quinteto</span>${d.lineup.map((x) => `<i${x.captain ? ' class="cap"' : ''}>${esc(x.name)}</i>`).join('')}</p>` : ''}
      ${d.most_signed ? `<p class="small muted" style="margin:10px 0 0">El más fichado: <b>${esc(d.most_signed.name)}</b> (${esc(plural(d.most_signed.times, 'vez', 'veces'))}).</p>` : ''}</div>`; }).join('');
    const mon = h.months.map((m) => `<li><span>${esc(monthName(m.month).replace(/^./, (c) => c.toUpperCase()))} ${esc(m.month.slice(0, 4))}: <b>${esc(pName(m.player_id))}</b></span><span>${esc(m.votes)} de ${esc(plural(m.total, 'voto', 'votos'))}</span></li>`).join('');
    return `<div class="card"><h2>Salón de la fama</h2>${sea || '<p class="small muted">Aquí quedará para siempre quien gane cada temporada, con su quinteto.</p>'}<h3>Jugadores del mes</h3>${mon ? `<ul class="bd">${mon}</ul>` : '<p class="small muted">Se vota del día 1 al 7 de cada mes. El primero, el de enero.</p>'}</div>`;
  }

  // ------------------------------------------------------------------
  // Ligas privadas
  // ------------------------------------------------------------------
  function rankRows(list) {
    const top = Math.max(1, ...list.map((r) => Number(r.total) || 0));
    return `<div class="ranking">${list.map((r, i) => `<div class="rank ${S.me && r.id === S.me.id ? 'me' : ''}${i === 0 && Number(r.total) > 0 ? ' first' : ''}${i < 3 && Number(r.total) > 0 ? ` m${i + 1}` : ''}" style="--p:${Math.max(0, Number(r.total) || 0) / top}" data-part="${esc(r.id)}">
        <span class="pos">${i + 1}</span><span class="who"><b>${esc(r.name)}${S.me && r.id === S.me.id ? '<span class="badge you">Tú</span>' : ''}</b><span class="sub">${r.last == null ? '' : `<span>Última jornada ${esc(fmtN(r.last))}</span>`}<span>Equipo ${esc(fmtM(r.team_value))}</span></span></span>
        <span class="pts">${esc(fmtN(r.total))}</span></div>`).join('') || '<p class="muted">Todavía no hay nadie apuntado.</p>'}</div>`;
  }
  const inviteLink = (code) => `${appUrl()}?liga=${code}`;
  function leagueHtml() {
    const l = S.me.league;
    if (!l) return noLeagueHtml();
    if (!S.league) {
      rpc('get_my_league', { p_token: S.token }).then((r) => { S.league = r; if (view() === 'clasificacion') render(); }).catch((e) => toast(e.message));
      return '<p class="loading">Cargando…</p>';
    }
    return `<h2>${esc(l.name)}</h2>${rankRows(S.league)}
      <div class="card" style="margin-top:14px"><h3>Invita a gente</h3><p>Código: <b class="code">${esc(l.code)}</b></p><button class="btn primary block" id="lg-share">Compartir invitación</button></div>
      <button class="btn line block" id="lg-out">Salir de la liga</button>
      <p class="small muted">Si sales, pierdes tu equipo y tu saldo. Tus puntos siguen en la general del club.</p>`;
  }
  // Sin liga no hay equipo ni mercado: es lo primero que se elige (Marc, 24/12)
  function noLeagueHtml() {
    return `<div class="card"><h2>Elige tu liga para empezar</h2>
      <p>Se juega en una liga con tus colegas. Al entrar recibes 5 jugadores y ${esc(fmtN(S.settings.start_balance))} millones, y compites por los fichajes solo con la gente de tu liga.</p>
      <div class="row"><button class="btn primary" data-lg="join">Entrar con un código</button><button class="btn line" data-lg="new">Crear una liga</button></div></div>`;
  }
  function bindLeague() {
    const on = (sel, fn) => { const b = $(sel); if (b) b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(e.message); } if (b.isConnected) b.disabled = false; }; };
    on('#lg-share', () => shareText(`Únete a mi liga «${S.me.league.name}» de Quinteto CB Vila-seca con el código ${S.me.league.code}: ${inviteLink(S.me.league.code)}`));
    on('#lg-out', async (b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Pulsa otra vez: pierdes tu equipo'; return; } await act('leave_league', {}, 'Has salido de la liga.'); });
  }

  // ------------------------------------------------------------------
  // Hoja (ventana) y navegación
  // ------------------------------------------------------------------
  function openSheet(html) { $('#toast').hidden = true; $('#sheet-body').innerHTML = html; $('#sheet').hidden = false; $('#sheet-body').scrollTop = 0; }
  function closeSheet() { $('#sheet').hidden = true; $('#sheet-body').innerHTML = ''; }
  $('#sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  const VIEWS = ['quinteto', 'mercado', 'partidos', 'jugadores', 'jornada', 'clasificacion', 'reglas', 'perfil', 'admin'];
  // Menú de abajo con 5 pestañas (Marc, 22/12): cada vista se marca en la pestaña de la que cuelga
  const TAB_OF = { jugadores: 'mercado', partidos: 'jornada', reglas: 'perfil' };
  const subNav = (items, cur) => `<div class="seg sub" role="group">${items.map(([h, l]) => `<a href="#${h}" class="${h === cur ? 'on' : ''}"${h === cur ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
  // La cuenta de administrador no juega: no tiene quinteto ni mercado
  const view = () => {
    const h = location.hash.slice(1);
    if (S.me && S.me.is_admin) return VIEWS.includes(h) && h !== 'quinteto' && h !== 'mercado' ? h : 'admin';
    return VIEWS.includes(h) ? h : 'quinteto';
  };
  window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter'); });

  // ------------------------------------------------------------------
  // Pantalla de entrada
  // ------------------------------------------------------------------
  function viewLogin() {
    const isNew = S.loginMode === 'new';
    return `
      <section class="hero">
        <svg class="wing" viewBox="0 0 400 190" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path pathLength="1" style="--i:${i}" d="M${-20 + i * 26} ${22 + i * 21}C${120 + i * 14} ${20 + i * 21} ${236 + i * 8} ${26 + i * 17} ${322 + i * 2} ${64 + i * 8}"/>`).join('')}</svg>
        <img src="escudo.png" class="hero-logo" alt="Escudo del CB Vila-seca">
        <h1>Quinteto CB&nbsp;Vila-seca</h1>
        <p>El juego tipo fantasy del club. Cinco jugadores, ${esc(fmtN(S.settings.start_balance))} millones y un capitán que puntúa doble. Cada fin de semana, sus partidos son tus puntos.</p>
      </section>
      <div class="card">
        <div class="seg" role="tablist">
          <button class="${!isNew ? 'on' : ''}" data-mode="login">Ya tengo cuenta</button>
          <button class="${isNew ? 'on' : ''}" data-mode="new">Soy nuevo</button>
        </div>
        <form id="login-form" autocomplete="on">
          <label for="f-name">Tu nombre y primer apellido</label>
          <input id="f-name" type="text" autocomplete="name" placeholder="Ej.: Pol Roldan" required>
          ${isNew ? '<p class="small muted">Usa el de verdad: nadie puede tenerse a sí mismo en su quinteto.</p>' : ''}
          <label for="f-pin">${isNew ? 'Elige un PIN de 4 cifras' : 'Tu PIN de 4 cifras'}</label>
          <input id="f-pin" class="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="${isNew ? 'new-password' : 'current-password'}" required>
          ${isNew ? `<label for="f-pin2">Repite el PIN</label><input id="f-pin2" class="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required>` : ''}
          <p class="small muted">${isNew ? 'Con tu nombre y tu PIN podrás entrar desde cualquier móvil. En este dispositivo se quedará recordado.' : '¿No recuerdas tu PIN? Pide a un administrador que te lo cambie.'}</p>
          <p id="login-err" class="err" hidden></p>
          <button class="btn primary block" type="submit">${isNew ? 'Crear mi cuenta' : 'Entrar'}</button>
        </form>
        <p style="margin-top:10px"><a href="#reglas">Ver las reglas y cómo funciona</a></p>
      </div>`;
  }
  function bindLogin() {
    $$('[data-mode]').forEach((b) => { b.onclick = () => { S.loginMode = b.dataset.mode; render(); }; });
    $('#login-form').onsubmit = async (e) => {
      e.preventDefault();
      const name = $('#f-name').value.trim(), pin = $('#f-pin').value.trim();
      const err = $('#login-err'); err.hidden = true;
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        if (!/^\d{4}$/.test(pin)) throw new Error('El PIN tiene que tener 4 cifras.');
        if (S.loginMode === 'new') {
          if (pin !== $('#f-pin2').value.trim()) throw new Error('Los dos PIN no coinciden.');
          // Antes de registrar, buscar si es un jugador del club con un nombre parecido
          const cands = await rpc('find_players_for_name', { p_name: name });
          btn.disabled = false;
          // Siempre se pregunta: si no lo encontramos por el nombre, «¿Juegas en el club?» (Marc, 22/12)
          if (cands && cands.length) askWhichPlayer(name, pin, cands); else askClub(name, pin);
          return;
        } else {
          const res = await rpc('login', { p_name: name, p_pin: pin });
          if (res && res.error) throw new Error(res.error);
          await finishLogin(res, false);
        }
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
    };
  }

  async function finishLogin(res, isNew) {
    S.token = res.token; store.set('fcbv_token', S.token);
    await loadPublic(); await loadMe();
    // Cambiar de pantalla cierra las ventanas abiertas: se espera a que acabe antes de abrir otra
    if (location.hash !== '#quinteto') await new Promise((r) => { window.addEventListener('hashchange', r, { once: true }); location.hash = '#quinteto'; });
    render();
    if (isNew && S.me && !S.me.is_admin) {
      const ready = () => { const cap = S.draft.slots.find((s) => s.captain); toast(`Tu quinteto está listo.${cap ? ` Capitán: ${pName(cap.player_id)} ×2` : ''}`); };
      const ask = () => leagueChoice(store.get('fcbv_invite') ? 'join' : null, () => { ready(); installSheet(true); });
      store.set('fcbv_new', '1');
      if (S.me.player_id && S.players.get(S.me.player_id)) playerSetup(0, ask); else ask();
    }
  }

  // Datos de su propia ficha que pone el jugador: posición, estado y foto, en tres pasos
  // separados y cada uno con su «Ahora no». Al registrarse y, después, desde Mi quinteto.
  const STATUS_HELP = { disponible: 'Puedo jugar con normalidad.', duda: 'No sé si podré jugar el próximo partido.', lesionado: 'Estoy lesionado y no puedo jugar.', sancionado: 'Tengo un partido de sanción.' };
  function playerSetup(step, onDone) {
    const p = S.players.get(S.me.player_id);
    const steps = ['position', 'status', 'photo'];
    if (step >= steps.length) { closeSheet(); render(); if (onDone) onDone(); return; }
    const field = steps[step];
    const head = `<p class="setup-step">Paso ${step + 1} de ${steps.length}</p>`;
    const opt = (val, label, help, on) => `<button type="button" class="coinc-card setup-opt${on ? ' on' : ''}" data-val="${esc(val)}" aria-pressed="${on}">
        <span class="coinc-txt"><b>${esc(label)}</b>${help ? `<span>${esc(help)}</span>` : ''}</span><span class="coinc-check" aria-hidden="true"></span></button>`;
    let body;
    if (field === 'position') {
      body = `<h2>¿En qué posición juegas?</h2><p class="coinc-lead">Así te colocamos bien en la pista de quien te fiche.</p>
        <div class="coinc-list">${POS.map((x) => opt(x, POS_LABEL[x], '', p.position === x)).join('')}</div>`;
    } else if (field === 'status') {
      body = `<h2>¿Cómo estás ahora?</h2><p class="coinc-lead">Lo verá todo el mundo en tu ficha. Lo puedes cambiar cuando quieras desde Perfil.</p>
        <div class="coinc-list">${Object.entries(STATUS_LABEL).map(([k, l]) => opt(k, l, STATUS_HELP[k], p.status === k)).join('')}</div>`;
    } else {
      body = `<h2>Sube tu foto</h2><p class="coinc-lead">Es opcional. Una foto de cara, como la de una ficha: la verá todo el mundo en el juego y en las imágenes del club. Si no la subes, sale tu camiseta con el dorsal.</p>
        <div class="setup-photo">${avatar(p)}<label class="btn primary block setup-file">Elegir foto<input type="file" id="setup-photo" accept="image/*" hidden></label></div>`;
    }
    openSheet(`<div class="coinc setup">${head}${body}<p id="setup-err" class="err" hidden></p>
      <button type="button" class="btn line block" data-skip>Ahora no</button></div>`);
    const next = () => playerSetup(step + 1, onDone);
    const fail = (m) => { const e = $('#setup-err'); e.textContent = m; e.hidden = false; $$('.setup button').forEach((b) => { b.disabled = false; }); };
    const save = async (value) => {
      $$('.setup button').forEach((b) => { b.disabled = true; });
      try {
        const r = await rpc('set_my_player_info', { p_token: S.token, p_field: field, p_value: value });
        if (field === 'photo') p.photo = value; else p[field] = r[field];
        next();
      } catch (ex) { fail(ex.message); }
    };
    $$('[data-val]').forEach((b) => { b.onclick = () => save(b.dataset.val); });
    const fi = $('#setup-photo');
    if (fi) fi.onchange = async (e) => { const f = e.target.files[0]; fi.value = ''; if (!f) return; const img = await cropPhoto(f); if (img === undefined) { fail('No hemos podido leer esa foto. Prueba con otra.'); return; } if (img) await save(img); };
    $('[data-skip]').onclick = next;
  }

  // «¿Eres tú?»: enlaza la cuenta con su ficha de jugador aunque el nombre no sea idéntico
  // No lo hemos encontrado por el nombre: que diga si juega en el club, para que el reparto
  // no le dé su propia ficha (pasaba si escribía el apellido a medias o con otra grafía)
  function askClub(name, pin) {
    if (name.split(/\s+/).length < 2) {
      const err = $('#login-err'); err.textContent = 'Escribe tu nombre y tu primer apellido (por ejemplo, Pol Roldan).'; err.hidden = false;
      $('#f-name').focus();
      return;
    }
    openSheet(`<div class="coinc">
      <img class="coinc-icon" src="escudo.png" alt="">
      <h2>¿Juegas en el CB Vila-seca?</h2>
      <p class="coinc-lead">Si juegas en algún equipo del club, unimos tu cuenta a tu ficha: así nadie te pone en su quinteto sin querer y tú no te puedes fichar a ti.</p>
      <button type="button" class="btn primary block" data-club-yes>Sí, juego en el club</button>
      <button type="button" class="btn line block" data-club-no>No, no juego en el club</button>
      <p id="pick-err" class="err" hidden></p>
    </div>`);
    $('[data-club-yes]').onclick = () => {
      const all = [...S.players.values()].filter((p) => p.active)
        .sort((a, b) => a.display_name.localeCompare(b.display_name, 'es'))
        .map((p) => ({ id: p.id, team: p.team, dorsal: p.dorsal, display_name: p.display_name }));
      askWhichPlayer(name, pin, all, true);
    };
    $('[data-club-no]').onclick = async () => {
      $$('.coinc button').forEach((x) => { x.disabled = true; });
      try { const res = await rpc('register', { p_name: name, p_pin: pin, p_player_id: 0 }); closeSheet(); await finishLogin(res, true); }
      catch (ex) { const e2 = $('#pick-err'); e2.textContent = ex.message; e2.hidden = false; $$('.coinc button').forEach((x) => { x.disabled = false; }); }
    };
  }

  function askWhichPlayer(name, pin, cands, all) {
    const one = !all && cands.length === 1;
    let sel = one ? Number(cands[0].id) : null;
    let q = '';
    const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const shown = () => { const k = norm(q); return k ? cands.filter((c) => norm(c.display_name).includes(k)) : cands; };
    const team = (t) => { const x = S.teams.get(t) || {}; return x.short || x.name || t; };
    const card = (c) => {
      const p = S.players.get(Number(c.id)) || { display_name: c.display_name };
      return `<button type="button" class="coinc-card${sel === Number(c.id) ? ' on' : ''}" data-pick="${Number(c.id)}" aria-pressed="${sel === Number(c.id)}">
        ${avatar(p)}
        <span class="coinc-txt"><b>${esc(c.display_name)}</b><span>Dorsal ${esc(c.dorsal)}, ${esc(team(c.team))}</span></span>
        <span class="coinc-check" aria-hidden="true"></span>
      </button>`;
    };
    const draw = () => {
      const chosen = cands.find((c) => Number(c.id) === sel);
      openSheet(`<div class="coinc">
        <img class="coinc-icon" src="escudo.png" alt="">
        <h2>${all ? 'Busca tu ficha' : one ? '¡Hemos encontrado una coincidencia!' : `Hemos encontrado ${cands.length} coincidencias`}</h2>
        <p class="coinc-lead">${all ? 'Toca tu nombre en la lista de jugadores del club.' : `${one ? 'Puede que seas tú.' : 'Puede que seas una de estas personas.'} Si juegas en el club, unimos tu cuenta a tu ficha.`} Eso sí: no podrás ficharte a ti.</p>
        ${all ? `<input id="coinc-q" class="coinc-q" type="search" placeholder="Escribe tu nombre" autocomplete="off" value="${esc(q)}">` : ''}
        <div class="coinc-list" id="coinc-list">${shown().map(card).join('') || '<p class="small muted">No hay nadie con ese nombre.</p>'}</div>
        <button type="button" class="btn primary block coinc-yes" data-yes ${chosen ? '' : 'disabled'}>${chosen ? `Sí, soy ${esc(chosen.display_name.split(' ')[0])}` : 'Elige tu ficha'}</button>
        ${chosen ? `<p class="coinc-note">Entrarás en la liga como <b>${esc(chosen.display_name)}</b>.</p>` : ''}
        <button type="button" class="btn line block" data-no>${one ? 'No, no soy yo' : all ? 'No estoy en la lista: no juego en el club' : 'No estoy en la lista'}</button>
        <p id="pick-err" class="err" hidden></p>
      </div>`);
      const bindPicks = () => $$('[data-pick]').forEach((b) => { b.onclick = () => { sel = Number(b.dataset.pick); draw(); }; });
      bindPicks();
      const qi = $('#coinc-q');
      if (qi) qi.oninput = () => { q = qi.value; $('#coinc-list').innerHTML = shown().map(card).join('') || '<p class="small muted">No hay nadie con ese nombre.</p>'; bindPicks(); };
      $('[data-yes]').onclick = () => go(sel);
      $('[data-no]').onclick = () => {
        // Con una sola palabra no basta para apuntarse: hay que volver y completar el nombre
        if (name.split(/\s+/).length < 2) {
          closeSheet();
          const err = $('#login-err'); err.textContent = 'Entonces escribe tu nombre y tu primer apellido.'; err.hidden = false;
          $('#f-name').focus();
          return;
        }
        go(0);
      };
    };
    const go = async (pid) => {
      $$('.coinc button').forEach((x) => { x.disabled = true; });
      try {
        const res = await rpc('register', { p_name: name, p_pin: pin, p_player_id: pid });
        closeSheet();
        await finishLogin(res, true);
      } catch (ex) {
        const e2 = $('#pick-err'); e2.textContent = ex.message; e2.hidden = false;
        $$('.coinc button').forEach((x) => { x.disabled = false; });
        if (!sel) $('[data-yes]').disabled = true;
      }
    };
    draw();
  }

  // ------------------------------------------------------------------
  // Mi quinteto
  // ------------------------------------------------------------------
  function myPlayerNotice(pid) {
    const p = S.players.get(pid);
    return `<div class="notice"><b>Juegas en el club como ${esc(pName(pid))}</b>, así que no puedes ficharte.${p && isAway(p) ? ` <b>Has avisado de que no juegas la jornada ${esc(nextRound().number)}.</b>` : ''}${p ? ` Tu ficha: ${esc(p.position ? POS_LABEL[p.position] : 'sin posición')}, ${esc(STATUS_LABEL[p.status].toLowerCase())}${p.photo ? ', con foto' : ', sin foto'}.
      <div class="row end">${nextRound() ? `<button class="btn ${isAway(p) ? 'primary' : 'ghost'} small" id="my-away">${isAway(p) ? 'Al final sí juego' : 'Este finde no juego'}</button>` : ''}<button class="btn ghost small" id="my-data">Cambiar mis datos</button></div>` : ''}</div>`;
  }
  function viewQuinteto() {
    const me = S.me;
    if (!me.league) return `<h1>Mi quinteto</h1>${noLeagueHtml()}`;
    const { bal } = draftChanges();
    const dirty = isDirty();
    const teamValue = draftIds().reduce((s, id) => s + value(id), 0);
    const myRes = S.results.filter((r) => r.participant_id === me.id);
    const total = myRes.reduce((s, r) => s + Number(r.points), 0);
    const last = myRes.map((r) => ({ ...r, round: roundOf(r.round_id) })).filter((r) => r.round).sort((a, b) => b.round.week_start.localeCompare(a.round.week_start))[0];

    const holes = S.draft.slots.filter((s) => !s.player_id).length;
    const live = isLocked() && (me.locked_lineup || []).length ? roundOf(me.locked_round) : null;
    const after = live && roundAfter(live);
    const playing = !!live && S.seeing === 'now';
    return `<div class="duo"><div class="duo-main">
      <h1>Mi quinteto</h1>
      <div class="stats">
        <div class="stat main ${dirty ? 'draft' : ''}"><b>${esc(fmtM(bal))}</b><span>${dirty ? 'Saldo previsto' : 'Saldo'}</span></div>
        <div class="stat"><b>${esc(fmtM(teamValue))}</b><span>Valor del equipo</span></div>
        <div class="stat"><b>${esc(fmtN(total))}</b><span>Puntos</span></div>
      </div>
      ${retiredNotice()}${offerMini()}${todoMini(holes, dirty)}${lockNotice()}
      ${live ? `<div class="seg" role="group" aria-label="Qué quinteto ver">
        <button data-seeing="next" class="${playing ? '' : 'on'}" aria-pressed="${!playing}">Para la jornada ${esc(after ? after.number : 'siguiente')}</button>
        <button data-seeing="now" class="${playing ? 'on' : ''}" aria-pressed="${playing}">Jugando la ${esc(live.number)}</button></div>` : ''}
      ${playing ? courtHtml(me.locked_lineup, true, null, live) : courtHtml(S.draft.slots, false, null, planRound())}
      <p class="hint">${playing ? `Este es el quinteto que puntúa en la jornada ${esc(live.number)}. Ya no cambia.` : S.sel != null ? 'Ahora toca otro hueco para intercambiarlos.' : 'Toca a dos jugadores para intercambiarlos. Nada cuenta hasta que guardes la plantilla.'}</p>
      </div><div class="duo-side">
      ${holes && !playing ? `<div class="notice warn"><b>${holes === 1 ? 'Tienes una posición vacía.' : `Tienes ${holes} posiciones vacías.`}</b> Cada hueco resta ${esc(Math.abs(S.settings.empty_slot))} puntos en la jornada. <a href="#mercado">Ir al mercado</a></div>` : ''}
      ${offersHtml()}
      ${playing ? me.locked_lineup.filter((s) => s.player_id).map((s) => myCard(s, true)).join('') : S.draft.slots.filter((s) => s.player_id).map((s) => myCard(s)).join('')}
      <div class="card prize">
        <h3>${esc(fmtEur(S.settings.prize_per_point))} por cada punto de tu quinteto</h3>
        ${last ? roundResultHtml(last) + idealHtml(last) + '<a class="btn line small block" href="#jornada" style="margin-top:12px">Ver la jornada completa</a>' : `<p class="small muted">Al puntuar la jornada, tus puntos se convierten en saldo: 30 puntos son ${esc(fmtEur(30 * S.settings.prize_per_point))}. El capitán cuenta doble y cada posición vacía resta ${esc(Math.abs(S.settings.empty_slot))} puntos. Si sale negativo, resta, pero tu saldo nunca baja de 0.</p>`}
      </div>
      </div></div>`;
  }
  // ------------------------------------------------------------------
  // Perfil (Marc, 22/12): tu ficha, tu liga, tus jornadas, logros, reglas y salir
  // ------------------------------------------------------------------
  function viewPerfil() {
    const me = S.me, p = me.player_id ? S.players.get(me.player_id) : null;
    const mine = S.results.filter((r) => r.participant_id === me.id).map((r) => ({ ...r, round: roundOf(r.round_id) })).filter((r) => r.round)
      .sort((a, b) => b.round.week_start.localeCompare(a.round.week_start));
    const total = mine.reduce((t, r) => t + Number(r.points), 0);
    if (!S.ranking) rpc('get_ranking').then((r) => { S.ranking = r; if (view() === 'perfil') render(); }).catch(() => {});
    const pos = S.ranking ? S.ranking.findIndex((r) => r.id === me.id) + 1 : 0;
    const team = p ? S.teams.get(p.team) || {} : null;
    const ini = me.name.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();
    const l = me.league;
    return `<div class="prof-head">${p ? avatar(p, 'big') : `<span class="av prof-ini">${esc(ini)}</span>`}
        <div><h1>${esc(me.name)}</h1><p class="muted">${p ? `${esc(team.name || p.team)} · dorsal ${esc(p.dorsal ?? '')}` : 'No juegas en el club'}</p></div></div>
      <div class="stats">
        <div class="stat main"><b>${esc(fmtN(total))}</b><span>Puntos</span></div>
        <div class="stat"><b>${pos ? `${pos}.º` : '–'}</b><span>En el club</span></div>
        <div class="stat"><b>${esc(fmtM(me.balance))}</b><span>Saldo</span></div>
      </div>
      ${p ? `<div class="card"><h2>Tu ficha de jugador</h2>
        <ul class="prof-list"><li><span>Posición</span><b>${esc(p.position ? POS_LABEL[p.position] : 'Sin poner')}</b></li><li><span>Estado</span><b>${esc(STATUS_LABEL[p.status])}${isAway(p) ? ' · no juega esta jornada' : ''}</b></li><li><span>Foto</span><b>${p.photo ? 'Puesta' : 'Sin foto'}</b></li></ul>
        <div class="row">${nextRound() ? `<button class="btn ${isAway(p) ? 'primary' : 'line'} small" id="my-away">${isAway(p) ? 'Al final sí juego' : 'Este finde no juego'}</button>` : ''}<button class="btn primary small" id="my-data">Cambiar mis datos</button></div>
        <p class="small muted" style="margin-top:10px">No te puedes fichar a ti mismo.</p></div>` : ''}
      <div class="card"><h2>Tu liga</h2>${l ? `<p><b>${esc(l.name)}</b>${l.mine ? ' · la has creado tú' : ''}<br><span class="muted">Código ${esc(l.code)}</span></p>
        <div class="row"><a class="btn line small" href="#clasificacion">Ver clasificación</a><button class="btn primary small" id="pf-share">Invitar</button></div>`
        : `<p class="muted">Todavía no estás en ninguna. Hace falta una para jugar.</p><div class="row"><button class="btn primary small" data-lg="join">Entrar con un código</button><button class="btn line small" data-lg="new">Crear una liga</button></div>`}</div>
      <div class="card"><h2>Tus jornadas</h2>${mine.length ? `<ul class="prof-list">${mine.map((r) => `<li><span>Jornada ${esc(r.round.number)}</span><b>${esc(fmtN(r.points))} pts · ${Number(r.money) >= 0 ? '+' : ''}${esc(fmtEur(r.money))}</b></li>`).join('')}</ul>` : '<p class="muted">Todavía no se ha puntuado ninguna jornada.</p>'}</div>
      <details class="adm"><summary>Tus logros: ${me.achievements.length} de ${Object.keys(ACH).length}</summary><div>${achHtml(me.achievements, true)}</div></details>
      ${isStandalone() ? '' : `<div class="notice"><b>Instala la app en tu móvil</b> para entrar directo a tu equipo, a pantalla completa.<div class="row end"><button class="btn primary small" id="how-install">Cómo se hace</button></div></div>`}
      <a class="card prof-link" href="#reglas"><span><b>Reglas del juego</b><br><span class="muted small">Puntos, mercado, pujas y ligas</span></span><span aria-hidden="true">›</span></a>
      <button class="btn ghost block" id="pf-out">Cerrar sesión</button>`;
  }
  // Lo que te queda por hacer antes del cierre, en tres pasos que se marcan solos
  function todoHtml(holes, dirty, info) {
    const r = nextRound(); if (!r || isLocked() || !r.lock_at || new Date(r.lock_at).getTime() < now()) return info ? null : '';
    const ms = S.matches.filter((m) => m.round_id === r.id && !m.postponed);
    const done = ms.filter((m) => pickOf(m.id)).length;
    const it = (ok, txt, act) => `<li class="${ok ? 'ok' : ''}"><span class="tick" aria-hidden="true"></span><span>${txt}</span>${ok ? '' : act || ''}</li>`;
    const items = [
      it(!holes, holes ? `Ficha ${holes === 1 ? 'un jugador más' : `${holes} jugadores más`}` : 'Quinteto completo', '<a class="btn gold small" href="#mercado">Mercado</a>'),
      it(!dirty, dirty ? 'Guarda los cambios de tu plantilla' : 'Plantilla guardada', '<button class="btn primary small" data-save-now>Guardar</button>'),
      ms.length ? it(done === ms.length, done === ms.length ? 'Porra hecha' : `Haz la porra (${done} de ${ms.length})`, '<a class="btn gold small" href="#partidos">Porra</a>') : '',
    ];
    const mine = S.draft.slots.filter((s) => s.player_id && S.players.has(s.player_id));
    const out = mine.filter((s) => restText(S.players.get(s.player_id).team, r)), cap = out.find((s) => s.captain);
    if (out.length) {
      items.push(`<li class="rest"><span class="tick" aria-hidden="true"></span><span><b>${out.length === mine.length ? 'Ninguno de tus jugadores tiene partido' : `${out.length} de tus ${mine.length} jugadores no ${out.length === 1 ? 'tiene' : 'tienen'} partido`}</b> y ${out.length === 1 ? 'sumará' : 'sumarán'} 0: ${esc(out.map((s) => pName(s.player_id)).join(', '))}.${cap ? ` <b>${esc(pName(cap.player_id))} es tu capitán</b>: si lo cambias, el ×2 lo aprovecha otro.` : ''}</span></li>`);
    }
    const all = !holes && !dirty && (!ms.length || done === ms.length);
    if (info) return { r, all, out: out.length, of: mine.length, pending: (holes ? 1 : 0) + (dirty ? 1 : 0) + (ms.length && done < ms.length ? 1 : 0) };
    return `<div class="todo${all ? ' all' : ''}"><p class="todo-t">${all ? `Todo listo para la jornada ${esc(r.number)}` : `Para la jornada ${esc(r.number)}`}</p><ul>${items.join('')}</ul></div>`;
  }
  // Mi quinteto solo enseña una línea con lo que falta; la lista va en una ventana (Marc, 22/12)
  function todoMini(holes, dirty) {
    const t = todoHtml(holes, dirty, true); if (!t || (t.all && !t.out)) return '';
    const need = t.pending === 1 ? 'Te falta 1 cosa' : `Te faltan ${t.pending} cosas`, out = `${t.out} de tus ${t.of} no ${t.out === 1 ? 'tiene' : 'tienen'} partido`;
    return `<button class="todo-mini" id="todo-open"><span class="todo-dot">${t.pending || '!'}</span><span>${t.all ? `${out} en la jornada ${esc(t.r.number)}` : `${need} para la jornada ${esc(t.r.number)}${t.out ? `<br><small>${out}</small>` : ''}`}</span><span class="todo-go" aria-hidden="true">›</span></button>`;
  }
  function todoSheet() {
    const holes = S.draft.slots.filter((x) => !x.player_id).length;
    const html = todoHtml(holes, isDirty()); if (!html) return false;
    openSheet(`<div class="coinc setup"><h2>Antes del cierre</h2><p class="coinc-lead">Esto es lo que te queda para la jornada. Toca el botón de cada cosa para hacerla.</p>${html}<button class="btn line block" data-close style="margin-top:12px">Vale</button></div>`);
    const sn = $('#sheet-body [data-save-now]'); if (sn) sn.onclick = () => { closeSheet(); const b = $('#btn-save'); if (b) b.click(); };
    return true;
  }
  // Al entrar, como mucho una ventana y cada una una vez al día: primero lo que falta para la jornada,
  // y después instalar la app. Quien no tiene liga ve antes que nada la elección de liga.
  function entryPopup() {
    if (!S.me || S.me.is_admin || !$('#sheet').hidden) return;
    const today = new Date().toISOString().slice(0, 10);
    const once = (k) => { if (store.get(k) === today) return false; store.set(k, today); return true; };
    if (!S.me.league) { leagueChoice(store.get('fcbv_invite') ? 'join' : null); return; }
    const t = todoHtml(S.draft.slots.filter((x) => !x.player_id).length, isDirty(), true);
    if (t && !t.all && once('fcbv_todo_at')) { todoSheet(); return; }
    installSheet(false);
  }
  // Instalar la app en la pantalla de inicio (Marc, 22/12). No se puede obligar: en el iPhone solo se
  // puede explicar. Se ofrece al registrarse y, si sigue entrando desde el navegador, una vez al día.
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  window.addEventListener('appinstalled', () => { installEvt = null; closeSheet(); toast('¡App instalada! Ábrela desde tu pantalla de inicio.'); });
  function installSheet(force) {
    if (isStandalone() || !S.me || S.me.is_admin) return;
    const today = new Date().toISOString().slice(0, 10);
    if (!force && (store.get('fcbv_install_at') === today || !$('#sheet').hidden)) return;
    store.set('fcbv_install_at', today);
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const inApp = /Instagram|FBAN|FBAV|Line\//i.test(ua);
    const shareIcon = '<svg class="ins-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const step = (n, html) => `<li><span class="ins-n">${n}</span><span>${html}</span></li>`;
    let body;
    if (installEvt) body = `<button class="btn primary block" id="ins-go">Instalar la app</button>`;
    else if (inApp) body = `<ol class="ins">${step(1, 'Toca los <b>tres puntos</b> de arriba.')}${step(2, `Elige <b>«Abrir en ${ios ? 'Safari' : 'el navegador'}»</b>.`)}${step(3, 'Allí te explicamos cómo instalarla.')}</ol>`;
    else if (ios) body = `<ol class="ins">${step(1, `Toca el botón <b>Compartir</b> ${shareIcon} de Safari (abajo, o arriba en el iPad).`)}${step(2, 'Baja y toca <b>«Añadir a pantalla de inicio»</b>.')}${step(3, 'Toca <b>«Añadir»</b>. Ya tienes el escudo con tus apps.')}</ol>`;
    else body = `<ol class="ins">${step(1, 'Toca el menú <b>⋮</b> de arriba a la derecha.')}${step(2, 'Elige <b>«Instalar aplicación»</b> o <b>«Añadir a pantalla de inicio»</b>.')}${step(3, 'Confirma. Ya tienes el escudo con tus apps.')}</ol>`;
    openSheet(`<div class="coinc setup ins-sheet"><img class="coinc-icon" src="escudo.png" alt="">
      <h2>Instala la app en tu móvil</h2>
      <p class="coinc-lead">Así entras directo a tu equipo con un toque, a pantalla completa y sin buscar el enlace. Tu cuenta sigue entrando sola.</p>
      ${body}
      <button class="btn ghost block" data-close>Ahora no, seguir en el navegador</button></div>`);
    const go = $('#ins-go');
    if (go) go.onclick = async () => { const e = installEvt; installEvt = null; e.prompt(); try { await e.userChoice; } catch { /* nada */ } closeSheet(); };
  }

  // Primera pregunta al registrarse: ¿con quién juegas? (también desde Mi quinteto y desde una invitación)
  function leagueChoice(start, onDone) {
    let mode = start || null;
    const done = () => { closeSheet(); render(); if (onDone) onDone(); };
    const draw = () => {
      const opt = (k, t, sub) => `<button type="button" class="coinc-card setup-opt${mode === k ? ' on' : ''}" data-m="${k}" aria-pressed="${mode === k}"><span class="coinc-txt"><b>${t}</b><span>${sub}</span></span><span class="coinc-check" aria-hidden="true"></span></button>`;
      openSheet(`<div class="coinc setup">
        <h2>¿Con quién quieres jugar?</h2>
        <p class="coinc-lead">Cada liga tiene su mercado, sus pujas y su clasificación. Al entrar recibes tus 5 jugadores. Tus puntos cuentan también en la general del club.</p>
        <div class="coinc-list">
          ${opt('join', 'Entrar en la liga de un amigo', 'Con el código que te han pasado.')}
          ${mode === 'join' ? `<div class="lg-form"><label for="lc-code">Código de la liga</label><input id="lc-code" type="text" autocapitalize="characters" autocomplete="off" maxlength="8" value="${esc(store.get('fcbv_invite') || '')}"><button class="btn primary block" id="lc-join">Entrar</button></div>` : ''}
          ${opt('new', 'Crear una liga con mis colegas', 'Le pones nombre y les pasas el código.')}
          ${mode === 'new' ? `<div class="lg-form"><label for="lc-name">Nombre de la liga</label><input id="lc-name" type="text" maxlength="30" placeholder="Los del vestuario"><button class="btn primary block" id="lc-new">Crear liga</button></div>` : ''}
        </div>
        <p id="lc-err" class="err" hidden></p></div>`);
      $$('[data-m]').forEach((b) => { b.onclick = () => { mode = b.dataset.m; draw(); const i = $(mode === 'new' ? '#lc-name' : '#lc-code'); if (i && !i.value) i.focus(); }; });
      const run = async (b, fn, args) => {
        b.disabled = true;
        try { applyMe(await rpc(fn, { p_token: S.token, ...args })); S.ranking = null; S.league = null; S.rank = 'liga'; S.rankSet = false; store.set('fcbv_invite', null); shared(); }
        catch (e) { const er = $('#lc-err'); er.textContent = e.message; er.hidden = false; b.disabled = false; }
      };
      const nb = $('#lc-new'); if (nb) nb.onclick = () => run(nb, 'create_league', { p_name: $('#lc-name').value });
      const jb = $('#lc-join'); if (jb) jb.onclick = () => run(jb, 'join_league', { p_code: $('#lc-code').value });
    };
    // Ya está dentro: si la ha creado, que comparta el código en ese momento
    const shared = () => {
      const l = S.me.league; if (!l) { done(); return; }
      openSheet(`<div class="coinc setup"><h2>${l.mine ? 'Liga creada' : '¡Ya estás dentro!'}</h2>
        <p class="coinc-lead">${l.mine ? `Pasa el código a tus colegas para que entren en «${esc(l.name)}».` : `Estás en «${esc(l.name)}». La verás la primera en Clasificación.`}</p>
        ${l.mine ? `<p class="lg-code">${esc(l.code)}</p><button class="btn primary block" id="lc-share">Enviar la invitación por WhatsApp</button>` : ''}
        <button class="btn line block" id="lc-ok" style="margin-top:12px">${l.mine ? 'Luego' : 'Vale'}</button></div>`);
      const sh = $('#lc-share'); if (sh) sh.onclick = () => shareText(`Únete a mi liga «${l.name}» de Quinteto CB Vila-seca con el código ${l.code}: ${inviteLink(l.code)}`);
      $('#lc-ok').onclick = done;
    };
    draw();
  }
  function roundResultHtml(r) {
    const rows = (r.detail || []).map((d) => {
      if (!d.player_id) return `<li class="neg"><span>Posición vacía</span><span>${esc(fmtSigned(S.settings.empty_slot))}</span></li>`;
      const pts = Number(d.points) * (d.captain ? 2 : 1);
      return `<li class="${pts > 0 ? 'pos' : pts < 0 ? 'neg' : ''}"><span>${esc(pName(d.player_id))}${d.captain ? ' (capitán ×2)' : ''}${d.played ? '' : ' · no jugó'}</span><span>${esc(fmtSigned(pts))}</span></li>`;
    }).join('');
    return `<p class="rd-head"><b>Jornada ${esc(r.round.number)}</b><span>${esc(fmtN(r.points))} puntos · ${Number(r.money) >= 0 ? '+' : ''}${esc(fmtEur(r.money))}</span></p>
      <ul class="bd">${rows}<li class="tot"><span>Total</span><span>${esc(fmtN(r.points))}</span></li></ul>`;
  }
  let courtSeen = false; // la entrada de la pista solo se anima la primera vez
  function courtHtml(slots, fixed = false, sub = null, r = null) {
    const L = COURT_LINES;
    const intro = !courtSeen; courtSeen = true;
    const spots = slots.map((s, i) => {
      const p = s.player_id ? S.players.get(s.player_id) : null;
      const [x, y, k] = proj(...SPOTS[i]);
      const st = `left:${x.toFixed(1)}%;top:${(y / 1.2).toFixed(1)}%;--k:${(0.5 + k * 0.5).toFixed(2)};--i:${i}`;
      const on = !fixed && S.sel === s.slot ? ' sel' : '';
      const act = fixed ? (p ? `data-player="${p.id}"` : 'disabled') : `data-slot="${s.slot}"`;
      if (!p) return `<button class="spot empty${on}" style="${st}" ${act}>${avatar(null)}<span class="nm">Vacío</span><span class="ps">${esc(POS_LABEL[POS[i]])}</span></button>`;
      return `<button class="spot${on}${s.captain ? ' is-cap' : ''}" style="${st}" ${act}>${avatar(p)}${s.captain ? '<span class="cap">Capitán ×2</span>' : ''}<span class="nm">${esc(p.display_name)}</span>${r && restText(p.team, r) ? '<span class="ps rest">No tiene partido</span>' : `<span class="ps">${sub ? esc(sub(s, p)) : `${esc(POS_LABEL[POS[i]])}, ${esc(fmtM(value(p.id)))}`}</span>`}</button>`;
    }).join('');
    return `<div class="court${intro ? ' intro' : ''}">
      <svg viewBox="0 0 100 120" aria-hidden="true">
        <defs><linearGradient id="cf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c2f8c"/><stop offset="1" stop-color="#1b57c4"/></linearGradient>
        <linearGradient id="ck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc233" stop-opacity=".75"/><stop offset="1" stop-color="#ffc233" stop-opacity=".28"/></linearGradient></defs>
        <path d="${L.floor}" fill="url(#cf)"/><path d="${L.key}" fill="url(#ck)"/>
        <g class="lines">${['floor', 'key', 'circle', 'three', 'noCharge', 'mid'].map((k) => `<path pathLength="1" d="${L[k]}"/>`).join('')}</g>
        <g class="hoop"><path d="M50 22V15"/><rect x="41" y="3" width="18" height="11.5" rx="1"/><rect x="47" y="8" width="6" height="4.6"/><ellipse cx="50" cy="15.4" rx="3.4" ry="1.1"/><path class="net" d="M46.8 16l1.3 5h3.8l1.3-5M48.6 16.4l2.6 4.6M51.4 16.4l-2.6 4.6"/></g>
      </svg>
      ${spots}</div>`;
  }
  function myCard(s, fixed = false) {
    const p = S.players.get(s.player_id); if (!p) return '';
    const st = stat(p.id);
    const sl = sellLocked(p.id);
    const vc = Number(st.value_change) || 0;
    return `<div class="card pcard${s.captain ? ' is-cap' : ''}">
      ${avatar(p, 'sm')}
      <div class="info" data-player="${p.id}"><div class="nm">${esc(p.display_name)}${fixed ? badge(p, nextRound()) : badge(p)}</div>
        ${subline(p, st, `<span>${esc(fmtN(st.total))} puntos</span>`)}${chips(p.id)}</div>
      <div class="val">${esc(fmtM(st.value))}${Math.abs(vc) >= 0.05 ? `<small class="${vc > 0 ? 'up' : 'down'}">${vc > 0 ? '▲' : '▼'} ${esc(fmtM(Math.abs(vc)))}</small>` : ''}</div>
      ${fixed ? '' : `<div class="acts">
        <button class="btn orange small" data-sell="${p.id}" ${sl ? 'disabled' : ''}>${sl ? 'Fichado hoy: no se puede vender' : `Vender por ${esc(fmtM(st.value))}`}</button>
        <button class="btn line small" data-cap="${p.id}" ${s.captain ? 'disabled' : ''}>${s.captain ? 'Es tu capitán' : 'Hacer capitán'}</button>
      </div>`}</div>`;
  }

  // ------------------------------------------------------------------
  // Mercado
  // ------------------------------------------------------------------
  function viewMercado() {
    const me = S.me;
    if (!me.league) return `<h1>Mercado</h1>${subNav([['mercado', 'Mercado de hoy'], ['jugadores', 'Todos los jugadores']], 'mercado')}${noLeagueHtml()}`;
    const ids = (me.market || []).filter((id) => S.players.has(id));
    const q = (S.flt.mq || '').toLowerCase();
    const list = ids.filter((id) => pName(id).toLowerCase().includes(q));
    return `<h1>Mercado</h1>${subNav([['mercado', 'Mercado de hoy'], ['jugadores', 'Todos los jugadores']], 'mercado')}
      <div class="stats two"><div class="stat main"><b>${esc(fmtM2(me.free))}</b><span>${Number(me.free) < Number(me.balance) ? `Libres (saldo ${esc(fmtM2(me.balance))})` : 'Tu saldo'}</span></div><div class="stat"><b id="mk-count">${esc(countdown(me.next_market))}</b><span>Para resolver las pujas</span></div></div>
      ${ids.length ? `<ol class="how"><li><b>Elige</b> a quien quieras de los ${ids.length} de hoy.</li><li><b>Puja</b> lo que quieras, desde su valor. Se ve cuántos pujan, no quién ni cuánto.</li><li><b>A las 12:00</b> se lo lleva la puja más alta de tu liga.</li></ol>` : ''}
      ${bidResultsHtml()}
      ${ids.length ? `<input class="search" id="mk-q" type="text" placeholder="Buscar entre los ${ids.length} de hoy" aria-label="Buscar en el mercado" value="${esc(S.flt.mq || '')}">` : ''}
      <div class="cards">
      ${list.map((id) => {
        const p = S.players.get(id), st = stat(id);
        let btn;
        if (me.player_id === id) btn = '<button class="btn line small" disabled>Eres tú</button>';
        else if (savedIds().includes(id)) btn = '<button class="btn line small" disabled>En tu equipo</button>';
        else if (myBid(id)) btn = `<button class="btn line small bid-on" data-bid="${id}">Has pujado ${esc(fmtM2(myBid(id).amount))}. Cambiar</button>`;
        else if (me.market_left[id] === 0) btn = '<button class="btn line small" disabled>Agotado en tu liga</button>';
        else btn = `<button class="btn gold small" data-bid="${id}">Pujar desde ${esc(fmtM(st.value))}</button>`;
        const left = me.market_left[id], nb = (me.market_bids || {})[id] || 0;
        const info = [left > 0 ? `<b>${left === 1 ? 'Queda 1' : `Quedan ${esc(left)}`}</b>` : '', nb ? `<span>${nb === 1 ? 'Ha pujado 1 persona' : `Han pujado ${esc(nb)} personas`}</span>` : ''].filter(Boolean).join('');
        return `<div class="card pcard">${avatar(p, 'sm')}
          <div class="info" data-player="${id}"><div class="nm">${esc(p.display_name)}${badge(p)}</div>
          ${subline(p, st, `<span>${esc(fmtN(st.total))} puntos</span>`)}${chips(id)}${info ? `<div class="mk-left">${info}</div>` : ''}</div>
          <div class="val">${esc(fmtM(st.value))}</div><div class="acts">${btn}</div></div>`;
      }).join('') || `<p class="muted">${ids.length ? 'No hay jugadores que coincidan.' : 'Hoy no sale nadie: a ningún jugador con copias libres le quedan partidos.'}</p>`}</div>`;
  }
  function countdown(ts) {
    const ms = new Date(ts).getTime() - now();
    if (!(ms > 0)) return 'unos segundos';
    const h = Math.floor(ms / 3.6e6), m = Math.floor((ms % 3.6e6) / 6e4);
    if (h >= 48) return `${Math.floor(h / 24)} días`;
    return `${h} h ${m} min`;
  }

  // ------------------------------------------------------------------
  // Partidos
  // ------------------------------------------------------------------
  function matchHtml(m) {
    const team = S.teams.get(m.team) || {};
    const ours = `<b>${esc(team.name || m.team)}</b>`, rival = `<span>${esc(m.rival || 'Rival por confirmar')}</span>`;
    const sc = (m.result || '').split('-').map((x) => x.trim());
    const big = m.postponed ? 'Aplazado' : sc.length === 2 ? '' : m.match_time ? m.match_time.slice(0, 5) : 'Sin hora';
    return `<div class="game t-${esc(m.team)}">
      <div class="game-teams"><div>${m.home ? ours : rival}${sc.length === 2 ? `<i>${esc(sc[m.home ? 0 : 1])}</i>` : ''}</div><div>${m.home ? rival : ours}${sc.length === 2 ? `<i>${esc(sc[m.home ? 1 : 0])}</i>` : ''}</div></div>
      ${big ? `<div class="game-time${/^\d/.test(big) ? '' : ' txt'}">${esc(big)}</div>` : ''}
      <div class="game-info"><span class="pill">${esc(team.short || '')}</span><span class="pill ${m.home ? 'home' : ''}">${m.home ? 'En casa' : 'Fuera'}</span><span>${esc(m.match_date ? fmtDay(m.match_date) : 'Fecha por confirmar')}</span>${m.venue ? `<span>${esc(m.venue)}</span>` : ''}</div>${porraHtml(m)}</div>`;
  }
  const porraIntro = (r) => (S.me && !S.me.is_admin && r.lock_at && new Date(r.lock_at).getTime() > now() && S.matches.some((m) => m.round_id === r.id && !m.postponed)
    ? `<p class="small muted"><b>La porra:</b> ${esc(fmtEur(S.settings.porra_win))} por acertar si ganamos o perdemos y ${esc(fmtEur(S.settings.porra_margin))} más si aciertas la diferencia, con ${esc(fmtN(S.settings.porra_range))} puntos de margen. Se cierra con la jornada.</p>` : '');
  function viewPartidos() {
    const r = nextRound();
    const inRound = (rid) => S.matches.filter((m) => m.round_id === rid).sort((a, b) => `${a.match_date}${a.match_time}`.localeCompare(`${b.match_date}${b.match_time}`));
    const prev = r ? [...S.rounds].reverse().find((x) => x.week_start < r.week_start && inRound(x.id).length) : [...S.rounds].reverse().find((x) => inRound(x.id).length);
    const later = S.rounds.filter((x) => r && x.week_start > r.week_start && inRound(x.id).length);
    const postponed = S.matches.filter((m) => m.postponed);
    return `<h1>Jornada</h1>${S.me && !S.me.is_admin ? subNav([['partidos', 'Partidos y porra'], ['jornada', 'Resultados']], 'partidos') : ''}
      <p class="lead">Estos son los que puntúan. Revisa tu quinteto y tu capitán antes del cierre.</p>
      ${r ? `<div class="card"><h2>Jornada ${esc(r.number)}</h2>${porraIntro(r)}${inRound(r.id).map(matchHtml).join('') || '<p class="muted">Sin partidos.</p>'}${porraIntro(r) ? '<button class="btn primary block" data-porra-save disabled>Guardar porra</button>' : ''}</div>` : '<div class="card"><p>No hay más jornadas en el calendario.</p></div>'}
      ${prev ? `<div class="card"><h2>Jornada anterior (${esc(prev.number)})</h2>${inRound(prev.id).map(matchHtml).join('')}</div>` : ''}
      ${later.length ? `<details class="adm"><summary>Próximas jornadas</summary><div>${later.map((x) => `<h3 style="margin-top:12px">Jornada ${esc(x.number)}</h3>${inRound(x.id).map(matchHtml).join('')}`).join('')}${later.some(porraIntro) ? '<button class="btn primary block" data-porra-save disabled style="margin-top:12px">Guardar porra</button>' : ''}</div></details>` : ''}
      ${postponed.length ? `<details class="adm"><summary>Partidos aplazados</summary><div>${postponed.map(matchHtml).join('')}</div></details>` : ''}`;
  }

  // ------------------------------------------------------------------
  // Jugadores
  // ------------------------------------------------------------------
  function viewJugadores() {
    const f = S.flt;
    const teams = [...S.teams.values()];
    let list = [...S.players.values()].filter((p) => p.active);
    if (f.team !== 'all') list = list.filter((p) => p.team === f.team);
    if (f.q) list = list.filter((p) => p.display_name.toLowerCase().includes(f.q.toLowerCase()));
    const key = { avg: (p) => -stat(p.id).avg_points, pts: (p) => -stat(p.id).total, val: (p) => -stat(p.id).value };
    list.sort((a, b) => (f.sort === 'name' ? a.display_name.localeCompare(b.display_name, 'es') : key[f.sort](a) - key[f.sort](b)));
    return `<h1>Jugadores</h1>${S.me && !S.me.is_admin ? subNav([['mercado', 'Mercado de hoy'], ['jugadores', 'Todos los jugadores']], 'jugadores') : ''}
      <p class="lead">Toca a un jugador para ver de dónde salen sus puntos. Para fichar, ve al mercado.</p>
      <input class="search" id="pl-q" type="text" placeholder="Buscar jugador" aria-label="Buscar jugador" value="${esc(f.q)}">
      <div class="filters"><button data-team="all" class="${f.team === 'all' ? 'on' : ''}">Todos</button>${teams.map((t) => `<button data-team="${esc(t.id)}" class="${f.team === t.id ? 'on' : ''}">${esc(t.short)}</button>`).join('')}</div>
      <select id="pl-sort" aria-label="Ordenar por">${[['avg', 'Ordenar por media'], ['pts', 'Ordenar por puntos'], ['val', 'Ordenar por valor'], ['name', 'Ordenar por nombre']].map(([k, l]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="cards" style="margin-top:14px">${list.map((p) => { const st = stat(p.id); return `<div class="card pcard">${avatar(p, 'sm')}
        <div class="info" data-player="${p.id}"><div class="nm">${esc(p.display_name)}${badge(p)}</div>
        ${subline(p, st, `${p.position ? `<span>${esc(POS_LABEL[p.position])}</span>` : ''}<span>${esc(fmtM(st.value))}</span>`)}${chips(p.id)}</div>
        <div class="val">${esc(fmtN(st.total))}<small class="muted">puntos</small></div></div>`; }).join('') || '<p class="muted">Sin resultados para ese filtro.</p>'}</div>`;
  }

  // Ficha del jugador con desglose de cada partido
  function openPlayer(pid) {
    const p = S.players.get(pid); if (!p) return;
    const st = stat(pid);
    const games = S.gamesBy.get(pid) || [];
    const inDraft = S.me && draftIds().includes(pid);
    const inMarket = S.me && (S.me.market || []).includes(pid);
    const ds = S.me && S.draft.slots.find((s) => s.player_id === pid);
    let acts = '';
    if (S.me) {
      if (inDraft) {
        acts = `<button class="btn orange small" data-sell="${pid}" ${sellLocked(pid) ? 'disabled' : ''}>${sellLocked(pid) ? 'Fichado hoy' : `Vender por ${esc(fmtM(st.value))}`}</button>
          <button class="btn line small" data-cap="${pid}" ${ds && ds.captain ? 'disabled' : ''}>${ds && ds.captain ? 'Capitán' : 'Hacer capitán'}</button>`;
      } else if (inMarket && S.me.player_id !== pid && !savedIds().includes(pid) && S.me.market_left[pid] !== 0) {
        acts = `<button class="btn primary small" data-bid="${pid}">${myBid(pid) ? `Has pujado ${esc(fmtM2(myBid(pid).amount))}. Cambiar` : `Pujar desde ${esc(fmtM(st.value))}`}</button>`;
      }
    }
    if (S.me && S.me.is_admin) acts += ` <button class="btn ghost small" data-edit-player="${pid}">Editar (admin)</button>`;
    openSheet(`
      <div class="phead">${avatar(p, 'xl')}<div><h2>${esc(p.display_name)}${badge(p)}</h2>
        <div class="sub"><span>${esc((S.teams.get(p.team) || {}).name || p.team)}</span>${p.position ? `<span>${esc(POS_LABEL[p.position])}</span>` : ''}<span>${esc(STATUS_LABEL[p.status])}</span></div></div></div>
      <div class="stats stats4">
        <div class="stat"><b>${esc(fmtM(st.value))}</b><span>Valor</span></div><div class="stat"><b>${esc(fmtN(st.total))}</b><span>Puntos</span></div>
        <div class="stat"><b>${esc(fmtN(st.avg_points))}</b><span>Media</span></div><div class="stat"><b>${esc(st.games_played)}</b><span>Partidos</span></div></div>
      ${acts ? `<div class="row" style="margin-bottom:12px">${acts}</div>` : ''}
      <h3>¿Cuántos lo tienen?</h3>${ownHtml(pid)}
      ${priceChart(pid)}
      <h3>Puntos por partido</h3>
      ${games.length ? games.map((g) => gameRow(g)).join('') : '<p class="muted">Todavía no tiene partidos.</p>'}`);
    bindPrice();
  }
  function gameRow(g) {
    const pts = gPoints(g), r = roundOf(g.round_id);
    const bd = breakdown(g).map(([l, v, k]) => `<li class="${k || ''} ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}"><span>${esc(l)}</span><span>${esc(fmtSigned(v))}</span></li>`).join('');
    const adminAdj = S.me && S.me.is_admin && g.frozen_points == null ? `<button class="btn ghost small" data-adjust="${g.id}">Ajustar puntos (admin)</button>` : '';
    return `<div class="round-row"><button class="round-head" data-toggle><span>J${esc(g.league_j)} ${g.home ? 'vs' : '@'} ${esc(g.rival || '')} · ${g.win ? 'V' : 'D'} ${esc(g.score || '')}${r ? `<br><span class="small muted">Jornada ${esc(r.number)}</span>` : '<br><span class="small muted">Antes de empezar el juego</span>'}</span>
      <span class="chip ${chipClass(pts)}" style="border-radius:99px;align-self:center">${esc(fmtN(pts))}</span></button>
      <div hidden><ul class="bd">${bd}<li class="tot"><span>Total</span><span>${esc(fmtN(pts))}</span></li></ul>${adminAdj}</div></div>`;
  }

  // ------------------------------------------------------------------
  // Clasificación
  // ------------------------------------------------------------------
  function viewClasificacion() {
    const mine = !!(S.me && !S.me.is_admin);
    // Lo principal es la liga con los colegas: va primero y se abre en ella; sin liga, ahí se elige (Marc, 24/12)
    if (mine && !S.rankSet) S.rank = 'liga';
    const seg = mine ? `<div class="seg" role="group" aria-label="Qué clasificación ver"><button data-rank="liga" class="${S.rank === 'liga' ? 'on' : ''}" aria-pressed="${S.rank === 'liga'}">${S.me.league ? esc(S.me.league.name) : 'Mi liga'}</button><button data-rank="general" class="${S.rank === 'general' ? 'on' : ''}" aria-pressed="${S.rank === 'general'}">General del club</button></div>` : '';
    if (mine && S.rank === 'liga') return `<h1>Clasificación</h1>${seg}${leagueHtml()}`;
    if (!S.ranking) {
      rpc('get_ranking').then((r) => { S.ranking = r; if (view() === 'clasificacion') render(); }).catch((e) => toast(e.message));
      return `<h1>Clasificación</h1>${seg}<p class="loading">Cargando…</p>`;
    }
    return `<h1>Clasificación</h1>${seg}
      <p class="lead">Todo el club, juegue en la liga que juegue. Toca a un participante para ver su quinteto.</p>
      ${rankRows(S.ranking)}`;
  }
  // Ficha de un participante: su puesto, su quinteto sobre la pista, ofertas, logros y sus jornadas en barras
  async function openParticipant(id) {
    try {
      const d = await rpc('get_participant', { p_id: id });
      const r = roundOf(d.round_id);
      const canOffer = (pid) => pid && S.me && S.me.league && d.league_id === S.me.league.id && id !== S.me.id && pid !== S.me.player_id && !savedIds().includes(pid) && (S.players.get(pid) || {}).active;
      const res = S.results.filter((x) => x.participant_id === id).map((x) => ({ ...x, round: roundOf(x.round_id) })).filter((x) => x.round).sort((a, b) => a.round.week_start.localeCompare(b.round.week_start));
      const rk = (S.ranking || []).findIndex((x) => x.id === id), row = rk >= 0 ? S.ranking[rk] : null;
      const pts = res.map((x) => Number(x.points)), total = pts.reduce((a, b) => a + b, 0);
      const best = pts.length ? Math.max(...pts) : null, last = res.length ? res[res.length - 1] : null;
      const lineup = [...(d.lineup || [])].sort((a, b) => (a.slot || 0) - (b.slot || 0)).map((l, i) => ({ ...l, slot: l.slot || i + 1 }));
      // Con la jornada en juego puntúa el quinteto cerrado; si no, se enseña el que tiene guardado ahora
      const cur = d.now || [], team = cur.some((l) => l.player_id), playing = !!r && r.status === 'pending' && (nextRound() || {}).id === r.id && new Date(r.lock_at).getTime() <= now();
      const ids = (l) => l.map((x) => x.player_id || 0).sort().join(), moved = playing && ids(cur) !== ids(lineup);
      const offers = cur.filter((l) => canOffer(l.player_id));
      const top = Math.max(1, ...pts.map((v) => Math.abs(v)));
      const medal = rk >= 0 && rk < 3 && total > 0 ? ` m${rk + 1}` : '';
      const me = S.me && id === S.me.id;
      openSheet(`<div class="ph"><span class="ph-pos${medal}">${rk >= 0 ? `${rk + 1}` : esc(initials(d.name))}</span>
          <div><h2>${esc(d.name)}${me ? '<span class="badge you">Tú</span>' : ''}</h2><p class="sub">${rk >= 0 ? `<span>${rk + 1}.º de ${esc(S.ranking.length)} en la general</span>` : ''}${row ? `<span>Equipo de ${esc(fmtM(row.team_value))}</span>` : ''}</p></div></div>
        <div class="stats stats4 ph-stats">
          <div class="stat main"><b>${esc(fmtN(total))}</b><span>Puntos</span></div>
          <div class="stat"><b>${last ? esc(fmtN(last.points)) : '—'}</b><span>Última</span></div>
          <div class="stat"><b>${best != null ? esc(fmtN(best)) : '—'}</b><span>Mejor</span></div>
          <div class="stat"><b>${pts.length ? esc(fmtN(Math.round(10 * total / pts.length) / 10)) : '—'}</b><span>Media</span></div></div>
        ${playing || team ? `<h3 class="ph-h">${playing ? `Su quinteto en la jornada ${esc(r.number)}` : 'Su quinteto ahora'}</h3>
          <div class="ideal-court ph-court">${courtHtml(playing ? lineup : cur, true, (x, p) => `${fmtM(value(p.id))}`)}</div>
          <p class="hint">Toca a un jugador para ver su ficha.</p>
          ${offers.length ? `<div class="offer-list"><h3 class="ph-h">¿Te interesa alguno? Hazle una oferta</h3>${moved ? '<p class="small muted">Estos son los que tiene ahora: ha hecho cambios para la jornada siguiente.</p>' : ''}${offers.map((l) => { const p = S.players.get(l.player_id);
            return `<div class="offer-row">${avatar(p, 'xs')}<span class="offer-nm"><b>${esc(p.display_name)}</b><span>Vale ${esc(fmtM(value(p.id)))}</span></span><button class="btn line small" data-offer-for="${p.id}">Ofrecer</button></div>`; }).join('')}</div>` : ''}`
          : '<p class="muted">Ahora mismo no tiene jugadores.</p>'}
        <h3 class="ph-h">Logros</h3>${achHtml(d.achievements)}
        ${S.me && S.me.league && S.me.league.mine && id !== S.me.id && (S.league || []).some((x) => x.id === id) ? '<button class="btn line small" id="lg-kick" style="margin-bottom:14px">Sacar de mi liga</button>' : ''}
        <h3 class="ph-h">Jornada a jornada</h3>
        ${res.length ? `<p class="small muted" style="margin:-4px 0 8px">Toca una barra para ver qué puntuó cada jugador.</p><div class="rbars" role="group" aria-label="Puntos por jornada">${res.map((x, i) => { const v = Number(x.points);
            return `<button class="rbar${v === best ? ' top' : ''}${v < 0 ? ' neg' : ''}${i === res.length - 1 ? ' on' : ''}" data-rd="${i}" style="--h:${(Math.abs(v) / top).toFixed(3)}" aria-label="Jornada ${esc(x.round.number)}: ${esc(fmtN(v))} puntos"><b>${esc(fmtN(v))}</b><i></i><span>J${esc(x.round.number)}</span></button>`; }).join('')}</div>
          <div class="rd-detail" id="rd-detail">${roundResultHtml(last)}</div>` : '<p class="muted">Sin jornadas puntuadas todavía.</p>'}`);
      $$('[data-offer-for]').forEach((b) => { b.onclick = () => bidSheet(Number(b.dataset.offerFor), { id, name: d.name }); });
      $$('[data-rd]').forEach((b) => { b.onclick = () => { $$('[data-rd]').forEach((x) => x.classList.toggle('on', x === b)); $('#rd-detail').innerHTML = roundResultHtml(res[Number(b.dataset.rd)]); }; });
      const k = $('#lg-kick'); if (k) k.onclick = () => { if (!k.dataset.sure) { k.dataset.sure = 1; k.textContent = 'Pulsa otra vez: perderá su equipo'; return; } act('kick_from_league', { p_id: id }, 'Ya no está en tu liga.').catch((e) => toast(e.message)); };
    } catch (e) { toast(e.message); }
  }

  // ------------------------------------------------------------------
  // Reglas
  // ------------------------------------------------------------------
  function viewReglas() {
    const w = W(), s = S.settings;
    const row = (l, v) => `<tr><td>${l}</td><td${String(v).length > 8 ? ' class="long"' : ''}>${esc(v)}</td></tr>`;
    return `${S.me && !S.me.is_admin ? '<a class="back" href="#perfil">‹ Perfil</a>' : ''}<h1>Reglas</h1>
      <p class="lead">Cómo funciona Quinteto, el juego tipo fantasy del CB Vila-seca, para que cualquiera que entre por primera vez sepa jugar.</p>
      <div class="card"><h2>Cómo funciona, paso a paso</h2><ol class="steps">
        <li><b>Entras y recibes tu equipo.</b> Te apuntas con tu nombre, tu primer apellido y un PIN de 4 cifras, y entras en la liga de tus colegas con su código o creas la tuya. Te tocan 5 jugadores al azar (sin estrellas) y ${esc(fmtN(s.start_balance))} millones. Tu móvil recuerda tu cuenta; desde otro dispositivo entras con nombre y PIN.</li>
        <li><b>Mira el mercado y los partidos.</b> Cada día salen ${esc(s.market_size)} jugadores al azar en tu liga, los mismos para todos los que estáis en ella, y cambian a las 12:00. Pujas por quien quieras y se lo lleva la puja más alta.</li>
        <li><b>Prepara tu plantilla y guárdala.</b> Vender, mover posiciones y cambiar el capitán quedan como borrador hasta que pulsas «Guardar plantilla». Si sales sin guardar, los cambios se pierden.</li>
        <li><b>Elige bien a tu capitán.</b> Suma el doble de puntos cada jornada.</li>
        <li><b>Cada jornada sumas puntos.</b> Cada jugador de tu quinteto suma según su partido y cada punto te da ${esc(fmtEur(s.prize_per_point))} de saldo. Cada posición vacía resta ${esc(Math.abs(s.empty_slot))} puntos.</li>
        <li><b>Haz la porra</b> de cada partido del club y gana dinero para fichar.</li>
        <li><b>Gana quien más puntos acumule</b> en toda la temporada, en tu liga y en la general del club.</li></ol></div>
      <div class="notice gold-n"><b>Nadie puede tenerse a sí mismo.</b> Si juegas en el club, no puedes ficharte ni tocarte en el reparto. Los demás sí pueden ficharte. Por eso hay que apuntarse con el nombre y el primer apellido de verdad, por ejemplo Pol Roldan.</div>
      <div class="card"><h2>Todas las reglas</h2><p class="small muted">Toca un apartado para leerlo.</p>
        <details class="rule"><summary>1. Al entrar</summary><p>5 jugadores al azar y ${esc(fmtN(s.start_balance))} M. En el reparto nunca salen estrellas (media de ${esc(fmtN(s.star_avg))} o más), lesionados, sancionados, quien apenas ha jugado, equipos que ya han acabado su liga ni tú mismo. El capitán inicial es el de mejor media. No hay forma de reiniciar el equipo.</p></details>
        <details class="rule"><summary>2. Quinteto y capitán</summary><p>5 jugadores en la pista. Tocando a dos los intercambias de posición. El capitán suma el doble y tiene que ser uno de tus jugadores. Cada posición vacía resta ${esc(Math.abs(s.empty_slot))} puntos en la jornada.</p></details>
        <details class="rule"><summary>3. Mercado y pujas</summary><p>Salen ${esc(s.market_size)} jugadores al azar en cada liga, los mismos para todos sus miembros. Solo compites con la gente de tu liga. Pujas desde su valor, sin que nadie vea quién ni cuánto (solo cuánta gente ha pujado), y puedes cambiar o retirar la puja hasta las ${esc(s.market_hour)}:00. A esa hora se lo lleva la más alta; si hay empate, quien pujó antes. Quien pierde no paga nada. No puedes pujar más de lo que tienes contando todas tus pujas y ofertas abiertas. Si tienes el quinteto completo, eliges a quién vendes si ganas. Vender siempre te da el valor del jugador.</p></details>
        <details class="rule"><summary>Cuántos pueden tener al mismo jugador</summary><p>Como mucho 1 de cada ${esc(fmtN(s.copies_share))} personas de tu liga, y nunca menos de ${esc(fmtN(s.copies_min))}${S.me && S.me.copies_cap ? `: ahora mismo, ${esc(S.me.copies_cap)}` : ''}. Las otras ligas no cuentan. Quien ya no tiene copias libres no sale en el mercado, y tampoco los equipos que ya han acabado su liga. Nadie puede tener dos veces al mismo.</p></details>
        <details class="rule"><summary>Ofertas entre participantes</summary><p>En la clasificación de tu liga, toca a alguien para ver el quinteto que tiene ahora y ofrécele dinero por cualquiera de sus jugadores, en cualquier momento: entre su valor y ${esc(fmtN(s.offer_max))} veces su valor. Tiene 48 horas para aceptar o rechazar. Con la jornada en juego, el cambio vale para la siguiente.</p></details>
        <details class="rule"><summary>4. Lo fichado hoy no se vende hoy</summary><p>Un jugador que fichas queda bloqueado para la venta hasta que abra el siguiente mercado. Los 5 iniciales se pueden vender desde el primer día.</p></details>
        <details class="rule"><summary>5. Guardar plantilla</summary><p>Ningún cambio cuenta hasta que pulsas «Guardar plantilla». Al cerrarse la jornada cuenta la última plantilla guardada.</p></details>
        <details class="rule"><summary>6. Jornadas y cierre</summary><p>Cada jornada del juego junta los partidos del club de una semana, de lunes a domingo, aunque cada categoría vaya por una jornada distinta de su liga. Si un equipo descansa, sus jugadores suman 0. Si juega dos veces, cuentan los dos partidos.</p><p>${esc(s.lock_hours)} horas antes del primer partido se cierra la jornada: puntúa el quinteto que tengas guardado en ese momento, con su capitán. Puedes seguir fichando, vendiendo y moviendo jugadores, pero esos cambios ya valen para la jornada siguiente. Quien entra en su primera liga con la jornada en juego recibe sus 5 jugadores, que cuentan para esa jornada.</p></details>
        <details class="rule"><summary>7. Estados</summary><p>Disponible, en duda, lesionado o sancionado. Puedes fichar a alguien en duda o lesionado bajo tu riesgo: si no juega, suma 0.</p></details>
        <details class="rule"><summary>8. Valor de mercado</summary><p>Depende de cómo está jugando ahora: ${esc(fmtM(s.value_base))} de base + ${esc(fmtM(s.value_per_point))} por cada punto de media en sus últimos ${esc(fmtN(s.value_games))} partidos, entre ${esc(fmtM(s.value_min))} y ${esc(fmtM(s.value_max))}. Si lleva menos de ${esc(fmtN(s.value_min_games))} partidos, los que faltan cuentan como ${esc(fmtN(s.value_fill))} puntos. Sube cuando está en racha y baja cuando no. El quinteto que te toca al entrar no vale más de ${esc(fmtM(s.initial_max_value))} en total.</p></details>
        <details class="rule"><summary>9. Premio</summary><p>Cada punto del quinteto en la jornada da ${esc(fmtEur(s.prize_per_point))}, con el capitán doble y los huecos vacíos incluidos. Solo cuentan los puntos hechos estando en tu quinteto. Si salen negativos restan, pero el saldo nunca baja de 0.</p></details>
        <details class="rule"><summary>Porra</summary><p>Antes del cierre, di si cada equipo del club gana o pierde: ${esc(fmtEur(s.porra_win))} si aciertas y ${esc(fmtEur(s.porra_margin))} más si también clavas la diferencia, con ${esc(fmtN(s.porra_range))} puntos de margen. Da dinero, no puntos.</p></details>
        <details class="rule"><summary>Ligas</summary><p>Se juega en una liga: creas una o entras con un código. Solo puedes estar en una a la vez. Cada liga tiene su mercado, sus pujas, sus ofertas y su clasificación.</p><p>Si cambias de liga, empiezas en la nueva con otro equipo y el saldo inicial. En cada jornada puntúa un solo equipo: el que tenías al cierre.</p></details>
        <details class="rule"><summary>General del club</summary><p>Es la clasificación de todo el club, con los puntos que cada uno hace en su liga. No tiene mercado ni pujas, así que dos personas de ligas distintas pueden llevar el mismo quinteto.</p></details>
        <details class="rule"><summary>«Este finde no juego»</summary><p>Si juegas en el club, avísalo desde Mi quinteto: todos lo verán en tu ficha y en el mercado. Se quita solo al pasar la jornada.</p></details>
        <details class="rule"><summary>Jugador del mes</summary><p>Del día 1 al 7 se vota el del mes anterior, un voto por cuenta. No te puedes votar a ti mismo.</p></details>
        <details class="rule"><summary>10. Jugadores es solo para consultar</summary><p>Desde esa pestaña no se ficha ni se vende.</p></details></div>
      <div class="card"><h2>Cómo se puntúa cada partido</h2><p class="small muted">Los datos salen del acta de cada partido. En la ficha de cada jugador puedes ver el desglose de cada partido.</p>
        <table class="tbl score-tbl">${row('Cada punto anotado', fmtSigned(w.pt))}${row('Cada triple anotado (extra)', fmtSigned(w.triple))}${row(wNum(w.tl_per, 1) > 1 ? `Cada ${fmtN(w.tl_per)} tiros libres fallados` : 'Cada tiro libre fallado', fmtSigned(w.tl_fail))}${row(freeFouls(w) ? `Cada falta a partir de la ${fmtN(freeFouls(w) + 1)}.ª` : 'Cada falta personal', fmtSigned(w.foul))}${row('Eliminado por 5 faltas (extra)', fmtSigned(w.fouled_out))}${Number(w.pm_per10) ? row('+/- del jugador', `${fmtSigned(w.pm_per10)} por cada 10${w.pm_cap != null ? `, como mucho ±${fmtN(w.pm_cap)}` : ''}`) : ''}${row('Haber jugado', fmtSigned(w.played))}${Number(w.min20) ? row('Más de 20 minutos', fmtSigned(w.min20)) : ''}${row('Victoria del equipo', w.win_min != null && Number(w.min20) ? `${fmtSigned(w.win)} con ${fmtN(w.win_min)} minutos o más; ${fmtSigned(wNum(w.win_short, w.win))} con menos` : fmtSigned(w.win))}${row('Capitán', '×2')}</table>
        <p class="small muted" style="margin-top:8px">Si un administrador corrige unos puntos, el ajuste y su motivo se ven en el desglose.</p></div>
      ${S.me ? '' : '<a class="btn primary block" href="#quinteto">Volver</a>'}`;
  }

  // ------------------------------------------------------------------
  // Panel de administrador
  // ------------------------------------------------------------------
  // ------------------------------------------------------------------
  // Panel de administrador: pensado para el ordenador (encargo de Marc, 21/12)
  // Menú lateral, tablas ordenables y la ficha al lado de la lista.
  // ------------------------------------------------------------------
  const ADM_SECS = [
    ['inicio', 'Resumen'], ['share', 'Imágenes para WhatsApp'], ['parts', 'Participantes'], ['rounds', 'Jornadas y puntos'], ['players', 'Jugadores y fotos'],
    ['avail', 'Disponibilidad'], ['market', 'Pujas y ofertas'], ['leagues', 'Ligas y temporada'], ['edits', 'Cambios de los jugadores'], ['matches', 'Calendario'], ['manual', 'Estadísticas de las actas'], ['settings', 'Ajustes del juego'],
  ];
  const byDisplay = (a, b) => a.display_name.localeCompare(b.display_name, 'es');
  function admLoad() {
    const A = S.admin;
    if (!A.participants && !A.loadingParts) {
      A.loadingParts = true;
      rpc('admin_list_participants', { p_token: S.token }).then((r) => { A.participants = r; })
        .catch((e) => { A.participants = []; toast(e.message); })
        .finally(() => { A.loadingParts = false; if (view() === 'admin') render(); });
    }
    if (!A.edits && !A.loadingEdits) {
      A.loadingEdits = true;
      rpc('admin_player_edits', { p_token: S.token }).then((r) => { A.edits = r; })
        .catch((e) => { A.edits = []; toast(e.message); })
        .finally(() => { A.loadingEdits = false; if (view() === 'admin') render(); });
    }
    // Estas dos solo se piden al abrir su sección
    [['market', 'admin_market_log', { bids: [], offers: [] }], ['leagues', 'admin_leagues', []]].forEach(([k, fn, none]) => {
      if (A.sec !== k || A[k] || A[`loading_${k}`]) return;
      A[`loading_${k}`] = true;
      rpc(fn, { p_token: S.token }).then((r) => { A[k] = r; }).catch((e) => { A[k] = none; toast(e.message); })
        .finally(() => { A[`loading_${k}`] = false; if (view() === 'admin') render(); });
    });
  }
  function admPending() {
    const parts = (S.admin.participants || []).filter((x) => !x.is_admin);
    const rounds = S.rounds.filter((r) => S.matches.some((m) => m.round_id === r.id));
    const active = [...S.players.values()].filter((p) => p.active);
    const week = now() - 7 * 864e5;
    return {
      parts, rounds,
      flagged: parts.filter((x) => x.flags.length),
      toScore: rounds.filter((r) => r.status !== 'scored' && isClosed(r) && r.unlock_at && now() >= new Date(r.unlock_at).getTime()),
      noPos: active.filter((p) => !p.position),
      noPhoto: active.filter((p) => !p.photo && !isMinor(p.team)),
      recentEdits: (S.admin.edits || []).filter((e) => new Date(e.at).getTime() >= week),
    };
  }
  // Tablas ordenables: cada columna dice cómo leer su valor (v) y si es un número (n)
  function sortRows(rows, key, cols) {
    const st = S.admin.sort[key]; if (!st) return rows;
    const c = cols.find((x) => x.k === st.k); if (!c || !c.v) return rows;
    return rows.slice().sort((a, b) => {
      const x = c.v(a), y = c.v(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'es', { numeric: true });
      return r * st.dir;
    });
  }
  function thead(key, cols) {
    const st = S.admin.sort[key] || {};
    return `<thead><tr>${cols.map((c) => (c.l == null ? '<th></th>' : `<th class="${c.n ? 'n' : ''} ${c.c || ''}"><button class="th-sort${st.k === c.k ? ' on' : ''}" data-sort="${key}:${c.k}" title="Ordenar por ${esc(c.l.toLowerCase())}">${esc(c.l)}<span aria-hidden="true">${st.k === c.k ? (st.dir > 0 ? '▲' : '▼') : '↕'}</span></button></th>`)).join('')}</tr></thead>`;
  }
  // Grupos del menú lateral del panel (rediseño de Marc, 22/12): siempre a la vista en el ordenador
  const ADM_GROUPS = [
    ['Control', ['inicio', 'share', 'parts', 'market', 'edits']],
    ['Jornadas', ['rounds', 'avail', 'matches', 'manual']],
    ['El club', ['players', 'leagues', 'settings']],
  ];
  const ADM_PUB = [['partidos', 'Partidos'], ['jugadores', 'Jugadores'], ['jornada', 'Jornada'], ['clasificacion', 'Clasificación'], ['reglas', 'Reglas']];
  function viewAdmin() {
    if (!S.me || !S.me.is_admin) return '<p>Solo para administradores.</p>';
    const A = S.admin, P = admPending();
    const wrap = (title, html) => `<h1>${esc(title)}</h1><div class="card">${html}</div>`;
    const body = {
      inicio: () => admHome(P), share: admShare, parts: admParts, rounds: admRounds, avail: admAvail, market: admMarket, leagues: admLeagues, players: admPlayers, edits: admEdits,
      matches: () => wrap('Calendario', admMatches()), manual: () => wrap('Estadísticas de las actas', admManual()), settings: () => wrap('Ajustes del juego', admSettings()),
    }[A.sec] || (() => admHome(P));
    return body();
  }
  // Marco del administrador: menú lateral fijo y, a la derecha, la sección del panel o la app tal como la ven los participantes
  function adminShell(v, html) {
    admLoad();
    const A = S.admin, P = admPending();
    const count = { parts: P.flagged.length, rounds: P.toScore.length, players: new Set([...P.noPos, ...P.noPhoto]).size, edits: P.recentEdits.length };
    const label = Object.fromEntries(ADM_SECS);
    const sec = (k) => { const on = v === 'admin' && A.sec === k;
      return `<button class="adm-nav-btn${on ? ' on' : ''}" data-admsec="${k}" ${on ? 'aria-current="page"' : ''}><span>${esc(label[k])}</span>${count[k] ? `<span class="adm-count">${count[k]}</span>` : ''}</button>`; };
    const next = nextRound();
    return `<div class="adm-desk">
      <nav class="adm-nav" aria-label="Panel de administrador">
        ${next ? `<div class="adm-nav-round"><b>Jornada ${esc(next.number)}</b><span>${new Date(next.lock_at).getTime() > now() ? 'Se cierra' : 'Se cerró'} el ${esc(fmtTs(next.lock_at))}</span></div>` : ''}
        ${ADM_GROUPS.map(([t, ks]) => `<p class="adm-nav-title">${esc(t)}</p>${ks.map(sec).join('')}`).join('')}
        <p class="adm-nav-title">Lo que ven los participantes</p>
        ${ADM_PUB.map(([k, l]) => `<a class="adm-nav-btn pub${v === k ? ' on' : ''}" href="#${k}" ${v === k ? 'aria-current="page"' : ''}><span>${esc(l)}</span></a>`).join('')}
      </nav>
      <section class="adm-main${v === 'admin' ? '' : ' pub'}">${v === 'admin' ? '' : '<p class="adm-pub-note">Así lo ve un participante. Desde aquí también puedes editar jugadores y ajustar puntos.</p>'}${html}</section></div>`;
  }
  const EDIT_FIELD = { position: 'Posición', status: 'Estado', photo: 'Foto', away: 'Este finde' };
  const editVal = (fld, v) => (v == null ? '—' : fld === 'position' ? (POS_LABEL[v] || v) : fld === 'status' ? (STATUS_LABEL[v] || v) : v);
  const editWarn = (e) => (e.field === 'away' && String(e.new_value).startsWith('No')) || e.field === 'status' && ['duda', 'lesionado', 'sancionado'].includes(e.new_value);
  const editLine = (e) => `<div class="adm-line${editWarn(e) ? ' warn' : ''}"><span><b>${esc(pName(e.player_id))}</b> · ${esc(EDIT_FIELD[e.field] || e.field)}: ${esc(editVal(e.field, e.old_value))} → <b>${esc(editVal(e.field, e.new_value))}</b></span><span class="small muted">${esc(fmtShort(e.at))}</span></div>`;
  function admHome(P) {
    const tile = (n, l, sec, warn) => `<button class="adm-tile${warn && n ? ' warn' : ''}" data-admsec="${sec}"><b>${n}</b><span>${esc(l)}</span></button>`;
    const locked = S.rounds.find((r) => roundState(r) === 'Bloqueada (en juego)');
    const next = S.rounds.find((r) => roundState(r) === 'Abierta');
    const pend = [...new Set([...P.noPos, ...P.noPhoto])].sort(byDisplay);
    const loadingP = S.admin.participants == null;
    return `<h1>Resumen</h1><p class="lead">Lo que conviene revisar. Cada cambio del panel se guarda al momento.</p>
      <div class="adm-tiles">
        ${tile(loadingP ? '…' : P.parts.length, 'Participantes', 'parts')}
        ${tile(loadingP ? '…' : P.flagged.length, 'Participantes con avisos', 'parts', true)}
        ${tile(P.toScore.length, 'Jornadas por puntuar', 'rounds', true)}
        ${tile(P.noPos.length, 'Jugadores sin posición', 'players', true)}
        ${tile(P.noPhoto.length, 'Jugadores sin foto', 'players', true)}
        ${tile(P.recentEdits.length, 'Cambios de jugadores en 7 días', 'edits')}
      </div>
      <div class="adm-grid">
        <div class="card"><h3>Avisos de participantes</h3>
          ${loadingP ? '<p class="loading">Cargando…</p>' : P.flagged.length ? P.flagged.map((x) => `<button class="adm-item" data-admpart="${esc(x.id)}"><b>${esc(x.name)}</b>${x.flags.map((fl) => `<span class="small">${esc(fl.text)}</span>`).join('')}</button>`).join('') : '<p class="small muted">Nadie tiene avisos.</p>'}</div>
        <div class="card"><h3>Jornadas</h3>
          ${P.toScore.map((r) => `<button class="adm-item" data-admround="${r.id}"><b class="warn-t">Jornada ${esc(r.number)}: lista para puntuar</b><span class="small">Ya se han jugado sus partidos. Mete las actas y puntúala.</span></button>`).join('')}
          ${locked ? `<button class="adm-item" data-admround="${locked.id}"><b>Jornada ${esc(locked.number)}: en juego</b><span class="small">Se cerró el ${esc(fmtTs(locked.lock_at))}.</span></button>` : ''}
          ${next ? `<button class="adm-item" data-admround="${next.id}"><b>Jornada ${esc(next.number)}: abierta</b><span class="small">Se cierra el ${esc(fmtTs(next.lock_at))}.</span></button>` : ''}
          ${!P.toScore.length && !locked && !next ? '<p class="small muted">No hay jornadas pendientes.</p>' : ''}</div>
        <div class="card"><h3>Jugadores con datos pendientes</h3>
          ${pend.length ? pend.slice(0, 6).map((p) => `<button class="adm-item adm-item-row" data-edit-player="${p.id}">${avatar(p, 'sm')}<span><b>${esc(p.display_name)}</b><span class="small">${esc(teamShort(p.team))} · ${[!p.position && 'sin posición', !p.photo && 'sin foto'].filter(Boolean).join(' y ')}</span></span></button>`).join('') + (pend.length > 6 ? `<div class="row end"><button class="btn ghost small" data-admpending>Ver los ${pend.length}</button></div>` : '') : '<p class="small muted">Todos tienen posición y foto.</p>'}</div>
        <div class="card"><h3>Últimos cambios de los jugadores</h3>
          ${S.admin.edits == null ? '<p class="loading">Cargando…</p>' : S.admin.edits.slice(0, 8).map(editLine).join('') || '<p class="small muted">Ningún jugador ha cambiado su ficha todavía.</p>'}
          ${(S.admin.edits || []).length > 8 ? '<div class="row end"><button class="btn ghost small" data-admsec="edits">Ver todos</button></div>' : ''}</div>
      </div>`;
  }
  // Quién puede jugar la próxima jornada: estado y «no juega», jugador a jugador y al momento
  function admAvail() {
    const r = nextRound();
    return `<h1>Disponibilidad</h1><p class="lead">${r ? `Para la jornada ${esc(r.number)}, que se cierra el ${esc(fmtTs(r.lock_at))}. «No juega» caduca solo al pasar la jornada; el estado se queda hasta que se cambie.` : 'No hay ninguna jornada próxima: solo se puede cambiar el estado.'} Todos lo ven en la ficha y en el mercado.</p>
      <div class="adm-grid adm-avail">${[...S.teams.values()].map((t) => { const l = [...S.players.values()].filter((p) => p.active && p.team === t.id).sort(byDisplay);
        return l.length ? `<div class="card"><h3>${esc(t.short)}</h3><table class="tbl adm-tbl"><thead><tr><th>Jugador</th><th>Estado</th><th>Este finde</th></tr></thead><tbody>${l.map((p) => `<tr class="${isAway(p) || p.status !== 'disponible' ? 'row-warn' : ''}"><td><b>${esc(p.display_name)}</b></td><td><select data-av-status="${p.id}" aria-label="Estado de ${esc(p.display_name)}">${Object.entries(STATUS_LABEL).map(([k, x]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
          <td>${r ? `<button class="btn ${isAway(p) ? 'danger' : 'line'} small" data-av-away="${p.id}" aria-pressed="${isAway(p)}">${isAway(p) ? 'No juega' : 'Juega'}</button>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''; }).join('')}</div>`;
  }
  const BID_LABEL = { abierta: 'Abierta', ganada: 'Ganada', perdida: 'Perdida', cambiada: 'Cambiada', retirada: 'Retirada', anulada: 'Anulada', aceptada: 'Aceptada', rechazada: 'Rechazada', caducada: 'Caducada' };
  function admMarket() {
    const M = S.admin.market;
    const head = '<h1>Pujas y ofertas</h1><p class="lead">Todo lo que se puja y se ofrece, también lo que se cambia o se retira. La cantidad de las pujas de hoy no se ve hasta que se resuelven a las 12:00, para que quien lleva el panel no juegue con ventaja.</p><div class="row" style="margin-bottom:10px"><button class="btn line small" data-admreload="market">Actualizar</button></div>';
    if (!M) return `${head}<p class="loading">Cargando…</p>`;
    const amt = (x) => (x.amount == null ? '<span class="muted">Cerrada</span>' : `${esc(fmtM2(x.amount))}`), who = (id, n) => `<button class="link" data-admpart="${esc(id)}">${esc(n)}</button>`;
    const times = (x) => (x.amount != null && Number(x.amount) >= 1.7 * Number(x.value) ? ' class="row-warn"' : '');
    return `${head}<div class="card"><h3>Pujas</h3>${M.bids.length ? `<div class="scroll"><table class="tbl adm-tbl"><thead><tr><th>Cuándo</th><th>Quién</th><th>Liga</th><th>Jugador</th><th class="n">Puja</th><th class="n">Valía</th><th>Cómo acabó</th></tr></thead><tbody>${M.bids.map((b) => `<tr><td class="small">${esc(fmtShort(b.at))}</td><td>${who(b.who_id, b.who)}</td><td>${esc(b.league || '—')}</td><td>${esc(pName(b.player_id))}</td><td class="n">${amt(b)}</td><td class="n">${esc(fmtM(b.value))}</td><td>${esc(BID_LABEL[b.status])}${b.note ? ` <span class="small muted">${esc(b.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Todavía no ha pujado nadie.</p>'}</div>
      <div class="card"><h3>Ofertas entre participantes</h3>${M.offers.length ? `<div class="scroll"><table class="tbl adm-tbl"><thead><tr><th>Cuándo</th><th>Ofrece</th><th>A</th><th>Jugador</th><th class="n">Oferta</th><th class="n">Valía</th><th>Estado</th></tr></thead><tbody>${M.offers.map((o) => `<tr${times(o)}><td class="small">${esc(fmtShort(o.at))}</td><td>${who(o.buyer_id, o.buyer)}</td><td>${esc(o.seller)}</td><td>${esc(pName(o.player_id))}</td><td class="n">${amt(o)}</td><td class="n">${esc(fmtM(o.value))}</td><td>${esc(BID_LABEL[o.status])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Todavía no hay ofertas.</p>'}</div>`;
  }
  function admLeagues() {
    const L = S.admin.leagues;
    return `<h1>Ligas y temporada</h1><div class="card"><h3>Ligas privadas</h3><p class="small muted">Si borras una liga, sus miembros pierden el equipo y tienen que entrar en otra. Sus puntos siguen en la general.</p>${!L ? '<p class="loading">Cargando…</p>' : L.length ? `<table class="tbl adm-tbl"><thead><tr><th>Liga</th><th>Código</th><th>La creó</th><th>Miembros</th><th></th></tr></thead><tbody>${L.map((l) => `<tr><td><b>${esc(l.name)}</b></td><td>${esc(l.code)}</td><td>${esc(l.owner || '—')}</td><td>${esc(l.members.join(', '))}</td><td><button class="btn ghost small" data-lgdel="${l.id}">Borrar</button></td></tr>`).join('')}</tbody></table>` : '<p class="small muted">Nadie ha creado ninguna todavía.</p>'}</div>
      <div class="card"><h3>Cerrar la temporada</h3><p class="small muted">Guarda en el salón de la fama al ganador de la general, el podio, su quinteto y el jugador más fichado. No borra ni reinicia nada, y si lo repites se actualiza.</p><button class="btn primary" id="season-close">Guardar en el salón de la fama</button></div>`;
  }
  function admEdits() {
    const E = S.admin.edits;
    const cols = [
      { k: 'at', l: 'Cuándo', v: (e) => e.at }, { k: 'player', l: 'Jugador', v: (e) => pName(e.player_id) },
      { k: 'participant', l: 'Cuenta', v: (e) => e.participant || '' }, { k: 'field', l: 'Qué', v: (e) => EDIT_FIELD[e.field] || e.field },
      { k: 'old', l: 'Antes', v: (e) => editVal(e.field, e.old_value) }, { k: 'new', l: 'Ahora', v: (e) => editVal(e.field, e.new_value) },
    ];
    return `<h1>Cambios de los jugadores</h1><p class="lead">Lo que cada jugador ha cambiado en su propia ficha desde su cuenta: posición, estado y foto. Sirve, por ejemplo, para ver si alguien se pone «lesionado» para que no lo fichen. Cualquier ficha se corrige desde Jugadores y fotos.</p>
      <div class="row" style="margin-bottom:10px"><button class="btn line small" data-admreload="edits">Actualizar</button></div>
      ${E == null ? '<p class="loading">Cargando…</p>' : E.length ? `<div class="card"><div class="scroll"><table class="tbl adm-tbl">${thead('edits', cols)}<tbody>${sortRows(E, 'edits', cols).map((e) => `<tr class="${editWarn(e) ? 'row-warn' : ''}"><td class="small">${esc(fmtShort(e.at))}</td><td><button class="link" data-edit-player="${e.player_id}">${esc(pName(e.player_id))}</button></td><td>${esc(e.participant || '—')}</td><td>${esc(EDIT_FIELD[e.field] || e.field)}</td><td>${esc(editVal(e.field, e.old_value))}</td><td><b>${esc(editVal(e.field, e.new_value))}</b></td></tr>`).join('')}</tbody></table></div></div>` : '<p class="muted">Ningún jugador ha cambiado su ficha todavía.</p>'}`;
  }
  // «68-73» (primero nuestros puntos) → [68, 73]; null si no hay resultado
  const scoreOf = (m) => { const x = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec((m && m.result) || ''); return x && [Number(x[1]), Number(x[2])]; };
  // Cerrada: con la foto hecha, o pasada la hora (la foto se hace al entrar el primero, y puede no haber llegado aún)
  const isClosed = (r) => S.snapshots.has(r.id) || (!!r.lock_at && new Date(r.lock_at).getTime() <= now());
  const actaOf = (m) => S.games.filter((g) => g.team === m.team && g.league_j === m.league_j);
  function roundState(r) {
    if (r.status === 'scored') return 'Puntuada';
    if (!r.lock_at) return 'Sin partidos';
    const t = now();
    if (t < new Date(r.lock_at).getTime()) return 'Abierta';
    if (r.unlock_at && t >= new Date(r.unlock_at).getTime()) return 'Terminada: lista para puntuar';
    return 'Bloqueada (en juego)';
  }
  function admRounds() {
    const A = S.admin;
    const rounds = S.rounds.filter((r) => S.matches.some((m) => m.round_id === r.id));
    const nG = (r) => S.matches.filter((m) => m.round_id === r.id && actaOf(m).length).length;
    const nM = (r) => S.matches.filter((m) => m.round_id === r.id).length;
    const cols = [
      { k: 'number', l: 'Jornada', v: (r) => r.number, n: 1 }, { k: 'week', l: 'Semana del', v: (r) => r.week_start },
      { k: 'state', l: 'Estado', v: (r) => roundState(r) }, { k: 'lock', l: 'Cierre', v: (r) => r.lock_at || '' },
      { k: 'matches', l: 'Partidos', v: nM, n: 1 }, { k: 'games', l: 'Actas', v: nG, n: 1 },
    ];
    const sel = rounds.find((r) => r.id === A.round);
    return `<h1>Jornadas y puntos</h1><p class="lead">Elige una jornada para ver los puntos de cada jugador, ajustarlos, cambiar la hora de cierre o puntuarla.</p>
      <div class="adm-split"><div class="card adm-list">${rounds.length ? `<div class="scroll"><table class="tbl adm-tbl">${thead('rounds', cols)}<tbody>${sortRows(rounds, 'rounds', cols).map((r) => `<tr class="adm-row${A.round === r.id ? ' on' : ''}" data-admround="${r.id}"><td class="n"><b>${esc(r.number)}</b></td><td>${esc(fmtDay(r.week_start))}</td><td>${roundState(r).startsWith('Terminada') ? `<b class="warn-t">${esc(roundState(r))}</b>` : esc(roundState(r))}</td><td class="small">${esc(fmtTs(r.lock_at))}</td><td class="n">${nM(r)}</td><td class="n">${nG(r)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No hay jornadas con partidos.</p>'}</div>
      <aside class="card adm-detail">${sel ? roundDetailHtml(sel) : '<p class="muted">Elige una jornada de la lista.</p>'}</aside></div>`;
  }
  function roundDetailHtml(r) {
    const games = S.games.filter((g) => g.round_id === r.id).sort((a, b) => gPoints(b) - gPoints(a));
    const matches = S.matches.filter((m) => m.round_id === r.id);
    const canScore = r.status !== 'scored' && isClosed(r);
    return `<h2>Jornada ${esc(r.number)}</h2><p class="small muted">Semana del ${esc(fmtDay(r.week_start))} · ${esc(roundState(r))} · cierre ${esc(fmtTs(r.lock_at))}</p>
      <h3>Partidos</h3>${matches.map((m) => `<div class="adm-line"><span><b>${esc(teamShort(m.team))}</b> ${m.home ? 'vs' : '@'} ${esc(m.rival || '?')}</span><span class="small muted">${esc(m.match_date || 'sin fecha')} ${esc((m.match_time || '').slice(0, 5))}${m.result ? ` · ${esc(m.result)}` : ''}</span></div>`).join('')}
      <h3>Puntos de cada jugador</h3>
      ${games.length ? `<table class="tbl"><tr><th>Jugador</th><th class="n">Puntos</th><th></th></tr>${games.map((g) => `<tr><td>${esc(pName(g.player_id))}${Number(g.adj) ? ` <span class="small muted">(ajuste ${esc(fmtSigned(g.adj))})</span>` : ''}</td><td class="n">${esc(fmtN(gPoints(g)))}</td><td>${g.frozen_points == null ? `<button class="btn ghost small" data-adjust="${g.id}">Ajustar</button>` : ''}</td></tr>`).join('')}</table>` : '<p class="small muted">Todavía no hay estadísticas de esta jornada. Se meten con las actas, en «Estadísticas de las actas».</p>'}
      ${r.status === 'scored' ? '' : `<label for="lock-${r.id}">Cambiar hora de cierre (vacío = automática)</label>
      <div class="row"><input type="datetime-local" id="lock-${r.id}" style="flex:1"><button class="btn line small" data-setlock="${r.id}">Guardar</button></div>
      ${isClosed(r) ? '<p class="small muted">Ya está cerrada. Si pones una hora que aún no ha llegado se vuelve a abrir, y contará el quinteto que tenga cada uno entonces. Ojo: los de ahora ya los ha podido ver todo el mundo.</p>' : ''}`}
      <div class="row end" style="margin-top:12px"><button class="btn primary" data-score="${r.id}" ${canScore ? '' : 'disabled'}>${r.status === 'scored' ? 'Ya puntuada' : canScore ? 'Puntuar jornada y pagar premios' : 'Se podrá puntuar tras el cierre'}</button></div>`;
  }
  function admManual() {
    const m = S.admin.manual;
    const teams = [...S.teams.values()];
    const matches = S.matches.filter((x) => x.team === m.team).sort((a, b) => b.league_j - a.league_j);
    const match = matches.find((x) => x.id === m.match);
    const team = S.teams.get(m.team) || {};
    const players = [...S.players.values()].filter((p) => p.team === m.team && p.active).sort((a, b) => a.display_name.localeCompare(b.display_name, 'es'));
    let table = '';
    if (match) {
      const g = (pid) => S.games.find((x) => x.player_id === pid && x.league_j === match.league_j) || null;
      const sc = scoreOf(match), scored = actaOf(match).some((x) => x.frozen_points != null);
      const win = sc ? sc[0] > sc[1] : players.map(g).find(Boolean)?.win ?? false;
      table = scored ? '<p class="notice">Este partido ya está puntuado: su acta no se puede cambiar.</p>' : players.length ? `<label class="row"><input type="checkbox" id="mn-win" ${win ? 'checked' : ''} ${sc ? 'disabled' : ''} style="width:auto;min-height:auto"> Victoria del equipo${sc ? ` <span class="small muted">(según el resultado, ${esc(match.result)})</span>` : ''}</label>
        ${sc ? '' : '<p class="small muted">Este partido todavía no tiene resultado. Cuando lo pongas en Calendario, la victoria saldrá de ahí.</p>'}
        <div class="scroll"><table class="tbl"><tr><th>Jugador</th><th>Jugó</th><th>Pts</th><th>Triples</th><th>TL fall.</th><th>Faltas</th>${team.has_pm_min ? '<th>+/-</th><th>Min</th>' : ''}</tr>
        ${players.map((p) => { const x = g(p.id); return `<tr data-mrow="${p.id}"><td><b class="muted">${esc(p.dorsal ?? '')}</b> ${esc(p.display_name)}</td><td><input type="checkbox" data-k="played" ${x ? 'checked' : ''} style="width:auto;min-height:auto"></td>
          ${['pts', 'triples', 'tl_missed', 'fouls'].map((k) => `<td><input type="number" min="0" data-k="${k}" value="${x ? esc(x[k]) : ''}"></td>`).join('')}
          ${team.has_pm_min ? `<td><input type="number" data-k="plus_minus" value="${x && x.plus_minus != null ? esc(x.plus_minus) : ''}"></td><td><input type="number" min="0" data-k="minutes" value="${x && x.minutes != null ? esc(x.minutes) : ''}"></td>` : ''}</tr>`; }).join('')}</table></div>
        <div class="row end" style="margin-top:10px"><button class="btn primary" id="mn-save">Guardar estadísticas</button></div>` : '<p class="muted">Este equipo no tiene jugadores. Añádelos en «Jugadores y fotos».</p>';
    }
    return `<p class="small muted">Los datos de cada acta: de todos los equipos. Primero crea el partido en «Calendario».</p>
      <div class="grid2"><div><label>Equipo</label><select id="mn-team">${teams.map((t) => `<option value="${esc(t.id)}" ${t.id === m.team ? 'selected' : ''}>${esc(t.short)}</option>`).join('')}</select></div>
      <div><label>Partido</label><select id="mn-match"><option value="">Elige partido…</option>${matches.map((x) => `<option value="${x.id}" ${x.id === m.match ? 'selected' : ''}>J${esc(x.league_j)} · ${esc(x.rival || '?')}${x.match_date ? ` · ${esc(x.match_date)}` : ''}</option>`).join('')}</select></div></div>
      ${table}`;
  }
  function admMatches() {
    const list = S.matches.slice().sort((a, b) => (a.team + String(a.league_j).padStart(3, '0')).localeCompare(b.team + String(b.league_j).padStart(3, '0')));
    return `<div class="row end"><button class="btn primary small" data-match-edit="new">Añadir partido</button></div>
      ${[...S.teams.values()].map((t) => `<h3 style="margin-top:12px">${esc(t.short)}</h3>${t.league_rounds ? `<p class="small muted">Su liga tiene ${esc(t.league_rounds)} jornadas. ${missingRounds(t) ? `Sin partido apuntado: ${esc(missingRounds(t))}. Si no son descansos, faltan por meter.` : 'Están todas.'}</p>` : ''}${list.filter((m) => m.team === t.id).map((m) => `<div class="match row" style="justify-content:space-between"><span><b>J${esc(m.league_j)}</b> ${m.home ? 'vs' : '@'} ${esc(m.rival || '?')}<br><span class="small muted">${esc(m.match_date || 'sin fecha')} ${esc((m.match_time || '').slice(0, 5))}${m.result ? ` · ${esc(m.result)}` : ''}${m.postponed ? ' · aplazado' : ''}</span></span><button class="btn ghost small" data-match-edit="${m.id}">Editar</button></div>`).join('') || '<p class="small muted">Sin partidos.</p>'}`).join('')}`;
  }
  // Jornadas de su liga que no están en el calendario: descansos o partidos sin meter
  function missingRounds(t) {
    const have = new Set(S.matches.filter((m) => m.team === t.id).map((m) => m.league_j)), out = [];
    for (let j = 1; j <= (t.league_rounds || 0); j++) if (!have.has(j)) { const l = out[out.length - 1]; if (l && l[1] === j - 1) l[1] = j; else out.push([j, j]); }
    return out.map(([a, b]) => (a === b ? `J${a}` : `J${a} a J${b}`)).join(', ');
  }
  function matchForm(m) {
    m = m || { team: 'JF', league_j: '', home: true, postponed: false };
    openSheet(`<h2>${m.id ? 'Editar partido' : 'Nuevo partido'}</h2>
      <div class="grid2"><div><label>Equipo</label><select id="m-team">${[...S.teams.values()].map((t) => `<option value="${esc(t.id)}" ${t.id === m.team ? 'selected' : ''}>${esc(t.short)}</option>`).join('')}</select></div>
      <div><label>Jornada de su liga</label><input id="m-j" type="number" min="1" value="${esc(m.league_j)}"></div>
      <div><label>Fecha</label><input id="m-date" type="date" value="${esc(m.match_date || '')}"></div>
      <div><label>Hora</label><input id="m-time" type="time" value="${esc((m.match_time || '').slice(0, 5))}"></div></div>
      <label>Rival</label><input id="m-rival" type="text" value="${esc(m.rival || '')}">
      <label>¿Dónde?</label><select id="m-home"><option value="1" ${m.home ? 'selected' : ''}>En casa</option><option value="0" ${!m.home ? 'selected' : ''}>Fuera</option></select>
      <label>Pabellón</label><input id="m-venue" type="text" value="${esc(m.venue || '')}">
      <label>Resultado, primero nuestros puntos (p. ej. 68-73)</label><input id="m-result" type="text" value="${esc(m.result || '')}">
      <label class="row"><input id="m-post" type="checkbox" ${m.postponed ? 'checked' : ''} style="width:auto;min-height:auto"> Aplazado (sin fecha todavía)</label>
      <div class="row end" style="margin-top:12px">${m.id ? `<button class="btn danger small" id="m-del">Borrar</button>` : ''}<button class="btn primary" id="m-save">Guardar</button></div>`);
    $('#m-save').onclick = () => adminCall('admin_save_match', {
      p_token: S.token, p_id: m.id || null, p_team: $('#m-team').value, p_league_j: Number($('#m-j').value),
      p_date: $('#m-date').value || null, p_time: $('#m-time').value || null, p_home: $('#m-home').value === '1',
      p_rival: $('#m-rival').value.trim() || null, p_venue: $('#m-venue').value.trim() || null,
      p_result: $('#m-result').value.trim() || null, p_postponed: $('#m-post').checked,
    }, 'Partido guardado.');
    if (m.id) $('#m-del').onclick = () => { if ($('#m-del').dataset.sure) adminCall('admin_delete_match', { p_token: S.token, p_id: m.id }, 'Partido borrado.'); else { $('#m-del').dataset.sure = 1; $('#m-del').textContent = actaOf(m).length ? 'Pulsa otra vez: se borra también su acta' : 'Pulsa otra vez para borrar'; } };
  }
  function admPlayers() {
    const A = S.admin;
    const all = [...S.players.values()];
    let list = all.filter((p) => p.active);
    if (A.plTeam) list = list.filter((p) => p.team === A.plTeam);
    if (A.plPending) list = list.filter((p) => !p.position || (!p.photo && !isMinor(p.team)));
    const q = (A.plQ || '').trim().toLowerCase();
    if (q) list = list.filter((p) => p.display_name.toLowerCase().includes(q));
    list.sort(byDisplay);
    const cols = [
      { k: 'photo', l: null }, { k: 'name', l: 'Jugador', v: (p) => p.display_name }, { k: 'team', l: 'Equipo', v: (p) => teamShort(p.team) },
      { k: 'dorsal', l: 'Dorsal', v: (p) => Number(p.dorsal) || 0, n: 1 }, { k: 'pos', l: 'Posición', v: (p) => (p.position ? POS.indexOf(p.position) : 9), n: 1 },
      { k: 'status', l: 'Estado', v: (p) => STATUS_LABEL[p.status] }, { k: 'value', l: 'Valor', v: (p) => Number(stat(p.id).value), n: 1 },
      { k: 'avg', l: 'Media', v: (p) => Number(stat(p.id).avg_points), n: 1 }, { k: 'gp', l: 'Partidos', v: (p) => Number(stat(p.id).games_played), n: 1 },
      { k: 'hasphoto', l: 'Foto', v: (p) => (p.photo ? 1 : 0), n: 1 },
    ];
    const row = (p) => `<tr class="adm-row" data-edit-player="${p.id}"><td>${avatar(p, 'sm')}</td><td><b>${esc(p.display_name)}</b></td><td>${esc(teamShort(p.team))}</td><td class="n">${esc(p.dorsal)}</td>
      <td class="n">${p.position ? esc(POS_LABEL[p.position]) : '<span class="warn-t">Sin posición</span>'}</td><td>${p.status === 'disponible' ? 'Disponible' : `<span class="badge ${esc(p.status)}">${esc(STATUS_LABEL[p.status])}</span>`}</td>
      <td class="n">${esc(fmtM(stat(p.id).value))}</td><td class="n">${esc(fmtN(stat(p.id).avg_points))}</td><td class="n">${esc(stat(p.id).games_played)}</td><td class="n">${p.photo ? 'Sí' : '<span class="warn-t">No</span>'}</td></tr>`;
    const gone = all.filter((p) => !p.active).sort(byDisplay);
    return `<h1>Jugadores y fotos</h1><p class="lead">Toca un jugador para editar su nombre, posición, estado y foto, o para darle de baja si deja el club.</p>
      <div class="row adm-filters"><input type="search" id="pl-aq" placeholder="Buscar jugador" value="${esc(A.plQ)}">
        <select id="pl-ateam"><option value="">Todos los equipos</option>${[...S.teams.values()].map((t) => `<option value="${esc(t.id)}" ${A.plTeam === t.id ? 'selected' : ''}>${esc(t.short)}</option>`).join('')}</select>
        <label class="adm-check"><input type="checkbox" id="pl-apending" ${A.plPending ? 'checked' : ''}> Solo sin posición o sin foto</label>
        <button class="btn primary small" id="pl-add">Añadir jugador</button></div>
      <div class="card">${list.length ? `<div class="scroll"><table class="tbl adm-tbl">${thead('players', cols)}<tbody>${sortRows(list, 'players', cols).map(row).join('')}</tbody></table></div>` : '<p class="muted">No hay jugadores con ese filtro.</p>'}</div>
      ${gone.length ? `<h3>De baja</h3><p class="small muted">Han dejado el club. No salen en el mercado ni en Jugadores, pero sus partidos y puntos pasados se mantienen.</p>
        <div class="card"><table class="tbl adm-tbl"><tbody>${gone.map((p) => `<tr class="adm-row" data-edit-player="${p.id}"><td>${avatar(p, 'sm')}</td><td><b>${esc(p.display_name)}</b></td><td>${esc(teamShort(p.team))}</td><td class="n">#${esc(p.dorsal)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }
  function playerForm(pid) {
    const p = pid ? S.players.get(pid) : null;
    openSheet(`<h2>${p ? 'Editar jugador' : 'Nuevo jugador'}</h2>
      ${p ? `<div class="row">${avatar(p)}<div>${isMinor(p.team) ? '<p class="small muted">Es menor de edad: su foto solo la puede subir él mismo desde su cuenta. Aquí solo se puede quitar.</p>' : '<input type="file" id="p-photo" accept="image/*"><p class="small muted">Al elegirla la puedes encuadrar.</p>'}${p.photo ? '<button class="btn ghost small" id="p-nophoto">Quitar foto</button>' : ''}</div></div>` : `
        <div class="grid2"><div><label>Equipo</label><select id="p-team">${[...S.teams.values()].map((t) => `<option value="${esc(t.id)}">${esc(t.short)}</option>`).join('')}</select></div>
        <div><label>Dorsal</label><input id="p-dorsal" type="text"></div></div>`}
      <label>Nombre que muestra la app</label><input id="p-name" type="text" value="${esc(p ? p.display_name : '')}">
      ${p && p.bh_name && p.bh_name !== p.display_name ? `<p class="small muted">En Basquet Hero: ${esc(p.bh_name)}</p>` : ''}
      <div class="grid2"><div><label>Posición</label><select id="p-pos"><option value="">Sin posición</option>${POS.map((x) => `<option value="${x}" ${p && p.position === x ? 'selected' : ''}>${POS_LABEL[x]}</option>`).join('')}</select></div>
      ${p ? `<div><label>Estado</label><select id="p-status">${Object.entries(STATUS_LABEL).map(([k, l]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}</div>
      <div class="row end" style="margin-top:12px"><button class="btn primary" id="p-save">Guardar</button></div>
      ${p ? (p.active ? `<hr class="hr"><h3>¿Ha dejado el club?</h3>
        <p class="small muted">Deja de salir en el mercado y en Jugadores. Sale sola de los quintetos donde esté: a cada participante se le paga su valor actual (${esc(fmtM(value(p.id)))}) y se le avisa. Sus partidos y los puntos ya repartidos no se tocan, y se puede recuperar.</p>
        <button class="btn line" id="p-retire">Dar de baja</button>` : `<hr class="hr"><h3>Está de baja</h3>
        <p class="small muted">No sale en el mercado ni en Jugadores. Si vuelve al club, recupera su ficha.</p>
        <button class="btn line" id="p-unretire">Recuperar</button>`) : ''}`);
    $('#p-save').onclick = () => (p
      ? adminCall('admin_save_player', { p_token: S.token, p_id: p.id, p_display: $('#p-name').value, p_position: $('#p-pos').value, p_status: $('#p-status').value, p_active: null }, 'Jugador guardado.')
      : adminCall('admin_add_player', { p_token: S.token, p_team: $('#p-team').value, p_dorsal: $('#p-dorsal').value, p_name: $('#p-name').value, p_position: $('#p-pos').value }, 'Jugador añadido.'));
    if (p) {
      if ($('#p-photo')) $('#p-photo').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const img = await cropPhoto(f); e.target.value = ''; if (img === undefined) { toast('No se ha podido leer esa foto.'); return; } if (!img) return;
        try { await adminCall('admin_set_photo', { p_token: S.token, p_id: p.id, p_photo: img }, 'Foto guardada.', true); playerForm(p.id); } catch (er) { toast(er.message); }
      };
      const ret = $('#p-retire');
      if (ret) ret.onclick = async () => {
        if (!ret.dataset.sure) { ret.dataset.sure = 1; ret.textContent = `Pulsa otra vez para confirmar la baja de ${p.display_name}`; return; }
        try { const r = await rpc('admin_retire_player', { p_token: S.token, p_id: p.id, p_retire: true }); S.admin.participants = null; await adminCall('me', { p_token: S.token }, r.sold ? `Baja hecha. Ha salido de ${r.sold} quinteto${r.sold > 1 ? 's' : ''}.` : 'Baja hecha. No estaba en ningún quinteto.'); } catch (er) { toast(er.message); }
      };
      if ($('#p-unretire')) $('#p-unretire').onclick = () => adminCall('admin_retire_player', { p_token: S.token, p_id: p.id, p_retire: false }, 'Ficha recuperada: vuelve a salir en el mercado.');
      if ($('#p-nophoto')) $('#p-nophoto').onclick = () => adminCall('admin_set_photo', { p_token: S.token, p_id: p.id, p_photo: null }, 'Foto quitada.');
    }
  }
  // Recortar la foto a mano (Marc, 22/12): se arrastra para encuadrar y se acerca con la barra
  // (o con dos dedos). Lo que queda dentro del círculo es lo que se ve en la app.
  function cropPhoto(file) {
    return new Promise(async (done) => {
      let bmp;
      try { bmp = await createImageBitmap(file); } catch (e) { done(undefined); return; }
      const box = document.createElement('div');
      box.className = 'crop';
      box.innerHTML = `<div class="crop-card" role="dialog" aria-modal="true" aria-label="Recortar la foto"><h2>Encuadra tu foto</h2>
        <p class="muted">Arrastra la foto y acércala hasta que tu cara quede dentro del círculo.</p>
        <div class="crop-stage"><canvas></canvas><div class="crop-ring" aria-hidden="true"></div></div>
        <label class="crop-zoom"><span aria-hidden="true">−</span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Acercar"><span aria-hidden="true">+</span></label>
        <div class="row"><button class="btn line" data-c="no">Cancelar</button><button class="btn primary" data-c="ok">Usar esta foto</button></div></div>`;
      document.body.appendChild(box);
      const stage = box.querySelector('.crop-stage'), cv = box.querySelector('canvas'), zr = box.querySelector('input');
      const S0 = stage.clientWidth, dpr = window.devicePixelRatio || 1;
      cv.width = cv.height = Math.round(S0 * dpr);
      const ctx = cv.getContext('2d');
      const base = S0 / Math.min(bmp.width, bmp.height);
      let z = 1, sc = base, x = (S0 - bmp.width * sc) / 2, y = (S0 - bmp.height * sc) / 3;
      const clamp = () => { x = Math.min(0, Math.max(S0 - bmp.width * sc, x)); y = Math.min(0, Math.max(S0 - bmp.height * sc, y)); };
      const draw = () => { clamp(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#07164a'; ctx.fillRect(0, 0, S0, S0); ctx.drawImage(bmp, x, y, bmp.width * sc, bmp.height * sc); };
      const zoomTo = (nz, cx = S0 / 2, cy = S0 / 2) => { nz = Math.min(4, Math.max(1, nz)); const ns = base * nz; x = cx - (cx - x) * ns / sc; y = cy - (cy - y) * ns / sc; z = nz; sc = ns; zr.value = z; draw(); };
      draw();
      const pts = new Map(); let pinch = 0;
      stage.onpointerdown = (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
      stage.onpointermove = (e) => {
        if (!pts.has(e.pointerId)) return;
        const [px, py] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomTo(z * d / pinch); pinch = d; return; }
        x += e.clientX - px; y += e.clientY - py; draw();
      };
      stage.onpointerup = stage.onpointercancel = (e) => { pts.delete(e.pointerId); pinch = 0; };
      stage.onwheel = (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomTo(z * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX - r.left, e.clientY - r.top); };
      zr.oninput = () => zoomTo(Number(zr.value));
      const close = (v) => { box.remove(); done(v); };
      box.querySelector('[data-c=no]').onclick = () => close(null);
      box.querySelector('[data-c=ok]').onclick = () => {
        const size = 220, c = document.createElement('canvas'); c.width = c.height = size;
        c.getContext('2d').drawImage(bmp, -x / sc, -y / sc, S0 / sc, S0 / sc, 0, 0, size, size);
        close(c.toDataURL('image/jpeg', 0.85));
      };
    });
  }
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const side = Math.min(bmp.width, bmp.height), size = 220;
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 3, side, side, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.82);
  }
  // Control de participantes: lista con avisos y ficha completa de cada uno
  const fmtShort = (ts) => {
    if (!ts) return '—';
    return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)).replace(',', '');
  };
  const KIND_LABEL = { puja: 'Puja ganada', oferta_compra: 'Oferta: ficha', oferta_venta: 'Oferta: vende', porra: 'Porra acertada', compra: 'Fichaje', venta: 'Venta', premio: 'Premio de jornada', baja: 'Baja del club (venta automática)' };
  const SOURCE_LABEL = { puja: 'Ganó una puja', oferta_compra: 'Fichó con una oferta', oferta_venta: 'Vendió con una oferta', registro: 'Reparto inicial', salida: 'Salió de su liga', guardado: 'Guardó la plantilla', admin: 'Cambio del administrador', baja: 'Un jugador suyo dejó el club' };
  const flagBadge = (flags) => (flags && flags.length ? `<span class="badge alert">${flags.length} ${flags.length === 1 ? 'aviso' : 'avisos'}</span>` : '');
  const pLabel = (pid) => (pid ? `${esc(pName(pid))} <span class="small muted">${esc(teamShort((S.players.get(pid) || {}).team))}</span>` : '<span class="muted">Vacío</span>');

  function admParts() {
    const A = S.admin;
    if (!A.participants) return '<h1>Participantes</h1><p class="loading">Cargando…</p>';
    const all = A.participants.filter((x) => !x.is_admin);
    const q = (A.partQ || '').trim().toLowerCase();
    const base = all.filter((x) => !q || x.name.toLowerCase().includes(q))
      .sort((a, b) => (b.flags.length - a.flags.length) || a.name.localeCompare(b.name, 'es'));
    const cols = [
      { k: 'name', l: 'Participante', v: (x) => x.name }, { k: 'flags', l: 'Avisos', v: (x) => x.flags.length, n: 1 },
      { k: 'balance', l: 'Saldo', v: (x) => Number(x.balance), n: 1 }, { k: 'team', l: 'Equipo', v: (x) => Number(x.team_value), n: 1 },
      { k: 'total', l: 'Puntos', v: (x) => Number(x.total), n: 1 }, { k: 'moves', l: 'Fich./ventas', v: (x) => Number(x.moves), n: 1, c: 'opt' },
      { k: 'saves', l: 'Guardados', v: (x) => Number(x.saves), n: 1, c: 'opt' }, { k: 'last', l: 'Última vez', v: (x) => x.last_seen || '' },
    ];
    const money = all.reduce((t, x) => t + Number(x.balance || 0), 0);
    return `<h1>Participantes</h1>
      <div class="adm-tiles"><div class="adm-tile static"><b>${all.length}</b><span>Participantes</span></div><div class="adm-tile static${all.some((x) => x.flags.length) ? ' warn' : ''}"><b>${all.filter((x) => x.flags.length).length}</b><span>Con avisos</span></div>
        <div class="adm-tile static"><b>${esc(fmtM(money))}</b><span>Dinero en juego</span></div><div class="adm-tile static"><b>${all.filter((x) => x.empty_slots > 0).length}</b><span>Con huecos vacíos</span></div></div>
      <div class="adm-split"><div class="card adm-list">
        <div class="row" style="margin-bottom:8px"><input type="search" id="parts-q" placeholder="Buscar por nombre" value="${esc(A.partQ || '')}" style="flex:1"><button class="btn line small" data-admreload="parts">Actualizar</button></div>
        ${base.length ? `<div class="scroll"><table class="tbl adm-tbl">${thead('parts', cols)}<tbody>${sortRows(base, 'parts', cols).map((x) => `<tr class="adm-row${A.sel === x.id ? ' on' : ''}" data-admpart="${esc(x.id)}">
          <td><b>${esc(x.name)}</b>${x.player_id ? `<br><span class="small muted">Es ${esc(pName(x.player_id))}</span>` : ''}</td>
          <td class="n">${x.flags.length ? `<span class="badge alert">${x.flags.length}</span>` : '<span class="muted">—</span>'}</td>
          <td class="n">${esc(fmtM(x.balance))}</td><td class="n">${esc(fmtM(x.team_value))}${x.empty_slots > 0 ? `<br><span class="small neg-t">${x.empty_slots} vacío${x.empty_slots === 1 ? '' : 's'}</span>` : ''}</td>
          <td class="n">${esc(fmtN(x.total))}</td><td class="n opt">${esc(x.moves)}</td><td class="n opt">${esc(x.saves)}</td><td class="small">${esc(fmtShort(x.last_seen))}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${all.length ? 'Nadie con ese nombre.' : 'Nadie apuntado todavía.'}</p>`}
      </div>
      <aside class="card adm-detail">${A.sel ? (A.detail && A.detail.id === A.sel ? partDetailHtml(A.detail) : '<p class="loading">Cargando…</p>') : '<p class="muted">Elige un participante de la lista para ver su alineación, su dinero, sus movimientos y cada cambio que ha hecho. Los avisos no prueban nada por sí solos: sirven para saber a quién mirar con calma.</p>'}</aside></div>`;
  }

  async function openAdminParticipant(id) {
    const A = S.admin;
    A.sec = 'parts'; A.sel = id; A.detail = null;
    if (view() === 'admin') render(); else location.hash = '#admin';
    try { A.detail = await rpc('admin_participant_detail', { p_token: S.token, p_id: id }); } catch (e) { toast(e.message); A.sel = null; }
    if (view() === 'admin') render();
  }
  function partDetailHtml(d) {
    const m = d.money || {};
    const diff = Number(d.balance) - Number(m.expected);
    const lineup = [1, 2, 3, 4, 5].map((slot) => d.lineup.find((l) => l.slot === slot) || { slot });
    const total = d.rounds.reduce((s, r) => s + Number(r.points || 0), 0);
    // Historial: cada entrada se compara con la anterior para marcar lo que cambió
    const log = d.log.map((e, i) => {
      const prev = d.log[i + 1];
      const prevIds = new Set(prev ? prev.slots.map((s) => s.player_id) : []);
      const prevCap = prev ? (prev.slots.find((s) => s.captain) || {}).player_id : null;
      const cap = (e.slots.find((s) => s.captain) || {}).player_id;
      const ins = prev ? e.slots.filter((s) => !prevIds.has(s.player_id)).map((s) => s.player_id) : [];
      const outs = prev ? prev.slots.filter((s) => !e.slots.some((x) => x.player_id === s.player_id)).map((s) => s.player_id) : [];
      const changes = [];
      if (ins.length) changes.push(`Entra: ${ins.map((p) => esc(pName(p))).join(', ')}`);
      if (outs.length) changes.push(`Sale: ${outs.map((p) => esc(pName(p))).join(', ')}`);
      if (prev && cap !== prevCap) changes.push(`Capitán: ${esc(pName(cap))}`);
      if (prev && !changes.length) changes.push('Solo cambios de posición, o lo guardó sin cambios');
      return `<div class="log-row"><div class="row" style="justify-content:space-between"><b>${esc(SOURCE_LABEL[e.source] || e.source)}</b><span class="small muted">${esc(fmtShort(e.at))} · saldo ${esc(fmtM(e.balance))}</span></div>
        ${changes.length ? `<div class="small">${changes.join(' · ')}</div>` : ''}
        <div class="small muted">${e.slots.map((s) => `${ins.includes(s.player_id) ? '<b class="pos-t">' : ''}${esc(pName(s.player_id))}${s.captain ? ' (C)' : ''}${ins.includes(s.player_id) ? '</b>' : ''}`).join(' · ') || 'Quinteto vacío'}</div></div>`;
    }).join('');
    const opts = `<option value="">No juega en el club</option>${[...S.players.values()].sort((a, b) => a.display_name.localeCompare(b.display_name, 'es')).map((p) => `<option value="${p.id}" ${p.id === d.player_id ? 'selected' : ''}>${esc(p.display_name)} (${esc(teamShort(p.team))})</option>`).join('')}`;
    return `<h2>${esc(d.name)}</h2>
      <p class="small muted">${d.player_id ? `Es ${esc(pName(d.player_id))} (${esc(teamShort((S.players.get(d.player_id) || {}).team))}) · ` : 'No es jugador del club · '}apuntado el ${esc(fmtShort(d.created_at))}${d.league ? ` · liga «${esc(d.league)}»` : ''}</p>
      ${d.flags.length ? `<div class="notice warn"><b>Avisos</b><ul style="margin:6px 0 0;padding-left:18px">${d.flags.map((f) => `<li>${esc(f.text)}</li>`).join('')}</ul></div>` : '<div class="notice">Sin avisos: su dinero cuadra con sus movimientos y no hay nada raro en su quinteto.</div>'}
      <div class="stats stats4"><div class="stat main"><b>${esc(fmtM(d.balance))}</b><span>Saldo</span></div><div class="stat"><b>${esc(fmtM(lineup.reduce((s, l) => s + Number(l.value || 0), 0)))}</b><span>Valor del equipo</span></div><div class="stat"><b>${esc(fmtN(total))}</b><span>Puntos</span></div><div class="stat"><b>${d.sessions.length}</b><span>Sesiones</span></div></div>

      <h3>Alineación actual</h3>
      <div class="scroll"><table class="tbl"><tr><th>Jugador</th><th class="n">Valor</th><th>Desde</th></tr>
        ${lineup.map((l) => `<tr><td>${pLabel(l.player_id)}${l.captain ? ' <span class="badge you">Capitán</span>' : ''}</td><td class="n">${l.player_id ? esc(fmtM(l.value)) : ''}</td><td class="small">${l.player_id ? (l.initial ? 'Reparto inicial' : esc(fmtShort(l.acquired_at))) : ''}</td></tr>`).join('')}</table></div>

      <h3>Dinero</h3>
      <table class="tbl"><tr><td>Saldo inicial</td><td class="n">${esc(fmtM(m.start))}</td></tr>
        <tr><td>Ventas</td><td class="n">${Number(m.sold) > 0 ? '+' : ''}${esc(fmtM(m.sold))}</td></tr>
        <tr><td>Fichajes</td><td class="n">${Number(m.bought) > 0 ? '−' : ''}${esc(fmtM(m.bought))}</td></tr>
        <tr><td>Premios de jornada</td><td class="n">${esc(fmtSigned(m.prizes))} M</td></tr>
        <tr><td>Porra</td><td class="n">${esc(fmtSigned(m.porra))} M</td></tr>
        <tr><td><b>Debería tener</b></td><td class="n"><b>${esc(fmtM(m.expected))}</b></td></tr>
        <tr><td><b>Tiene</b></td><td class="n"><b class="${Math.abs(diff) > 0.001 ? (diff > 0 ? 'neg-t' : '') : 'pos-t'}">${esc(fmtM(d.balance))}</b></td></tr></table>
      ${Math.abs(diff) > 0.001 ? `<p class="small ${diff > 0 ? 'neg-t' : 'muted'}">${diff > 0 ? `Tiene ${esc(fmtM(diff))} de más: no cuadra con sus movimientos.` : `Tiene ${esc(fmtM(-diff))} de menos. Es normal si algún premio salió negativo, porque el saldo nunca baja de 0.`}</p>` : ''}

      <div class="round-row"><button class="round-head" data-toggle><b>Movimientos</b><span>${d.transactions.length}</span></button><div hidden>
        ${d.transactions.length ? `<div class="scroll"><table class="tbl"><tr><th>Cuándo</th><th>Qué</th><th class="n">Importe</th></tr>${d.transactions.map((t) => `<tr><td class="small">${esc(fmtShort(t.at))}</td><td>${esc(KIND_LABEL[t.kind] || t.kind)}${t.player_id ? `: ${esc(pName(t.player_id))}` : ''}</td><td class="n ${Number(t.amount) < 0 ? 'neg-t' : 'pos-t'}">${esc(fmtSigned(t.amount))} M</td></tr>`).join('')}</table></div>` : '<p class="small muted">Todavía no ha fichado ni vendido a nadie.</p>'}</div></div>

      <div class="round-row"><button class="round-head" data-toggle><b>Historial de alineaciones</b><span>${d.log.length}</span></button><div hidden>
        ${log || '<p class="small muted">Sin cambios registrados. El historial empezó a guardarse el 19/12/2026, así que lo anterior no sale.</p>'}</div></div>

      <div class="round-row"><button class="round-head" data-toggle><b>Quinteto en cada jornada</b><span>${d.rounds.length}</span></button><div hidden>
        ${d.rounds.map((r) => { const ro = roundOf(r.round_id); return `<div class="log-row"><div class="row" style="justify-content:space-between"><b>Jornada ${esc(ro ? ro.number : '?')}</b><span class="small muted">${r.points == null ? 'Sin puntuar todavía' : `${esc(fmtN(r.points))} pts · ${esc(fmtSigned(r.money))} M`}</span></div>
          <div class="small muted">${(r.lineup || []).map((s) => (s.player_id ? `${esc(pName(s.player_id))}${s.captain ? ' (C)' : ''}` : 'vacío')).join(' · ')}</div></div>`; }).join('') || '<p class="small muted">Todavía no ha jugado ninguna jornada.</p>'}</div></div>

      <div class="round-row"><button class="round-head" data-toggle><b>Entradas en la app</b><span>${d.sessions.length}</span></button><div hidden>
        <p class="small muted">Cada vez que entra con su nombre y su PIN en un móvil o navegador se abre una sesión. Muchas sesiones a la vez pueden indicar que comparte la cuenta.${d.failed_logins ? ` Lleva ${esc(d.failed_logins)} ${d.failed_logins === 1 ? 'intento' : 'intentos seguidos'} con el PIN incorrecto.` : ''}</p>
        ${d.sessions.length ? `<table class="tbl"><tr><th>Entró</th><th>Última vez</th></tr>${d.sessions.map((s) => `<tr><td class="small">${esc(fmtShort(s.created_at))}</td><td class="small">${esc(fmtShort(s.last_seen))}</td></tr>`).join('')}</table>` : ''}</div></div>

      <div class="round-row"><button class="round-head" data-toggle><b>Cambios en su ficha de jugador</b><span>${(d.player_edits || []).length}</span></button><div hidden>
        ${(d.player_edits || []).length ? (d.player_edits || []).map((e) => editLine({ ...e, player_id: d.player_id })).join('') : '<p class="small muted">No ha cambiado su posición, su estado ni su foto.</p>'}</div></div>

      <h3>Gestionar</h3>
      <label>Es el jugador…</label><select id="ap-link">${opts}</select>
      <div class="row" style="margin-top:8px"><input type="text" inputmode="numeric" maxlength="4" placeholder="Nuevo PIN" id="ap-pin" style="flex:1"><button class="btn line small" id="ap-resetpin">Cambiar PIN</button></div>`;
  }
  function bindPartDetail() {
    const id = S.admin.sel;
    const link = $('#ap-link'); if (!link || !id) return;
    link.onchange = (e) => adminCall('admin_link_player', { p_token: S.token, p_id: id, p_player: e.target.value ? Number(e.target.value) : null }, 'Vinculado.', true)
      .then(() => { S.admin.participants = null; openAdminParticipant(id); }).catch(() => render());
    $('#ap-resetpin').onclick = () => adminCall('admin_reset_pin', { p_token: S.token, p_id: id, p_pin: $('#ap-pin').value.trim() }, 'PIN cambiado. Díselo a esa persona.', true)
      .then(() => { $('#ap-pin').value = ''; }).catch(() => {});
  }
  function admSettings() {
    const w = W(), s = S.settings;
    const wf = [['pt', 'Cada punto anotado'], ['triple', 'Cada triple (extra)'], ['tl_fail', 'Tiros libres fallados (resta)'], ['tl_per', '…cada cuántos fallados'], ['foul', 'Cada falta (resta)'], ['foul_free', 'Faltas que no restan'], ['fouled_out', 'Eliminado por 5 faltas'], ['pm_per10', '+/- (por cada 10)'], ['pm_cap', 'Tope del +/- (±)'], ['played', 'Haber jugado'], ['min20', 'Más de 20 minutos'], ['win', 'Victoria'], ['win_min', 'Minutos para la victoria entera'], ['win_short', 'Victoria con menos minutos']];
    const ef = [['start_balance', 'Saldo inicial (M)'], ['prize_per_point', 'Premio por punto (M)'], ['value_base', 'Valor base (M)'], ['value_per_point', 'Valor por punto de media (M)'], ['value_games', 'Partidos que cuentan para el valor'], ['value_min_games', 'Mínimo de partidos para el valor'], ['value_fill', 'Puntos de los partidos que faltan'], ['value_min', 'Valor mínimo (M)'], ['value_max', 'Valor máximo (M)'], ['initial_max_value', 'Tope del quinteto inicial (M)'], ['star_avg', 'Media de estrella'], ['empty_slot', 'Puntos por hueco vacío'], ['market_size', 'Jugadores en el mercado'], ['copies_share', 'Copias: 1 de cada … participantes'], ['copies_min', 'Copias mínimas de un jugador'], ['offer_max', 'Oferta máxima (veces el valor)'], ['porra_win', 'Porra: acertar quién gana (M)'], ['porra_margin', 'Porra: acertar la diferencia (M)'], ['porra_range', 'Porra: margen de la diferencia (puntos)'], ['lock_hours', 'Horas de bloqueo antes del primer partido']];
    return `<h3>Fórmula de puntos</h3><p class="small muted">Los cambios no tocan las jornadas ya puntuadas.</p><div class="grid2">${wf.map(([k, l]) => `<div><label>${l}</label><input type="number" step="0.5" data-w="${k}" value="${esc(w[k])}"></div>`).join('')}</div>
      <div class="row end" style="margin-top:10px"><button class="btn primary small" id="save-w">Guardar fórmula</button></div>
      <hr class="hr"><h3>Economía y horarios</h3><div class="grid2">${ef.map(([k, l]) => `<div><label>${l}</label><input type="number" step="any" data-s="${k}" value="${esc(s[k])}"></div>`).join('')}</div>
      <div class="row end" style="margin-top:10px"><button class="btn primary small" id="save-s">Guardar ajustes</button></div>`;
  }
  async function adminCall(fn, args, ok, keepSheet) {
    try {
      await rpc(fn, args);
      await loadPublic();
      if (S.token) await loadMe();
      S.ranking = null;
      S.admin.participants = null; S.admin.market = null;   // saldos y puntos cambian: se vuelven a pedir
      if (!keepSheet) closeSheet();
      render(); toast(ok);
    } catch (e) { toast(e.message); throw e; }
  }

  // ------------------------------------------------------------------
  // Pintar y enlazar eventos
  // ------------------------------------------------------------------
  function render() {
    const v = view();
    const logged = !!S.me;
    app.classList.remove('enter'); // el fundido de entrada es solo al cambiar de pantalla, no cada vez que se repinta
    $('#tabs').hidden = !logged;
    $('#btn-logout').hidden = !logged || !S.me.is_admin;   // los participantes salen desde Perfil
    $('#btn-admin').hidden = true;   // el administrador tiene el menú lateral
    $('#top-role').hidden = !(logged && S.me.is_admin);
    $$('#tabs a').forEach((a) => {
      a.classList.toggle('on', a.dataset.tab === (TAB_OF[v] || v));
      a.hidden = logged && S.me.is_admin && (a.dataset.tab === 'quinteto' || a.dataset.tab === 'mercado');
    });
    if (!logged) {
      document.body.classList.remove('admin-desk'); $('#top-role').hidden = true;
      app.innerHTML = v === 'reglas' ? viewReglas() : viewLogin();
      if (v !== 'reglas') bindLogin();
      updateSavebar();
      return;
    }
    const isAdm = !!S.me.is_admin;
    document.body.classList.toggle('admin-desk', isAdm);
    const html = { quinteto: viewQuinteto, mercado: viewMercado, partidos: viewPartidos, jugadores: viewJugadores, jornada: viewJornada, clasificacion: viewClasificacion, reglas: viewReglas, perfil: viewPerfil, admin: viewAdmin }[v]();
    app.innerHTML = isAdm ? adminShell(v, html) : html;
    bindView(v);
    if (isAdm && v !== 'admin') $$('.adm-nav [data-admsec]').forEach((b) => { b.onclick = () => { S.admin.sec = b.dataset.admsec; location.hash = '#admin'; }; });
    updateSavebar();
  }

  function bindView(v) {
    $$('#app [data-lg]').forEach((b) => { b.onclick = () => leagueChoice(b.dataset.lg); });
    if (v === 'quinteto') {
      $$('[data-slot]').forEach((b) => { b.onclick = () => { const s = S.draft.slots.find((x) => x.slot === Number(b.dataset.slot)); if (!s.player_id && S.sel == null) { location.hash = '#mercado'; return; } draftTap(Number(b.dataset.slot)); }; });
      $$('[data-seeing]').forEach((b) => { b.onclick = () => { S.seeing = b.dataset.seeing; S.sel = null; render(); }; });
      const hi = $('#how-install'); if (hi) hi.onclick = () => installSheet(true);
      const md = $('#my-data'); if (md) md.onclick = () => playerSetup(0, () => toast('Tus datos están al día.'));
      const aw = $('#my-away'); if (aw) aw.onclick = async () => {
        const to = !isAway(S.players.get(S.me.player_id)); aw.disabled = true;
        try { await rpc('set_my_away', { p_token: S.token, p_away: to }); await loadPublic(); render(); toast(to ? 'Avisado: todos lo verán en tu ficha y en el mercado.' : 'Vuelves a estar disponible.'); } catch (e) { aw.disabled = false; toast(e.message); }
      };
      const sn = $('[data-save-now]'); if (sn) sn.onclick = () => $('#btn-save').click();
      const tm = $('#todo-open'); if (tm) tm.onclick = () => todoSheet();
      bindOffers();
    }
    if (v === 'partidos') bindPorra();
    if (v === 'perfil') {
      const hi = $('#how-install'); if (hi) hi.onclick = () => installSheet(true);
      const md = $('#my-data'); if (md) md.onclick = () => playerSetup(0, () => { toast('Tus datos están al día.'); render(); });
      const aw = $('#my-away'); if (aw) aw.onclick = async () => {
        const to = !isAway(S.players.get(S.me.player_id)); aw.disabled = true;
        try { await rpc('set_my_away', { p_token: S.token, p_away: to }); await loadPublic(); render(); toast(to ? 'Avisado: todos lo verán en tu ficha y en el mercado.' : 'Vuelves a estar disponible.'); } catch (e) { aw.disabled = false; toast(e.message); }
      };
      const sh = $('#pf-share'); if (sh) sh.onclick = () => shareText(`Únete a mi liga «${S.me.league.name}» de Quinteto CB Vila-seca con el código ${S.me.league.code}: ${inviteLink(S.me.league.code)}`);
      $('#pf-out').onclick = () => $('#btn-logout').click();
    }
    if (v === 'mercado') {
      const q = $('#mk-q'); if (q) q.oninput = () => { S.flt.mq = q.value; render(); const n = $('#mk-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    }
    if (v === 'jugadores') {
      const q = $('#pl-q'); q.oninput = () => { S.flt.q = q.value; render(); const n = $('#pl-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
      $$('[data-team]').forEach((b) => { b.onclick = () => { S.flt.team = b.dataset.team; render(); }; });
      $('#pl-sort').onchange = (e) => { S.flt.sort = e.target.value; render(); };
    }
    if (v === 'jornada') {
      $$('[data-jr]').forEach((b) => { b.onclick = () => { S.jr = Number(b.dataset.jr); render(); }; });
      const vo = $('#vote-open'); if (vo) vo.onclick = voteSheet;
    }
    if (v === 'clasificacion') {
      $$('[data-part]').forEach((r) => { r.onclick = () => openParticipant(r.dataset.part); });
      $$('[data-rank]').forEach((b) => { b.onclick = () => { S.rank = b.dataset.rank; S.rankSet = true; render(); }; });
      bindLeague();
    }
    if (v === 'admin') bindAdmin();
  }

  function bindAdmin() {
    const A = S.admin;
    $$('[data-admsec]').forEach((b) => { b.onclick = () => { A.sec = b.dataset.admsec; render(); window.scrollTo(0, 0); }; });
    $$('[data-admround]').forEach((b) => { b.onclick = () => { A.sec = 'rounds'; A.round = Number(b.dataset.admround); render(); }; });
    $$('[data-sort]').forEach((b) => { b.onclick = () => {
      const [key, k] = b.dataset.sort.split(':'); const cur = A.sort[key];
      A.sort[key] = { k, dir: cur && cur.k === k ? -cur.dir : (b.closest('th').classList.contains('n') ? -1 : 1) };
      render();
    }; });
    $$('[data-admreload]').forEach((b) => { b.onclick = () => {
      if (b.dataset.admreload === 'parts') { A.participants = null; if (A.sel) openAdminParticipant(A.sel); } else A[b.dataset.admreload] = null;
      render();
    }; });
    const keepFocus = (sel) => { const n = $(sel); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    const aq = $('#pl-aq'); if (aq) aq.oninput = () => { A.plQ = aq.value; render(); keepFocus('#pl-aq'); };
    const at = $('#pl-ateam'); if (at) at.onchange = () => { A.plTeam = at.value; render(); };
    const ap = $('#pl-apending'); if (ap) ap.onchange = () => { A.plPending = ap.checked; render(); };
    const pe = $('[data-admpending]'); if (pe) pe.onclick = () => { A.sec = 'players'; A.plPending = true; render(); window.scrollTo(0, 0); };
    bindPartDetail();
    bindShare();
    const avail = (id, st, away) => adminCall('admin_set_availability', { p_token: S.token, p_player: id, p_status: st, p_away: away }, `${pName(id)}: guardado.`).then(() => { A.edits = null; }).catch(() => {});
    $$('[data-av-status]').forEach((s) => { s.onchange = () => avail(Number(s.dataset.avStatus), s.value, null); });
    $$('[data-av-away]').forEach((b) => { b.onclick = () => avail(Number(b.dataset.avAway), null, !isAway(S.players.get(Number(b.dataset.avAway)))); });
    const sure = (b, t) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = t; return false; };
    $$('[data-lgdel]').forEach((b) => { b.onclick = () => { if (sure(b, 'Pulsa otra vez')) adminCall('admin_delete_league', { p_token: S.token, p_id: Number(b.dataset.lgdel) }, 'Liga borrada.').then(() => { A.leagues = null; render(); }).catch(() => {}); }; });
    const sc = $('#season-close'); if (sc) sc.onclick = () => { if (sure(sc, 'Pulsa otra vez para guardarla')) adminCall('admin_close_season', { p_token: S.token }, 'Guardada en el salón de la fama.').catch(() => {}); };
    $$('[data-score]').forEach((b) => { b.onclick = () => {
      const r = roundOf(Number(b.dataset.score));
      const list = S.matches.filter((m) => m.round_id === r.id && !m.postponed);
      const noRes = list.filter((m) => !scoreOf(m)).map((m) => teamShort(m.team)), noActa = list.filter((m) => !actaOf(m).length).map((m) => teamShort(m.team));
      const early = r.unlock_at && now() < new Date(r.unlock_at).getTime();
      openSheet(`<h2>¿Puntuar la jornada ${esc(r.number)}?</h2><p>Se congelan los puntos de todos sus partidos, se paga el premio a cada participante y se suma a la clasificación. No se puede deshacer.</p>${early ? '<p class="notice warn"><b>La jornada todavía no ha terminado.</b> Si queda algún partido por jugar, sus puntos no contarán.</p>' : ''}${noActa.length ? `<p class="notice warn"><b>Falta el acta de ${esc(noActa.join(', '))}.</b> Si puntúas ahora, sus jugadores suman 0 y ya no se podrá arreglar.</p>` : '<p class="small muted">Están metidas las actas de todos los partidos.</p>'}${noRes.length ? `<p class="notice warn"><b>Falta el resultado de ${esc(noRes.join(', '))}.</b> Sin él, la porra de ese partido no se paga. Se pone en Calendario.</p>` : ''}<div class="row end"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="do-score">Puntuar</button></div>`);
      $('#do-score').onclick = () => adminCall('admin_score_round', { p_token: S.token, p_round: r.id }, 'Jornada puntuada.').catch(() => {});
    }; });
    $$('[data-setlock]').forEach((b) => { b.onclick = () => { const val = $(`#lock-${b.dataset.setlock}`).value, id = Number(b.dataset.setlock);
      if (isClosed(roundOf(id)) && !sure(b, 'Pulsa otra vez')) return;
      adminCall('admin_set_lock', { p_token: S.token, p_round: id, p_lock: val ? new Date(val).toISOString() : null }, 'Hora de cierre guardada.').catch(() => {}); }; });
    const mt = $('#mn-team'); if (mt) mt.onchange = () => { S.admin.manual = { team: mt.value, match: null }; render(); };
    const mm = $('#mn-match'); if (mm) mm.onchange = () => { S.admin.manual.match = mm.value ? Number(mm.value) : null; render(); };
    // Si se escribe algo de un jugador, es que jugó
    $$('[data-mrow] input[type=number]').forEach((i) => { i.oninput = () => { if (i.value !== '') $('[data-k=played]', i.closest('tr')).checked = true; }; });
    const ms = $('#mn-save'); if (ms) ms.onclick = () => {
      const match = S.matches.find((x) => x.id === S.admin.manual.match);
      const rows = $$('[data-mrow]').map((tr) => { const o = { player_id: Number(tr.dataset.mrow) }; $$('[data-k]', tr).forEach((i) => { o[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; }); return o; });
      const sum = rows.filter((o) => o.played).reduce((t, o) => t + (Number(o.pts) || 0), 0), sc = scoreOf(match);
      if (sc && sum !== sc[0] && ms.dataset.sum !== String(sum)) {
        ms.dataset.sum = sum; ms.textContent = 'Guardar así';
        toast(`Los puntos del acta suman ${sum} y el resultado dice ${sc[0]}. Revísalo o pulsa «Guardar así».`);
        return;
      }
      adminCall('admin_save_manual_stats', { p_token: S.token, p_team: match.team, p_league_j: match.league_j, p_win: $('#mn-win').checked, p_rows: rows }, 'Estadísticas guardadas.').catch(() => {});
    };
    $$('[data-match-edit]').forEach((b) => { b.onclick = () => matchForm(b.dataset.matchEdit === 'new' ? null : S.matches.find((m) => m.id === Number(b.dataset.matchEdit))); });
    const pa = $('#pl-add'); if (pa) pa.onclick = () => playerForm(null);
    $$('[data-admpart]').forEach((b) => { b.onclick = () => openAdminParticipant(b.dataset.admpart); });
    const pq = $('#parts-q'); if (pq) pq.oninput = () => { S.admin.partQ = pq.value; render(); const n = $('#parts-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    const sw = $('#save-w'); if (sw) sw.onclick = () => { const w = {}; $$('[data-w]').forEach((i) => { if (i.value.trim() !== '') w[i.dataset.w] = Number(i.value); });
      if (['pt', 'triple', 'tl_fail', 'foul', 'fouled_out', 'pm_per10', 'played', 'min20', 'win'].some((k) => w[k] == null)) { toast('Falta algún número de la fórmula. Si algo no cuenta, pon 0.'); return; } adminCall('admin_set_setting', { p_token: S.token, p_key: 'weights', p_value: w }, 'Fórmula guardada.').catch(() => {}); };
    const ss = $('#save-s'); if (ss) ss.onclick = async () => { if ($$('[data-s]').some((i) => i.value.trim() === '')) { toast('Hay algún ajuste en blanco: ponle un número.'); return; } try { for (const i of $$('[data-s]')) await rpc('admin_set_setting', { p_token: S.token, p_key: i.dataset.s, p_value: Number(i.value) }); await adminCall('me', { p_token: S.token }, 'Ajustes guardados.'); } catch (e) { toast(e.message); } };
  }

  // Clics comunes (en la página y en la hoja)
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-player],[data-sell],[data-cap],[data-bid],[data-toggle],[data-adjust],[data-edit-player]');
    if (!t) return;
    if (t.dataset.player) return openPlayer(Number(t.dataset.player));
    if (t.dataset.sell) return draftSell(Number(t.dataset.sell));
    if (t.dataset.cap) return draftCaptain(Number(t.dataset.cap));
    if (t.dataset.bid) return bidSheet(Number(t.dataset.bid));
    if (t.hasAttribute('data-toggle')) { const n = t.nextElementSibling; if (n) n.hidden = !n.hidden; return; }
    if (t.dataset.editPlayer) return playerForm(Number(t.dataset.editPlayer));
    if (t.dataset.adjust) {
      const g = S.games.find((x) => x.id === Number(t.dataset.adjust));
      openSheet(`<h2>Ajustar puntos</h2><p>${esc(pName(g.player_id))} · J${esc(g.league_j)} ${esc(g.rival || '')}. Ahora suma ${esc(fmtN(gPoints(g)))} puntos.</p>
        <label>Ajuste (puede ser negativo; 0 para quitarlo)</label><input id="adj-v" type="number" step="0.5" value="${esc(Number(g.adj) || 0)}">
        <label>Motivo (lo verá todo el mundo)</label><input id="adj-r" type="text" value="${esc(g.adj_reason || '')}">
        <div class="row end" style="margin-top:12px"><button class="btn primary" id="adj-save">Guardar ajuste</button></div>`);
      $('#adj-save').onclick = () => ($('#adj-v').value === '' ? toast('Escribe cuántos puntos suma o resta (0 para quitar el ajuste).') : adminCall('admin_adjust_game', { p_token: S.token, p_game: g.id, p_adj: Number($('#adj-v').value), p_reason: $('#adj-r').value }, 'Ajuste guardado.').catch(() => {}));
    }
  });

  $('#btn-save').onclick = () => confirmSave();
  $('#btn-discard').onclick = () => { initDraft(); render(); toast('Cambios descartados.'); };
  $('#btn-logout').onclick = () => {
    if (isDirty()) { openSheet('<h2>Tienes cambios sin guardar</h2><p>Si sales ahora se perderán.</p><div class="row end"><button class="btn ghost" data-close>Volver</button><button class="btn danger" id="do-out">Salir sin guardar</button></div>'); $('#do-out').onclick = () => { closeSheet(); logout(); }; return; }
    logout();
  };
  $('#btn-admin').onclick = () => { location.hash = '#admin'; };
  window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

  // Al entrar en el mercado, traer cuánta gente ha pujado hasta ahora
  window.addEventListener('hashchange', async () => {
    if (!S.me || S.me.is_admin || view() !== 'mercado') return;
    try { applyMe(await rpc('me', { p_token: S.token })); if (view() === 'mercado' && $('#sheet').hidden && document.activeElement !== $('#mk-q')) render(); } catch { /* sin conexión */ }
  });

  // Al volver a la app, refrescar datos (sin perder el borrador)
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !S.me) return;
    try {
      // Con una ventana abierta (una puja a medias, por ejemplo) no se repinta nada debajo
      await loadPublic(); applyMe(await rpc('me', { p_token: S.token }));
      S.ranking = null; S.league = null; if ($('#sheet').hidden) render();
    } catch { /* sin conexión */ }
  });
  setInterval(() => { const c = $('#mk-count'); if (c && S.me) c.textContent = countdown(S.me.next_market); }, 30000);

  // Aviso de navegador dentro de WhatsApp / Instagram / Facebook
  if (/Instagram|FBAN|FBAV|FB_IAB|WhatsApp/i.test(navigator.userAgent)) $('#inapp').hidden = false;

  // ------------------------------------------------------------------
  // Arranque
  // ------------------------------------------------------------------
  // Si se ha publicado una versión nueva, recargar (los navegadores guardan la vieja hasta 10 minutos)
  async function checkVersion() {
    const mine = (document.querySelector('meta[name=build]') || {}).content;
    if (!mine || mine === 'dev' || (S.me && isDirty()) || !$('#sheet').hidden) return;
    try {
      const v = (await (await fetch(`version.txt?t=${Date.now()}`, { cache: 'no-store' })).text()).trim();
      if (/^[0-9a-f]{7}$/.test(v) && v !== mine && sessionStorage.getItem('fcbv_reloaded') !== v) { sessionStorage.setItem('fcbv_reloaded', v); location.reload(); }
    } catch { /* sin conexión */ }
  }
  checkVersion();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
  const invite = new URLSearchParams(location.search).get('liga');
  if (invite) { store.set('fcbv_invite', invite.slice(0, 8)); history.replaceState(null, '', location.pathname + location.hash); }
  (async () => {
    try {
      await loadPublic();
      if (S.token) { try { await loadMe(); } catch (e) { toast(e.message); } }
      render();
      // Al entrar: lo que falta para la jornada, la liga con los colegas o instalar la app (una al día)
      if (S.me) setTimeout(entryPopup, 1200);
    } catch (e) {
      app.innerHTML = `<div class="card"><h2>No se puede conectar</h2><p>${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">Reintentar</button></div>`;
    }
  })();
})();
