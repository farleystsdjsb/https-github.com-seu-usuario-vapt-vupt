import type { ServerResponse } from "node:http";
import type { ServerEvent } from "../shared/types.js";

// Hub de tempo real via Server-Sent Events (equivalente simples ao realtime do Supabase).
type Listener = { userId: number; res: ServerResponse };

const listeners = new Set<Listener>();

export function subscribe(userId: number, res: ServerResponse): () => void {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(`data: ${JSON.stringify({ type: "hello" })}\n\n`);
  const listener = { userId, res };
  listeners.add(listener);
  const ping = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      /* cliente saiu */
    }
  }, 25000);
  return () => {
    clearInterval(ping);
    listeners.delete(listener);
  };
}

export function broadcast(event: ServerEvent) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const l of listeners) {
    const targeted =
      "userIds" in event
        ? event.userIds.includes(l.userId)
        : "driverId" in event
          ? event.driverId === l.userId
          : event.type === "admin_update";
    if (targeted) {
      try {
        l.res.write(payload);
      } catch {
        listeners.delete(l);
      }
    }
  }
}