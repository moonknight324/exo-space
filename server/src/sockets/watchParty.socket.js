import crypto from 'node:crypto';
import { chatRatelimit } from '../config/redis.js';
import { Launch } from '../models/Launch.js';
import { User } from '../models/User.js';
import { sanitizeUserText } from '../utils/sanitize.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const MAX_MESSAGE_LENGTH = 500;

function launchRoom(launchId) {
  return `launch:${launchId}`;
}

function getRoomSize(io, room) {
  return io.sockets.adapter.rooms.get(room)?.size ?? 0;
}

function replyAck(ack, payload) {
  if (typeof ack === 'function') {
    ack(payload);
  }
}

async function launchExists(launchId) {
  const query = OBJECT_ID_REGEX.test(launchId)
    ? { $or: [{ _id: launchId }, { externalId: launchId }] }
    : { externalId: launchId };
  return Boolean(await Launch.exists(query));
}

/**
 * Registers launch watch-party room events, active watcher counts,
 * XSS sanitization, and Upstash sliding-window chat flood protection.
 */
export function registerWatchPartyHandlers(io, socket) {
  socket.on('join_watch_party', async (payload = {}, ack) => {
    try {
      const launchId = typeof payload.launchId === 'string' ? payload.launchId.trim() : '';
      if (!launchId) {
        return replyAck(ack, { ok: false, code: 'INVALID_LAUNCH_ID', message: 'launchId is required' });
      }

      const exists = await launchExists(launchId);
      if (!exists) {
        return replyAck(ack, { ok: false, code: 'LAUNCH_NOT_FOUND', message: 'Launch not found' });
      }

      const room = launchRoom(launchId);
      const alreadyInRoom = socket.rooms.has(room);
      await socket.join(room);

      if (!alreadyInRoom) {
        await User.updateOne(
          { _id: socket.user.id },
          { $inc: { 'passport.watchPartiesJoined': 1 } }
        );
      }

      const watcherCount = getRoomSize(io, room);
      io.to(room).emit('watch_party_watchers', { launchId, watcherCount });

      return replyAck(ack, { ok: true, launchId, watcherCount });
    } catch {
      return replyAck(ack, { ok: false, code: 'JOIN_FAILED', message: 'Unable to join watch party' });
    }
  });

  socket.on('leave_watch_party', async (payload = {}, ack) => {
    const launchId = typeof payload.launchId === 'string' ? payload.launchId.trim() : '';
    if (!launchId) {
      return replyAck(ack, { ok: false, code: 'INVALID_LAUNCH_ID', message: 'launchId is required' });
    }

    const room = launchRoom(launchId);
    await socket.leave(room);

    const watcherCount = getRoomSize(io, room);
    io.to(room).emit('watch_party_watchers', { launchId, watcherCount });

    return replyAck(ack, { ok: true, launchId, watcherCount });
  });

  socket.on('watch_party_message', async (payload = {}, ack) => {
    try {
      const launchId = typeof payload.launchId === 'string' ? payload.launchId.trim() : '';
      const rawContent = typeof payload.content === 'string' ? payload.content : '';
      const room = launchRoom(launchId);

      if (!launchId || !socket.rooms.has(room)) {
        return replyAck(ack, {
          ok: false,
          code: 'NOT_IN_ROOM',
          message: 'Join the watch party room before sending messages'
        });
      }

      const { success, reset } = await chatRatelimit.limit(socket.user.id);
      if (!success) {
        const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
        const errPayload = {
          code: 'CHAT_RATE_LIMIT',
          message: `Sending messages too fast. Try again in ${retryAfterSeconds}s.`
        };
        socket.emit('watch_party_error', errPayload);
        return replyAck(ack, { ok: false, ...errPayload });
      }

      const content = sanitizeUserText(rawContent).slice(0, MAX_MESSAGE_LENGTH);
      if (!content) {
        return replyAck(ack, {
          ok: false,
          code: 'EMPTY_MESSAGE',
          message: 'Message cannot be empty'
        });
      }

      const message = {
        id: crypto.randomUUID(),
        launchId,
        user: socket.user,
        content,
        timestamp: new Date().toISOString()
      };

      io.to(room).emit('new_watch_party_message', message);
      return replyAck(ack, { ok: true, message });
    } catch {
      return replyAck(ack, {
        ok: false,
        code: 'MESSAGE_FAILED',
        message: 'Failed to deliver watch party message'
      });
    }
  });

  socket.on('disconnecting', () => {
    for (const room of socket.rooms) {
      if (!room.startsWith('launch:')) continue;
      const launchId = room.slice('launch:'.length);
      const remaining = Math.max(0, getRoomSize(io, room) - 1);
      io.to(room).emit('watch_party_watchers', { launchId, watcherCount: remaining });
    }
  });
}
