import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const fmtNum = (d) => (String(d).length === 9 ? String(d).replace(/(\d{5})(\d{4})/, "$1-$2") : d);

OBR.onReady(async () => {
  openClock().catch((e) => console.warn("relógio:", e));
  notifications().catch((e) => console.warn("avisos:", e));
});

// Relógio do mundo fixo no topo do mapa, para todos.
async function openClock() {
  const w = await OBR.viewport.getWidth();
  await OBR.popover.open({
    id: "zw-clock",
    url: "/zapwhat3/clock.html",
    width: 270,
    height: 52,
    anchorReference: "POSITION",
    anchorPosition: { left: Math.round(w / 2), top: 8 },
    anchorOrigin: { horizontal: "CENTER", vertical: "TOP" },
    transformOrigin: { horizontal: "CENTER", vertical: "TOP" },
    hidePaper: true,
    disableClickAway: true,
    marginThreshold: 0,
  });
}

// Avisa de mensagens novas quando o celular está fechado.
async function notifications() {
  if (/COLE_AQUI/.test(SUPABASE_URL)) return;
  const room = OBR.room.id;
  const pid = OBR.player.id;
  const isGM = (await OBR.player.getRole()) === "GM";
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  let count = 0;

  const phones = async () => (await sb.from("phones").select("*").eq("room", room)).data || [];
  const watched = (all) => {
    if (isGM) return all.filter((p) => p.kind === "npc");
    const mine = all.find((p) => p.kind === "player" && p.player_id === pid);
    return mine ? [mine] : [];
  };

  async function onMessage(m) {
    if (!m || m.room !== room) return;
    const all = await phones();
    const mine = watched(all);
    if (!mine.length) return;
    const members = ((await sb.from("chat_members").select("*").eq("chat_id", m.chat_id)).data || []).map((x) => x.phone_id);
    const target = mine.find((p) => members.includes(p.id) && p.id !== m.sender_id);
    if (!target) return;
    if (await OBR.action.isOpen()) return; // o próprio celular já cuida disso
    const sender = all.find((p) => p.id === m.sender_id);
    let label;
    const chat = ((await sb.from("chats").select("*").eq("room", room)).data || []).find((c) => c.id === m.chat_id);
    if (chat?.kind === "group") label = chat.name || "Grupo";
    else if (isGM) label = `${sender?.name || "?"} → ${target.name}`;
    else {
      const ct = ((await sb.from("contacts").select("*").eq("room", room)).data || []).find((c) => c.owner_id === target.id && c.target_id === m.sender_id);
      label = ct ? ct.alias : sender ? `Desconhecido · ${fmtNum(sender.number)}` : "Desconhecido";
    }
    count++;
    try { await OBR.action.setBadgeText(String(count)); } catch {}
    try { await OBR.notification.show(`💬 ${label}: ${String(m.body).slice(0, 60)}`, "DEFAULT"); } catch {}
  }

  sb.channel("zw-bg-" + room)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (pl) => onMessage(pl.new))
    .subscribe();

  // quando o celular é aberto, ele mesmo mostra o contador certo
  setInterval(async () => { try { if (await OBR.action.isOpen()) count = 0; } catch {} }, 1500);
}
