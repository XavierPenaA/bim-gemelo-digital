/**
 * Cliente WebSocket para suscripción a la telemetría en tiempo real
 */
export function createTelemetrySocket(onMessage, onStatusChange) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  // Si estamos en desarrollo y el puerto es 5173, usamos el proxy o conectamos a 8000
  const socketUrl = import.meta.env.VITE_WS_URL || `${protocol}//${host}/ws/telemetry`;

  let ws = null;
  let isClosedExplicitly = false;
  let retryTimeout = null;

  function connect() {
    try {
      ws = new WebSocket(socketUrl);

      ws.onopen = () => {
        if (onStatusChange) onStatusChange('connected');
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (onMessage) onMessage(data);
        } catch (e) {
          console.error('Error parseando JSON de telemetría:', e);
        }
      };

      ws.onerror = () => {
        if (onStatusChange) onStatusChange('error');
      };

      ws.onclose = () => {
        if (onStatusChange) onStatusChange('disconnected');
        if (!isClosedExplicitly) {
          retryTimeout = setTimeout(connect, 2000);
        }
      };
    } catch (err) {
      console.error('Error iniciando WebSocket:', err);
      if (onStatusChange) onStatusChange('error');
      retryTimeout = setTimeout(connect, 3000);
    }
  }

  connect();

  return {
    sendHour: (hour) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(`hour:${hour}`);
      }
    },
    close: () => {
      isClosedExplicitly = true;
      if (retryTimeout) clearTimeout(retryTimeout);
      if (ws) ws.close();
    }
  };
}
