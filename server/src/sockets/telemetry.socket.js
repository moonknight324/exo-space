import { getIssPosition } from '../services/spaceQuery.service.js';

const ISS_ROOM = 'iss:live';
const ISS_INTERVAL_MS = 10_000;

let issIntervalHandle = null;

/**
 * Registers ISS live-telemetry subscription events and starts the 10-second
 * cached ISS broadcast loop (active only when subscribers are connected).
 */
export function registerTelemetryHandlers(io) {
  if (!issIntervalHandle) {
    issIntervalHandle = setInterval(async () => {
      const subscriberCount = io.sockets.adapter.rooms.get(ISS_ROOM)?.size ?? 0;
      if (subscriberCount === 0) return;

      try {
        const { iss, cached, stale } = await getIssPosition();
        io.to(ISS_ROOM).emit('iss_telemetry', {
          ...iss,
          cached,
          stale
        });
      } catch {
        // Skip cycle cleanly if upstream and stale cache are both unavailable
      }
    }, ISS_INTERVAL_MS);
  }

  io.on('connection', (socket) => {
    socket.on('subscribe_iss', async (ack) => {
      await socket.join(ISS_ROOM);
      try {
        const { iss, cached, stale } = await getIssPosition();
        socket.emit('iss_telemetry', { ...iss, cached, stale });
        if (typeof ack === 'function') ack({ ok: true, subscribed: true, iss });
      } catch {
        if (typeof ack === 'function') ack({ ok: true, subscribed: true });
      }
    });

    socket.on('unsubscribe_iss', async (ack) => {
      await socket.leave(ISS_ROOM);
      if (typeof ack === 'function') ack({ ok: true, subscribed: false });
    });
  });
}

/**
 * Stops the background ISS telemetry broadcast interval on shutdown.
 */
export function stopTelemetryBroadcast() {
  if (issIntervalHandle) {
    clearInterval(issIntervalHandle);
    issIntervalHandle = null;
  }
}
