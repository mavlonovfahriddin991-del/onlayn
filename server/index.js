const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(cors());
app.use(express.json());

const DATA_DIR = path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const GAMES_FILE = path.join(DATA_DIR, "games.json");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, JSON.stringify([]));
if (!fs.existsSync(GAMES_FILE)) fs.writeFileSync(GAMES_FILE, JSON.stringify([]));

function readUsers() { return JSON.parse(fs.readFileSync(USERS_FILE, "utf8")); }
function saveUsers(u) { fs.writeFileSync(USERS_FILE, JSON.stringify(u, null, 2)); }
function readGames() { return JSON.parse(fs.readFileSync(GAMES_FILE, "utf8")); }
function saveGames(g) { fs.writeFileSync(GAMES_FILE, JSON.stringify(g, null, 2)); }

const onlineUsers = new Map();
const gameHpMap   = new Map();

app.post("/api/register", (req, res) => {
  const { username, emoji } = req.body;
  if (!username || username.trim().length < 3)
    return res.status(400).json({ error: "Username kamida 3 ta belgi bo'lishi kerak" });
  if (!emoji)
    return res.status(400).json({ error: "Emoji tanlang" });
  const clean = username.trim().toLowerCase();
  const users = readUsers();
  if (users.find((u) => u.username === clean))
    return res.status(409).json({ error: "Bu username band" });
  const user = { id: uuidv4(), username: clean, emoji, createdAt: new Date().toISOString(), wins: 0, losses: 0 };
  users.push(user);
  saveUsers(users);
  res.json({ success: true, user });
});

app.post("/api/login", (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: "Username kerak" });
  const clean = username.trim().toLowerCase();
  const users = readUsers();
  const user = users.find((u) => u.username === clean);
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi" });
  res.json({ success: true, user });
});

