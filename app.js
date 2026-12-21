import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { GAMES } from "./games.js";
import { CLOCK_KEY, defaultClock, normClock, clockNow, makeClock, SPEEDS, fmtTime, fmtDate, fmtDateShort, fmtDateLong, toInputDate, toInputTime, fromInputs } from "./clock.js";

/* ============ utilidades ============ */
const $ = (s) => document.querySelector(s);
const $app = document.getElementById("app");

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^(https?:\/\/|data:image\/)/i.test((u || "").trim()) ? u.trim() : "");
const cssUrl = (u) => `url("${safeUrl(u).replace(/["'()\\\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))}")`;
const digits = (s) => String(s || "").replace(/\D/g, "");
const fmtNum = (d) => (d.length === 9 ? d.replace(/(\d{5})(\d{4})/, "$1-$2") : d);
const hue = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const initials = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const timeOf = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dayOf = (iso) => new Date(iso).toLocaleDateString("pt-BR");
const sameDay = (a, b) => dayOf(a) === dayOf(b);
const stamp = (iso) => (sameDay(iso, new Date().toISOString()) ? timeOf(iso) : new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }));

const gnow = () => clockNow(S.clock);
const mTime = (m) => (m.game_ts != null ? fmtTime(+m.game_ts) : timeOf(m.created_at));
const mDay = (m) => (m.game_ts != null ? fmtDate(+m.game_ts) : dayOf(m.created_at));
const mStamp = (m) => (m.game_ts != null ? (fmtDate(+m.game_ts) === fmtDate(gnow()) ? fmtTime(+m.game_ts) : fmtDateShort(+m.game_ts)) : stamp(m.created_at));

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

let audioCtx;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, audioCtx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.35);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.4);
  } catch {}
}

const WALLS = [
  "linear-gradient(160deg,#1e3c72,#2a5298)",
  "linear-gradient(160deg,#42275a,#734b6d)",
  "linear-gradient(160deg,#0f2027,#2c5364)",
  "linear-gradient(160deg,#f12711,#f5af19)",
  "linear-gradient(160deg,#134e5e,#71b280)",
  "linear-gradient(160deg,#232526,#414345)",
];
function wallCss(w) {
  if (w && w.startsWith("url:")) return `${cssUrl(w.slice(4))} center/cover`;
  if (w && w.startsWith("p:") && WALLS[+w.slice(2)]) return WALLS[+w.slice(2)];
  return WALLS[0];
}

/* ============ estado ============ */
const S = {
  room: null, isGM: false, playerId: null, playerName: "", party: [],
  phones: [], chats: [], members: [], messages: [],
  viewId: null, screen: "home", chatId: null, form: null, delArm: null, draft: "",
  reads: {}, notes: [], scores: [], noteId: null, gameId: null, gameFresh: false, scoreEdit: null,
  contacts: [], contactEdit: null, renaming: false, clock: defaultClock(), cal: null,
  calc: { disp: "0", acc: null, op: null, fresh: true }, sw: { run: false, t0: 0, acc: 0 },
};
let stopFn = null, noteTimer = null, noteDirty = false;
let sb;

/* ============ dados ============ */
const phoneById = (id) => S.phones.find((p) => p.id === id);
const memberIds = (chatId) => S.members.filter((m) => m.chat_id === chatId).map((m) => m.phone_id);
const msgsOf = (chatId) => S.messages.filter((m) => m.chat_id === chatId);

function myPhone() {
  return S.phones.find((p) => p.kind === "player" && p.player_id === S.playerId);
}
const cur = () => (S.isGM ? phoneById(S.viewId) : myPhone());
const canSend = () => { const p = cur(); return !!p && (!S.isGM || p.kind === "npc"); };

function chatsOf(phoneId) {
  return S.chats
    .filter((c) => memberIds(c.id).includes(phoneId))
    .map((c) => {
      const ms = msgsOf(c.id);
      return { chat: c, last: ms[ms.length - 1] };
    })
    .sort((a, b) => (b.last?.created_at || b.chat.created_at).localeCompare(a.last?.created_at || a.chat.created_at));
}
function nameFor(viewer, target) {
  if (!target) return { name: "Desconhecido", short: "?", avatar: null, known: false };
  if (viewer && viewer.id === target.id) return { name: "Você", short: "Você", avatar: target.avatar, known: true };
  if (!viewer || viewer.kind === "npc") return { name: target.name, short: target.name, avatar: target.avatar, known: true };
  const c = S.contacts.find((x) => x.owner_id === viewer.id && x.target_id === target.id);
  if (c) return { name: c.alias, short: c.alias, avatar: target.avatar, known: true };
  return { name: "Desconhecido · " + fmtNum(target.number), short: fmtNum(target.number), avatar: null, known: false };
}
function chatInfo(chat, viewerId) {
  const v = phoneById(viewerId);
  if (chat.kind === "group") {
    const names = memberIds(chat.id).map((id) => nameFor(v, phoneById(id)).short).join(", ");
    return { name: chat.name || "Grupo", sub: names, group: true, known: true, av: { name: chat.name || "Grupo" } };
  }
  const other = phoneById(memberIds(chat.id).find((id) => id !== viewerId)) || phoneById(memberIds(chat.id)[0]);
  const n = nameFor(v, other);
  const real = S.isGM && v?.kind === "player" && other ? ` · real: ${other.name}` : "";
  return { name: n.name, sub: (other ? fmtNum(other.number) : "") + real, group: false, known: n.known, other, av: { name: n.known ? n.name : "?", avatar: n.avatar } };
}
const readKey = (pid, cid) => `zw:read:${S.room}:${pid}:${cid}`;
const lastRead = (pid, cid) => S.reads[readKey(pid, cid)] ?? (S.reads[readKey(pid, cid)] = lsGet(readKey(pid, cid)) || "");
function markRead(pid, cid) {
  const ms = msgsOf(cid);
  if (!ms.length) return;
  const v = ms[ms.length - 1].created_at;
  S.reads[readKey(pid, cid)] = v;
  lsSet(readKey(pid, cid), v);
}
const unread = (pid, cid) => msgsOf(cid).filter((m) => m.sender_id !== pid && m.created_at > lastRead(pid, cid)).length;
const totalUnread = (pid) => chatsOf(pid).reduce((n, { chat }) => n + unread(pid, chat.id), 0);

async function loadAll() {
  const q = (t) => sb.from(t).select("*").eq("room", S.room);
  const [p, c, m, msg] = await Promise.all([
    q("phones"), q("chats"), q("chat_members"),
    sb.from("messages").select("*").eq("room", S.room).order("created_at", { ascending: false }).limit(5000),
  ]);
  const err = p.error || c.error || m.error || msg.error;
  if (err) { toast("Erro ao carregar: " + err.message); return; }
  S.phones = p.data; S.chats = c.data; S.members = m.data; S.messages = msg.data.reverse();
  const [nt, sc, ct] = await Promise.all([q("notes"), q("scores"), q("contacts")]);
  S.contacts = ct.data || [];
  if (nt.error || sc.error || ct.error) {
    if (!S.warnedNew) { S.warnedNew = true; toast("Rode o SQL de atualização no Supabase (notas, jogos ou contatos)"); }
  }
  noteFromDom();
  const keep = noteDirty ? S.notes.find((n) => n.id === S.noteId) : null;
  S.notes = nt.data || [];
  S.scores = sc.data || [];
  if (keep) { const n = S.notes.find((x) => x.id === keep.id); if (n) { n.title = keep.title; n.body = keep.body; } }
}

