// Relógio do mundo: guardado nos metadados da sala do Owlbear.
// Hora do jogo = base + (agora real - âncora) * velocidade
export const CLOCK_KEY = "com.zapwhat3/clock";

export const defaultClock = () => {
  const d = new Date();
  return {
    base: Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()),
    anchor: Date.now(),
    speed: 1,
  };
};
export const normClock = (c) =>
  c && typeof c.base === "number" && typeof c.anchor === "number" && typeof c.speed === "number" ? c : defaultClock();
export const clockNow = (c) => c.base + (Date.now() - c.anchor) * c.speed;
export const makeClock = (ms, speed) => ({ base: Math.round(ms), anchor: Date.now(), speed });

export const SPEEDS = [
  [0, "⏸ Parado"],
  [1, "▶ Tempo real (1×)"],
  [10, "⏩ 10×"],
  [60, "⏩ 60× (1 min = 1 s)"],
  [600, "⏩ 600× (10 min = 1 s)"],
];

const U = { timeZone: "UTC" };
export const fmtTime = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", ...U });
export const fmtDate = (ms) => new Date(ms).toLocaleDateString("pt-BR", U);
export const fmtDateShort = (ms) => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...U });
export const fmtDateMid = (ms) => new Date(ms).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...U });
export const fmtDateLong = (ms) => new Date(ms).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", ...U });
export const toInputDate = (ms) => new Date(ms).toISOString().slice(0, 10);
export const toInputTime = (ms) => new Date(ms).toISOString().slice(11, 16);
export const fromInputs = (d, t) => Date.parse(`${d}T${t || "00:00"}:00Z`);
