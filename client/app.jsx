import { useState } from "react";
import AuthPage from "./pages/AuthPage";
import LobbyPage from "./pages/LobbyPage";
import GamePage from "./pages/GamePage";
import { useSocket } from "./hooks/useSocket";

export default function App() {
  const [user, setUser] = useState(null);
  const [page, setPage] = useState("auth");
  const [gameInfo, setGameInfo] = useState(null);

  const { send, connected } = useSocket({
    user,
    onGameStart: (info) => {
      setGameInfo(info);
      setPage("game");
    },
    onGameResult: () => {
      setPage("lobby");
      setGameInfo(null);
    },
  });

  if (page === "auth") {
    return <AuthPage onLogin={(u) => { setUser(u); setPage("lobby"); }} />;
  }

  if (page === "game" && gameInfo) {
    return (
      <GamePage
        gameInfo={{ ...gameInfo, send }}
        user={user}
        onGameEnd={() => { setPage("lobby"); setGameInfo(null); }}
      />
    );
  }

  return (
    <LobbyPage
      user={user}
      send={send}
      connected={connected}
      onLogout={() => { setUser(null); setPage("auth"); }}
    />
  );
}