import { useState } from "react";

const EMOJIS = ["🐱","🐶","🦊","🐸","🐼","🦁","🐯","🐺","🦄","🐲",
                "👻","🤖","👽","🎃","🦸","🧙","🥷","🎯","🔥","⚡"];

export default function AuthPage({ onLogin }) {
  const [tab, setTab] = useState("login");
  const [username, setUsername] = useState("");
  const [emoji, setEmoji] = useState("🐱");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setError(""); setLoading(true);
    try {
      const url = tab === "login" ? "/api/login" : "/api/register";
      const body = tab === "login" ? { username } : { username, emoji };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error); return; }
      onLogin(data.user);
    } catch {
      setError("Server bilan bog'lanib bo'lmadi");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1 className="auth-title">🎮 Shooter Game</h1>
        <div className="tab-row">
          <button className={`tab-btn ${tab==="login"?"active":""}`} onClick={()=>setTab("login")}>Kirish</button>
          <button className={`tab-btn ${tab==="register"?"active":""}`} onClick={()=>setTab("register")}>Ro'yxatdan o'tish</button>
        </div>

        <input
          className="auth-input"
          placeholder="Username"
          value={username}
          onChange={e=>setUsername(e.target.value)}
          onKeyDown={e=>e.key==="Enter"&&handleSubmit()}
        />

        {tab === "register" && (
          <div className="emoji-picker">
            <p style={{color:"#8b949e",marginBottom:8}}>Emoji tanlang:</p>
            <div className="emoji-grid">
              {EMOJIS.map(em=>(
                <button
                  key={em}
                  className={`emoji-btn ${emoji===em?"selected":""}`}
                  onClick={()=>setEmoji(em)}
                >{em}</button>
              ))}
            </div>
          </div>
        )}

        {error && <p className="error-msg">{error}</p>}

        <button className="auth-btn" onClick={handleSubmit} disabled={loading}>
          {loading ? "Yuklanmoqda..." : tab==="login" ? "Kirish" : "Ro'yxatdan o'tish"}
        </button>
      </div>
    </div>
  );
}