let reloadT;
function scheduleReload() {
  clearTimeout(reloadT);
  reloadT = setTimeout(async () => { await loadAll(); softRender(); }, 250);
}

function subscribe() {
  const ch = sb.channel("zw-" + S.room);
  ["phones", "chats", "chat_members", "notes", "scores", "contacts"].forEach((table) =>
    ch.on("postgres_changes", { event: "*", schema: "public", table }, (pl) => {
      const row = pl.new && Object.keys(pl.new).length ? pl.new : pl.old;
      if (!row || row.room === undefined || row.room === S.room) scheduleReload();
    })
  );
  ch.on("postgres_changes", { event: "*", schema: "public", table: "messages" }, async (pl) => {
    if (pl.eventType === "INSERT") {
      if (pl.new.room !== S.room) return;
      if (!S.chats.some((c) => c.id === pl.new.chat_id)) await loadAll();
      if (addMsg(pl.new)) onIncoming(pl.new);
    } else {
      const row = pl.new && Object.keys(pl.new).length ? pl.new : pl.old;
      if (!row || row.room === S.room) scheduleReload();
    }
  });
  ch.subscribe();
}

function addMsg(m) {
  if (S.messages.some((x) => x.id === m.id)) return false;
  S.messages.push(m);
  S.messages.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return true;
}
function onIncoming(m) {
  const p = cur();
  const mem = memberIds(m.chat_id);
  const mine = !!p && mem.includes(p.id);
  if (mine && m.sender_id !== p.id) beep();
  if (S.isGM) {
    const npc = mem.map(phoneById).find((x) => x && x.kind === "npc" && x.id !== m.sender_id && x.id !== p?.id);
    if (npc) { beep(); toast(`💬 ${npc.name}: ${m.body.slice(0, 40)}`); }
  }
  if (!p) return;
  if (S.screen === "chat" && S.chatId === m.chat_id) {
    if (mine) markRead(p.id, m.chat_id);
    renderMsgs();
  } else softRender();
  updateBadge();
}
function updateBadge() {
  if (!OBR.isAvailable) return;
  let n = 0;
  if (S.isGM) n = S.phones.filter((x) => x.kind === "npc").reduce((a, x) => a + totalUnread(x.id), 0);
  else { const p = cur(); n = p ? totalUnread(p.id) : 0; }
  OBR.action.setBadgeText(n ? String(n) : undefined).catch(() => {});
}

/* ============ renderizacao ============ */
function softRender() {
  if (S.screen === "game") return;
  const a = document.activeElement;
  if (a && a.id !== "inp" && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && $app.contains(a)) return;
  render();
}

function avatar(o, size = "m") {
  const url = safeUrl(o?.avatar);
  const name = o?.name || "?";
  return url
    ? `<div class="av ${size}" style="background-image:${cssUrl(url)}"></div>`
    : `<div class="av ${size}" style="background:hsl(${hue(name)} 45% 38%)">${esc(initials(name))}</div>`;
}

function render() {
  const d = $("#inp");
  if (d) S.draft = d.value;
  noteFromDom();
  if (noteDirty) saveNote();
  if (S.screen !== "game") stopGame();
  const p = cur();
  const showWall = ["home", "settings"].includes(S.screen) && p;
  let gmbar = "";
  if (S.isGM) {
    const sorted = [...S.phones].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "npc" ? -1 : 1));
    gmbar = `<div class="gmbar">
      <select id="viewsel">
        <option value="">— escolher celular —</option>
        ${sorted.map((x) => `<option value="${x.id}" ${x.id === S.viewId ? "selected" : ""}>${x.kind === "npc" ? "🎭 NPC" : "👤 Player"}: ${esc(x.name)} (${fmtNum(x.number)})${x.kind === "npc" && totalUnread(x.id) ? ` • ${totalUnread(x.id)} nova(s)` : ""}</option>`).join("")}
      </select>
      <button data-act="gm">⚙ Painel</button>
    </div>`;
  }
  let screen;
  if (!p && S.screen !== "gm") screen = S.isGM ? gmEmpty() : claimScreen();
  else {
    screen = {
      home: homeScreen, zap: zapScreen, chat: chatScreen, newchat: newChatScreen,
      newgroup: newGroupScreen, settings: settingsScreen, gm: gmScreen,
      export: exportScreen, notes: notesScreen, note: noteScreen, games: gamesScreen, game: gameScreen, board: boardScreen,
      contacts: contactsScreen, calc: calcScreen, clock: clockScreen, calendar: calendarScreen, flash: flashScreen,
    }[S.screen]();
  }
  saveUi();
  const bg = showWall ? `background:${wallCss(p.wallpaper)};` : "";
  $app.innerHTML = `${gmbar}
    <div class="phone" style="${bg}">
      <div class="status"><span id="clock">${fmtTime(gnow())}</span><span>📶 🔋</span></div>
      <div class="screen">${screen}</div>
      <div class="nav ${showWall ? "" : "dark"}"><i data-act="home" title="Início"></i></div>
    </div>`;
  const inp = $("#inp");
  if (inp) {
    inp.value = S.draft || "";
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  }
  if (S.screen === "chat") { renderMsgs(); }
  if (S.screen === "game" && S.gameFresh) launchGame();
}

const UI_OK = ["home", "zap", "chat", "newchat", "newgroup", "notes", "note", "games", "board", "contacts", "calc", "clock", "calendar", "settings", "gm"];
const uiKey = () => `zw:ui:${S.room}:${S.playerId}`;
function saveUi() {
  if (!UI_OK.includes(S.screen)) return;
  lsSet(uiKey(), { screen: S.screen, chatId: S.chatId, noteId: S.noteId, gameId: S.gameId });
}
function restoreUi() {
  const u = lsGet(uiKey());
  if (!u || !UI_OK.includes(u.screen)) return;
  if (u.screen === "chat" && !S.chats.some((c) => c.id === u.chatId)) return;
  if (u.screen === "note" && !S.notes.some((n) => n.id === u.noteId)) return;
  if (u.screen === "board" && !GAMES.some((g) => g.id === u.gameId)) return;
  if (u.screen !== "gm" && !cur()) return;
  if (u.screen === "gm" && !S.isGM) return;
  S.screen = u.screen; S.chatId = u.chatId; S.noteId = u.noteId; S.gameId = u.gameId;
}

function claimScreen() {
  return `<div class="body"><div class="form">
    <div class="empty" style="padding:24px 0 6px">📱<br>Digite o número do seu celular para entrar.<br><small>Quem deu o número foi o mestre.</small></div>
    <input id="claimnum" inputmode="numeric" placeholder="Ex.: 91234-5678">
    <button class="btn" data-act="claim">Entrar</button>
  </div></div>`;
}
function gmEmpty() {
  return `<div class="body"><div class="empty">Nenhum celular selecionado.<br>Escolha um acima ou abra o <b>Painel</b> para criar um NPC.</div></div>`;
}

