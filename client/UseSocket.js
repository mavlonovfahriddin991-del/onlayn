import { useEffect, useRef, useState } from "react";

const WS_URL = "ws://localhost:3001";

export function useSocket({ user, onGameStart, onGameResult }) {
  const wsRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) return;

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      ws.send(JSON.stringify({ type: "JOIN", username: user.username, emoji: user.emoji }));
    };

    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      if (msg.type === "GAME_START") {
        onGameStart({
          gameId: msg.gameId,
          mode: msg.mode,
          opponent: msg.opponent,
          opponentEmoji: msg.opponentEmoji,
        });
      }

      if (msg.type === "GAME_RESULT") {
        onGameResult(msg);
      }

      if (msg.type === "GAME_ACTION" || msg.type === "HP_UPDATE") {
        if (window._gameHandler) window._gameHandler(msg);
      }

      if (window._lobbyHandler) window._lobbyHandler(msg);
    };

    ws.onclose = () => setConnected(false);

    return () => ws.close();
  }, [user]);

  function send(data) {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }

  return { send, connected };
}