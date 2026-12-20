/* Fantasy CB Vila-seca · web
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
    ranking: null,
    draft: null,
    seeing: 'next',       // con jornada en juego: 'next' (el que se prepara) o 'now' (el que puntúa)
    sel: null,            // hueco seleccionado en la pista para intercambiar
    flt: { team: 'all', q: '', sort: 'avg' },
    loginMode: 'new',
    admin: { open: new Set(['parts']), participants: null, partQ: '', manual: { team: 'JF', match: null } },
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

  async function loadPublic() {
    const q = await Promise.all([
      sb.from('players').select('*'), sb.from('player_stats').select('*'), sb.from('games').select('*'),
      sb.from('matches').select('*'), sb.from('rounds_v').select('*'), sb.from('settings').select('*'),
      sb.from('teams').select('*'), sb.from('round_results').select('*'), sb.from('round_snapshots').select('round_id'),
    ]);
    const err = q.find((r) => r.error);
    if (err) throw new Error(err.error.message);
    const [pl, st, ga, ma, ro, se, te, rr, sn] = q.map((r) => r.data);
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
  const roundOf = (id) => S.rounds.find((r) => r.id === id);
  function calc(g, w) {
    if (!g.played) return 0;
    let p = g.pts * w.pt + g.triples * w.triple + g.tl_missed * w.tl_fail + g.fouls * w.foul;
    if (g.fouls >= 5) p += w.fouled_out;
    if (g.plus_minus != null) p += Math.sign(g.plus_minus) * Math.round(Math.abs(g.plus_minus) / 10) * w.pm_per10;
    p += w.played;
    if (g.minutes != null && g.minutes > 20) p += w.min20;
    if (g.win) p += w.win;
    return p + Number(g.adj || 0);
  }
  const gPoints = (g) => (g.frozen_points != null ? Number(g.frozen_points) : calc(g, W()));
  function breakdown(g) {
    const w = (roundOf(g.round_id) || {}).weights || W();
    const L = [];
    if (!g.played) return [['No jugó', 0]];
    L.push([`${g.pts} puntos anotados`, g.pts * w.pt]);
    L.push([`${g.triples} ${g.triples === 1 ? 'triple' : 'triples'}`, g.triples * w.triple]);
    L.push([`Tiros libres fallados: ${g.tl_missed}`, g.tl_missed * w.tl_fail]);
    L.push([`${g.fouls} ${g.fouls === 1 ? 'falta personal' : 'faltas personales'}`, g.fouls * w.foul]);
    if (g.fouls >= 5) L.push(['Eliminado por 5 faltas', w.fouled_out]);
    if (g.plus_minus != null) L.push([`+/- de ${fmtSigned(g.plus_minus)}`, Math.sign(g.plus_minus) * Math.round(Math.abs(g.plus_minus) / 10) * w.pm_per10]);
    L.push(['Ha jugado', w.played]);
    if (g.minutes != null) L.push([`${g.minutes} minutos${g.minutes > 20 ? ' (más de 20)' : ''}`, g.minutes > 20 ? w.min20 : 0]);
    L.push([g.win ? 'Victoria' : 'Derrota', g.win ? w.win : 0]);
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
  function badge(p) {
    let b = p.status !== 'disponible' ? `<span class="badge ${p.status}">${STATUS_LABEL[p.status]}</span>` : '';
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
  function lockNotice() {
    const r = nextRound();
    if (!r) return '';
    const n = roundAfter(r);
    if (isLocked()) {
      return `<details class="clock is-locked"><summary><span>Jornada ${esc(r.number)} en juego</span><b>Cambias para la ${esc(n ? n.number : 'siguiente')}</b></summary>
        <p>En la jornada ${esc(r.number)} puntúa el quinteto que tenías guardado al cerrarse. Todo lo que fiches, vendas o muevas ahora vale para la siguiente${n ? `, que se cierra el <b>${esc(fmtTs(n.lock_at))}</b>` : ''}.</p></details>`;
    }
    return `<details class="clock"><summary><span>La jornada ${esc(r.number)} se cierra en</span><b>${esc(countdown(r.lock_at))}</b></summary>
      <p>Puntúa el quinteto que tengas guardado el <b>${esc(fmtTs(r.lock_at))}</b>, 12 horas antes del primer partido. Después podrás seguir haciendo cambios, pero ya valdrán para la jornada siguiente.</p></details>`;
  }
  // Jugadores del quinteto que han dejado el club: se vendieron solos
  function retiredNotice() {
    const r = (S.me && S.me.retired_sales) || [];
    if (!r.length) return '';
    return `<div class="notice warn">${r.map((t) => `<b>${esc(pName(t.player_id))}</b> ha dejado el club: sale de tu quinteto y te hemos devuelto su valor, ${esc(fmtM(t.amount))}.`).join('<br>')}
      ${(S.me.lineup || []).length < 5 ? ' Tienes un hueco libre: si no lo llenas, cada hueco vacío resta 4 puntos.' : ''}</div>`;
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
  function draftBuy(pid) {
    const empty = S.draft.slots.find((x) => !x.player_id);
    if (!empty) return toast('Quinteto completo: vende a alguien primero.');
    empty.player_id = pid; empty.captain = false;
    ensureCaptain();
    toast(`${pName(pid)} entra en tu quinteto. Guarda la plantilla para confirmar el fichaje.`);
    afterDraftChange();
  }
  function draftCaptain(pid) {
    S.draft.slots.forEach((s) => { s.captain = s.player_id === pid; });
    afterDraftChange();
  }
  function draftTap(slot) {
    if (S.sel == null) { S.sel = slot; return render(); }
    if (S.sel === slot) { S.sel = null; return render(); }
    const a = S.draft.slots.find((s) => s.slot === S.sel), b = S.draft.slots.find((s) => s.slot === slot);
    [a.player_id, b.player_id] = [b.player_id, a.player_id];
    [a.captain, b.captain] = [b.captain, a.captain];
    S.sel = null;
    afterDraftChange();
  }
  function afterDraftChange() { closeSheet(); render(); }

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
    const { sold, bought, bal } = draftChanges();
    const cap = S.draft.slots.find((s) => s.player_id && s.captain);
    const oldCap = (S.me.lineup || []).find((l) => l.captain);
    const lines = [];
    bought.forEach((id) => lines.push(`<li><span>Fichas a ${esc(pName(id))}</span><span>−${esc(fmtM(value(id)))}</span></li>`));
    sold.forEach((id) => lines.push(`<li><span>Vendes a ${esc(pName(id))}</span><span>+${esc(fmtM(value(id)))}</span></li>`));
    if (cap && (!oldCap || oldCap.player_id !== cap.player_id)) lines.push(`<li><span>Nuevo capitán: ${esc(pName(cap.player_id))}</span><span>×2</span></li>`);
    if (!lines.length) lines.push('<li><span>Cambios de posición</span><span></span></li>');
    const empties = S.draft.slots.filter((s) => !s.player_id).length;
    openSheet(`
      <h2>¿Guardar la plantilla?</h2>
      ${isLocked() ? `<p class="small muted">La jornada ${esc((roundOf(S.me.locked_round) || {}).number)} ya está en juego y puntúa con el quinteto de antes. Estos cambios valen para la siguiente.</p>` : ''}
      <ul class="bd">${lines.join('')}<li class="tot"><span>Saldo final</span><span>${esc(fmtM(bal))}</span></li></ul>
      ${empties ? `<p class="notice warn">${empties === 1 ? 'Te queda 1 posición vacía' : `Te quedan ${empties} posiciones vacías`}. Cada una resta ${esc(Math.abs(S.settings.empty_slot))} puntos en la jornada.</p>` : ''}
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
      } catch (err) { e.target.disabled = false; toast(err.message); }
    };
  }

  // ------------------------------------------------------------------
  // Hoja (ventana) y navegación
  // ------------------------------------------------------------------
  function openSheet(html) { $('#toast').hidden = true; $('#sheet-body').innerHTML = html; $('#sheet').hidden = false; }
  function closeSheet() { $('#sheet').hidden = true; $('#sheet-body').innerHTML = ''; }
  $('#sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  const VIEWS = ['quinteto', 'mercado', 'partidos', 'jugadores', 'clasificacion', 'reglas', 'admin'];
  // La cuenta de administrador no juega: no tiene quinteto ni mercado
  const view = () => {
    const h = location.hash.slice(1);
    if (S.me && S.me.is_admin) return VIEWS.includes(h) && h !== 'quinteto' && h !== 'mercado' ? h : 'admin';
    return VIEWS.includes(h) ? h : 'quinteto';
  };
  window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });

  // ------------------------------------------------------------------
  // Pantalla de entrada
  // ------------------------------------------------------------------
  function viewLogin() {
    const isNew = S.loginMode === 'new';
    return `
      <section class="hero">
        <svg class="wing" viewBox="0 0 400 190" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path pathLength="1" style="--i:${i}" d="M${-20 + i * 26} ${22 + i * 21}C${120 + i * 14} ${20 + i * 21} ${236 + i * 8} ${26 + i * 17} ${322 + i * 2} ${64 + i * 8}"/>`).join('')}</svg>
        <img src="escudo.png" class="hero-logo" alt="Escudo del CB Vila-seca">
        <h1>Fantasy CB&nbsp;Vila-seca</h1>
        <p>Cinco jugadores del club, ${esc(fmtN(S.settings.start_balance))} millones y un capitán que puntúa doble. Cada fin de semana, sus partidos son tus puntos.</p>
      </section>
      <div class="card">
        <div class="seg" role="tablist">
          <button class="${isNew ? 'on' : ''}" data-mode="new">Soy nuevo</button>
          <button class="${!isNew ? 'on' : ''}" data-mode="login">Ya tengo cuenta</button>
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
          <button class="btn primary block" type="submit">${isNew ? 'Recibir mis 5 jugadores' : 'Entrar'}</button>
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
          if (cands && cands.length) { btn.disabled = false; askWhichPlayer(name, pin, cands); return; }
          await finishLogin(await rpc('register', { p_name: name, p_pin: pin, p_player_id: null }), true);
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
    location.hash = '#quinteto';
    render();
    if (isNew && S.me && !S.me.is_admin) {
      const cap = S.draft.slots.find((s) => s.captain);
      toast(`Tu quinteto está listo.${cap ? ` Capitán: ${pName(cap.player_id)} ×2` : ''}`);
      store.set('fcbv_new', '1');
    }
  }

  // «¿Eres tú?»: enlaza la cuenta con su ficha de jugador aunque el nombre no sea idéntico
  function askWhichPlayer(name, pin, cands) {
    const one = cands.length === 1;
    let sel = one ? Number(cands[0].id) : null;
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
        <h2>${one ? '¡Hemos encontrado una coincidencia!' : `Hemos encontrado ${cands.length} coincidencias`}</h2>
        <p class="coinc-lead">${one ? 'Puede que seas tú.' : 'Puede que seas una de estas personas.'} Si juegas en el club, unimos tu cuenta a tu ficha. Eso sí: no podrás ficharte a ti.</p>
        <div class="coinc-list">${cands.map(card).join('')}</div>
        <button type="button" class="btn primary block coinc-yes" data-yes ${chosen ? '' : 'disabled'}>${chosen ? `Sí, soy ${esc(chosen.display_name.split(' ')[0])}` : 'Elige tu ficha'}</button>
        ${chosen ? `<p class="coinc-note">Entrarás en la liga como <b>${esc(chosen.display_name)}</b>.</p>` : ''}
        <button type="button" class="btn line block" data-no>${one ? 'No, no soy yo' : 'No estoy en la lista'}</button>
        <p id="pick-err" class="err" hidden></p>
      </div>`);
      $$('[data-pick]').forEach((b) => { b.onclick = () => { sel = Number(b.dataset.pick); draw(); }; });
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
  function viewQuinteto() {
    const me = S.me;
    const { bal } = draftChanges();
    const dirty = isDirty();
    const teamValue = draftIds().reduce((s, id) => s + value(id), 0);
    const myRes = S.results.filter((r) => r.participant_id === me.id);
    const total = myRes.reduce((s, r) => s + Number(r.points), 0);
    const last = myRes.map((r) => ({ ...r, round: roundOf(r.round_id) })).filter((r) => r.round).sort((a, b) => b.round.week_start.localeCompare(a.round.week_start))[0];
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const showInstall = !standalone && store.get('fcbv_install_hidden') !== '1';
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);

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
      ${retiredNotice()}${lockNotice()}
      ${live ? `<div class="seg" role="group" aria-label="Qué quinteto ver">
        <button data-seeing="next" class="${playing ? '' : 'on'}" aria-pressed="${!playing}">Para la jornada ${esc(after ? after.number : 'siguiente')}</button>
        <button data-seeing="now" class="${playing ? 'on' : ''}" aria-pressed="${playing}">Jugando la ${esc(live.number)}</button></div>` : ''}
      ${playing ? courtHtml(me.locked_lineup, true) : courtHtml(S.draft.slots)}
      <p class="hint">${playing ? `Este es el quinteto que puntúa en la jornada ${esc(live.number)}. Ya no cambia.` : S.sel != null ? 'Ahora toca otro hueco para intercambiarlos.' : 'Toca a dos jugadores para intercambiarlos. Nada cuenta hasta que guardes la plantilla.'}</p>
      </div><div class="duo-side">
      ${holes && !playing ? `<div class="notice warn"><b>${holes === 1 ? 'Tienes una posición vacía.' : `Tienes ${holes} posiciones vacías.`}</b> Cada hueco resta ${esc(Math.abs(S.settings.empty_slot))} puntos en la jornada. <a href="#mercado">Ir al mercado</a></div>` : ''}
      ${playing ? me.locked_lineup.filter((s) => s.player_id).map((s) => myCard(s, true)).join('') : S.draft.slots.filter((s) => s.player_id).map((s) => myCard(s)).join('')}
      ${me.player_id ? `<p class="small muted">Juegas en el club como ${esc(pName(me.player_id))}, así que no puedes ficharte.</p>` : ''}
      <div class="card prize">
        <h3>${esc(fmtEur(S.settings.prize_per_point))} por cada punto de tu quinteto</h3>
        ${last ? roundResultHtml(last) : `<p class="small muted">Al puntuar la jornada, tus puntos se convierten en saldo: 30 puntos son ${esc(fmtEur(30 * S.settings.prize_per_point))}. El capitán cuenta doble y cada posición vacía resta ${esc(Math.abs(S.settings.empty_slot))} puntos. Si sale negativo, resta, pero tu saldo nunca baja de 0.</p>`}
      </div>
      ${showInstall ? `<div class="notice"><b>Añádela a tu pantalla de inicio</b> para entrar directo a tu equipo.
        ${ios ? 'En Safari: botón Compartir y «Añadir a pantalla de inicio».' : 'En Chrome: menú ⋮ y «Añadir a pantalla de inicio».'}
        <div class="row end"><button class="btn ghost small" id="hide-install">Entendido</button></div></div>` : ''}
      </div></div>`;
  }
  function roundResultHtml(r) {
    const rows = (r.detail || []).map((d) => {
      if (!d.player_id) return `<li class="neg"><span>Posición vacía</span><span>${esc(fmtSigned(S.settings.empty_slot))}</span></li>`;
      const pts = Number(d.points) * (d.captain ? 2 : 1);
      return `<li class="${pts > 0 ? 'pos' : pts < 0 ? 'neg' : ''}"><span>${esc(pName(d.player_id))}${d.captain ? ' (capitán ×2)' : ''}${d.played ? '' : ' · no jugó'}</span><span>${esc(fmtSigned(pts))}</span></li>`;
    }).join('');
    return `<p><b>Jornada ${esc(r.round.number)}:</b> ${esc(fmtN(r.points))} puntos · ${Number(r.money) >= 0 ? '+' : ''}${esc(fmtEur(r.money))}</p>
      <ul class="bd">${rows}<li class="tot"><span>Total</span><span>${esc(fmtN(r.points))}</span></li></ul>`;
  }
  let courtSeen = false; // la entrada de la pista solo se anima la primera vez
  function courtHtml(slots, fixed = false) {
    const L = COURT_LINES;
    const intro = !courtSeen; courtSeen = true;
    const spots = slots.map((s, i) => {
      const p = s.player_id ? S.players.get(s.player_id) : null;
      const [x, y, k] = proj(...SPOTS[i]);
      const st = `left:${x.toFixed(1)}%;top:${(y / 1.2).toFixed(1)}%;--k:${(0.5 + k * 0.5).toFixed(2)};--i:${i}`;
      const on = !fixed && S.sel === s.slot ? ' sel' : '';
      const act = fixed ? (p ? `data-player="${p.id}"` : 'disabled') : `data-slot="${s.slot}"`;
      if (!p) return `<button class="spot empty${on}" style="${st}" ${act}>${avatar(null)}<span class="nm">Vacío</span><span class="ps">${esc(POS_LABEL[POS[i]])}</span></button>`;
      return `<button class="spot${on}${s.captain ? ' is-cap' : ''}" style="${st}" ${act}>${avatar(p)}${s.captain ? '<span class="cap">Capitán ×2</span>' : ''}<span class="nm">${esc(p.display_name)}</span><span class="ps">${esc(POS_LABEL[POS[i]])}, ${esc(fmtM(value(p.id)))}</span></button>`;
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
    const lp = st.last_points;
    return `<div class="card pcard${s.captain ? ' is-cap' : ''}">
      ${avatar(p, 'sm')}
      <div class="info" data-player="${p.id}"><div class="nm">${esc(p.display_name)}${badge(p)}</div>
        ${subline(p, st, `<span>${esc(fmtN(st.total))} puntos</span>`)}${chips(p.id)}</div>
      <div class="val">${esc(fmtM(st.value))}${lp != null && Number(lp) !== 0 ? `<small class="${lp >= 0 ? 'up' : 'down'}">${lp >= 0 ? '▲' : '▼'} ${esc(fmtM(Math.abs(lp * S.settings.value_per_point)))}</small>` : ''}</div>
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
    const ids = (me.market || []).filter((id) => S.players.has(id));
    const { bal } = draftChanges();
    const full = !S.draft.slots.some((s) => !s.player_id);
    const q = (S.flt.mq || '').toLowerCase();
    const list = ids.filter((id) => pName(id).toLowerCase().includes(q));
    return `<h1>Mercado</h1>
      <div class="stats two"><div class="stat main"><b>${esc(fmtM(bal))}</b><span>${isDirty() ? 'Saldo previsto' : 'Tu saldo'}</span></div><div class="stat"><b id="mk-count">${esc(countdown(me.next_market))}</b><span>Para el próximo mercado</span></div></div>
      <p class="lead">Los ${ids.length} de hoy, los mismos para todos. Cambian cada día a las 12:00.</p>
      <input class="search" id="mk-q" type="text" placeholder="Buscar entre los ${ids.length} de hoy" aria-label="Buscar en el mercado" value="${esc(S.flt.mq || '')}">
      ${lockNotice()}<div class="cards">
      ${list.map((id) => {
        const p = S.players.get(id), st = stat(id);
        let btn;
        if (me.player_id === id) btn = '<button class="btn line small" disabled>Eres tú</button>';
        else if (draftIds().includes(id)) btn = '<button class="btn line small" disabled>En tu equipo</button>';
        else if (full) btn = '<button class="btn line small" disabled>Quinteto completo: vende a alguien</button>';
        else if (value(id) > bal) btn = '<button class="btn line small" disabled>Saldo insuficiente</button>';
        else btn = `<button class="btn primary small" data-buy="${id}">Fichar por ${esc(fmtM(st.value))}</button>`;
        return `<div class="card pcard">${avatar(p, 'sm')}
          <div class="info" data-player="${id}"><div class="nm">${esc(p.display_name)}${badge(p)}</div>
          ${subline(p, st, `<span>${esc(fmtN(st.total))} puntos</span>`)}${chips(id)}</div>
          <div class="val">${esc(fmtM(st.value))}</div><div class="acts">${btn}</div></div>`;
      }).join('') || '<p class="muted">No hay jugadores que coincidan.</p>'}</div>`;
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
      <div class="game-teams"><div>${m.home ? ours : rival}${sc.length === 2 ? `<i>${esc(sc[0])}</i>` : ''}</div><div>${m.home ? rival : ours}${sc.length === 2 ? `<i>${esc(sc[1])}</i>` : ''}</div></div>
      ${big ? `<div class="game-time${/^\d/.test(big) ? '' : ' txt'}">${esc(big)}</div>` : ''}
      <div class="game-info"><span class="pill">${esc(team.short || '')}</span><span class="pill ${m.home ? 'home' : ''}">${m.home ? 'En casa' : 'Fuera'}</span><span>${esc(m.match_date ? fmtDay(m.match_date) : 'Fecha por confirmar')}</span>${m.venue ? `<span>${esc(m.venue)}</span>` : ''}</div></div>`;
  }
  function viewPartidos() {
    const r = nextRound();
    const inRound = (rid) => S.matches.filter((m) => m.round_id === rid).sort((a, b) => `${a.match_date}${a.match_time}`.localeCompare(`${b.match_date}${b.match_time}`));
    const prev = r ? [...S.rounds].reverse().find((x) => x.week_start < r.week_start && inRound(x.id).length) : [...S.rounds].reverse().find((x) => inRound(x.id).length);
    const later = S.rounds.filter((x) => r && x.week_start > r.week_start && inRound(x.id).length);
    const postponed = S.matches.filter((m) => m.postponed);
    return `<h1>Partidos</h1>
      <p class="lead">Estos son los que puntúan. Revisa tu quinteto y tu capitán antes del cierre.</p>
      ${lockNotice()}
      ${r ? `<div class="card"><h2>Jornada ${esc(r.number)}</h2>${inRound(r.id).map(matchHtml).join('') || '<p class="muted">Sin partidos.</p>'}</div>` : '<div class="card"><p>No hay más jornadas en el calendario.</p></div>'}
      ${prev ? `<div class="card"><h2>Jornada anterior (${esc(prev.number)})</h2>${inRound(prev.id).map(matchHtml).join('')}</div>` : ''}
      ${later.length ? `<details class="adm"><summary>Próximas jornadas</summary><div>${later.map((x) => `<h3 style="margin-top:12px">Jornada ${esc(x.number)}</h3>${inRound(x.id).map(matchHtml).join('')}`).join('')}</div></details>` : ''}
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
    return `<h1>Jugadores</h1>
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
      } else if (inMarket && view() === 'mercado' && S.me.player_id !== pid) {
        acts = `<button class="btn primary small" data-buy="${pid}">Fichar por ${esc(fmtM(st.value))}</button>`;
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
      <h3>Puntos por partido</h3>
      ${games.length ? games.map((g) => gameRow(g)).join('') : '<p class="muted">Todavía no tiene partidos.</p>'}`);
  }
  function gameRow(g) {
    const pts = gPoints(g), r = roundOf(g.round_id);
    const bd = breakdown(g).map(([l, v, k]) => `<li class="${k || ''} ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}"><span>${esc(l)}</span><span>${esc(fmtSigned(v))}</span></li>`).join('');
    const adminAdj = S.me && S.me.is_admin && g.frozen_points == null ? `<button class="btn ghost small" data-adjust="${g.id}">Ajustar puntos (admin)</button>` : '';
    return `<div class="round-row"><button class="round-head" data-toggle><span>J${esc(g.league_j)} ${g.home ? 'vs' : '@'} ${esc(g.rival || '')} · ${g.win ? 'V' : 'D'} ${esc(g.score || '')}${r ? `<br><span class="small muted">Jornada fantasy ${esc(r.number)}</span>` : '<br><span class="small muted">Antes de empezar el fantasy</span>'}</span>
      <span class="chip ${chipClass(pts)}" style="border-radius:99px;align-self:center">${esc(fmtN(pts))}</span></button>
      <div hidden><ul class="bd">${bd}<li class="tot"><span>Total</span><span>${esc(fmtN(pts))}</span></li></ul>${adminAdj}</div></div>`;
  }

  // ------------------------------------------------------------------
  // Clasificación
  // ------------------------------------------------------------------
  function viewClasificacion() {
    if (!S.ranking) {
      rpc('get_ranking').then((r) => { S.ranking = r; if (view() === 'clasificacion') render(); }).catch((e) => toast(e.message));
      return '<h1>Clasificación</h1><p class="loading">Cargando…</p>';
    }
    const top = Math.max(1, ...S.ranking.map((r) => Number(r.total) || 0));
    return `<h1>Clasificación</h1>
      <p class="lead">Toca a un participante para ver su quinteto en la última jornada bloqueada.</p>
      <div class="ranking">${S.ranking.map((r, i) => `<div class="rank ${S.me && r.id === S.me.id ? 'me' : ''}${i === 0 && Number(r.total) > 0 ? ' first' : ''}" style="--p:${Math.max(0, Number(r.total) || 0) / top}" data-part="${esc(r.id)}">
        <span class="pos">${i + 1}</span><span class="who"><b>${esc(r.name)}</b><span class="sub">${r.last == null ? '' : `<span>Última jornada ${esc(fmtN(r.last))}</span>`}<span>Equipo ${esc(fmtM(r.team_value))}</span></span></span>
        <span class="pts">${esc(fmtN(r.total))}</span></div>`).join('') || '<p class="muted">Todavía no hay nadie apuntado.</p>'}</div>`;
  }
  async function openParticipant(id) {
    try {
      const d = await rpc('get_participant', { p_id: id });
      const r = roundOf(d.round_id);
      const res = S.results.filter((x) => x.participant_id === id).map((x) => ({ ...x, round: roundOf(x.round_id) })).filter((x) => x.round).sort((a, b) => b.round.week_start.localeCompare(a.round.week_start));
      openSheet(`<h2>${esc(d.name)}</h2>
        ${r ? `<h3>Quinteto en la jornada ${esc(r.number)}</h3><ul class="bd">${d.lineup.map((l) => `<li><span>${l.player_id ? esc(pName(l.player_id)) : 'Posición vacía'}${l.captain ? ' (capitán)' : ''}</span><span>${l.player_id ? esc(fmtM(value(l.player_id))) : ''}</span></li>`).join('')}</ul>`
          : '<p class="muted">Su quinteto se verá cuando llegue el bloqueo de la primera jornada.</p>'}
        <h3>Jornadas</h3>${res.map((x) => `<div class="round-row"><button class="round-head" data-toggle><b>Jornada ${esc(x.round.number)}</b><span>${esc(fmtN(x.points))} pts</span></button><div hidden>${roundResultHtml(x)}</div></div>`).join('') || '<p class="muted">Sin jornadas puntuadas todavía.</p>'}`);
    } catch (e) { toast(e.message); }
  }

  // ------------------------------------------------------------------
  // Reglas
  // ------------------------------------------------------------------
  function viewReglas() {
    const w = W(), s = S.settings;
    const row = (l, v) => `<tr><td>${l}</td><td>${esc(v)}</td></tr>`;
    return `<h1>Reglas</h1>
      <p class="lead">Cómo funciona el fantasy del CB Vila-seca, para que cualquiera que entre por primera vez sepa jugar.</p>
      <div class="dark"><h2>Nadie puede tenerse a sí mismo</h2>
        <p>Si eres jugador o jugadora del club y también participas en el fantasy, no puedes estar en tu propio quinteto: no te puedes fichar ni te puedes tocar en el reparto inicial. Los demás sí pueden ficharte, y tú sigues saliendo en el mercado, en «Jugadores» y en tu ficha como cualquier otro. En el mercado, tu tarjeta dirá «Eres tú».</p>
        <p>Por eso es necesario apuntarse con tu nombre y tu primer apellido de verdad (por ejemplo, Pol Roldan).</p></div>
      <div class="card"><h2>Cómo funciona, paso a paso</h2><ol class="steps">
        <li><b>Entras y recibes tu equipo.</b> Te apuntas con tu nombre, tu primer apellido y un PIN de 4 cifras. Te tocan 5 jugadores al azar (sin estrellas) y ${esc(fmtN(s.start_balance))} millones. Tu móvil recuerda tu cuenta; desde otro dispositivo entras con nombre y PIN.</li>
        <li><b>Mira el mercado y los partidos.</b> Cada día salen ${esc(s.market_size)} jugadores al azar, los mismos para todos, y cambian a las 12:00. Solo puedes fichar a esos.</li>
        <li><b>Prepara tu plantilla y guárdala.</b> Fichar, vender, mover posiciones y cambiar el capitán quedan como borrador hasta que pulsas «Guardar plantilla». Si sales sin guardar, los cambios se pierden.</li>
        <li><b>Elige bien a tu capitán.</b> Suma el doble de puntos cada jornada.</li>
        <li><b>Cada jornada sumas puntos.</b> Cada jugador de tu quinteto suma según su partido y cada punto te da ${esc(fmtEur(s.prize_per_point))} de saldo. Cada posición vacía resta ${esc(Math.abs(s.empty_slot))} puntos.</li>
        <li><b>Gana quien más puntos acumule</b> en toda la temporada.</li></ol></div>
      <div class="card"><h2>Todas las reglas</h2>
        <h3>1. Al entrar</h3><p>5 jugadores al azar y ${esc(fmtN(s.start_balance))} M. En el reparto nunca salen estrellas (media fantasy de ${esc(fmtN(s.star_avg))} o más), lesionados, sancionados, quien apenas ha jugado ni tú mismo. El capitán inicial es el de mejor media. No hay forma de reiniciar el equipo.</p>
        <h3>2. Quinteto y capitán</h3><p>5 jugadores en la pista. Tocando a dos los intercambias de posición. El capitán suma el doble y tiene que ser uno de tus jugadores. Cada posición vacía resta ${esc(Math.abs(s.empty_slot))} puntos en la jornada.</p>
        <h3>3. Mercado diario</h3><p>Salen ${esc(s.market_size)} jugadores al azar de los tres equipos, los mismos para todos, y se renueva a las ${esc(s.market_hour)}:00. Fichar descuenta el valor del jugador de tu saldo; vender te suma su valor. No puedes gastar más de lo que tienes.</p>
        <h3>4. Lo fichado hoy no se vende hoy</h3><p>Un jugador que fichas queda bloqueado para la venta hasta que abra el siguiente mercado. Los 5 iniciales se pueden vender desde el primer día.</p>
        <h3>5. Guardar plantilla</h3><p>Ningún cambio cuenta hasta que pulsas «Guardar plantilla». Al cerrarse la jornada cuenta la última plantilla guardada.</p>
        <h3>6. Cierre de la jornada</h3><p>${esc(s.lock_hours)} horas antes del primer partido se cierra la jornada: puntúa el quinteto que tengas guardado en ese momento, con su capitán. Puedes seguir fichando, vendiendo y moviendo jugadores, pero esos cambios ya valen para la jornada siguiente. Quien entra con la jornada en juego recibe sus 5 jugadores, que cuentan para esa jornada.</p>
        <h3>7. Estados</h3><p>Disponible, en duda, lesionado o sancionado. Puedes fichar a alguien en duda o lesionado bajo tu riesgo: si no juega, suma 0.</p>
        <h3>8. Valor de mercado</h3><p>${esc(fmtM(s.value_base))} de base + ${esc(fmtM(s.value_per_point))} por cada punto fantasy de la temporada. Sube cuando suma y baja cuando resta.</p>
        <h3>9. Premio</h3><p>Cada punto del quinteto en la jornada da ${esc(fmtEur(s.prize_per_point))}, con el capitán doble y los huecos vacíos incluidos. Solo cuentan los puntos hechos estando en tu quinteto. Si salen negativos restan, pero el saldo nunca baja de 0.</p>
        <h3>10. Jugadores es solo para consultar</h3><p>Desde esa pestaña no se ficha ni se vende.</p></div>
      <div class="card"><h2>Cómo se puntúa cada partido</h2><p class="small muted">Los datos salen de Basquet Hero (sénior) y del acta (Júnior, metido a mano). En la ficha de cada jugador puedes ver el desglose de cada partido.</p>
        <table class="tbl score-tbl">${row('Cada punto anotado', fmtSigned(w.pt))}${row('Cada triple anotado (extra)', fmtSigned(w.triple))}${row('Cada tiro libre fallado', fmtSigned(w.tl_fail))}${row('Cada falta personal', fmtSigned(w.foul))}${row('Eliminado por 5 faltas (extra)', fmtSigned(w.fouled_out))}${row('+/- del jugador (sénior)', `${fmtSigned(w.pm_per10)} por cada 10`)}${row('Haber jugado', fmtSigned(w.played))}${row('Más de 20 minutos (sénior)', fmtSigned(w.min20))}${row('Victoria del equipo', fmtSigned(w.win))}${row('Capitán', '×2')}</table>
        <p class="small muted" style="margin-top:8px">Si un administrador corrige unos puntos, el ajuste y su motivo se ven en el desglose.</p></div>
      ${S.me ? '' : '<a class="btn primary block" href="#quinteto">Volver</a>'}`;
  }

  // ------------------------------------------------------------------
  // Panel de administrador
  // ------------------------------------------------------------------
  const adm = (key, title, body) => `<details class="adm" data-sec="${key}" ${S.admin.open.has(key) ? 'open' : ''}><summary>${title}</summary><div>${body}</div></details>`;
  function viewAdmin() {
    if (!S.me || !S.me.is_admin) return '<p>Solo para administradores.</p>';
    return `<h1>Panel de administrador</h1><p class="lead">Solo se ve con la cuenta de administrador, que no juega ni sale en la clasificación. Cada cambio queda guardado al momento.</p>
      ${adm('parts', 'Control de participantes', admParts())}
      ${adm('rounds', 'Jornadas y puntos', admRounds())}
      ${adm('manual', 'Estadísticas a mano (Júnior)', admManual())}
      ${adm('matches', 'Calendario', admMatches())}
      ${adm('players', 'Jugadores y fotos', admPlayers())}
      ${adm('settings', 'Ajustes del juego', admSettings())}`;
  }
  function roundState(r) {
    if (r.status === 'scored') return 'Puntuada';
    if (!r.lock_at) return 'Sin partidos';
    const t = now();
    if (t < new Date(r.lock_at).getTime()) return 'Abierta';
    if (r.unlock_at && t >= new Date(r.unlock_at).getTime()) return 'Terminada: lista para puntuar';
    return 'Bloqueada (en juego)';
  }
  function admRounds() {
    const rounds = S.rounds.filter((r) => S.matches.some((m) => m.round_id === r.id));
    return rounds.map((r) => {
      const games = S.games.filter((g) => g.round_id === r.id);
      const canScore = r.status !== 'scored' && S.snapshots.has(r.id);
      return `<div class="round-row"><button class="round-head" data-toggle><span><b>Jornada ${esc(r.number)}</b> · semana del ${esc(fmtDay(r.week_start))}<br><span class="small muted">${esc(roundState(r))} · bloqueo ${esc(fmtTs(r.lock_at))}</span></span><span>${games.length} partidos</span></button>
        <div hidden>
          ${games.length ? `<div class="scroll"><table class="tbl"><tr><th>Jugador</th><th class="n">Puntos</th><th></th></tr>${games.sort((a, b) => gPoints(b) - gPoints(a)).map((g) => `<tr><td>${esc(pName(g.player_id))}${Number(g.adj) ? ` <span class="small muted">(ajuste ${esc(fmtSigned(g.adj))})</span>` : ''}</td><td class="n">${esc(fmtN(gPoints(g)))}</td><td>${g.frozen_points == null ? `<button class="btn ghost small" data-adjust="${g.id}">Ajustar</button>` : ''}</td></tr>`).join('')}</table></div>` : '<p class="small muted">Todavía no hay estadísticas de esta jornada. Las de los sénior llegan solas el lunes por la mañana; las del Júnior se meten en «Estadísticas a mano».</p>'}
          <label>Cambiar hora de bloqueo (vacío = automática)</label>
          <div class="row"><input type="datetime-local" id="lock-${r.id}" style="flex:1"><button class="btn line small" data-setlock="${r.id}">Guardar</button></div>
          <div class="row end" style="margin-top:12px"><button class="btn primary" data-score="${r.id}" ${canScore ? '' : 'disabled'}>${r.status === 'scored' ? 'Ya puntuada' : canScore ? 'Puntuar jornada y pagar premios' : 'Se podrá puntuar tras el bloqueo'}</button></div>
        </div></div>`;
    }).join('') || '<p class="muted">No hay jornadas con partidos.</p>';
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
      const win = players.map(g).find(Boolean)?.win ?? false;
      table = players.length ? `<label class="row"><input type="checkbox" id="mn-win" ${win ? 'checked' : ''} style="width:auto;min-height:auto"> Victoria del equipo</label>
        <div class="scroll"><table class="tbl"><tr><th>Jugador</th><th>Jugó</th><th>Pts</th><th>Triples</th><th>TL fall.</th><th>Faltas</th>${team.has_pm_min ? '<th>+/-</th><th>Min</th>' : ''}</tr>
        ${players.map((p) => { const x = g(p.id); return `<tr data-mrow="${p.id}"><td>${esc(p.display_name)}</td><td><input type="checkbox" data-k="played" ${x ? 'checked' : ''} style="width:auto;min-height:auto"></td>
          ${['pts', 'triples', 'tl_missed', 'fouls'].map((k) => `<td><input type="number" min="0" data-k="${k}" value="${x ? esc(x[k]) : ''}"></td>`).join('')}
          ${team.has_pm_min ? `<td><input type="number" data-k="plus_minus" value="${x && x.plus_minus != null ? esc(x.plus_minus) : ''}"></td><td><input type="number" min="0" data-k="minutes" value="${x && x.minutes != null ? esc(x.minutes) : ''}"></td>` : ''}</tr>`; }).join('')}</table></div>
        <div class="row end" style="margin-top:10px"><button class="btn primary" id="mn-save">Guardar estadísticas</button></div>` : '<p class="muted">Este equipo no tiene jugadores. Añádelos en «Jugadores y fotos».</p>';
    }
    return `<p class="small muted">Para el Júnior (o para corregir un partido que no salga en Basquet Hero). Primero crea el partido en «Calendario».</p>
      <div class="grid2"><div><label>Equipo</label><select id="mn-team">${teams.map((t) => `<option value="${esc(t.id)}" ${t.id === m.team ? 'selected' : ''}>${esc(t.short)}</option>`).join('')}</select></div>
      <div><label>Partido</label><select id="mn-match"><option value="">Elige partido…</option>${matches.map((x) => `<option value="${x.id}" ${x.id === m.match ? 'selected' : ''}>J${esc(x.league_j)} · ${esc(x.rival || '?')}${x.match_date ? ` · ${esc(x.match_date)}` : ''}</option>`).join('')}</select></div></div>
      ${table}`;
  }
  function admMatches() {
    const list = S.matches.slice().sort((a, b) => (a.team + String(a.league_j).padStart(3, '0')).localeCompare(b.team + String(b.league_j).padStart(3, '0')));
    return `<div class="row end"><button class="btn primary small" data-match-edit="new">Añadir partido</button></div>
      ${[...S.teams.values()].map((t) => `<h3 style="margin-top:12px">${esc(t.short)}</h3>${list.filter((m) => m.team === t.id).map((m) => `<div class="match row" style="justify-content:space-between"><span><b>J${esc(m.league_j)}</b> ${m.home ? 'vs' : '@'} ${esc(m.rival || '?')}<br><span class="small muted">${esc(m.match_date || 'sin fecha')} ${esc((m.match_time || '').slice(0, 5))}${m.result ? ` · ${esc(m.result)}` : ''}${m.postponed ? ' · aplazado' : ''}</span></span><button class="btn ghost small" data-match-edit="${m.id}">Editar</button></div>`).join('') || '<p class="small muted">Sin partidos.</p>'}`).join('')}`;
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
      <label>Resultado (opcional, p. ej. 68-73)</label><input id="m-result" type="text" value="${esc(m.result || '')}">
      <label class="row"><input id="m-post" type="checkbox" ${m.postponed ? 'checked' : ''} style="width:auto;min-height:auto"> Aplazado (sin fecha todavía)</label>
      <div class="row end" style="margin-top:12px">${m.id ? `<button class="btn danger small" id="m-del">Borrar</button>` : ''}<button class="btn primary" id="m-save">Guardar</button></div>`);
    $('#m-save').onclick = () => adminCall('admin_save_match', {
      p_token: S.token, p_id: m.id || null, p_team: $('#m-team').value, p_league_j: Number($('#m-j').value),
      p_date: $('#m-date').value || null, p_time: $('#m-time').value || null, p_home: $('#m-home').value === '1',
      p_rival: $('#m-rival').value.trim() || null, p_venue: $('#m-venue').value.trim() || null,
      p_result: $('#m-result').value.trim() || null, p_postponed: $('#m-post').checked,
    }, 'Partido guardado.');
    if (m.id) $('#m-del').onclick = () => { if ($('#m-del').dataset.sure) adminCall('admin_delete_match', { p_token: S.token, p_id: m.id }, 'Partido borrado.'); else { $('#m-del').dataset.sure = 1; $('#m-del').textContent = 'Pulsa otra vez para borrar'; } };
  }
  function admPlayers() {
    const row = (p) => `<div class="match row" style="justify-content:space-between">${avatar(p, 'sm')}<span style="flex:1"><b>${esc(p.display_name)}</b><br><span class="small muted">#${esc(p.dorsal)} · ${p.active ? `${esc(p.position ? POS_LABEL[p.position] : 'sin posición')} · ${esc(STATUS_LABEL[p.status])}${p.photo ? '' : ' · sin foto'}` : 'De baja: ha dejado el club'}</span></span><button class="btn ghost small" data-edit-player="${p.id}">Editar</button></div>`;
    const byName = (a, b) => a.display_name.localeCompare(b.display_name, 'es');
    const all = [...S.players.values()];
    const gone = all.filter((p) => !p.active).sort(byName);
    return `<div class="row end"><button class="btn primary small" id="pl-add">Añadir jugador</button></div>
      ${[...S.teams.values()].map((t) => `<h3 style="margin-top:12px">${esc(t.short)}</h3>${all.filter((p) => p.team === t.id && p.active).sort(byName).map(row).join('') || '<p class="small muted">Sin jugadores todavía.</p>'}`).join('')}
      ${gone.length ? `<h3 style="margin-top:16px">De baja</h3><p class="small muted">Han dejado el club. No salen en el mercado ni en Jugadores, pero sus partidos y puntos pasados se mantienen.</p>${gone.map(row).join('')}` : ''}`;
  }
  function playerForm(pid) {
    const p = pid ? S.players.get(pid) : null;
    openSheet(`<h2>${p ? 'Editar jugador' : 'Nuevo jugador'}</h2>
      ${p ? `<div class="row">${avatar(p)}<div><input type="file" id="p-photo" accept="image/*"><p class="small muted">Se recorta en cuadrado y se reduce automáticamente.</p>${p.photo ? '<button class="btn ghost small" id="p-nophoto">Quitar foto</button>' : ''}</div></div>` : `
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
      $('#p-photo').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { await adminCall('admin_set_photo', { p_token: S.token, p_id: p.id, p_photo: await shrink(f) }, 'Foto guardada.', true); playerForm(p.id); } catch (er) { toast(er.message); }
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
  const KIND_LABEL = { compra: 'Fichaje', venta: 'Venta', premio: 'Premio de jornada', baja: 'Baja del club (venta automática)' };
  const SOURCE_LABEL = { registro: 'Reparto inicial', guardado: 'Guardó la plantilla', admin: 'Cambio del administrador' };
  const flagBadge = (flags) => (flags && flags.length ? `<span class="badge alert">${flags.length} ${flags.length === 1 ? 'aviso' : 'avisos'}</span>` : '');
  const pLabel = (pid) => (pid ? `${esc(pName(pid))} <span class="small muted">${esc(teamShort((S.players.get(pid) || {}).team))}</span>` : '<span class="muted">Vacío</span>');

  function admParts() {
    if (!S.admin.participants) {
      rpc('admin_list_participants', { p_token: S.token }).then((r) => { S.admin.participants = r; if (view() === 'admin') render(); }).catch((e) => toast(e.message));
      return '<p class="loading">Cargando…</p>';
    }
    const all = S.admin.participants.filter((x) => !x.is_admin);
    const q = (S.admin.partQ || '').trim().toLowerCase();
    const list = all.filter((x) => !q || x.name.toLowerCase().includes(q))
      .sort((a, b) => (b.flags.length - a.flags.length) || a.name.localeCompare(b.name, 'es'));
    const withFlags = all.filter((x) => x.flags.length).length;
    const money = all.reduce((s, x) => s + Number(x.balance || 0), 0);
    return `<p class="small muted">Toca a un participante para ver su alineación, su dinero, todos sus movimientos y cada cambio que ha hecho. Los avisos no prueban nada por sí solos: sirven para saber a quién mirar con calma.</p>
      <div class="stats" style="margin-top:10px"><div class="stat main"><b>${all.length}</b><span>Participantes</span></div><div class="stat"><b>${withFlags}</b><span>Con avisos</span></div><div class="stat"><b>${esc(fmtM(money))}</b><span>Dinero en juego</span></div></div>
      <div class="row" style="margin-bottom:6px"><button class="btn line small" id="parts-reload">Actualizar</button><input type="search" id="parts-q" placeholder="Buscar por nombre" value="${esc(S.admin.partQ || '')}" style="flex:1"></div>
      ${list.map((x) => `<button class="part-row" data-admpart="${esc(x.id)}">
          <span class="part-main"><b>${esc(x.name)}</b>${flagBadge(x.flags)}<br>
            <span class="small muted">${x.player_id ? `Es ${esc(pName(x.player_id))} · ` : ''}Saldo ${esc(fmtM(x.balance))} · Equipo ${esc(fmtM(x.team_value))}${x.empty_slots > 0 ? ` · <span class="neg-t">${x.empty_slots} hueco${x.empty_slots === 1 ? '' : 's'} vacío${x.empty_slots === 1 ? '' : 's'}</span>` : ''}</span><br>
            <span class="small muted">${x.moves} ${Number(x.moves) === 1 ? 'fichaje o venta' : 'fichajes y ventas'} · ${x.saves} ${Number(x.saves) === 1 ? 'guardado' : 'guardados'} · última vez ${esc(fmtShort(x.last_seen))}</span></span>
          <span class="part-pts"><b>${esc(fmtN(x.total))}</b><span class="small muted">pts</span></span></button>`).join('') || `<p class="muted">${all.length ? 'Nadie con ese nombre.' : 'Nadie apuntado todavía.'}</p>`}`;
  }

  async function openAdminParticipant(id) {
    let d;
    try { d = await rpc('admin_participant_detail', { p_token: S.token, p_id: id }); } catch (e) { toast(e.message); return; }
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
    openSheet(`<h2>${esc(d.name)}</h2>
      <p class="small muted">${d.player_id ? `Es ${esc(pName(d.player_id))} (${esc(teamShort((S.players.get(d.player_id) || {}).team))}) · ` : 'No es jugador del club · '}apuntado el ${esc(fmtShort(d.created_at))}</p>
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

      <h3>Gestionar</h3>
      <label>Es el jugador…</label><select id="ap-link">${opts}</select>
      <div class="row" style="margin-top:8px"><input type="text" inputmode="numeric" maxlength="4" placeholder="Nuevo PIN" id="ap-pin" style="flex:1"><button class="btn line small" id="ap-resetpin">Cambiar PIN</button></div>`);
    $('#ap-link').onchange = (e) => adminCall('admin_link_player', { p_token: S.token, p_id: id, p_player: e.target.value ? Number(e.target.value) : null }, 'Vinculado.', true)
      .then(() => { S.admin.participants = null; render(); openAdminParticipant(id); }).catch(() => {});
    $('#ap-resetpin').onclick = () => adminCall('admin_reset_pin', { p_token: S.token, p_id: id, p_pin: $('#ap-pin').value.trim() }, 'PIN cambiado. Díselo a esa persona.', true)
      .then(() => openAdminParticipant(id)).catch(() => {});
  }
  function admSettings() {
    const w = W(), s = S.settings;
    const wf = [['pt', 'Cada punto anotado'], ['triple', 'Cada triple (extra)'], ['tl_fail', 'Cada tiro libre fallado'], ['foul', 'Cada falta'], ['fouled_out', 'Eliminado por 5 faltas'], ['pm_per10', '+/- (por cada 10)'], ['played', 'Haber jugado'], ['min20', 'Más de 20 minutos'], ['win', 'Victoria']];
    const ef = [['start_balance', 'Saldo inicial (M)'], ['prize_per_point', 'Premio por punto (M)'], ['value_base', 'Valor base (M)'], ['value_per_point', 'Valor por punto (M)'], ['star_avg', 'Media de estrella'], ['empty_slot', 'Puntos por hueco vacío'], ['market_size', 'Jugadores en el mercado'], ['lock_hours', 'Horas de bloqueo antes del primer partido']];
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
    $('#tabs').hidden = !logged;
    $('#btn-logout').hidden = !logged;
    $('#btn-admin').hidden = !(logged && S.me.is_admin);
    $$('#tabs a').forEach((a) => {
      a.classList.toggle('on', a.dataset.tab === v);
      a.hidden = logged && S.me.is_admin && (a.dataset.tab === 'quinteto' || a.dataset.tab === 'mercado');
    });
    if (!logged) {
      app.innerHTML = v === 'reglas' ? viewReglas() : viewLogin();
      if (v !== 'reglas') bindLogin();
      updateSavebar();
      return;
    }
    const html = { quinteto: viewQuinteto, mercado: viewMercado, partidos: viewPartidos, jugadores: viewJugadores, clasificacion: viewClasificacion, reglas: viewReglas, admin: viewAdmin }[v]();
    app.innerHTML = html;
    bindView(v);
    updateSavebar();
  }

  function bindView(v) {
    if (v === 'quinteto') {
      $$('[data-slot]').forEach((b) => { b.onclick = () => { const s = S.draft.slots.find((x) => x.slot === Number(b.dataset.slot)); if (!s.player_id && S.sel == null) { location.hash = '#mercado'; return; } draftTap(Number(b.dataset.slot)); }; });
      $$('[data-seeing]').forEach((b) => { b.onclick = () => { S.seeing = b.dataset.seeing; S.sel = null; render(); }; });
      const hi = $('#hide-install'); if (hi) hi.onclick = () => { store.set('fcbv_install_hidden', '1'); render(); };
    }
    if (v === 'mercado') {
      const q = $('#mk-q'); q.oninput = () => { S.flt.mq = q.value; render(); const n = $('#mk-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    }
    if (v === 'jugadores') {
      const q = $('#pl-q'); q.oninput = () => { S.flt.q = q.value; render(); const n = $('#pl-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
      $$('[data-team]').forEach((b) => { b.onclick = () => { S.flt.team = b.dataset.team; render(); }; });
      $('#pl-sort').onchange = (e) => { S.flt.sort = e.target.value; render(); };
    }
    if (v === 'clasificacion') $$('[data-part]').forEach((r) => { r.onclick = () => openParticipant(r.dataset.part); });
    if (v === 'admin') bindAdmin();
  }

  function bindAdmin() {
    $$('details.adm').forEach((d) => { d.ontoggle = () => { if (d.open) S.admin.open.add(d.dataset.sec); else S.admin.open.delete(d.dataset.sec); }; });
    $$('[data-score]').forEach((b) => { b.onclick = () => {
      const r = roundOf(Number(b.dataset.score));
      openSheet(`<h2>¿Puntuar la jornada ${esc(r.number)}?</h2><p>Se congelan los puntos de todos sus partidos, se paga el premio a cada participante y se suma a la clasificación. No se puede deshacer.</p><p class="small muted">Comprueba antes que están las estadísticas del Júnior.</p><div class="row end"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="do-score">Puntuar</button></div>`);
      $('#do-score').onclick = () => adminCall('admin_score_round', { p_token: S.token, p_round: r.id }, 'Jornada puntuada.');
    }; });
    $$('[data-setlock]').forEach((b) => { b.onclick = () => { const val = $(`#lock-${b.dataset.setlock}`).value; adminCall('admin_set_lock', { p_token: S.token, p_round: Number(b.dataset.setlock), p_lock: val ? new Date(val).toISOString() : null }, 'Bloqueo guardado.'); }; });
    const mt = $('#mn-team'); if (mt) mt.onchange = () => { S.admin.manual = { team: mt.value, match: null }; render(); };
    const mm = $('#mn-match'); if (mm) mm.onchange = () => { S.admin.manual.match = mm.value ? Number(mm.value) : null; render(); };
    const ms = $('#mn-save'); if (ms) ms.onclick = () => {
      const match = S.matches.find((x) => x.id === S.admin.manual.match);
      const rows = $$('[data-mrow]').map((tr) => { const o = { player_id: Number(tr.dataset.mrow) }; $$('[data-k]', tr).forEach((i) => { o[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; }); return o; });
      adminCall('admin_save_manual_stats', { p_token: S.token, p_team: match.team, p_league_j: match.league_j, p_win: $('#mn-win').checked, p_rows: rows }, 'Estadísticas guardadas.');
    };
    $$('[data-match-edit]').forEach((b) => { b.onclick = () => matchForm(b.dataset.matchEdit === 'new' ? null : S.matches.find((m) => m.id === Number(b.dataset.matchEdit))); });
    const pa = $('#pl-add'); if (pa) pa.onclick = () => playerForm(null);
    $$('[data-admpart]').forEach((b) => { b.onclick = () => openAdminParticipant(b.dataset.admpart); });
    const pr = $('#parts-reload'); if (pr) pr.onclick = () => { S.admin.participants = null; render(); };
    const pq = $('#parts-q'); if (pq) pq.oninput = () => { S.admin.partQ = pq.value; render(); const n = $('#parts-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    const sw = $('#save-w'); if (sw) sw.onclick = () => { const w = {}; $$('[data-w]').forEach((i) => { w[i.dataset.w] = Number(i.value); }); adminCall('admin_set_setting', { p_token: S.token, p_key: 'weights', p_value: w }, 'Fórmula guardada.').catch(() => {}); };
    const ss = $('#save-s'); if (ss) ss.onclick = async () => { try { for (const i of $$('[data-s]')) await rpc('admin_set_setting', { p_token: S.token, p_key: i.dataset.s, p_value: Number(i.value) }); await adminCall('me', { p_token: S.token }, 'Ajustes guardados.'); } catch (e) { toast(e.message); } };
  }

  // Clics comunes (en la página y en la hoja)
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-player],[data-sell],[data-cap],[data-buy],[data-toggle],[data-adjust],[data-edit-player]');
    if (!t) return;
    if (t.dataset.player) return openPlayer(Number(t.dataset.player));
    if (t.dataset.sell) return draftSell(Number(t.dataset.sell));
    if (t.dataset.cap) return draftCaptain(Number(t.dataset.cap));
    if (t.dataset.buy) return draftBuy(Number(t.dataset.buy));
    if (t.hasAttribute('data-toggle')) { const n = t.nextElementSibling; if (n) n.hidden = !n.hidden; return; }
    if (t.dataset.editPlayer) return playerForm(Number(t.dataset.editPlayer));
    if (t.dataset.adjust) {
      const g = S.games.find((x) => x.id === Number(t.dataset.adjust));
      openSheet(`<h2>Ajustar puntos</h2><p>${esc(pName(g.player_id))} · J${esc(g.league_j)} ${esc(g.rival || '')}. Ahora suma ${esc(fmtN(gPoints(g)))} puntos.</p>
        <label>Ajuste (puede ser negativo; 0 para quitarlo)</label><input id="adj-v" type="number" step="0.5" value="${esc(Number(g.adj) || 0)}">
        <label>Motivo (lo verá todo el mundo)</label><input id="adj-r" type="text" value="${esc(g.adj_reason || '')}">
        <div class="row end" style="margin-top:12px"><button class="btn primary" id="adj-save">Guardar ajuste</button></div>`);
      $('#adj-save').onclick = () => adminCall('admin_adjust_game', { p_token: S.token, p_game: g.id, p_adj: Number($('#adj-v').value) || 0, p_reason: $('#adj-r').value }, 'Ajuste guardado.').catch(() => {});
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

  // Al volver a la app, refrescar datos (sin perder el borrador)
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !S.me) return;
    try {
      const keep = isDirty() ? S.draft : null;
      await loadPublic(); S.me = await rpc('me', { p_token: S.token });
      if (keep) S.draft = keep; else initDraft();
      S.ranking = null; render();
    } catch { /* sin conexión */ }
  });
  setInterval(() => { const c = $('#mk-count'); if (c && S.me) c.textContent = countdown(S.me.next_market); }, 30000);

  // Aviso de navegador dentro de WhatsApp / Instagram / Facebook
  if (/Instagram|FBAN|FBAV|FB_IAB|WhatsApp/i.test(navigator.userAgent)) $('#inapp').hidden = false;

  // ------------------------------------------------------------------
  // Arranque
  // ------------------------------------------------------------------
  (async () => {
    try {
      await loadPublic();
      if (S.token) { try { await loadMe(); } catch (e) { toast(e.message); } }
      render();
    } catch (e) {
      app.innerHTML = `<div class="card"><h2>No se puede conectar</h2><p>${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">Reintentar</button></div>`;
    }
  })();
})();
