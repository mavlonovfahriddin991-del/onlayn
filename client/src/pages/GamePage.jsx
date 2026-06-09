import { useEffect, useRef, useState, useCallback } from "react";

const W = 800, H = 500;
const P_W = 36, P_H = 36;
const MAX_HP = 100;
const WAVE_ENEMY_BASE = 4;

const WEAPONS = [
  { name:"Pistol",        dmg:10, rate:600,  spd:9,  col:"#fff",   bs:5,  spread:0,   auto:false },
  { name:"SMG",           dmg:7,  rate:120,  spd:10, col:"#ffe066",bs:4,  spread:0.1, auto:true  },
  { name:"AK-47",         dmg:14, rate:150,  spd:11, col:"#f97316",bs:5,  spread:0.08,auto:true  },
  { name:"Shotgun",       dmg:20, rate:800,  spd:8,  col:"#fb923c",bs:6,  spread:0.3, auto:false, pellets:5 },
  { name:"Sniper",        dmg:50, rate:1200, spd:18, col:"#38bdf8",bs:4,  spread:0,   auto:false },
  { name:"Rocket",        dmg:60, rate:2000, spd:6,  col:"#ef4444",bs:10, spread:0,   auto:false },
  { name:"Laser",         dmg:8,  rate:50,   spd:15, col:"#a855f7",bs:3,  spread:0,   auto:true  },
  { name:"Plasma",        dmg:25, rate:400,  spd:7,  col:"#22d3ee",bs:8,  spread:0.05,auto:false },
  { name:"Flamethrower",  dmg:5,  rate:80,   spd:5,  col:"#f97316",bs:7,  spread:0.4, auto:true  },
  { name:"Grenade Launcher",dmg:55,rate:1500,spd:5,  col:"#84cc16",bs:9,  spread:0.1, auto:false },
  ...Array.from({length:90},(_,i)=>{
    const tiers=["Mk2","Mk3","Pro","Elite","Ultra","Hyper","Nano","Plasma","Dark","Ghost"];
    const bases=["Blaster","Cannon","Rifle","Pistol","SMG","Launcher","Shotgun","Sniper","Laser","Beam"];
    const t=tiers[Math.floor(i/10)%10], b=bases[i%10];
    return {
      name:`${t} ${b} ${i+11}`,
      dmg: 8+Math.floor(i*0.6),
      rate: 100+Math.floor(i*12)%1100,
      spd: 6+Math.floor(i*0.15),
      col: `hsl(${(i*37)%360},90%,60%)`,
      bs: 4+Math.floor(i*0.06),
      spread: (i%5)*0.05,
      auto: i%3===0
    };
  })
];

function randomWeapon() { return WEAPONS[Math.floor(Math.random()*WEAPONS.length)]; }

function createEnemy(x, y, tier=0) {
  return {
    id: Math.random().toString(36).slice(2),
    x, y, w:34, h:34,
    hp: 40 + tier*15, maxHp: 40 + tier*15,
    speed: 1.5 + tier*0.3, vx:0, vy:0,
    lastShot:0, fireRate: 1800 - tier*80,
    alive: true, color: `hsl(${(tier*40)%360},80%,55%)`
  };
}

function spawnWaveEnemies(wave) {
  const count = WAVE_ENEMY_BASE + wave*2;
  return Array.from({length:count},()=>{
    const side = Math.random()<0.5;
    return createEnemy(side ? -50 : W+50, 50 + Math.random()*(H-100), Math.min(wave-1, 5));
  });
}