function homeScreen() {
  const p = cur();
  const n = totalUnread(p.id);
  const now = gnow();
  return `<div class="bigclock"><b id="bigtime">${fmtTime(now)}</b>
      <span id="bigdate">${fmtDateLong(now)}</span></div>
    <div class="apps">
      <div class="app" data-act="zap"><div class="ico" style="background:linear-gradient(145deg,#25d3b0,#0b8f78)">💬</div>Zapwhat 3${n ? `<span class="badge">${n}</span>` : ""}</div>
      <div class="app" data-act="contacts"><div class="ico" style="background:linear-gradient(145deg,#42a5f5,#1565c0)">📇</div>Contatos</div>
      <div class="app" data-act="notes"><div class="ico" style="background:linear-gradient(145deg,#ffd54f,#f9a825)">📝</div>Notas</div>
      <div class="app" data-act="games"><div class="ico" style="background:linear-gradient(145deg,#ef5350,#ad1457)">🎮</div>Jogos</div>
      <div class="app" data-act="calcapp"><div class="ico" style="background:linear-gradient(145deg,#ff9800,#e65100)">🧮</div>Calculadora</div>
      <div class="app" data-act="clockapp"><div class="ico" style="background:linear-gradient(145deg,#455a64,#263238)">🕒</div>Relógio</div>
      <div class="app" data-act="calendar"><div class="ico" style="background:linear-gradient(145deg,#ec407a,#ad1457)">📅</div>Calendário</div>
      <div class="app" data-act="flash"><div class="ico" style="background:linear-gradient(145deg,#fff59d,#fbc02d)">🔦</div>Lanterna</div>
      <div class="app" data-act="settings"><div class="ico" style="background:linear-gradient(145deg,#8e9eab,#4b5a66)">⚙️</div>Ajustes</div>
      ${S.isGM ? `<div class="app" data-act="gm"><div class="ico" style="background:linear-gradient(145deg,#7e57c2,#4527a0)">🎭</div>Painel</div>` : ""}
    </div>`;
}

function zapScreen() {
  const p = cur();
  const list = chatsOf(p.id);
  return `<div class="head"><button data-act="home">‹</button>
      <div class="who"><b style="font-size:19px">Zapwhat 3</b><span class="sub">${esc(p.name)} · ${fmtNum(p.number)}</span></div>
      ${S.isGM ? "" : ""}</div>
    ${canSend() ? `<div class="menu"><button class="btn s" data-act="newchat">＋ Conversa</button><button class="btn s alt" data-act="newgroup">👥 Grupo</button></div>` : ""}
    <div class="body">
      ${list.length ? list.map(({ chat, last }) => {
        const i = chatInfo(chat, p.id);
        const u = unread(p.id, chat.id);
        const who = last && chat.kind === "group" ? (nameFor(p, phoneById(last.sender_id)).short.split(" ")[0] || "?") + ": " : last && last.sender_id === p.id ? "Você: " : "";
        return `<div class="row" data-act="open" data-id="${chat.id}">
          ${avatar(i.av)}
          <div class="mid"><div class="t"><b>${esc(i.name)}</b><small>${last ? mStamp(last) : ""}</small></div>
          <div class="last"><span>${last ? esc(who + last.body) : "<i>Sem mensagens</i>"}</span>${u ? `<span class="badge">${u}</span>` : ""}</div></div>
        </div>`;
      }).join("") : `<div class="empty">Nenhuma conversa ainda.${canSend() ? "<br>Toque em <b>＋ Conversa</b> e digite um número." : ""}</div>`}
    </div>`;
}

function chatScreen() {
  const p = cur();
  const chat = S.chats.find((c) => c.id === S.chatId);
  if (!chat) { S.screen = "zap"; return zapScreen(); }
  const i = chatInfo(chat, p.id);
  markRead(p.id, chat.id);
  updateBadge();
  const playerView = p.kind === "player" && canSend();
  const cn = i.other ? S.contacts.find((c) => c.owner_id === p.id && c.target_id === i.other.id) : null;
  const banner = playerView && !i.group && i.other && (!i.known || S.renaming)
    ? `<div class="menu"><input id="cn-name" class="cnin" placeholder="Salvar contato como..." value="${esc(cn?.alias || "")}"><button class="btn s" data-act="contact-save" data-id="${i.other.id}">Salvar</button></div>` : "";
  return `<div class="head"><button data-act="zap">‹</button>
      ${avatar(i.av, "s")}
      <div class="who"><b>${esc(i.name)}</b><span class="sub">${esc(i.sub)}</span></div>
      ${playerView && !i.group && i.known ? `<button data-act="contact-rename" title="Renomear contato">✎</button>` : ""}
      <button data-act="export-chat" title="Exportar conversa">⤓</button></div>
    ${banner}
    <div class="chatbg" style="flex:1;min-height:0;display:flex;flex-direction:column"><div id="msgs"></div></div>
    ${canSend()
      ? `<div class="composer"><textarea id="inp" rows="1" placeholder="Mensagem"></textarea><button class="send" data-act="send">➤</button></div>`
      : `<div class="composer ro">👁 Somente leitura (celular de jogador)</div>`}`;
}

function renderMsgs() {
  const el = $("#msgs");
  if (!el) return;
  const p = cur();
  const chat = S.chats.find((c) => c.id === S.chatId);
  if (!p || !chat) return;
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80 || !el.childElementCount;
  let prevDay = null;
  el.innerHTML = msgsOf(chat.id).map((m) => {
    let out = "";
    const dd = mDay(m);
    if (dd !== prevDay) out += `<div class="day">${dd}</div>`;
    prevDay = dd;
    const mine = m.sender_id === p.id;
    const sn = nameFor(p, phoneById(m.sender_id)).short;
    out += `<div class="msg ${mine ? "out" : "in"}">${chat.kind === "group" && !mine ? `<span class="snd" style="color:hsl(${hue(sn)} 70% 70%)">${esc(sn)}</span>` : ""}${esc(m.body)}<time>${mTime(m)}</time></div>`;
    return out;
  }).join("");
  if (near) el.scrollTop = el.scrollHeight;
}

function newChatScreen() {
  return `<div class="head"><button data-act="zap">‹</button><div class="who"><b>Nova conversa</b></div></div>
    <div class="body"><div class="form">
      <label>Número do contato</label>
      <input id="num" inputmode="numeric" placeholder="Ex.: 91234-5678">
      ${cur()?.kind === "player" ? `<label>Salvar contato como (opcional)</label><input id="num-name" placeholder="Ex.: Mercador">` : ""}
      <button class="btn" data-act="start-chat">Iniciar conversa</button>
    </div></div>`;
}
function newGroupScreen() {
  return `<div class="head"><button data-act="zap">‹</button><div class="who"><b>Novo grupo</b></div></div>
    <div class="body"><div class="form">
      <label>Nome do grupo</label><input id="gname" placeholder="Ex.: Aventureiros">
      <label>Números dos participantes (separados por vírgula ou espaço)</label>
      <textarea id="gnums" rows="3" placeholder="91234-5678, 98765-4321"></textarea>
      <div class="hint">Você entra no grupo automaticamente. Pode incluir NPCs.</div>
      <button class="btn" data-act="create-group">Criar grupo</button>
    </div></div>`;
}

function settingsScreen() {
  const p = cur();
  const sel = p.wallpaper || "p:0";
  return `<div class="head dark"><button data-act="home">‹</button><div class="who"><b>Ajustes · Papel de parede</b></div></div>
    <div class="body" style="background:#111b21;padding-top:14px">
      <div class="walls">${WALLS.map((w, i) => `<div class="wall ${sel === "p:" + i ? "sel" : ""}" style="background:${w}" data-act="set-wall" data-i="${i}"></div>`).join("")}</div>
      <div class="form">
        <label>Ou use uma imagem (link)</label>
        <input id="wurl" placeholder="https://..." value="${sel.startsWith("url:") ? esc(sel.slice(4)) : ""}">
        <button class="btn" data-act="wall-url">Aplicar imagem</button>
      </div>
    </div>`;
}

