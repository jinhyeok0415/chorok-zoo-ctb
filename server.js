const path = require('path');
const os = require('os');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;

const app = express();
const SPEC_DOC = '초록숲동물원_개발명세서_요약본.pdf';

// Activity helper: students download the (summary) development specification (PDF) here
app.get('/download/spec', (req, res) => {
  res.download(path.join(__dirname, SPEC_DOC), SPEC_DOC, (err) => {
    if (err && !res.headersSent) res.status(404).type('text').send('명세서 파일을 찾을 수 없어요.');
  });
});

app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server);

const ROOM = 'zoo';
const COLORS = [
  '#E5484D', '#0090FF', '#8E4EC6', '#12A594', '#D6409F', '#F76B15',
  '#3E63DD', '#46A758', '#E54666', '#0D74CE', '#AB4ABA', '#AD7F58',
];
const SCREENS = new Set(['home', 'animals', 'ticket', 'done']);

/** @type {Map<string, {id:string, nickname:string, color:string, cursor:object|null}>} */
const users = new Map();

function pickColor() {
  const used = new Set([...users.values()].map((u) => u.color));
  const free = COLORS.find((c) => !used.has(c));
  if (free) return free;
  const hue = Math.floor(Math.random() * 360);
  return `hsl(${hue} 70% 45%)`;
}

function cleanNickname(value) {
  if (typeof value !== 'string') return '';
  return [...value.trim()].slice(0, 10).join('');
}

function validCursor(p) {
  if (!p || typeof p !== 'object') return null;
  const { dx, y, screen } = p;
  if (!Number.isFinite(dx) || !Number.isFinite(y)) return null;
  if (!SCREENS.has(screen)) return null;
  return {
    dx: Math.max(-5000, Math.min(5000, dx)),
    y: Math.max(0, Math.min(100000, y)),
    screen,
  };
}

io.on('connection', (socket) => {
  socket.on('join', (rawName, ack) => {
    if (typeof ack !== 'function') return;
    const nickname = cleanNickname(rawName);
    if (!nickname) {
      ack({ ok: false, message: '닉네임을 입력해 주세요.' });
      return;
    }
    let me = users.get(socket.id);
    if (me) {
      me.nickname = nickname;
    } else {
      me = { id: socket.id, nickname, color: pickColor(), cursor: null };
      users.set(socket.id, me);
      socket.join(ROOM);
    }
    const others = [...users.values()].filter((u) => u.id !== socket.id);
    ack({ ok: true, me, others, count: users.size });
    socket.to(ROOM).emit('user:joined', { user: me, count: users.size });
  });

  socket.on('cursor:move', (p) => {
    const me = users.get(socket.id);
    if (!me) return;
    const cursor = validCursor(p);
    if (!cursor) return;
    me.cursor = cursor;
    socket.to(ROOM).volatile.emit('cursor:move', { id: socket.id, ...cursor });
  });

  socket.on('cursor:hide', () => {
    const me = users.get(socket.id);
    if (!me) return;
    me.cursor = null;
    socket.to(ROOM).emit('cursor:hide', { id: socket.id });
  });

  socket.on('disconnect', () => {
    if (!users.delete(socket.id)) return;
    io.to(ROOM).emit('user:left', { id: socket.id, count: users.size });
  });
});

function lanAddresses() {
  const list = [];
  for (const [name, infos] of Object.entries(os.networkInterfaces())) {
    for (const info of infos || []) {
      const v4 = info.family === 'IPv4' || info.family === 4;
      if (v4 && !info.internal) list.push({ name, address: info.address });
    }
  }
  return list;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  초록숲 동물원 CTB 서버가 켜졌어요!');
  console.log('');
  console.log(`  이 컴퓨터에서 접속:   http://localhost:${PORT}`);
  const addrs = lanAddresses();
  if (addrs.length) {
    console.log('  같은 와이파이의 다른 기기에서 접속:');
    for (const a of addrs) console.log(`    http://${a.address}:${PORT}   (${a.name})`);
  } else {
    console.log('  네트워크 주소를 찾지 못했어요. 와이파이 연결을 확인해 주세요.');
  }
  console.log('');
  console.log('  끄려면 Ctrl + C 를 누르세요.');
  console.log('');
});
