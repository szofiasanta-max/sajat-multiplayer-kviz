const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
app.use(express.static(path.join(__dirname, 'public')));

const QUESTIONS = [
  {id:1, q:'Ki végzett az 5. helyen a 2023-as F1 világbajnokságban?', type:'mc', options:['George Russell','Lewis Hamilton','Max Verstappen','Carlos Sainz'], answer:'George Russell'},
  {id:2, q:'Hány méter hosszú az amerikai foci pálya hossza?', type:'num', answer:110},
  {id:3, q:'A Tour de France legnagyobb szintkülönbségű szakaszán összesen hány méternyi szintkülönbséget győztek le a versenyzők?', type:'num', answer:4500},
  {id:4, q:'Hany gramm lehet egy profi teniszlabda tömege maximálisan?', type:'num', answer:56},
  {id:5, q:'Hány egymásra állított Eiffel-torony felel meg a Mount Everest magasságának?', type:'num', answer:27},
  {id:6, q:'Hol nőtt a világon a legmagasabb titánbuzogány virág, amely 294 cm magas volt?', type:'mc', options:['Stuttgarti állatkert','Botanikus kert','Kew Gardens','New York Zoo'], answer:'Stuttgarti állatkert'},
  {id:7, q:'Mekkora nyomás szükséges a gyémánt képződéséhez?', type:'num', answer:4900},
  {id:8, q:'Mennyi ideig tart, amíg a Vénusz körbefordul a saját tengelye körül (vénuszi nap)?', type:'num', answer:243},
  {id:9, q:'Milyen sebességet képes elérni zuhanórepülésben a vándorsólyom, a világ leggyorsabb állata?', type:'num', answer:330},
  {id:10, q:'Mikor volt legutoljára teljes napfogyatkozás Magyarország területén?', type:'mc', options:['2004','1999','2015','1990'], answer:'2004'},
  {id:11, q:'Hány országban jártunk már együtt?', type:'num', answer:13},
  {id:12, q:'Hogyan hívták az első közös autónkat, egy csodaszép kék opel corsat?', type:'mc', options:['Morfi','Mazsi','Corsi','Kékke'], answer:'Morfi'},
  {id:13, q:'Mit hagytunk az egyik pad mögé rejtve a Müncheni reptéren, amikor Norvégiába utaztunk?', type:'mc', options:['egy csavarhúzót','egy töltőt','egy kulcsot','egy pulcsit'], answer:'egy csavarhúzót'},
  {id:14, q:'Melyik helyszínen laktunk közösen a leghosszabb ideig?', type:'mc', options:['Komárom','Ulm','Budapest'], answer:'Komárom'},
  {id:15, q:'Miket gyűjtünk azokról a helyszínekről, ahol már jártunk?', type:'mc', options:['préselt pénzérmét','bélyegeket','képnévjegyeket','papírcímkéket'], answer:'préselt pénzérmét'},
  {id:16, q:'Melyik programra nem sikerült eljutnunk, amikor Tromsoban jártunk?', type:'mc', options:['bálnales','északi fény vadászat','rénszarvas etetés','üvegfújás'], answer:'bálnales'},
  {id:17, q:'Mit nem hozott magával Marci, amikor Szegedre mentünk egy wellness hétvégére?', type:'mc', options:['a pénztárcáját','a fürdőnadrágját','a telefonját','a napszemüvegét'], answer:'a pénztárcáját'},
  {id:18, q:'Kissebb vagy nagyobb kabát volt az, amire Marci véletlenül elcserélte a sajátját az egyik repülőutunk során?', type:'mc', options:['kisebb','nagyobb'], answer:'nagyobb'}
];

const rooms = {};
function makePin(){ return Math.floor(1000+Math.random()*9000).toString(); }

io.on('connection', socket=>{
  console.log('connected', socket.id);
  socket.on('createRoom', ({hostName}, cb)=>{
    const pin = makePin();
    rooms[pin] = { hostId: socket.id, hostName: hostName||'Host', players:{}, currentIndex:0, inProgress:false, timer:null };
    socket.join(pin);
    cb({ok:true, pin});
    io.to(pin).emit('roomUpdate', {players:[]});
  });
  socket.on('joinRoom', ({pin, name}, cb)=>{
    const room = rooms[pin];
    if(!room) { cb({ok:false, error:'No room'}); return; }
    room.players[socket.id] = { name: name||'Player', score:0, latestAnswer:null };
    socket.join(pin);
    cb({ok:true});
    io.to(pin).emit('roomUpdate', { players: Object.values(room.players).map(p=>({name:p.name, score:p.score})) });
  });
  socket.on('startGame', ({pin}, cb)=>{
    const room = rooms[pin]; if(!room || room.hostId!==socket.id){ cb({ok:false}); return; }
    room.inProgress=true; room.currentIndex=0;
    Object.values(room.players).forEach(p=>{ p.score=0; p.latestAnswer=null; });
    io.to(pin).emit('gameStarted');
    sendQuestion(pin);
    cb({ok:true});
  });
  socket.on('submitAnswer', ({pin, answer}, cb)=>{
    const room = rooms[pin]; if(!room) return;
    const player = room.players[socket.id]; if(!player) return;
    player.latestAnswer = answer;
    const q = QUESTIONS[room.currentIndex];
    if(q.type==='mc'){
      if(answer === q.answer) player.score += 1;
    }
    io.to(pin).emit('roomUpdate', { players: Object.values(room.players).map(p=>({name:p.name, score:p.score})) });
    cb && cb({ok:true});
  });
  socket.on('disconnect', ()=>{
    for(const pin of Object.keys(rooms)){
      const room = rooms[pin];
      if(room.players[socket.id]){ delete room.players[socket.id]; io.to(pin).emit('roomUpdate', { players: Object.values(room.players).map(p=>({name:p.name, score:p.score})) }); }
      if(room.hostId===socket.id){ io.to(pin).emit('hostDisconnected'); delete rooms[pin]; }
    }
  });
});

function sendQuestion(pin){
  const room = rooms[pin]; if(!room) return;
  const idx = room.currentIndex;
  if(idx >= QUESTIONS.length){ io.to(pin).emit('gameEnded', { scores: Object.values(room.players).map(p=>({name:p.name, score:p.score})) }); room.inProgress=false; return; }
  const q = QUESTIONS[idx];
  Object.values(room.players).forEach(p=> p.latestAnswer = null);
  const payload = Object.assign({}, q); delete payload.answer;
  io.to(pin).emit('question', { index: idx, question: payload, time:30 });
  if(room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(()=>{ evaluateAndAdvance(pin); }, 30000);
}

function evaluateAndAdvance(pin){
  const room = rooms[pin]; if(!room) return;
  const idx = room.currentIndex; const q = QUESTIONS[idx];
  if(q.type==='num'){
    let best = Infinity; let winners = [];
    for(const sid of Object.keys(room.players)){
      const p = room.players[sid];
      if(p.latestAnswer==null) continue;
      const num = Number(String(p.latestAnswer).replace(',','.'));
      if(isNaN(num)) continue;
      const d = Math.abs(num - Number(q.answer));
      if(d < best){ best = d; winners = [sid]; }
      else if(d === best){ winners.push(sid); }
    }
    winners.forEach(sid=>{ room.players[sid].score += 1; });
  }
  io.to(pin).emit('reveal', { answer: q.answer, scores: Object.values(room.players).map(p=>({name:p.name, score:p.score})) });
  setTimeout(()=>{ room.currentIndex++; sendQuestion(pin); }, 1500);
}

server.listen(PORT, ()=> console.log('listening', PORT));