function gmScreen() {
  const sorted = [...S.phones].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "npc" ? -1 : 1));
  const f = S.form;
  let form = "";
  if (f) {
    const ph = f.id ? phoneById(f.id) : null;
    const players = S.party.filter((x) => !S.phones.some((y) => y.player_id === x.id) || ph?.player_id === x.id);
    form = `<div class="form" style="border-bottom:1px solid #223">
      <b>${ph ? "Editar" : "Novo"} ${f.mode === "npc" ? "NPC" : "celular de player"}</b>
      ${f.mode === "player" ? `<label>Jogador da sala</label>
        <select id="f-player"><option value="">— digitar nome manualmente —</option>
        ${players.map((x) => `<option value="${x.id}" ${ph?.player_id === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : ""}
      <label>Nome</label><input id="f-name" value="${esc(ph?.name || "")}">
      <label>Foto de perfil (link)</label>
      <input id="f-avatar" placeholder="https://..." value="${esc(ph?.avatar || "")}">
      <button class="btn alt" data-act="gm-pick">🖼 Escolher da biblioteca do Owlbear</button>
      ${ph ? `<div class="hint">Número: <span class="num">${fmtNum(ph.number)}</span></div>` : `<div class="hint">O número é gerado automaticamente ao salvar.</div>`}
      <div style="display:flex;gap:8px"><button class="btn" data-act="gm-save" style="flex:1">Salvar</button><button class="btn alt" data-act="gm-cancel">Cancelar</button></div>
    </div>`;
  }
  return `<div class="head dark"><button data-act="${cur() ? "home" : "gm"}">‹</button><div class="who"><b>Painel do Mestre</b></div>
      <button data-act="export-all" title="Exportar todas as conversas">⤓</button></div>
    <div class="body">
      <div class="menu"><button class="btn s" data-act="gm-form" data-mode="npc">＋ NPC</button><button class="btn s alt" data-act="gm-form" data-mode="player">＋ Celular de player</button></div>
      ${form}
      ${sorted.length ? sorted.map((x) => `<div class="row" style="cursor:default">
          ${avatar(x)}
          <div class="mid"><div class="t"><b>${esc(x.name)}<span class="tag">${x.kind === "npc" ? "NPC" : "player"}</span></b></div>
            <div class="last"><span class="num">${fmtNum(x.number)}</span></div>
            <div class="gmrow">
              <button class="btn s" data-act="gm-view" data-id="${x.id}">Abrir</button>
              <button class="btn s alt" data-act="gm-form" data-mode="${x.kind}" data-id="${x.id}">Editar</button>
              <button class="btn s ${S.delArm === x.id ? "red" : "alt"}" data-act="gm-del" data-id="${x.id}">${S.delArm === x.id ? "Confirmar?" : "Apagar"}</button>
            </div></div></div>`).join("") : `<div class="empty">Nenhum celular criado ainda.</div>`}
      ${S.delArm ? `<div class="hint" style="padding:10px 16px">Apagar um celular remove também as mensagens enviadas por ele.</div>` : ""}
    </div>`;
}

/* ============ notas ============ */
function notesScreen() {
  const p = cur();
  const list = S.notes.filter((n) => n.phone_id === p.id).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return `<div class="head notes"><button data-act="home">‹</button>
      <div class="who"><b style="font-size:19px">Notas</b><span class="sub">${esc(p.name)}</span></div>
      ${canSend() ? `<button data-act="note-new" title="Nova nota">＋</button>` : ""}</div>
    <div class="body">
      ${list.length ? list.map((n) => `<div class="row" data-act="note-open" data-id="${n.id}">
          <div class="mid"><div class="t"><b>${esc(n.title || "Sem título")}</b><small>${stamp(n.updated_at)}</small></div>
          <div class="last"><span>${esc((n.body || "").replace(/\s+/g, " ").slice(0, 70) || "Nota vazia")}</span></div></div></div>`).join("")
        : `<div class="empty">📝<br>Nenhuma nota ainda.${canSend() ? "<br>Toque em <b>＋</b> para escrever." : ""}</div>`}
    </div>`;
}
function noteScreen() {
  const n = S.notes.find((x) => x.id === S.noteId);
  if (!n) { S.screen = "notes"; return notesScreen(); }
  const ro = canSend() ? "" : "readonly";
  return `<div class="head notes"><button data-act="notes">‹</button>
      <div class="who"><b>${esc(n.title || "Nova nota")}</b></div>
      ${canSend() ? `<button data-act="note-del" data-id="${n.id}">${S.delArm === n.id ? "Apagar?" : "🗑"}</button>` : ""}</div>
    <div class="body notebody">
      <input id="n-title" class="ntitle" placeholder="Título" value="${esc(n.title)}" ${ro}>
      <textarea id="n-body" class="nbody" placeholder="Escreva aqui..." ${ro}>${esc(n.body)}</textarea>
    </div>`;
}
function noteFromDom() {
  const t = $("#n-title"), b = $("#n-body");
  if (!t || !b || !S.noteId) return;
  const n = S.notes.find((x) => x.id === S.noteId);
  if (!n) return;
  if (n.title !== t.value || n.body !== b.value) { n.title = t.value; n.body = b.value; noteDirty = true; }
}
async function saveNote() {
  noteFromDom();
  if (!noteDirty) return;
  const n = S.notes.find((x) => x.id === S.noteId);
  if (!n) { noteDirty = false; return; }
  noteDirty = false;
  n.updated_at = new Date().toISOString();
  const { error } = await sb.from("notes").update({ title: n.title, body: n.body, updated_at: n.updated_at }).eq("id", n.id);
  if (error) { noteDirty = true; toast("Não salvou a nota: " + error.message); }
}
window.addEventListener("pagehide", () => { saveNote(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) saveNote(); });

/* ============ jogos ============ */
const gameDef = (id) => GAMES.find((g) => g.id === id);
const boardOf = (gid) => S.scores.filter((x) => x.game === gid).sort((a, b) => b.score - a.score);

function gamesScreen() {
  const p = cur();
  return `<div class="head games"><button data-act="home">‹</button>
      <div class="who"><b style="font-size:19px">Jogos</b><span class="sub">${canSend() ? "Toque para jogar" : "Somente placar"}</span></div></div>
    <div class="body">
      ${GAMES.map((g) => {
        const b = boardOf(g.id);
        const mine = b.find((x) => x.phone_id === p.id);
        const top = b[0];
        return `<div class="row" data-act="${canSend() ? "game-play" : "board"}" data-id="${g.id}">
          <div class="gico">${g.icon}</div>
          <div class="mid"><div class="t"><b>${g.name}</b></div>
          <div class="last"><span>${g.desc}</span></div>
          <div class="last"><span>${mine ? `Seu recorde: <b>${mine.score}</b>` : "Sem recorde"}${top ? ` · 👑 ${esc(phoneById(top.phone_id)?.name || "?")} (${top.score})` : ""}</span></div></div>
          <button class="btn s alt" data-act="board" data-id="${g.id}" title="Placar">🏆</button>
        </div>`;
      }).join("")}
    </div>`;
}
function gameScreen() {
  const g = gameDef(S.gameId);
  return `<div class="head games"><button data-act="games">‹</button>
      <div class="who"><b>${g.icon} ${g.name}</b></div>
      <button data-act="board" data-id="${g.id}" title="Placar">🏆</button></div>
    <div class="gamebox"><div id="gameroot"></div><div id="gover" class="gover" hidden></div></div>`;
}
function boardScreen() {
  const g = gameDef(S.gameId);
  const p = cur();
  const rows = boardOf(g.id);
  const medal = (i) => ["🥇", "🥈", "🥉"][i] || i + 1;
  const sorted = [...S.phones].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "npc" ? -1 : 1));
  const gmForm = S.isGM ? `<div class="form" style="border-bottom:1px solid #223">
      <b>Definir pontuação (mestre)</b>
      <select id="sc-phone">${sorted.map((x) => `<option value="${x.id}">${x.kind === "npc" ? "🎭" : "👤"} ${esc(x.name)}</option>`).join("")}</select>
      <input id="sc-val" type="number" inputmode="numeric" placeholder="Pontos (${g.unit})">
      <button class="btn" data-act="score-set">Colocar no placar</button>
      <div class="hint">Serve para NPCs que não jogaram. Se já tiver pontuação, ela é substituída.</div>
    </div>` : "";
  return `<div class="head games"><button data-act="games">‹</button>
      <div class="who"><b>🏆 ${g.name}</b><span class="sub">Placar</span></div>
      ${canSend() ? `<button data-act="game-play" data-id="${g.id}" title="Jogar">▶</button>` : ""}</div>
    <div class="body">
      ${gmForm}
      ${rows.length ? rows.map((r, i) => {
        const ph = phoneById(r.phone_id);
        const edit = S.scoreEdit === r.id;
        return `<div class="row" style="cursor:default;${ph && ph.id === p?.id ? "background:#173229" : ""}">
          <div class="rank">${medal(i)}</div>${avatar(ph, "s")}
          <div class="mid"><b>${esc(ph?.name || "?")}</b></div>
          ${edit ? `<input id="sc-edit" type="number" class="scin" value="${r.score}">
            <button class="btn s" data-act="score-save">✔</button>`
            : `<b class="num" style="font-size:17px">${r.score}</b>`}
          ${S.isGM ? `<button class="btn s alt" data-act="score-edit" data-id="${r.id}">✎</button>
            <button class="btn s ${S.delArm === r.id ? "red" : "alt"}" data-act="score-del" data-id="${r.id}">${S.delArm === r.id ? "?" : "🗑"}</button>` : ""}
        </div>`;
      }).join("") : `<div class="empty">Ninguém no placar ainda.</div>`}
    </div>`;
}

