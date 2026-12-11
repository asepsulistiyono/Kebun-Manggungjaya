import type { Response } from 'express';

export interface RealtimeEvent {
  type: 'order_new' | 'order_updated' | 'inventory_updated' | 'notification_new' | 'settings_updated';
  payload: Record<string, unknown>;
  timestamp: string;
}

const sseClients = new Set<Response>();

export function registerSseClient(res: Response) {
  sseClients.add(res);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function broadcastEvent(
  type: RealtimeEvent['type'],
  payload: Record<string, unknown>
) {
  const event: RealtimeEvent = {
    type,
    payload,
    timestamp: new Date().toISOString(),
  };
  const data = `event: ${type}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}
