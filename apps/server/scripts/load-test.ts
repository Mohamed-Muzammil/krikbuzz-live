// Pretends to be many fans on a running server, some with a bad connection.
// Checks that every fan gets every ball once, in order, and how fast.
//
//   npm run load-test -- ws://localhost:3000 50 40
//                        address             fans seconds
import { WebSocket } from "ws";

const [address = "ws://localhost:3000", fanCount = "50", seconds = "40"] = process.argv.slice(2);

const fans = Array.from({ length: Number(fanCount) }, () => ({ seqs: [] as number[], ws: null as WebSocket | null, drops: 0 }));
const firstSeen = new Map<number, number>(); // seq -> when the first fan got it
const delays: number[] = []; // server time to fan, before correcting for the clocks
let bestPing = Infinity;
let clockGap = 0; // how far the server's clock is ahead of ours, from the fastest ping
const spreads: number[] = []; // first fan to this fan. Needs no clock match
let problems = 0;
let stopping = false;

function connect(fan: (typeof fans)[number]) {
  const last = fan.seqs.at(-1);
  const ws = new WebSocket(`${address}/ws?matchId=demo${last ? `&since=${last}` : ""}`);
  fan.ws = ws;
  let liveAfter = Infinity;
  let serverTime = 0;
  let gotStateAt = 0;
  let pingedAt = 0;
  ws.on("open", () => {
    pingedAt = Date.now();
    ws.ping();
  });
  ws.on("pong", () => {
    const ping = Date.now() - pingedAt;
    if (!serverTime || ping >= bestPing) return;
    bestPing = ping;
    clockGap = serverTime + ping / 2 - gotStateAt;
  });
  ws.on("message", (data) => {
    if (fan.ws !== ws) return;
    const now = Date.now();
    const message = JSON.parse(String(data));
    if (message.type === "state") {
      liveAfter = message.lastSeq;
      serverTime = Date.parse(message.serverTime);
      gotStateAt = now;
    }
    if (message.type !== "ball") return;
    const previous = fan.seqs.at(-1);
    if (previous && message.seq !== previous + 1) problems += 1;
    fan.seqs.push(message.seq);
    if (message.seq > liveAfter) {
      if (!firstSeen.has(message.seq)) firstSeen.set(message.seq, now);
      spreads.push(now - firstSeen.get(message.seq)!);
      delays.push(now - Date.parse(message.emittedAt));
    }
  });
  ws.on("close", () => {
    if (!stopping && fan.ws === ws) setTimeout(() => connect(fan), 500);
  });
  ws.on("error", () => {});
}

fans.forEach(connect);

// Every second, cut a few fans off for 3 to 6 seconds, so they really miss balls.
const cutter = setInterval(() => {
  for (const fan of fans) {
    if (!fan.ws || Math.random() > 0.05) continue;
    const ws = fan.ws;
    fan.ws = null;
    fan.drops += 1;
    ws.terminate();
    setTimeout(() => !stopping && connect(fan), 3_000 + Math.random() * 3_000);
  }
}, 1_000);

setTimeout(() => clearInterval(cutter), (Number(seconds) - 10) * 1_000);
setTimeout(() => {
  stopping = true;
  const lasts = fans.map((fan) => fan.seqs.at(-1) ?? 0);
  const newest = Math.max(...lasts);
  const behind = lasts.filter((seq) => seq < newest).length;
  const real = delays.map((delay) => Math.round(delay + clockGap));
  const p = (list: number[], part: number) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * part)] ?? NaN;
  console.log(`${fans.length} fans, ${firstSeen.size} live balls, ${fans.reduce((n, f) => n + f.drops, 0)} lost connections`);
  console.log(`missed, repeated or out of order: ${problems}, fans behind at the end: ${behind}`);
  console.log(`server to fan:      half under ${p(real, 0.5)} ms, 99% under ${p(real, 0.99)} ms, worst ${p(real, 1)} ms (clock gap ${Math.round(clockGap)} ms corrected)`);
  console.log(`first to last fan:  99% under ${p(spreads, 0.99)} ms, worst ${p(spreads, 1)} ms`);
  process.exit(problems || behind || firstSeen.size === 0 || bestPing === Infinity || p(real, 1) > 1_000 ? 1 : 0);
}, Number(seconds) * 1_000);