function stopGame() { if (stopFn) { try { stopFn(); } catch {} stopFn = null; } S.playing = false; }
function launchGame() {
  S.gameFresh = false;
  stopGame();
  const g = gameDef(S.gameId), root = $("#gameroot");
  if (!g || !root) return;
  S.playing = true;
  stopFn = g.start(root, onGameOver);
}
async function onGameOver(score) {
  S.playing = false;
  const g = gameDef(S.gameId);
  let rec = false;
  if (canSend()) rec = await upsertScore(g.id, cur().id, score, false);
  const o = $("#gover");
  if (!o || S.screen !== "game") return;
  o.hidden = false;
  o.innerHTML = `<h2>Fim de jogo!</h2><p class="big">${score} ${g.unit}</p>${rec ? `<p class="rec">🏆 Novo recorde!</p>` : ""}
    <button class="btn" data-act="game-play" data-id="${g.id}">Jogar de novo</button>
    <button class="btn alt" data-act="board" data-id="${g.id}">Ver placar</button>`;
}
async function upsertScore(game, phoneId, score, force) {
  const ex = S.scores.find((x) => x.game === game && x.phone_id === phoneId);
  if (!force && ex && ex.score >= score) return false;
  const { data, error } = await sb.from("scores").upsert({ room: S.room, game, phone_id: phoneId, score }, { onConflict: "room,game,phone_id" }).select().single();
  if (error) { toast("Não salvou o placar: " + error.message); return false; }
  const i = S.scores.findIndex((x) => x.id === data.id);
  if (i >= 0) S.scores[i] = data; else S.scores.push(data);
  return true;
}

/* ============ exportar (tela) ============ */
function exportScreen() {
  if (!S.exp) { S.screen = "home"; return homeScreen(); }
  return `<div class="head dark"><button data-act="exp-back">‹</button><div class="who"><b>Exportar conversa</b><span class="sub">${esc(S.exp.name)}</span></div></div>
    <div class="body"><div class="form">
      <textarea id="exp-text" readonly rows="14" style="font-size:12px;line-height:1.4">${esc(S.exp.text)}</textarea>
      <button class="btn" data-act="exp-download">⬇ Baixar arquivo .txt</button>
      <button class="btn alt" data-act="exp-copy">📋 Copiar texto</button>
      <div class="hint">Se o download não funcionar aqui dentro do Owlbear, use Copiar e cole num bloco de notas.</div>
    </div></div>`;
}

/* ============ contatos ============ */
function contactsScreen() {
  const p = cur();
  const npc = p.kind === "npc";
  const list = (npc
    ? S.phones.filter((x) => x.id !== p.id).map((x) => ({ id: null, target: x, alias: x.name }))
    : S.contacts.filter((c) => c.owner_id === p.id).map((c) => ({ id: c.id, target: phoneById(c.target_id), alias: c.alias })).filter((x) => x.target)
  ).sort((a, b) => a.alias.localeCompare(b.alias));
  return `<div class="head contacts"><button data-act="home">‹</button><div class="who"><b style="font-size:19px">Contatos</b><span class="sub">${esc(p.name)}</span></div></div>
    ${!npc && canSend() ? `<div class="form" style="border-bottom:1px solid #1d2a31;padding:12px 14px">
      <input id="ct-num" inputmode="numeric" placeholder="Número (ex.: 91234-5678)">
      <input id="ct-name" placeholder="Nome do contato">
      <button class="btn s" data-act="contact-add">＋ Adicionar contato</button></div>` : ""}
    <div class="body">
      ${list.length ? list.map((c) => {
        const edit = c.id && S.contactEdit === c.id;
        return `<div class="row" ${edit ? 'style="cursor:default"' : `data-act="contact-chat" data-id="${c.target.id}"`}>
          ${avatar({ name: c.alias, avatar: c.target.avatar }, "s")}
          <div class="mid">${edit ? `<input id="ct-edit" class="cnin" value="${esc(c.alias)}">` : `<b>${esc(c.alias)}</b>`}<div class="last"><span class="num">${fmtNum(c.target.number)}</span></div></div>
          ${c.id ? (edit ? `<button class="btn s" data-act="contact-edit-save" data-id="${c.id}">✔</button>`
            : `<button class="btn s alt" data-act="contact-edit" data-id="${c.id}">✎</button><button class="btn s ${S.delArm === c.id ? "red" : "alt"}" data-act="contact-del" data-id="${c.id}">${S.delArm === c.id ? "?" : "🗑"}</button>`) : ""}
        </div>`;
      }).join("") : `<div class="empty">📇<br>Nenhum contato salvo.<br>Quando alguém te escrever, salve o número com um nome.</div>`}
    </div>`;
}

