import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { GAMES } from "./games.js";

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
};
let stopFn = null, noteTimer = null, noteDirty = false;
let sb;

/* ============ dados ============ */
const phoneById = (id) => S.phones.find((p) => p.id === id);
const memberIds = (chatId) => S.members.filter((m) => m.chat_id === chatId).map((m) => m.phone_id);
const msgsOf = (chatId) => S.messages.filter((m) => m.chat_id === chatId);

function myPhone() {
  return (
    S.phones.find((p) => p.kind === "player" && p.player_id === S.playerId) ||
    S.phones.find((p) => p.id === lsGet(`zw:claim:${S.room}`))
  );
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
function chatInfo(chat, viewerId) {
  if (chat.kind === "group") {
    const names = memberIds(chat.id).map((id) => phoneById(id)?.name).filter(Boolean).join(", ");
    return { name: chat.name || "Grupo", avatar: null, sub: names, group: true };
  }
  const other = phoneById(memberIds(chat.id).find((id) => id !== viewerId)) || phoneById(memberIds(chat.id)[0]);
  return { name: other?.name || "Desconhecido", avatar: other?.avatar, sub: other ? fmtNum(other.number) : "", group: false };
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
  const [nt, sc] = await Promise.all([q("notes"), q("scores")]);
  if (nt.error || sc.error) {
    if (!S.warnedNew) { S.warnedNew = true; toast("Notas/jogos: rode o SQL de atualização no Supabase"); }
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
  ["phones", "chats", "chat_members", "notes", "scores"].forEach((table) =>
    ch.on("postgres_changes", { event: "*", schema: "public", table }, (pl) => {
      const row = pl.new && Object.keys(pl.new).length ? pl.new : pl.old;
      if (!row || row.room === undefined || row.room === S.room) scheduleReload();
    })
  );
  ch.on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (pl) => {
    if (pl.eventType === "INSERT") {
      if (pl.new.room !== S.room) return;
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
  if (!p) return;
  const mine = memberIds(m.chat_id).includes(p.id);
  if (mine && m.sender_id !== p.id) beep();
  if (S.screen === "chat" && S.chatId === m.chat_id) {
    if (mine) markRead(p.id, m.chat_id);
    renderMsgs();
  } else softRender();
  updateBadge();
}
function updateBadge() {
  if (S.isGM || !OBR.isAvailable) return;
  const p = cur();
  const n = p ? totalUnread(p.id) : 0;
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
        ${sorted.map((x) => `<option value="${x.id}" ${x.id === S.viewId ? "selected" : ""}>${x.kind === "npc" ? "🎭 NPC" : "👤 Player"}: ${esc(x.name)} (${fmtNum(x.number)})</option>`).join("")}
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
      notes: notesScreen, note: noteScreen, games: gamesScreen, game: gameScreen, board: boardScreen,
    }[S.screen]();
  }
  const bg = showWall ? `background:${wallCss(p.wallpaper)};` : "";
  $app.innerHTML = `${gmbar}
    <div class="phone" style="${bg}">
      <div class="status"><span id="clock">${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span><span>📶 🔋</span></div>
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
  const now = new Date();
  return `<div class="bigclock"><b>${now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b>
      <span>${now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span></div>
    <div class="apps">
      <div class="app" data-act="zap"><div class="ico" style="background:linear-gradient(145deg,#25d3b0,#0b8f78)">💬</div>Zapwhat 3${n ? `<span class="badge">${n}</span>` : ""}</div>
      <div class="app" data-act="notes"><div class="ico" style="background:linear-gradient(145deg,#ffd54f,#f9a825)">📝</div>Notas</div>
      <div class="app" data-act="games"><div class="ico" style="background:linear-gradient(145deg,#ef5350,#ad1457)">🎮</div>Jogos</div>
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
        const who = last && chat.kind === "group" ? (phoneById(last.sender_id)?.name?.split(" ")[0] || "?") + ": " : last && last.sender_id === p.id ? "Você: " : "";
        return `<div class="row" data-act="open" data-id="${chat.id}">
          ${i.group ? avatar({ name: i.name }) : avatar(i)}
          <div class="mid"><div class="t"><b>${esc(i.name)}</b><small>${last ? stamp(last.created_at) : ""}</small></div>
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
  return `<div class="head"><button data-act="zap">‹</button>
      ${i.group ? avatar({ name: i.name }, "s") : avatar(i, "s")}
      <div class="who"><b>${esc(i.name)}</b><span class="sub">${esc(i.sub)}</span></div>
      <button data-act="export-chat" title="Exportar conversa">⤓</button></div>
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
  let prev = null;
  el.innerHTML = msgsOf(chat.id).map((m) => {
    let out = "";
    if (!prev || !sameDay(prev, m.created_at)) out += `<div class="day">${dayOf(m.created_at)}</div>`;
    prev = m.created_at;
    const mine = m.sender_id === p.id;
    const sender = phoneById(m.sender_id);
    out += `<div class="msg ${mine ? "out" : "in"}">${chat.kind === "group" && !mine ? `<span class="snd" style="color:hsl(${hue(sender?.name)} 70% 70%)">${esc(sender?.name || "?")}</span>` : ""}${esc(m.body)}<time>${timeOf(m.created_at)}</time></div>`;
    return out;
  }).join("");
  if (near) el.scrollTop = el.scrollHeight;
}

function newChatScreen() {
  return `<div class="head"><button data-act="zap">‹</button><div class="who"><b>Nova conversa</b></div></div>
    <div class="body"><div class="form">
      <label>Número do contato</label>
      <input id="num" inputmode="numeric" placeholder="Ex.: 91234-5678">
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

async function startChat() {
  const p = cur();
  const d = digits($("#num").value);
  const other = S.phones.find((x) => x.number === d);
  if (!other) return toast("Número não encontrado");
  if (other.id === p.id) return toast("Esse é o seu próprio número");
  let chat = S.chats.find((c) => c.kind === "dm" && memberIds(c.id).includes(p.id) && memberIds(c.id).includes(other.id));
  try { if (!chat) chat = await ensureChat("dm", null, [p.id, other.id]); } catch (e) { return toast("Erro: " + e.message); }
  openChat(chat.id);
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
  el.value = ""; S.draft = "";
  const { data, error } = await sb.from("messages").insert({ room: S.room, chat_id: S.chatId, sender_id: p.id, body }).select().single();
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
  const { error } = await sb.from("phones").update({ player_id: S.playerId }).eq("id", ph.id);
  if (error) return toast("Erro: " + error.message);
  lsSet(`zw:claim:${S.room}`, ph.id);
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
function chatText(chat) {
  const names = memberIds(chat.id).map((id) => phoneById(id)?.name || "?");
  const title = chat.kind === "group" ? `Grupo "${chat.name}" (${names.join(", ")})` : `Conversa: ${names.join(" ↔ ")}`;
  let lines = [`=== ${title} ===`], prev = null;
  for (const m of msgsOf(chat.id)) {
    if (!prev || !sameDay(prev, m.created_at)) lines.push(`\n--- ${dayOf(m.created_at)} ---`);
    prev = m.created_at;
    lines.push(`[${timeOf(m.created_at)}] ${phoneById(m.sender_id)?.name || "?"}: ${m.body}`);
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
      return download(`zapwhat-${chatInfo(chat, cur().id).name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${fileDate()}.txt`, chatText(chat));
    }
    case "export-all":
      return download(`zapwhat-todas-as-conversas-${fileDate()}.txt`, S.chats.map(chatText).join("\n\n\n") || "Nenhuma conversa.");
    case "gm-form": S.form = { mode: el.dataset.mode, id: el.dataset.id || null }; return render();
    case "gm-cancel": S.form = null; return render();
    case "gm-save": return gmSave();
    case "gm-pick": return pickImage();
    case "gm-del": return gmDelete(el.dataset.id);
    case "gm-view": S.viewId = el.dataset.id; lsSet(`zw:view:${S.room}`, S.viewId); return go("zap");
  }
});
$app.addEventListener("change", (e) => {
  if (e.target.id === "viewsel") {
    S.viewId = e.target.value || null;
    lsSet(`zw:view:${S.room}`, S.viewId);
    S.screen = S.viewId ? "zap" : "home";
    render();
  }
});
$app.addEventListener("input", (e) => {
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
  render();
  subscribe();
  updateBadge();
  setInterval(() => { const c = $("#clock"); if (c) c.textContent = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); }, 15000);
}

if (OBR.isAvailable) OBR.onReady(init);
else init();
