import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { registerWatchPartyHandlers } from './watchParty.socket.js';
import { registerTelemetryHandlers, stopTelemetryBroadcast } from './telemetry.socket.js';

let ioInstance = null;

function extractHandshakeToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.startsWith('Bearer ') ? authToken.slice(7).trim() : authToken.trim();
  }

  const header = socket.handshake.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim() || null;
  }

  return null;
}

/**
 * Attaches Socket.io to the HTTP server with JWT handshake authentication
 * and registers watch-party and live telemetry handlers.
 */
export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      credentials: true
    }
  });

  io.use(async (socket, next) => {
    try {
      const token = extractHandshakeToken(socket);
      if (!token) {
        return next(new Error('UNAUTHORIZED: Missing access token'));
      }

      const decoded = verifyAccessToken(token);
      const user = await User.findById(decoded.sub)
        .select('username email role isBanned')
        .lean();

      if (!user) {
        return next(new Error('UNAUTHORIZED: User account no longer exists'));
      }

      if (user.isBanned) {
        return next(new Error('FORBIDDEN: Account has been suspended'));
      }

      socket.user = {
        id: user._id.toString(),
        username: user.username,
        role: user.role
      };

      return next();
    } catch (err) {
      const msg =
        err?.name === 'TokenExpiredError'
          ? 'UNAUTHORIZED: Access token has expired'
          : 'UNAUTHORIZED: Invalid access token';
      return next(new Error(msg));
    }
  });

  registerTelemetryHandlers(io);

  io.on('connection', (socket) => {
    registerWatchPartyHandlers(io, socket);
  });

  ioInstance = io;
  console.info('[SOCKET] Socket.io server initialized');
  return io;
}

/**
 * Returns the active Socket.io server instance (if initialized).
 */
export function getIO() {
  return ioInstance;
}

/**
 * Emits a global space weather geomagnetic storm alert when Kp >= 5.
 */
export function emitSpaceWeatherAlert(payload) {
  if (!ioInstance) return false;
  ioInstance.emit('space_weather_alert', payload);
  return true;
}

/**
 * Gracefully closes Socket.io and clears background telemetry timers.
 */
export async function closeSocketServer() {
  stopTelemetryBroadcast();
  if (ioInstance) {
    await ioInstance.close();
    ioInstance = null;
  }
}
