import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Launch } from '../../src/models/Launch.js';
import { User } from '../../src/models/User.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { mockLimiters } from '../setup/redisMock.js';
import { createTestUser } from '../helpers/auth.helper.js';
import { buildLaunchPayload } from '../helpers/fixtures.js';
import {
  createTestSocketClient,
  emitWithAck,
  startTestSocketServer,
  stopTestSocketServer,
  waitForConnect,
  waitForEvent
} from '../helpers/socket.helper.js';

setupMongoMemory();

describe('Sockets: Launch Watch Party Rooms', () => {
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

  it('SCK-03: joins and leaves launch room, increments watchPartiesJoined, broadcasts watcher counts', async () => {
    const user1 = await createTestUser({ username: 'watcher_one', email: 'w1@test.com' });
    const user2 = await createTestUser({ username: 'watcher_two', email: 'w2@test.com' });
    const launch = await Launch.create(buildLaunchPayload());
    const launchId = launch._id.toString();

    const client1 = createTestSocketClient(serverUrl, { auth: { token: user1.accessToken } });
    const client2 = createTestSocketClient(serverUrl, { auth: { token: user2.accessToken } });
    clients.push(client1, client2);

    await Promise.all([waitForConnect(client1), waitForConnect(client2)]);

    const join1Watcher = waitForEvent(client1, 'watch_party_watchers');
    const join1Ack = await emitWithAck(client1, 'join_watch_party', { launchId });
    expect(join1Ack).toMatchObject({ ok: true, launchId, watcherCount: 1 });
    expect(await join1Watcher).toEqual({ launchId, watcherCount: 1 });

    const join2WatcherOnClient1 = waitForEvent(client1, 'watch_party_watchers');
    const join2Ack = await emitWithAck(client2, 'join_watch_party', { launchId });
    expect(join2Ack).toMatchObject({ ok: true, launchId, watcherCount: 2 });
    expect(await join2WatcherOnClient1).toEqual({ launchId, watcherCount: 2 });

    const updatedUser1 = await User.findById(user1.userId).lean();
    expect(updatedUser1.passport.watchPartiesJoined).toBe(1);

    const leaveWatcherOnClient1 = waitForEvent(client1, 'watch_party_watchers');
    const leaveAck = await emitWithAck(client2, 'leave_watch_party', { launchId });
    expect(leaveAck).toMatchObject({ ok: true, launchId, watcherCount: 1 });
    expect(await leaveWatcherOnClient1).toEqual({ launchId, watcherCount: 1 });
  });

  it('SCK-04: broadcasts watch_party_message to room with XSS script tags stripped', async () => {
    const user1 = await createTestUser({ username: 'sender_one', email: 's1@test.com' });
    const user2 = await createTestUser({ username: 'receiver_two', email: 's2@test.com' });
    const launch = await Launch.create(buildLaunchPayload());
    const launchId = launch._id.toString();

    const client1 = createTestSocketClient(serverUrl, { auth: { token: user1.accessToken } });
    const client2 = createTestSocketClient(serverUrl, { auth: { token: user2.accessToken } });
    clients.push(client1, client2);

    await Promise.all([waitForConnect(client1), waitForConnect(client2)]);
    await emitWithAck(client1, 'join_watch_party', { launchId });
    await emitWithAck(client2, 'join_watch_party', { launchId });

    const msgPromise = waitForEvent(client2, 'new_watch_party_message');
    const sendAck = await emitWithAck(client1, 'watch_party_message', {
      launchId,
      content: '<script>alert(1)</script>Liftoff!'
    });

    expect(sendAck.ok).toBe(true);
    const received = await msgPromise;
    expect(received.launchId).toBe(launchId);
    expect(received.content).toBe('Liftoff!');
    expect(received.user.username).toBe('sender_one');
  });

  it('SCK-05: enforces 1 msg/2s flood guard by emitting watch_party_error without broadcasting', async () => {
    const user = await createTestUser({ username: 'flood_user', email: 'flood@test.com' });
    const launch = await Launch.create(buildLaunchPayload());
    const launchId = launch._id.toString();

    const client = createTestSocketClient(serverUrl, { auth: { token: user.accessToken } });
    clients.push(client);
    await waitForConnect(client);
    await emitWithAck(client, 'join_watch_party', { launchId });

    const firstAck = await emitWithAck(client, 'watch_party_message', {
      launchId,
      content: 'First telemetry check'
    });
    expect(firstAck.ok).toBe(true);

    mockLimiters.chatRatelimit.limit.mockResolvedValueOnce({
      success: false,
      limit: 1,
      remaining: 0,
      reset: Date.now() + 2000
    });

    let broadcastCount = 0;
    client.on('new_watch_party_message', () => {
      broadcastCount += 1;
    });

    const errPromise = waitForEvent(client, 'watch_party_error');
    const secondAck = await emitWithAck(client, 'watch_party_message', {
      launchId,
      content: 'Rapid flood message'
    });

    expect(secondAck.ok).toBe(false);
    expect(secondAck.code).toBe('CHAT_RATE_LIMIT');

    const errPayload = await errPromise;
    expect(errPayload.code).toBe('CHAT_RATE_LIMIT');
    expect(broadcastCount).toBe(0);
  });
});
