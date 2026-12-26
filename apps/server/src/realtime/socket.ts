import type { Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { parseSeq } from "../matches/seq.js";
import type { Hub } from "./hub.js";

const MAX_FANS = 2_000;
const PING_EVERY_MS = 30_000;

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function attachWebSocket(server: Server, hub: Hub): () => void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1_024, perMessageDeflate: false });
  const alive = new WeakSet<WebSocket>();

  server.on("upgrade", (request, socket, head) => {
    socket.on("error", () => socket.destroy());

    const url = URL.parse(request.url ?? "", "http://localhost");
    if (url?.pathname !== "/ws") return refuse(socket, "404 Not Found");

    const matchId = url.searchParams.get("matchId") ?? "";
    const rawSince = url.searchParams.get("since");
    const since = rawSince === null ? null : parseSeq(rawSince);
    if (since === undefined) return refuse(socket, "400 Bad Request");
    if (!hub.has(matchId)) return refuse(socket, "404 Not Found");
    if (wss.clients.size >= MAX_FANS) return refuse(socket, "503 Service Unavailable");

    wss.handleUpgrade(request, socket, head, (ws) => {
      alive.add(ws);
      ws.on("pong", () => alive.add(ws));
      ws.on("error", () => ws.terminate());
      ws.on("close", () => hub.leave(matchId, ws));
      hub.join(matchId, ws, since);
    });
  });

  // A lost phone never says goodbye, so drop anyone who doesn't answer a ping.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, PING_EVERY_MS);

  return () => {
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.close(1001, "server restarting");
  };
}