/* ============ calculadora ============ */
function calcPress(k) {
  const c = S.calc;
  const apply = (a, b, op) => ({ "+": a + b, "−": a - b, "×": a * b, "÷": b === 0 ? NaN : a / b }[op]);
  const show = (n) => (Number.isFinite(n) ? String(parseFloat(n.toPrecision(10))) : "Erro");
  if (/^\d$/.test(k)) {
    if (c.fresh || c.disp === "0" || c.disp === "Erro") c.disp = k; else if (c.disp.length < 12) c.disp += k;
    c.fresh = false;
  } else if (k === ".") {
    if (c.fresh || c.disp === "Erro") { c.disp = "0."; c.fresh = false; } else if (!c.disp.includes(".")) c.disp += ".";
  } else if (k === "C") {
    S.calc = { disp: "0", acc: null, op: null, fresh: true };
  } else if (c.disp === "Erro") {
    return;
  } else if (k === "±") {
    c.disp = show(-parseFloat(c.disp));
  } else if (k === "%") {
    c.disp = show(parseFloat(c.disp) / 100);
  } else {
    const v = parseFloat(c.disp);
    if (c.op && !c.fresh) { c.acc = apply(c.acc, v, c.op); c.disp = show(c.acc); } else c.acc = v;
    c.op = k === "=" ? null : k;
    c.fresh = true;
  }
}
function calcScreen() {
  const keys = ["C", "±", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ".", "="];
  return `<div class="head dark"><button data-act="home">‹</button><div class="who"><b>Calculadora</b></div></div>
    <div class="calc"><div class="cdisp">${esc(S.calc.disp)}</div>
      <div class="ckeys">${keys.map((k) => `<button data-act="calc" data-k="${k}" class="ck ${/[÷×−+=]/.test(k) ? "op" : /[C±%]/.test(k) ? "fn" : ""} ${k === "0" ? "zero" : ""}">${k}</button>`).join("")}</div></div>`;
}

