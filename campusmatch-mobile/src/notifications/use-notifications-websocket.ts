/**
 * WebSocket hook for real-time notifications
 * Handles connection, heartbeat, reconnection and cleanup.
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import { useAuthStore } from '@/src/api/store/authStore';
import {
  createAuthenticatedWebSocket,
  getNotificationsWebSocketUrl,
} from '@/src/api/client';
import { emitNotificationEvent } from './notification-events';

export const useNotificationsWebSocket = () => {
  const authToken = useAuthStore((state) => state.accessToken);

  const ws = useRef<WebSocket | null>(null);
  const reconnectTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const manuallyClosed = useRef(false);
  const reconnectAttempts = useRef(0);

  const MAX_RECONNECT_ATTEMPTS = 5;
  const RECONNECT_DELAY = 3000;

  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearHeartbeat = useCallback(() => {
    if (heartbeatInterval.current) {
      clearInterval(heartbeatInterval.current);
      heartbeatInterval.current = null;
    }
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimeout.current) {
      clearTimeout(reconnectTimeout.current);
      reconnectTimeout.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (!authToken) return;

    if (
      ws.current &&
      (ws.current.readyState === WebSocket.OPEN ||
        ws.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    manuallyClosed.current = false;
    clearReconnectTimer();

    try {
      const url = getNotificationsWebSocketUrl();
      const socket = createAuthenticatedWebSocket(url, authToken);

      ws.current = socket;

      socket.onopen = () => {
        if (ws.current !== socket) {
          socket.close();
          return;
        }

        console.log('[WebSocket] Connected to notifications');

        setIsConnected(true);
        setError(null);
        reconnectAttempts.current = 0;

        clearHeartbeat();

        heartbeatInterval.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            try {
              socket.send(JSON.stringify({ type: 'ping' }));
            } catch (err) {
              console.warn('[WebSocket] Heartbeat failed', err);
            }
          }
        }, 30000);
      };

      socket.onmessage = (event) => {
        if (ws.current !== socket) return;

        try {
          const message = JSON.parse(event.data);
          emitNotificationEvent(message);
        } catch (err) {
          console.warn('[WebSocket] Failed to parse message', err);
        }
      };

      socket.onerror = () => {
        if (ws.current !== socket) return;

        // This is often followed by onclose().
        // Avoid console.error() because Expo treats it as a fatal runtime error.
        console.warn('[WebSocket] Transport error');
      };

      socket.onclose = (event) => {
        if (ws.current !== socket) return;

        ws.current = null;
        clearHeartbeat();

        setIsConnected(false);

        console.log(
          `[WebSocket] Closed (code=${event.code}, reason="${event.reason}", clean=${event.wasClean})`
        );

        if (manuallyClosed.current) {
          console.log('[WebSocket] Closed intentionally');
          return;
        }

        if (!useAuthStore.getState().accessToken) {
          console.log('[WebSocket] User logged out. Not reconnecting.');
          return;
        }

        if (reconnectAttempts.current >= MAX_RECONNECT_ATTEMPTS) {
          console.warn('[WebSocket] Maximum reconnection attempts reached.');
          setError('Unable to reconnect to notifications.');
          return;
        }

        reconnectAttempts.current++;

        const delay = RECONNECT_DELAY * reconnectAttempts.current;

        console.log(
          `[WebSocket] Reconnecting in ${delay / 1000}s (attempt ${reconnectAttempts.current}/${MAX_RECONNECT_ATTEMPTS})`
        );

        reconnectTimeout.current = setTimeout(() => {
          connect();
        }, delay);
      };
    } catch (err) {
      console.error('[WebSocket] Failed to create socket', err);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [authToken, clearHeartbeat, clearReconnectTimer]);

  const disconnect = useCallback(() => {
    manuallyClosed.current = true;

    clearReconnectTimer();
    clearHeartbeat();

    reconnectAttempts.current = 0;

    if (ws.current) {
      const socket = ws.current;
      ws.current = null;
      socket.close(1000, 'Client disconnect');
    }

    setIsConnected(false);
  }, [clearHeartbeat, clearReconnectTimer]);

  const send = useCallback((data: any) => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(data));
    } else {
      console.warn('[WebSocket] Cannot send message. Socket not connected.');
    }
  }, []);

  const markNotificationRead = useCallback(
    (notificationId: string) => {
      if (!isConnected) return;

      send({
        type: 'mark_read',
        notification_id: notificationId,
      });
    },
    [isConnected, send]
  );

  useEffect(() => {
    if (authToken) {
      connect();
    } else {
      disconnect();
    }

    return () => {
      disconnect();
    };
  }, [authToken, connect, disconnect]);

  return {
    isConnected,
    error,
    send,
    markNotificationRead,
  };
};