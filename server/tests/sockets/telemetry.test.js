import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { syncSpaceWeather } from '../../src/services/spaceSync.service.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { mockExternal } from '../setup/externalMocks.js';
import { createTestUser } from '../helpers/auth.helper.js';
import {
  createTestSocketClient,
  emitWithAck,
  startTestSocketServer,
  stopTestSocketServer,
  waitForConnect,
  waitForEvent
} from '../helpers/socket.helper.js';

setupMongoMemory();

describe('Sockets: Live Telemetry & Space Weather Alerts', () => {
  let httpServer;
  let serverUrl;
  const clients = [];

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const started = await startTestSocketServer();
    httpServer = started.httpServer;
    serverUrl = started.url;
  });

  afterEach(() => {
    while (clients.length > 0) {
      const client = clients.pop();
      client.disconnect();
    }
  });

  afterAll(async () => {
    await stopTestSocketServer(httpServer);
    vi.useRealTimers();
  });

  it('SCK-06: emits global space_weather_alert when Kp >= 5 and suppresses duplicate within 3h cooldown', async () => {
    const { accessToken } = await createTestUser();
    const client = createTestSocketClient(serverUrl, { auth: { token: accessToken } });
    clients.push(client);
    await waitForConnect(client);

    mockExternal.fetchKpReadings.mockResolvedValueOnce([
      {
        timeTag: new Date('2026-12-09T12:00:00.000Z'),
        kpIndex: 6.33,
        estimatedKp: 6.33,
        stormLevel: 'G2 Moderate'
      }
    ]);

    const alertPromise = waitForEvent(client, 'space_weather_alert');
    await syncSpaceWeather('cron');

    const alert = await alertPromise;
    expect(alert.kpIndex).toBe(6.33);
    expect(alert.stormLevel).toBe('G2 Moderate');

    // Second high-Kp sync within 3-hour cooldown must not emit a duplicate alert
    let extraAlerts = 0;
    client.on('space_weather_alert', () => {
      extraAlerts += 1;
    });

    mockExternal.fetchKpReadings.mockResolvedValueOnce([
      {
        timeTag: new Date('2026-12-09T12:15:00.000Z'),
        kpIndex: 6.67,
        estimatedKp: 6.67,
        stormLevel: 'G2 Moderate'
      }
    ]);

    await syncSpaceWeather('cron');
    await new Promise((r) => setTimeout(r, 50));
    expect(extraAlerts).toBe(0);
  });

  it('SCK-07: streams iss_telemetry to subscribed iss:live clients on subscribe and telemetry tick', async () => {
    const { accessToken } = await createTestUser();
    const client = createTestSocketClient(serverUrl, { auth: { token: accessToken } });
    clients.push(client);
    await waitForConnect(client);

    mockExternal.fetchIssPosition.mockResolvedValue({
      latitude: 42.3601,
      longitude: -71.0589,
      timestamp: 1733745600,
      source: 'open-notify'
    });

    const initialIssPromise = waitForEvent(client, 'iss_telemetry');
    const subAck = await emitWithAck(client, 'subscribe_iss');
    expect(subAck.ok).toBe(true);
    expect(subAck.subscribed).toBe(true);

    const initialPayload = await initialIssPromise;
    expect(initialPayload).toMatchObject({
      latitude: 42.3601,
      longitude: -71.0589,
      timestamp: 1733745600
    });

    // Advance fake 10s interval to verify periodic iss:live room broadcast
    const tickPromise = waitForEvent(client, 'iss_telemetry');
    await vi.advanceTimersByTimeAsync(10_000);
    const tickPayload = await tickPromise;
    expect(tickPayload).toMatchObject({
      latitude: 42.3601,
      longitude: -71.0589,
      timestamp: 1733745600
    });

    const unsubAck = await emitWithAck(client, 'unsubscribe_iss');
    expect(unsubAck).toEqual({ ok: true, subscribed: false });
  });
});
