import { useEffect, useState } from "react";

export default function LobbyPage({ user, send, connected, onLogout }) {
  const [users, setUsers] = useState([]);
  const [invite, setInvite] = useState(null);
  const [stats, setStats] = useState([]);
  const [tab, setTab] = useState("lobby");

  useEffect(() => {
    fetch("/api/stats").then(r=>r.json()).then(setStats).catch(()=>{});
  }, []);

  useEffect(() => {
    window._lobbyHandler = (msg) => {
      if (msg.type === "ONLINE_LIST") setUsers(msg.users);
      if (msg.type === "INVITE_REQUEST") setInvite(msg);
      if (msg.type === "INVITE_DECLINED") alert(`${msg.by} rad etdi`);
      if (msg.type === "INVITE_FAILED") alert("Foydalanuvchi band yoki yo'q");
    };
    return () => delete window._lobbyHandler;
  }, []);

  function sendInvite(to, mode) {
    send({ type: "INVITE", to, mode });
  }

  function acceptInvite() {
    send({ type: "ACCEPT_INVITE", from: invite.from, mode: invite.mode });
    setInvite(null);
  }

  function declineInvite() {
    send({ type: "DECLINE_INVITE", from: invite.from });
    setInvite(null);
  }

  return (
    <div className="lobby-container">
      <div className="lobby-header">
        <span className="lobby-title">🎮 Shooter Game</span>
        <span className="user-badge">{user.emoji} {user.username}</span>
        <span className={`conn-dot ${connected?"online":"offline"}`}>{connected?"🟢 Online":"🔴 Offline"}</span>
        <button className="logout-btn" onClick={onLogout}>Chiqish</button>
      </div>

      <div className="tab-row">
        <button className={`tab-btn ${tab==="lobby"?"active":""}`} onClick={()=>setTab("lobby")}>👥 Lobby</button>
        <button className={`tab-btn ${tab==="stats"?"active":""}`} onClick={()=>setTab("stats")}>🏆 Reyting</button>
      </div>

      {invite && (
        <div className="invite-modal">
          <div className="invite-card">
            <p><b>{invite.from}</b> sizni <b>{invite.mode==="pvp"?"PvP":"Co-op"}</b> o'yinga taklif qildi!</p>
            <div style={{display:"flex",gap:12,marginTop:16}}>
              <button className="auth-btn" onClick={acceptInvite}>✅ Qabul</button>
              <button className="auth-btn" style={{background:"#ef4444"}} onClick={declineInvite}>❌ Rad</button>
            </div>
          </div>
        </div>
      )}

      {tab === "lobby" && (
        <div className="users-list">
          <h3 style={{color:"#8b949e",marginBottom:12}}>Online foydalanuvchilar ({users.length})</h3>
          {users.filter(u=>u.username!==user.username).map(u=>(
            <div key={u.username} className="user-row">
              <span className="user-emoji">{u.emoji}</span>
              <span className="user-name">{u.username}</span>
              <span className={`status-badge ${u.inGame?"ingame":"free"}`}>{u.inGame?"🎮 O'yinda":"✅ Bo'sh"}</span>
              {!u.inGame && (
                <div style={{display:"flex",gap:8,marginLeft:"auto"}}>
                  <button className="invite-btn pvp" onClick={()=>sendInvite(u.username,"pvp")}>⚔️ PvP</button>
                  <button className="invite-btn coop" onClick={()=>sendInvite(u.username,"coop")}>🤝 Co-op</button>
                </div>
              )}
            </div>
          ))}
          {users.filter(u=>u.username!==user.username).length===0&&(
            <p style={{color:"#8b949e",textAlign:"center",padding:32}}>Hozircha boshqa foydalanuvchi yo'q</p>
          )}
        </div>
      )}

      {tab === "stats" && (
        <div className="stats-list">
          <h3 style={{color:"#8b949e",marginBottom:12}}>🏆 Top 10 O'yinchilar</h3>
          {stats.map((s,i)=>(
            <div key={s.username} className="stat-row">
              <span className="stat-rank">#{i+1}</span>
              <span className="user-emoji">{s.emoji}</span>
              <span className="user-name">{s.username}</span>
              <span style={{color:"#22c55e",marginLeft:"auto"}}>✅ {s.wins}W</span>
              <span style={{color:"#ef4444",marginLeft:12}}>❌ {s.losses}L</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}