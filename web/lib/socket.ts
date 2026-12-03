import { io, type Socket } from 'socket.io-client';
import { API_URL } from './api';
import { getAccessToken, refreshAccessToken } from './auth';

/**
 * Singleton Socket.IO client. Authenticated via the JWT access token in the
 * handshake (`auth.token`) — anonymous users get a rejected socket, so callers
 * must catch and fall back to a static view.
 *
 * The handshake reads the current token at each connection attempt.
 */
let socket: Socket | null = null;
let listeningForLogout = false;

async function handshakeToken(): Promise<string | null> {
  const token = getAccessToken();
  if (!token) return null;
  try {
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(encoded)) as { exp?: unknown };
    if (typeof payload.exp === 'number' && payload.exp * 1_000 <= Date.now() + 30_000) {
      return refreshAccessToken();
    }
  } catch {
    // Signature and claim validation remain the responsibility of the API.
  }
  return token;
}

export async function getBoardSocket(): Promise<Socket> {
  const token = getAccessToken();
  if (!token) {
    throw new Error('Not signed in — live updates unavailable');
  }
  if (socket?.connected) {
    return socket;
  }
  if (socket) {
    socket.connect();
    return socket;
  }
  if (!listeningForLogout) {
    window.addEventListener('tb:auth', (event) => {
      if ((event as CustomEvent<{ event?: string }>).detail?.event === 'logout') {
        socket?.disconnect();
        socket = null;
      }
    });
    listeningForLogout = true;
  }
  socket = io(API_URL, {
    auth: (done) => { void handshakeToken().then((value) => done({ token: value })); },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: 5,
  });
  return socket;
}
