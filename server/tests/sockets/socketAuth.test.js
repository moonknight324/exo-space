import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createTestUser } from '../helpers/auth.helper.js';
import {
  createTestSocketClient,
  startTestSocketServer,
  stopTestSocketServer,
  waitForConnect
} from '../helpers/socket.helper.js';

setupMongoMemory();

describe('Sockets: Handshake Authentication', () => {
  let httpServer;
  let serverUrl;
  const clients = [];

  beforeAll(async () => {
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
  });

  it('SCK-01: connects successfully with a valid JWT access token', async () => {
    const { accessToken } = await createTestUser();
    const client = createTestSocketClient(serverUrl, {
      auth: { token: accessToken }
    });
    clients.push(client);

    await waitForConnect(client);
    expect(client.connected).toBe(true);
  });

  it('SCK-02: rejects missing token, tampered JWT, and banned user with connect_error', async () => {
    const missingClient = createTestSocketClient(serverUrl);
    clients.push(missingClient);
    await expect(waitForConnect(missingClient)).rejects.toThrow(/Missing access token/i);

    const tamperedClient = createTestSocketClient(serverUrl, {
      auth: { token: 'invalid.jwt.token' }
    });
    clients.push(tamperedClient);
    await expect(waitForConnect(tamperedClient)).rejects.toThrow(/Invalid access token/i);

    const banned = await createTestUser({ isBanned: true });
    const bannedClient = createTestSocketClient(serverUrl, {
      auth: { token: banned.accessToken }
    });
    clients.push(bannedClient);
    await expect(waitForConnect(bannedClient)).rejects.toThrow(/suspended/i);
  });
});