/* ============ relogio do mundo ============ */
const swText = () => {
  const t = S.sw.acc + (S.sw.run ? performance.now() - S.sw.t0 : 0);
  const m = Math.floor(t / 60000), sec = Math.floor(t / 1000) % 60, d = Math.floor(t / 100) % 10;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${d}`;
};
const clockState = () => (S.clock.speed === 0 ? "⏸ Tempo parado" : S.clock.speed > 1 ? "⏩ Tempo acelerado" : "Hora do mundo");
function tickClock() {
  const now = gnow();
  const set = (id, t) => { const e = document.getElementById(id); if (e && e.textContent !== t) e.textContent = t; };
  set("clock", fmtTime(now)); set("bigtime", fmtTime(now)); set("bigdate", fmtDateLong(now));
  set("wtime", fmtTime(now)); set("wdate", fmtDateLong(now)); set("wstate", clockState());
  if (document.getElementById("sw")) set("sw", swText());
}
async function writeClock(c) {
  S.clock = c;
  if (OBR.isAvailable) { try { await OBR.room.setMetadata({ [CLOCK_KEY]: c }); } catch { toast("Não foi possível salvar o relógio"); } }
  tickClock();
}
function clockScreen() {
  const now = gnow();
  const gm = S.isGM ? `<div class="form" style="border-bottom:1px solid #1d2a31">
      <b>Controle do tempo (mestre)</b>
      <div style="display:flex;gap:8px"><div style="flex:1"><label>Data</label><input type="date" id="ck-d" value="${toInputDate(now)}"></div>
        <div style="flex:1"><label>Hora</label><input type="time" id="ck-t" value="${toInputTime(now)}"></div></div>
      <label>Velocidade</label>
      <select id="ck-s">${SPEEDS.map(([v, l]) => `<option value="${v}" ${v === S.clock.speed ? "selected" : ""}>${l}</option>`).join("")}</select>
      <button class="btn" data-act="clk-apply">Aplicar data e hora</button>
      <div class="gmrow">${[["−1h", -3600000], ["−10min", -600000], ["+10min", 600000], ["+1h", 3600000], ["+8h", 28800000], ["+1 dia", 86400000]].map(([l, ms]) => `<button class="btn s alt" data-act="clk-add" data-ms="${ms}">${l}</button>`).join("")}</div>
      <div class="hint">O relógio também fica no topo do mapa.</div></div>` : "";
  return `<div class="head dark"><button data-act="home">‹</button><div class="who"><b>Relógio</b></div></div>
    <div class="body"><div class="wclock"><b id="wtime">${fmtTime(now)}</b><span id="wdate">${fmtDateLong(now)}</span>
      <small id="wstate">${clockState()}</small></div>
      ${gm}
      <div class="form"><b>Cronômetro</b><div class="swt" id="sw">${swText()}</div>
        <div style="display:flex;gap:8px"><button class="btn" style="flex:1" data-act="sw-toggle">${S.sw.run ? "Pausar" : "Iniciar"}</button><button class="btn alt" style="flex:1" data-act="sw-reset">Zerar</button></div></div>
    </div>`;
}

/* ============ calendario ============ */
function calendarScreen() {
  const nd = new Date(gnow());
  if (!S.cal) S.cal = { y: nd.getUTCFullYear(), m: nd.getUTCMonth() };
  const { y, m } = S.cal;
  const first = new Date(Date.UTC(y, m, 1));
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const isNow = nd.getUTCFullYear() === y && nd.getUTCMonth() === m;
  const cells = [...Array(first.getUTCDay()).fill(""), ...Array.from({ length: dim }, (_, i) => i + 1)];
  return `<div class="head dark"><button data-act="home">‹</button><div class="who"><b>Calendário</b></div><button data-act="cal-today" title="Hoje">⟲</button></div>
    <div class="body"><div class="calhead"><button data-act="cal-prev">‹</button><b>${first.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })}</b><button data-act="cal-next">›</button></div>
      <div class="calgrid">${["D", "S", "T", "Q", "Q", "S", "S"].map((d) => `<i class="wd">${d}</i>`).join("")}
        ${cells.map((d) => `<i class="${d && isNow && d === nd.getUTCDate() ? "today" : ""}">${d}</i>`).join("")}</div>
      <div class="hint" style="padding:14px 18px">Hoje no mundo: ${fmtDateLong(gnow())}</div></div>`;
}
function flashScreen() {
  return `<div class="flash" data-act="home"><span>🔦<br>Toque para apagar</span></div>`;
}

/* ============ acoes ============ */
function genNumber() {
  let n;
  do { n = "9" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0"); } while (S.phones.some((p) => p.number === n));
  return n;
}

async function ensureChat(kind, name, phoneIds) {
  const { data: chat, error } = await sb.from("chats").insert({ room: S.room, kind, name }).select().single();
  if (error) throw error;
  const rows = phoneIds.map((id) => ({ chat_id: chat.id, phone_id: id, room: S.room }));
  const { error: e2 } = await sb.from("chat_members").insert(rows);
  if (e2) throw e2;
  S.chats.push(chat);
  S.members.push(...rows);
  return chat;
}

async function openDm(other) {
  const p = cur();
  if (!other) return toast("Número não encontrado");
  if (other.id === p.id) return toast("Esse é o seu próprio número");
  let chat = S.chats.find((c) => c.kind === "dm" && memberIds(c.id).includes(p.id) && memberIds(c.id).includes(other.id));
  try { if (!chat) chat = await ensureChat("dm", null, [p.id, other.id]); } catch (e) { return toast("Erro: " + e.message); }
  openChat(chat.id);
}
async function startChat() {
  const p = cur();
  const other = S.phones.find((x) => x.number === digits($("#num").value));
  if (!other) return toast("Número não encontrado");
  const nm = $("#num-name")?.value.trim();
  if (nm && p.kind === "player" && other.id !== p.id) await upsertContact(other.id, nm);
  return openDm(other);
}
async function upsertContact(targetId, alias) {
  const p = cur();
  const { data, error } = await sb.from("contacts").upsert({ room: S.room, owner_id: p.id, target_id: targetId, alias }, { onConflict: "owner_id,target_id" }).select().single();
  if (error) { toast("Não salvou o contato: " + error.message); return false; }
  const i = S.contacts.findIndex((x) => x.id === data.id);
  if (i >= 0) S.contacts[i] = data; else S.contacts.push(data);
  return true;
}

async function createGroup() {
  const p = cur();
  const name = $("#gname").value.trim();
  const nums = $("#gnums").value.split(/[\s,;]+/).map(digits).filter(Boolean);
  if (!name) return toast("Dê um nome ao grupo");
  const ids = new Set([p.id]);
  for (const n of nums) {
    const ph = S.phones.find((x) => x.number === n);
    if (!ph) return toast("Número não encontrado: " + fmtNum(n));
    ids.add(ph.id);
  }
  if (ids.size < 2) return toast("Adicione pelo menos um participante");
  try { const chat = await ensureChat("group", name, [...ids]); openChat(chat.id); } catch (e) { toast("Erro: " + e.message); }
}

function openChat(id) {
  S.chatId = id; S.screen = "chat"; S.draft = "";
  render();
}

async function send() {
  const el = $("#inp");
  const body = el.value.trim();
  const p = cur();
  if (!body || !canSend()) return;
  el.value = ""; S.draft = ""; el.style.height = "auto";
  const { data, error } = await sb.from("messages").insert({ room: S.room, chat_id: S.chatId, sender_id: p.id, body, game_ts: Math.round(gnow()) }).select().single();
  if (error) { el.value = body; return toast("Não enviou: " + error.message); }
  addMsg(data);
  markRead(p.id, S.chatId);
  renderMsgs();
  el.focus();
}

async function claim() {
  const d = digits($("#claimnum").value);
  const ph = S.phones.find((x) => x.number === d && x.kind === "player");
  if (!ph) return toast("Número não encontrado");
  if (ph.player_id && ph.player_id !== S.playerId) return toast("Esse número já é de outro jogador. Peça ao mestre para liberar.");
  const { error } = await sb.from("phones").update({ player_id: S.playerId }).eq("id", ph.id);
  if (error) return toast("Erro: " + error.message);
  ph.player_id = S.playerId;
  S.screen = "home";
  render();
}

async function saveWall(value) {
  const p = cur();
  const { error } = await sb.from("phones").update({ wallpaper: value }).eq("id", p.id);
  if (error) return toast("Erro: " + error.message);
  p.wallpaper = value;
  render();
}

async function gmSave() {
  const f = S.form;
  let name = $("#f-name").value.trim();
  const avatarUrl = $("#f-avatar").value.trim();
  const sel = $("#f-player");
  const pid = sel ? sel.value : "";
  if (!name && pid) name = S.party.find((x) => x.id === pid)?.name || "";
  if (!name) return toast("Informe um nome");
  if (avatarUrl && !safeUrl(avatarUrl)) return toast("O link da foto precisa começar com http(s)://");
  let res;
  if (f.id) {
    const upd = { name, avatar: avatarUrl || null };
    if (f.mode === "player") upd.player_id = pid || null;
    res = await sb.from("phones").update(upd).eq("id", f.id);
  } else {
    res = await sb.from("phones").insert({
      room: S.room, number: genNumber(), kind: f.mode, name, avatar: avatarUrl || null,
      player_id: f.mode === "player" && pid ? pid : null,
    }).select().single();
    if (!res.error && !S.viewId) S.viewId = res.data.id;
  }
  if (res.error) return toast("Erro: " + res.error.message);
  S.form = null;
  await loadAll();
  render();
  toast("Salvo!");
}

async function gmDelete(id) {
  if (S.delArm !== id) { S.delArm = id; return render(); }
  S.delArm = null;
  const { error } = await sb.from("phones").delete().eq("id", id);
  if (error) return toast("Erro: " + error.message);
  if (S.viewId === id) S.viewId = null;
  await loadAll();
  render();
}

async function pickImage() {
  if (!OBR.isAvailable) return toast("Só funciona dentro do Owlbear Rodeo");
  try {
    const r = await OBR.assets.downloadImages(false, undefined, "CHARACTER");
    const url = r?.[0]?.image?.url;
    if (url) $("#f-avatar").value = url;
  } catch { toast("Não foi possível abrir a biblioteca"); }
}

/* ============ exportar ============ */
function chatText(chat, viewer) {
  const nm = (id) => { const ph = phoneById(id); return viewer ? nameFor(viewer, ph).short : ph?.name || "?"; };
  const names = memberIds(chat.id).map(nm);
  const title = chat.kind === "group" ? `Grupo "${chat.name}" (${names.join(", ")})` : `Conversa: ${names.join(" ↔ ")}`;
  let lines = [`=== ${title} ===`], prevDay = null;
  for (const m of msgsOf(chat.id)) {
    const dd = mDay(m);
    if (dd !== prevDay) lines.push(`\n--- ${dd} ---`);
    prevDay = dd;
    lines.push(`[${mTime(m)}] ${nm(m.sender_id)}: ${m.body}`);
  }
  return lines.join("\n");
}
function download(filename, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const fileDate = () => new Date().toISOString().slice(0, 10);

/* ============ eventos ============ */
$app.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const go = (s) => { S.screen = s; S.draft = ""; S.delArm = null; render(); };
  switch (act) {
    case "home": return go("home");
    case "zap": return go("zap");
    case "settings": return go("settings");
    case "newchat": return go("newchat");
    case "newgroup": return go("newgroup");
    case "gm": S.form = null; return go("gm");
    case "open": return openChat(el.dataset.id);
    case "notes": await saveNote(); S.noteId = null; return go("notes");
    case "note-new": {
      const { data, error } = await sb.from("notes").insert({ room: S.room, phone_id: cur().id, title: "", body: "" }).select().single();
      if (error) return toast("Erro: " + error.message);
      S.notes.push(data); S.noteId = data.id; return go("note");
    }
    case "note-open": S.noteId = el.dataset.id; return go("note");
    case "note-del": {
      if (S.delArm !== el.dataset.id) { S.delArm = el.dataset.id; return render(); }
      const id = el.dataset.id; S.delArm = null; noteDirty = false; S.noteId = null;
      const { error } = await sb.from("notes").delete().eq("id", id);
      if (error) return toast("Erro: " + error.message);
      S.notes = S.notes.filter((n) => n.id !== id);
      return go("notes");
    }
    case "games": return go("games");
    case "contacts": return go("contacts");
    case "calcapp": return go("calc");
    case "clockapp": return go("clock");
    case "calendar": S.cal = null; return go("calendar");
    case "flash": return go("flash");
    case "calc": calcPress(el.dataset.k); return render();
    case "cal-prev": S.cal.m--; if (S.cal.m < 0) { S.cal.m = 11; S.cal.y--; } return render();
    case "cal-next": S.cal.m++; if (S.cal.m > 11) { S.cal.m = 0; S.cal.y++; } return render();
    case "cal-today": S.cal = null; return render();
    case "sw-toggle": { const t = performance.now(); if (S.sw.run) { S.sw.acc += t - S.sw.t0; S.sw.run = false; } else { S.sw.t0 = t; S.sw.run = true; } return render(); }
    case "sw-reset": S.sw = { run: false, t0: 0, acc: 0 }; return render();
    case "clk-add": await writeClock(makeClock(gnow() + Number(el.dataset.ms), S.clock.speed)); return render();
    case "clk-apply": {
      const ms = fromInputs($("#ck-d").value, $("#ck-t").value);
      if (Number.isNaN(ms)) return toast("Data ou hora inválida");
      await writeClock(makeClock(ms, Number($("#ck-s").value)));
      toast("Hora do mundo atualizada");
      return render();
    }
    case "contact-chat": return openDm(phoneById(el.dataset.id));
    case "contact-rename": S.renaming = !S.renaming; return render();
    case "contact-save": {
      const alias = $("#cn-name").value.trim();
      if (!alias) return toast("Digite um nome");
      if (await upsertContact(el.dataset.id, alias)) { S.renaming = false; render(); }
      return;
    }
    case "contact-add": {
      const other = S.phones.find((x) => x.number === digits($("#ct-num").value));
      const alias = $("#ct-name").value.trim();
      if (!other) return toast("Número não encontrado");
      if (other.id === cur().id) return toast("Esse é o seu próprio número");
      if (!alias) return toast("Digite um nome");
      if (await upsertContact(other.id, alias)) { toast("Contato salvo"); render(); }
      return;
    }
    case "contact-edit": S.contactEdit = el.dataset.id; return render();
    case "contact-edit-save": {
      const c = S.contacts.find((x) => x.id === el.dataset.id);
      const alias = $("#ct-edit").value.trim();
      S.contactEdit = null;
      if (c && alias) await upsertContact(c.target_id, alias);
      return render();
    }
    case "contact-del": {
      if (S.delArm !== el.dataset.id) { S.delArm = el.dataset.id; return render(); }
      S.delArm = null;
      const { error } = await sb.from("contacts").delete().eq("id", el.dataset.id);
      if (error) return toast("Erro: " + error.message);
      S.contacts = S.contacts.filter((x) => x.id !== el.dataset.id);
      return render();
    }
    case "game-play": S.gameId = el.dataset.id; S.gameFresh = true; return go("game");
    case "board": S.gameId = el.dataset.id || S.gameId; S.scoreEdit = null; return go("board");
    case "score-set": {
      const v = parseInt($("#sc-val").value, 10);
      if (Number.isNaN(v)) return toast("Digite os pontos");
      if (await upsertScore(S.gameId, $("#sc-phone").value, v, true)) { toast("Placar atualizado"); render(); }
      return;
    }
    case "score-edit": S.scoreEdit = el.dataset.id; return render();
    case "score-save": {
      const v = parseInt($("#sc-edit").value, 10);
      const r = S.scores.find((x) => x.id === S.scoreEdit);
      S.scoreEdit = null;
      if (r && !Number.isNaN(v)) await upsertScore(r.game, r.phone_id, v, true);
      return render();
    }
    case "score-del": {
      if (S.delArm !== el.dataset.id) { S.delArm = el.dataset.id; return render(); }
      S.delArm = null;
      const { error } = await sb.from("scores").delete().eq("id", el.dataset.id);
      if (error) return toast("Erro: " + error.message);
      S.scores = S.scores.filter((x) => x.id !== el.dataset.id);
      return render();
    }
    case "send": return send();
    case "start-chat": return startChat();
    case "create-group": return createGroup();
    case "claim": return claim();
    case "set-wall": return saveWall("p:" + el.dataset.i);
    case "wall-url": {
      const u = $("#wurl").value.trim();
      if (!safeUrl(u)) return toast("Cole um link de imagem (http...)");
      return saveWall("url:" + u);
    }
    case "export-chat": {
      const chat = S.chats.find((c) => c.id === S.chatId);
      S.exp = { back: S.screen, name: `zapwhat-${chatInfo(chat, cur().id).name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${fileDate()}.txt`, text: chatText(chat, S.isGM ? null : cur()) };
      return go("export");
    }
    case "export-all":
      S.exp = { back: S.screen, name: `zapwhat-todas-as-conversas-${fileDate()}.txt`, text: S.chats.map((c) => chatText(c, null)).join("\n\n\n") || "Nenhuma conversa." };
      return go("export");
    case "exp-back": return go(S.exp?.back || "home");
    case "exp-download": return download(S.exp.name, S.exp.text);
    case "exp-copy": {
      const ta = $("#exp-text");
      try { await navigator.clipboard.writeText(S.exp.text); } catch { ta.select(); try { document.execCommand("copy"); } catch {} }
      return toast("Copiado!");
    }
    case "gm-form": S.form = { mode: el.dataset.mode, id: el.dataset.id || null }; return render();
    case "gm-cancel": S.form = null; return render();
    case "gm-save": return gmSave();
    case "gm-pick": return pickImage();
    case "gm-del": return gmDelete(el.dataset.id);
    case "gm-view": S.viewId = el.dataset.id; lsSet(`zw:view:${S.room}`, S.viewId); return go("zap");
  }
});
$app.addEventListener("change", async (e) => {
  if (e.target.id === "ck-s") { await writeClock(makeClock(gnow(), Number(e.target.value))); return; }
  if (e.target.id === "viewsel") {
    S.viewId = e.target.value || null;
    lsSet(`zw:view:${S.room}`, S.viewId);
    S.screen = S.viewId ? "zap" : "home";
    render();
  }
});
$app.addEventListener("input", (e) => {
  if (e.target.id === "inp") { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 90) + "px"; }
  if (e.target.id === "n-title" || e.target.id === "n-body") {
    noteFromDom();
    clearTimeout(noteTimer);
    noteTimer = setTimeout(saveNote, 700);
  }
});
$app.addEventListener("keydown", (e) => {
  if (e.target.id === "inp" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  if (e.target.id === "claimnum" && e.key === "Enter") claim();
  if (e.target.id === "num" && e.key === "Enter") startChat();
  if (e.target.id === "cn-name" && e.key === "Enter") $app.querySelector("[data-act=contact-save]")?.click();
});

/* ============ inicio ============ */
async function init() {
  if (OBR.isAvailable) {
    S.room = OBR.room.id;
    S.isGM = (await OBR.player.getRole()) === "GM";
    S.playerId = OBR.player.id;
    S.playerName = await OBR.player.getName();
    S.party = await OBR.party.getPlayers();
    OBR.party.onChange((p) => { S.party = p; });
    try {
      S.clock = normClock((await OBR.room.getMetadata())[CLOCK_KEY]);
      OBR.room.onMetadataChange((md) => { S.clock = normClock(md[CLOCK_KEY]); tickClock(); });
    } catch {}
  } else {
    // modo teste fora do Owlbear: ?room=teste&gm=1&pid=abc
    const q = new URLSearchParams(location.search);
    S.room = q.get("room") || "dev";
    S.isGM = q.get("gm") === "1";
    S.playerId = q.get("pid") || "dev-player";
    S.playerName = q.get("name") || "Dev";
  }
  if (/COLE_AQUI/.test(SUPABASE_URL)) {
    $app.innerHTML = `<div class="empty" style="padding:40px 24px">⚠️ Falta configurar o <b>config.js</b> com a URL e a chave do Supabase.<br><br>Veja o README.</div>`;
    return;
  }
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  await loadAll();
  if (S.isGM) S.viewId = lsGet(`zw:view:${S.room}`) && phoneById(lsGet(`zw:view:${S.room}`)) ? lsGet(`zw:view:${S.room}`) : S.phones.find((p) => p.kind === "npc")?.id || null;
  S.screen = S.isGM && !S.viewId ? "gm" : "home";
  restoreUi();
  render();
  subscribe();
  updateBadge();
  setInterval(tickClock, 250);
}

if (OBR.isAvailable) OBR.onReady(init);
else init();