app.get("/api/stats", (req, res) => {
  const users = readUsers();
  res.json(users.map((u) => ({ username: u.username, emoji: u.emoji || "🐱", wins: u.wins, losses: u.losses }))
    .sort((a, b) => b.wins - a.wins).slice(0, 10));
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function broadcast(data, excludeWs = null) {
  const msg = JSON.stringify(data);
  for (const [, u] of onlineUsers)
    if (u.ws !== excludeWs && u.ws.readyState === WebSocket.OPEN)
      u.ws.send(msg);
}

function sendOnlineList() {
  const list = [...onlineUsers.values()].map((u) => ({
    username: u.username, emoji: u.emoji, inGame: u.inGame
  }));
  broadcast({ type: "ONLINE_LIST", users: list });
}

function sendToGame(gameId, data, excludeUser = null) {
  for (const [, u] of onlineUsers) {
    if (u.gameId === gameId && u.username !== excludeUser && u.ws.readyState === WebSocket.OPEN)
      u.ws.send(JSON.stringify(data));
  }
}

function broadcastToGame(gameId, data) {
  for (const [, u] of onlineUsers) {
    if (u.gameId === gameId && u.ws.readyState === WebSocket.OPEN)
      u.ws.send(JSON.stringify(data));
  }
}

wss.on("connection", (ws) => {
  let currentUser = null;

  ws.on("message", (rawMsg) => {
    let msg;
    try { msg = JSON.parse(rawMsg); } catch { return; }

    switch (msg.type) {
      case "JOIN": {
        const { username, emoji } = msg;
        if (onlineUsers.has(username)) {
          const old = onlineUsers.get(username);
          if (old.ws.readyState === WebSocket.OPEN) old.ws.close();
        }
        currentUser = username;
        onlineUsers.set(username, { ws, username, emoji: emoji || "🐱", inGame: false, gameId: null });
        ws.send(JSON.stringify({ type: "JOINED", username }));
        sendOnlineList();
        break;
      }

      case "INVITE": {
        const { to, mode } = msg;
        const target = onlineUsers.get(to);
        if (!target || target.inGame) {
          ws.send(JSON.stringify({ type: "INVITE_FAILED", reason: "Foydalanuvchi band yoki yo'q" }));
          return;
        }
        target.ws.send(JSON.stringify({ type: "INVITE_REQUEST", from: currentUser, mode }));
        break;
      }

      case "ACCEPT_INVITE": {
        const { from, mode } = msg;
        const challenger = onlineUsers.get(from);
        const me = onlineUsers.get(currentUser);
        if (!challenger || !me) return;

        const gameId = uuidv4();
        challenger.inGame = true; challenger.gameId = gameId;
        me.inGame = true; me.gameId = gameId;

        const gameData = {
          id: gameId, mode: mode || "pvp",
          players: [from, currentUser],
          startedAt: new Date().toISOString(),
          status: "active", winner: null,
        };
        const games = readGames(); games.push(gameData); saveGames(games);

        gameHpMap.set(gameId, { [from]: 100, [currentUser]: 100 });

        [from, currentUser].forEach((uname) => {
          const u = onlineUsers.get(uname);
          if (u) u.ws.send(JSON.stringify({
            type: "GAME_START", gameId, mode: mode || "pvp",
            opponent: uname === from ? currentUser : from,
            opponentEmoji: uname === from
              ? (onlineUsers.get(currentUser)?.emoji || "🐱")
              : (onlineUsers.get(from)?.emoji || "🐱")
          }));
        });
        sendOnlineList();
        break;
      }

      case "DECLINE_INVITE": {
        const { from } = msg;
        const challenger = onlineUsers.get(from);
        if (challenger) challenger.ws.send(JSON.stringify({ type: "INVITE_DECLINED", by: currentUser }));
        break;
      }

      case "GAME_ACTION": {
        const { gameId, action } = msg;

        if (action.kind === "HIT" && gameId) {
          const hpState = gameHpMap.get(gameId);
          if (hpState && action.target && hpState.hasOwnProperty(action.target)) {
            hpState[action.target] = Math.max(0, hpState[action.target] - action.dmg);
            broadcastToGame(gameId, { type: "HP_UPDATE", gameId, hp: { ...hpState } });
            break;
          }
        }

        sendToGame(gameId, { type: "GAME_ACTION", from: currentUser, gameId, action }, currentUser);
        break;
      }

      case "GAME_OVER": {
        const { gameId, winner, loser, mode } = msg;
        gameHpMap.delete(gameId);

        const games = readGames();
        const gi = games.findIndex((g) => g.id === gameId);
        if (gi !== -1) {
          games[gi].status = "finished";
          games[gi].winner = winner;
          games[gi].finishedAt = new Date().toISOString();
          saveGames(games);
        }
        if (mode === "pvp") {
          const users = readUsers();
          const wu = users.find((u) => u.username === winner);
          const lu = users.find((u) => u.username === loser);
          if (wu) wu.wins++;
          if (lu) lu.losses++;
          saveUsers(users);
          [winner, loser].forEach((uname) => {
            const u = onlineUsers.get(uname);
            if (u) {
              u.inGame = false; u.gameId = null;
              u.ws.send(JSON.stringify({ type: "GAME_RESULT", winner, loser, mode: "pvp" }));
            }
          });
        } else {
          for (const [, u] of onlineUsers) {
            if (u.gameId === gameId) {
              u.inGame = false; u.gameId = null;
              if (winner === "players") {
                const users = readUsers();
                const pu = users.find((x) => x.username === u.username);
                if (pu) pu.wins++;
                saveUsers(users);
              }
              u.ws.send(JSON.stringify({ type: "GAME_RESULT", winner, mode: "coop" }));
            }
          }
        }
        sendOnlineList();
        break;
      }

      default: break;
    }
  });

  ws.on("close", () => {
    if (currentUser) { onlineUsers.delete(currentUser); sendOnlineList(); }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log(`🚀 Server http://localhost:${PORT}`));