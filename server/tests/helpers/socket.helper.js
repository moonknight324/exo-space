import http from 'node:http';
import { io as createClient } from 'socket.io-client';
import app from '../../src/app.js';
import { closeSocketServer, initSocketServer } from '../../src/sockets/socketServer.js';

export async function startTestSocketServer() {
  const httpServer = http.createServer(app);
  const io = initSocketServer(httpServer);

  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', resolve);
  });

  const address = httpServer.address();
  const url = `http://127.0.0.1:${address.port}`;

  return { httpServer, io, url };
}

export async function stopTestSocketServer(httpServer) {
  await closeSocketServer();
  if (httpServer && httpServer.listening) {
    await new Promise((resolve) => {
      httpServer.close(resolve);
    });
  }
}

export function createTestSocketClient(url, options = {}) {
  return createClient(url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
    ...options
  });
}

export function waitForConnect(socket) {
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      cleanup();
      resolve(socket);
    };
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    };
    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
  });
}

export function waitForEvent(socket, eventName, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);

    const handler = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };

    socket.once(eventName, handler);
  });
}

export function emitWithAck(socket, eventName, payload) {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(eventName, (ack) => resolve(ack));
    } else {
      socket.emit(eventName, payload, (ack) => resolve(ack));
    }
  });
}
