// שרת משחק זיהוי שירים: בלי תלויות חיצוניות
const http = require('http'), fs = require('fs');
const PORT = process.env.PORT || 3000;
const PIN = process.env.HOST_PIN || '1234';   // קוד המארח. מומלץ לשנות
const WIN = 10;                                // אסימונים לניצחון
let S = { players: {}, phase: 'idle', buzzer: null, winner: null };
const clients = new Set();

const view = () => ({
  players: Object.entries(S.players).map(([id, p]) => ({ id, name: p.name, tokens: p.tokens })),
  phase: S.phase, buzzer: S.buzzer, winner: S.winner, win: WIN
});
const push = () => { const d = 'data: ' + JSON.stringify(view()) + '\n\n'; clients.forEach(r => r.write(d)); };
const readBody = req => new Promise(ok => {
  let b = '';
  req.on('data', c => { b += c; if (b.length > 2000) req.destroy(); });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } });
});
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj || {})); };
const PAGES = { "player.html": "<!DOCTYPE html>\n<html lang=\"he\" dir=\"rtl\"><head><meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<title>זהו את השיר</title>\n<style>\n*{box-sizing:border-box}body{margin:0;font-family:system-ui,Arial,sans-serif;background:#f6f4ef;color:#1d1b16;padding:16px;min-height:100vh}\n@media(prefers-color-scheme:dark){body{background:#17160f;color:#f1efe6}input{background:#24221a;color:#f1efe6}}\ninput,button{font:inherit;width:100%;padding:14px;border-radius:14px;border:1px solid #bbb}\nbutton{border:0;background:#5b3fd6;color:#fff;margin-top:10px}\n#buzz{height:55vh;font-size:2rem;font-weight:700;border-radius:28px;background:#8a867a}\n#buzz.on{background:#1f9d55}#buzz.me{background:#5b3fd6}#buzz.other{background:#d64545}\n.big{text-align:center;font-size:1.2rem;margin:14px 0}\n</style></head><body>\n<h2>🎵 זהו את השיר</h2>\n<div id=\"join\"><input id=\"nm\" placeholder=\"השם שלכם\" maxlength=\"20\"><button id=\"go\">הצטרפו למשחק</button></div>\n<div id=\"game\" hidden><button id=\"buzz\" disabled>ממתינים...</button><div class=\"big\" id=\"score\"></div></div>\n<script>\nlet id=null;try{id=localStorage.getItem('pid')}catch(e){}\nif(!id){id=Math.random().toString(36).slice(2)+Date.now().toString(36);try{localStorage.setItem('pid',id)}catch(e){}}\nlet S={players:[],phase:'idle'},joined=false;\nconst $=x=>document.getElementById(x),post=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});\nconst nameOf=i=>(S.players.find(p=>p.id===i)||{}).name||'?';\nfunction draw(){\n  const me=S.players.find(p=>p.id===id);\n  if(me&&!joined){joined=true;$('join').hidden=true;$('game').hidden=false}\n  if(!joined)return;\n  const z=$('buzz');z.className='';z.disabled=S.phase!=='open';\n  if(S.phase==='open'){z.className='on';z.textContent='לחצו!'}\n  else if(S.phase==='locked'){z.className=S.buzzer===id?'me':'other';z.textContent=S.buzzer===id?'אתם ראשונים! ענו!':nameOf(S.buzzer)+' לחץ ראשון'}\n  else if(S.phase==='won'){z.textContent='🏆 '+nameOf(S.winner)+' ניצח!'}\n  else z.textContent='ממתינים לשיר...';\n  $('score').textContent='⭐ '+(me?me.tokens:0)+' מתוך '+(S.win||10);\n}\n$('go').onclick=()=>{const n=$('nm').value.trim();if(n)post('/join',{id,name:n})};\n$('buzz').onpointerdown=()=>{if(S.phase==='open'){try{navigator.vibrate&&navigator.vibrate(60)}catch(e){}post('/buzz',{id})}};\nconst es=new EventSource('/events');es.onmessage=e=>{S=JSON.parse(e.data);draw()};\n</script></body></html>\n", "host.html": "<!DOCTYPE html>\n<html lang=\"he\" dir=\"rtl\"><head><meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<title>מארח – זהו את השיר</title>\n<style>\n*{box-sizing:border-box}body{margin:0;font-family:system-ui,Arial,sans-serif;background:#f6f4ef;color:#1d1b16;padding:16px}\n@media(prefers-color-scheme:dark){body{background:#17160f;color:#f1efe6}input,.card{background:#24221a;color:#f1efe6}}\ninput,button{font:inherit;padding:14px;border-radius:14px;border:1px solid #bbb}\nbutton{border:0;background:#5b3fd6;color:#fff;flex:1}button.s{background:#8a867a}\n.card{background:#fff;border:1px solid #ddd;border-radius:16px;padding:14px;margin:12px 0}\n.row{display:flex;gap:8px;flex-wrap:wrap}.big{text-align:center;font-size:1.2rem;margin:8px 0}\n.pl{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #8883}\n.pl.hot{font-weight:700;color:#5b3fd6}.x{flex:0;padding:4px 10px;background:none;color:#d64545;border:1px solid #d64545}\n</style></head><body>\n<h2>🎛️ מסך מארח</h2>\n<div id=\"login\" class=\"card\"><input id=\"pin\" type=\"password\" inputmode=\"numeric\" placeholder=\"קוד מארח\"><button id=\"ok\" style=\"margin-top:10px;width:100%\">כניסה</button></div>\n<div id=\"main\" hidden>\n <div class=\"card\"><div class=\"big\" id=\"st\"></div><div class=\"row\" id=\"acts\"></div></div>\n <div class=\"card\"><div id=\"list\"></div></div>\n <div class=\"card big\">להצטרפות: <b id=\"url\"></b><br><img id=\"qr\" width=\"180\" height=\"180\" alt=\"QR\"></div>\n</div>\n<script>\nlet pin='';try{pin=sessionStorage.getItem('pin')||''}catch(e){}\nlet S={players:[],phase:'idle'};const $=x=>document.getElementById(x);\nconst act=(a,id)=>fetch('/host',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin,action:a,id})}).then(r=>{if(r.status===403){alert('קוד שגוי');$('login').hidden=false;$('main').hidden=true}});\nconst nameOf=i=>(S.players.find(p=>p.id===i)||{}).name||'?';\nfunction b(t,a,c){const x=document.createElement('button');x.textContent=t;if(c)x.className=c;x.onclick=()=>act(a);return x}\nfunction draw(){\n  $('st').textContent={idle:'מוכנים לסיבוב',open:'מחכים ללחיצה... (נגנו את השיר)',locked:nameOf(S.buzzer)+' לחץ ראשון!',won:'🏆 '+nameOf(S.winner)+' ניצח!'}[S.phase];\n  const a=$('acts');a.textContent='';\n  if(S.phase==='idle')a.append(b('▶ התחל סיבוב','start'));\n  if(S.phase==='open')a.append(b('בטל סיבוב','cancel','s'));\n  if(S.phase==='locked')a.append(b('✔ נכון (+1)','correct'),b('✘ טעה (−1)','wrong','s'));\n  if(S.phase==='won')a.append(b('משחק חדש','reset'));\n  const l=$('list');l.textContent='';\n  if(!S.players.length){l.textContent='ממתינים לשחקנים...'}\n  [...S.players].sort((x,y)=>y.tokens-x.tokens).forEach(p=>{\n    const r=document.createElement('div');r.className='pl'+(p.id===S.buzzer?' hot':'');\n    const n=document.createElement('span');n.textContent=p.name+'  ⭐ '+p.tokens;\n    const x=document.createElement('button');x.className='x';x.textContent='הסר';x.onclick=()=>act('remove',p.id);\n    r.append(n,x);l.append(r)});\n}\nfunction start(){\n  $('login').hidden=true;$('main').hidden=false;\n  const u=location.origin+'/';$('url').textContent=u;\n  $('qr').src='https://api.qrserver.com/v1/create-qr-code/?size=180x180&data='+encodeURIComponent(u);\n  new EventSource('/events').onmessage=e=>{S=JSON.parse(e.data);draw()};\n}\n$('ok').onclick=()=>{pin=$('pin').value;try{sessionStorage.setItem('pin',pin)}catch(e){}start()};\nif(pin)start();\n</script></body></html>\n" };
const file = (res, name) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(PAGES[name]); };

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && url === '/') return file(res, 'player.html');
  if (req.method === 'GET' && url === '/host') return file(res, 'host.html');
  if (req.method === 'GET' && url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify(view()) + '\n\n');
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clients.delete(res); clearInterval(ping); });
    return;
  }
  if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
  const b = await readBody(req);

  if (url === '/join') {
    const id = String(b.id || '').slice(0, 40), name = String(b.name || '').trim().slice(0, 20);
    if (!id || !name) return send(res, 400);
    if (S.players[id]) S.players[id].name = name; else S.players[id] = { name, tokens: 0 };
    push(); return send(res, 200);
  }
  if (url === '/buzz') {
    // Node מעבד בקשה אחת בכל רגע, ולכן הלחיצה הראשונה שמגיעה לשרת היא שנועלת
    if (S.phase === 'open' && S.players[b.id]) { S.phase = 'locked'; S.buzzer = b.id; push(); return send(res, 200, { first: true }); }
    return send(res, 200, { first: false });
  }
  if (url === '/host') {
    if (b.pin !== PIN) return send(res, 403);
    const p = S.players[S.buzzer];
    switch (b.action) {
      case 'start': if (S.phase === 'idle') { S.phase = 'open'; S.buzzer = null; } break;
      case 'cancel': if (S.phase === 'open') S.phase = 'idle'; break;
      case 'correct': if (S.phase === 'locked' && p) { p.tokens++; if (p.tokens >= WIN) { S.phase = 'won'; S.winner = S.buzzer; } else S.phase = 'idle'; } break;
      case 'wrong': if (S.phase === 'locked') { if (p && p.tokens > 0) p.tokens--; S.phase = 'idle'; } break;
      case 'remove': delete S.players[b.id]; if (S.buzzer === b.id) { S.buzzer = null; S.phase = 'idle'; } break;
      case 'reset': Object.values(S.players).forEach(x => x.tokens = 0); S.phase = 'idle'; S.buzzer = null; S.winner = null; break;
    }
    push(); return send(res, 200);
  }
  res.writeHead(404); res.end();
}).listen(PORT, '0.0.0.0', () => console.log('Running on port ' + PORT));