export default function GamePage({ gameInfo, user, onGameEnd }) {
  const canvasRef = useRef(null);
  const stateRef  = useRef(null);
  const animRef   = useRef(null);
  const keysRef   = useRef({});
  const lastShotRef = useRef(0);
  const [result, setResult] = useState(null);
  const [hud, setHud] = useState({ myHp:MAX_HP, enemyHp:MAX_HP, weapon:"", wave:1, kills:0 });

  const { gameId, opponent, opponentEmoji, mode, send } = gameInfo;
  const isPvP = mode === "pvp";

  const initState = useCallback(() => {
    const myWeapon = randomWeapon();
    const enWeapon = randomWeapon();
    return {
      me:    { x:80, y:H/2-P_H/2, hp:MAX_HP, facing:1, weapon:myWeapon, bullets:[] },
      enemy: { x:W-80-P_W, y:H/2-P_H/2, hp:MAX_HP, facing:-1, weapon:enWeapon, bullets:[], name:opponent, emoji:opponentEmoji },
      aiEnemies: isPvP ? [] : spawnWaveEnemies(1),
      wave:1, kills:0, coopBullets:[], gameOver:false,
    };
  }, [isPvP, opponent, opponentEmoji]);

  useEffect(() => {
    const state = initState();
    stateRef.current = state;
    setHud({ myHp:MAX_HP, enemyHp:MAX_HP, weapon:state.me.weapon.name, wave:1, kills:0 });

    const onKeyDown = (e) => { keysRef.current[e.code] = true; };
    const onKeyUp   = (e) => { keysRef.current[e.code] = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    const onShoot = (e) => { if (e.code==="Space") { e.preventDefault(); tryShoot(); } };
    window.addEventListener("keydown", onShoot);

    // ── WebSocket xabarlarni qabul qilish ─────────────────────────────────
    window._gameHandler = (msg) => {
      const s = stateRef.current;
      if (!s || msg.gameId !== gameId) return;

      // HP_UPDATE — server dan real-time HP sinxronizatsiyasi
      if (msg.type === "HP_UPDATE") {
        s.me.hp    = msg.hp[user.username] ?? s.me.hp;
        s.enemy.hp = msg.hp[opponent]      ?? s.enemy.hp;
        checkPvpOver(s);
        return;
      }

      const { action } = msg;
      if (!action) return;

      if (action.kind === "MOVE") {
        s.enemy.x = action.x; s.enemy.y = action.y; s.enemy.facing = action.facing;
      }
      if (action.kind === "SHOOT") {
        if (isPvP) s.enemy.bullets.push({ ...action.bullet, fromEnemy:true });
        else { s.coopBullets = s.coopBullets || []; s.coopBullets.push({ ...action.bullet }); }
      }
      if (action.kind === "COOP_ENEMY_HIT") {
        const en = s.aiEnemies.find(e => e.id === action.id);
        if (en) { en.hp -= action.dmg; if(en.hp<=0) en.alive=false; }
      }
    };

    const canvas = canvasRef.current;
    let lastPosSent = "";

    function tryShoot() {
      const s = stateRef.current;
      if (!s || s.gameOver) return;
      const now = Date.now();
      const w = s.me.weapon;
      if (now - lastShotRef.current < w.rate) return;
      lastShotRef.current = now;
      const pellets = w.pellets || 1;
      for (let p=0; p<pellets; p++) {
        const angle = (Math.random()-0.5)*w.spread*2;
        const bullet = {
          x: s.me.x + (s.me.facing>0 ? P_W : 0),
          y: s.me.y + P_H/2,
          dx: Math.cos(angle)*w.spd * s.me.facing,
          dy: Math.sin(angle)*w.spd,
          dmg: w.dmg, col: w.col, r: w.bs,
          id: Math.random().toString(36).slice(2)
        };
        s.me.bullets.push(bullet);
        send({ type:"GAME_ACTION", gameId, action:{ kind:"SHOOT", bullet:{ ...bullet, dx:-bullet.dx } } });
      }
    }

    const autoInterval = setInterval(()=>{
      const s = stateRef.current;
      if (s && !s.gameOver && s.me.weapon.auto) tryShoot();
    }, 50);

    function checkPvpOver(s) {
      if (s.gameOver) return;
      if (s.enemy.hp<=0) { s.gameOver=true; endGame(user.username, opponent, "pvp"); }
      else if (s.me.hp<=0) { s.gameOver=true; endGame(opponent, user.username, "pvp"); }
    }

    function checkCoopOver(s) {
      if (s.gameOver) return;
      if (s.me.hp<=0) { s.gameOver=true; endGame("enemies","players","coop"); return; }
      if (s.aiEnemies.every(e=>!e.alive)) {
        const nextWave = s.wave+1;
        s.wave = nextWave;
        s.aiEnemies = spawnWaveEnemies(nextWave);
        if (nextWave%3===0) {
          s.me.weapon = randomWeapon();
          send({ type:"GAME_ACTION", gameId, action:{ kind:"WEAPON_CHANGE", weapon:s.me.weapon.name } });
        }
        setHud(h=>({ ...h, wave:nextWave, weapon:s.me.weapon.name }));
      }
    }

    function updateAI(s) {
      const now = Date.now();
      const targets = [{x:s.me.x+P_W/2,y:s.me.y+P_H/2},{x:s.enemy.x+P_W/2,y:s.enemy.y+P_H/2}];
      s.aiEnemies.forEach(en=>{
        if (!en.alive) return;
        let best=targets[0], bestDist=Infinity;
        targets.forEach(t=>{ const d=Math.hypot(t.x-en.x,t.y-en.y); if(d<bestDist){bestDist=d;best=t;} });
        const dx=best.x-en.x, dy=best.y-en.y, dist=Math.hypot(dx,dy)||1;
        if(dist>120){ en.vx=(dx/dist)*en.speed; en.vy=(dy/dist)*en.speed; }
        else { en.vx*=0.8; en.vy*=0.8; }
        en.x=Math.max(0,Math.min(W-en.w,en.x+en.vx));
        en.y=Math.max(0,Math.min(H-en.h,en.y+en.vy));
        en.facing=dx>0?1:-1;
        if(now-en.lastShot>en.fireRate&&dist<350){
          en.lastShot=now;
          const myDist=Math.hypot((s.me.x+P_W/2)-en.x,(s.me.y+P_H/2)-en.y);
          const enDist=Math.hypot((s.enemy.x+P_W/2)-en.x,(s.enemy.y+P_H/2)-en.y);
          if(myDist<enDist) s.me.hp=Math.max(0,s.me.hp-8);
          else s.enemy.hp=Math.max(0,s.enemy.hp-8);
        }
      });
    }

    function loop() {
      const s = stateRef.current;
      if (!s) return;
      const keys = keysRef.current;
      let moved=false;
      const spd=4;
      if((keys.ArrowLeft||keys.KeyA)&&s.me.x>0)      { s.me.x-=spd; s.me.facing=-1; moved=true; }
      if((keys.ArrowRight||keys.KeyD)&&s.me.x<W-P_W) { s.me.x+=spd; s.me.facing=1;  moved=true; }
      if((keys.ArrowUp||keys.KeyW)&&s.me.y>0)        { s.me.y-=spd; moved=true; }
      if((keys.ArrowDown||keys.KeyS)&&s.me.y<H-P_H)  { s.me.y+=spd; moved=true; }
      if(moved){
        const k=`${s.me.x},${s.me.y},${s.me.facing}`;
        if(k!==lastPosSent){ lastPosSent=k; send({type:"GAME_ACTION",gameId,action:{kind:"MOVE",x:s.me.x,y:s.me.y,facing:s.me.facing}}); }
      }

      ["me","enemy"].forEach(who=>{
        s[who].bullets=s[who].bullets.filter(b=>{ b.x+=b.dx; b.y+=b.dy; return b.x>-20&&b.x<W+20&&b.y>-20&&b.y<H+20; });
      });
      if(s.coopBullets) s.coopBullets=s.coopBullets.filter(b=>{ b.x+=b.dx; b.y+=b.dy; return b.x>-20&&b.x<W+20; });

      if(isPvP){
        // Mening o'qlarim raqibga tegadimi → serverga HIT yuborish (target: opponent)
        s.me.bullets=s.me.bullets.filter(b=>{
          const hit=b.x>s.enemy.x&&b.x<s.enemy.x+P_W&&b.y>s.enemy.y&&b.y<s.enemy.y+P_H;
          if(hit) send({type:"GAME_ACTION",gameId,action:{kind:"HIT",target:opponent,dmg:b.dmg}});
          return !hit;
        });
        // Raqibning o'qlari menga tegadimi → serverga HIT yuborish (target: men)
        s.enemy.bullets=s.enemy.bullets.filter(b=>{
          const hit=b.x>s.me.x&&b.x<s.me.x+P_W&&b.y>s.me.y&&b.y<s.me.y+P_H;
          if(hit) send({type:"GAME_ACTION",gameId,action:{kind:"HIT",target:user.username,dmg:b.dmg}});
          return !hit;
        });
      } else {
        updateAI(s);
        s.me.bullets=s.me.bullets.filter(b=>{
          let hit=false;
          s.aiEnemies.forEach(en=>{
            if(!en.alive||hit) return;
            if(b.x>en.x&&b.x<en.x+en.w&&b.y>en.y&&b.y<en.y+en.h){
              hit=true; en.hp-=b.dmg;
              if(en.hp<=0){ en.alive=false; s.kills=(s.kills||0)+1;
                send({type:"GAME_ACTION",gameId,action:{kind:"COOP_ENEMY_HIT",id:en.id,dmg:en.hp+b.dmg}});
              }
            }
          });
          return !hit;
        });
        if(s.coopBullets){
          s.coopBullets=s.coopBullets.filter(b=>{
            let hit=false;
            s.aiEnemies.forEach(en=>{
              if(!en.alive||hit) return;
              if(b.x>en.x&&b.x<en.x+en.w&&b.y>en.y&&b.y<en.y+en.h){ hit=true; en.hp-=b.dmg||8; if(en.hp<=0) en.alive=false; }
            });
            return !hit;
          });
        }
        checkCoopOver(s);
      }

      const ctx=canvas.getContext("2d");
      ctx.clearRect(0,0,W,H);
      ctx.fillStyle="#0d1117"; ctx.fillRect(0,0,W,H);
      ctx.strokeStyle="rgba(255,255,255,0.03)";
      for(let x=0;x<W;x+=50){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
      for(let y=0;y<H;y+=50){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}

      drawPlayer(ctx,s.me,user.username,user.emoji,s.me.weapon.col);
      drawPlayer(ctx,s.enemy,s.enemy.name||opponent,s.enemy.emoji||opponentEmoji,"#ff4d4d");
      s.me.bullets.forEach(b=>drawBullet(ctx,b));
      s.enemy.bullets.forEach(b=>drawBullet(ctx,b));
      if(s.coopBullets) s.coopBullets.forEach(b=>drawBullet(ctx,b));
      if(!isPvP) s.aiEnemies.forEach(en=>{ if(en.alive) drawEnemy(ctx,en); });

      if(isPvP){
        drawHpBar(ctx,s.me.hp,MAX_HP,10,10,W/2-20,`${user.emoji}${user.username}`,s.me.weapon.col);
        drawHpBar(ctx,s.enemy.hp,MAX_HP,W/2+20,10,W-10,`${s.enemy.emoji||""}${opponent}`,"#ff4d4d");
      } else {
        drawHpBar(ctx,s.me.hp,MAX_HP,10,10,W/2-20,`${user.emoji}${user.username}`,s.me.weapon.col);
        drawHpBar(ctx,s.enemy.hp,MAX_HP,W/2+20,10,W-10,`${opponentEmoji}${opponent}`,"#a855f7");
        ctx.fillStyle="#fff"; ctx.font="bold 14px monospace"; ctx.textAlign="center";
        ctx.fillText(`🌊 ${s.wave}-to'lqin  |  💀 ${s.kills||0} ta dushman`,W/2,H-12);
        ctx.textAlign="left";
      }
      ctx.fillStyle="rgba(255,255,255,0.5)"; ctx.font="11px monospace";
      ctx.fillText(`🔫 ${s.me.weapon.name}  |  WASD harakat  SPACE o'q`,10,H-12);

      setHud(h=>({...h,myHp:s.me.hp,enemyHp:s.enemy.hp,weapon:s.me.weapon.name,wave:s.wave||1,kills:s.kills||0}));
      animRef.current=requestAnimationFrame(loop);
    }

    animRef.current=requestAnimationFrame(loop);

    return ()=>{
      cancelAnimationFrame(animRef.current);
      clearInterval(autoInterval);
      window.removeEventListener("keydown",onKeyDown);
      window.removeEventListener("keyup",onKeyUp);
      window.removeEventListener("keydown",onShoot);
      delete window._gameHandler;
    };
  }, [gameId, opponent, opponentEmoji, isPvP, mode, send, user.username, user.emoji, initState]);

  function endGame(winner, loser, gameMode) {
    cancelAnimationFrame(animRef.current);
    stateRef.current = null;
    send({ type:"GAME_OVER", gameId, winner, loser, mode:gameMode });
    const isWinner = gameMode==="coop" ? winner==="players" : winner===user.username;
    setResult({ winner, loser, isWinner, mode:gameMode });
  }

  function drawPlayer(ctx, p, name, emoji, accentCol) {
    ctx.shadowBlur=12; ctx.shadowColor=accentCol;
    ctx.fillStyle=accentCol;
    ctx.beginPath(); ctx.roundRect(p.x,p.y,P_W,P_H,8); ctx.fill();
    ctx.shadowBlur=0;
    ctx.fillStyle="#0d1117";
    ctx.beginPath(); ctx.arc(p.x+(p.facing>0?P_W-8:8),p.y+12,4,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#888";
    ctx.fillRect(p.facing>0?p.x+P_W:p.x-12,p.y+P_H/2-3,12,6);
    ctx.fillStyle="#fff"; ctx.font="bold 11px monospace"; ctx.textAlign="center";
    ctx.fillText(`${emoji}${name}`,p.x+P_W/2,p.y-6);
    ctx.textAlign="left";
  }

  function drawBullet(ctx, b) {
    ctx.shadowBlur=8; ctx.shadowColor=b.col||"#fff";
    ctx.fillStyle=b.col||"#fff";
    ctx.beginPath(); ctx.arc(b.x,b.y,b.r||5,0,Math.PI*2); ctx.fill();
    ctx.shadowBlur=0;
  }

  function drawEnemy(ctx, en) {
    ctx.shadowBlur=10; ctx.shadowColor=en.color;
    ctx.fillStyle=en.color;
    ctx.beginPath(); ctx.roundRect(en.x,en.y,en.w,en.h,6); ctx.fill();
    ctx.shadowBlur=0;
    ctx.fillStyle="#0d1117";
    ctx.beginPath(); ctx.arc(en.x+8,en.y+12,4,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(en.x+en.w-8,en.y+12,4,0,Math.PI*2); ctx.fill();
    const pct=en.hp/en.maxHp;
    ctx.fillStyle="rgba(0,0,0,0.5)"; ctx.fillRect(en.x,en.y-8,en.w,5);
    ctx.fillStyle=pct>0.5?"#22c55e":pct>0.25?"#eab308":"#ef4444";
    ctx.fillRect(en.x,en.y-8,en.w*pct,5);
  }

  function drawHpBar(ctx, hp, max, x1, y, x2, label, col) {
    const w=x2-x1, pct=Math.max(0,hp)/max;
    ctx.fillStyle="rgba(255,255,255,0.08)"; ctx.fillRect(x1,y,w,14);
    ctx.fillStyle=pct>0.5?col:pct>0.25?"#eab308":"#ef4444";
    ctx.fillRect(x1,y,w*pct,14);
    ctx.fillStyle="#fff"; ctx.font="bold 11px monospace"; ctx.textAlign="center";
    ctx.fillText(`${label}: ${Math.max(0,hp)} HP`,x1+w/2,y+11);
    ctx.textAlign="left";
  }

  if (result) {
    const isCoop = result.mode==="coop";
    const msg = isCoop ? (result.winner==="players"?"🎉 G'ALABA!":"💀 MAG'LUBIYAT!") : (result.isWinner?"🏆 G'ALABA!":"💀 MAG'LUBIYAT");
    const sub = isCoop ? (result.winner==="players"?"Ikkalangiz ham qahramonlik ko'rsatdingiz!":"Dushmanlar sizni yengdi!") : (result.isWinner?"Zo'r! Raqibingni yengding!":`${result.winner} g'olib bo'ldi`);
    return (
      <div className="result-screen">
        <div className="result-card">
          <div style={{fontSize:80,marginBottom:16}}>{result.isWinner||result.winner==="players"?"🏆":"💀"}</div>
          <h1 className={result.isWinner||result.winner==="players"?"win-text":"lose-text"}>{msg}</h1>
          <p style={{color:"#8b949e",marginBottom:32,fontSize:18}}>{sub}</p>
          <button className="auth-btn" onClick={onGameEnd}>Lobbyga qaytish</button>
        </div>
      </div>
    );
  }

  return (
    <div className="game-screen">
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas" tabIndex={0} />
    </div>
  );
}