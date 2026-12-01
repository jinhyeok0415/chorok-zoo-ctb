(function () {
  'use strict';

  const SCREEN_NAMES = { home: '홈', animals: '동물 친구들', ticket: '입장권 예매', done: '예매 완료' };
  const SEND_INTERVAL = 40;

  const layer = document.getElementById('cursor-layer');
  const countEl = document.getElementById('online-count');
  const footer = document.querySelector('.footer');
  const pileEl = document.getElementById('facepile');
  const MAX_FACES = 4;
  let me = null;

  const socket = io({ transports: ['websocket', 'polling'] });
  /** @type {Map<string, {user: object, cursor: object|null, el: HTMLElement, label: HTMLElement, shown: boolean}>} */
  const peers = new Map();

  let myName = null;
  let joined = false;

  const currentScreen = () => (window.ZooApp ? window.ZooApp.screen() : 'home');

  function setCount(n) {
    if (Number.isFinite(n)) countEl.textContent = String(n);
    renderPile();
  }

  // Everyone in the room, me first: each face in the same color as that person's cursor
  function renderPile() {
    if (!me) {
      pileEl.replaceChildren();
      return;
    }
    const people = [me, ...[...peers.values()].map((p) => p.user)];
    const shown = people.length > MAX_FACES ? people.slice(0, MAX_FACES - 1) : people;
    const faces = shown.map((u) => {
      const face = document.createElement('span');
      face.className = 'face';
      face.style.background = u.color;
      face.textContent = [...u.nickname][0] || '?';
      face.title = u.nickname;
      return face;
    });
    if (people.length > shown.length) {
      const more = document.createElement('span');
      more.className = 'face more';
      more.textContent = '+' + (people.length - shown.length);
      faces.push(more);
    }
    pileEl.replaceChildren(...faces);
  }

  /* ---------------- Rendering other people's cursors ---------------- */

  function makeCursorEl(user) {
    const root = document.createElement('div');
    root.className = 'rc is-hidden';
    root.style.setProperty('--who', user.color);
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 18');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '18');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M1.5 1.5v13.2l3.6-3.3 2.4 5.4 2.4-1-2.4-5.3h5.1Z');
    path.setAttribute('fill', user.color);
    path.setAttribute('stroke', '#fff');
    path.setAttribute('stroke-width', '1.4');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    const label = document.createElement('span');
    label.className = 'rc-label';
    label.style.background = user.color;
    label.textContent = user.nickname;
    root.append(svg, label);
    layer.append(root);
    return { root, label };
  }

  function addPeer(user) {
    removePeer(user.id);
    const { root, label } = makeCursorEl(user);
    const peer = { user, cursor: user.cursor || null, el: root, label, shown: false };
    peers.set(user.id, peer);
    renderPeer(peer);
  }

  function removePeer(id) {
    const peer = peers.get(id);
    if (!peer) return;
    peer.el.remove();
    peers.delete(id);
    renderPile();
  }

  function clearPeers() {
    for (const id of [...peers.keys()]) removePeer(id);
  }

  function docHeight() {
    return footer.getBoundingClientRect().bottom + window.scrollY;
  }

  function renderPeer(peer) {
    const c = peer.cursor;
    if (!c) {
      peer.el.classList.add('is-hidden');
      peer.shown = false;
      return;
    }
    const width = document.documentElement.clientWidth;
    const x = Math.max(0, Math.min(width - 20, width / 2 + c.dx));
    const y = Math.max(0, Math.min(docHeight() - 24, c.y));

    if (!peer.shown) {
      peer.el.style.transition = 'none';
      peer.el.style.transform = `translate(${x}px, ${y}px)`;
      void peer.el.offsetWidth;
      peer.el.style.transition = '';
      peer.shown = true;
    } else {
      peer.el.style.transform = `translate(${x}px, ${y}px)`;
    }

    const away = c.screen !== currentScreen();
    peer.el.classList.toggle('is-away', away);
    peer.el.classList.remove('is-hidden');
    peer.label.textContent = away ? `${peer.user.nickname} · ${SCREEN_NAMES[c.screen] || ''}` : peer.user.nickname;
    peer.el.classList.toggle('is-flip', x + 16 + peer.label.offsetWidth + 8 > width);
  }

  function renderAll() {
    for (const peer of peers.values()) renderPeer(peer);
  }

  /* ---------------- Socket events ---------------- */

  socket.on('user:joined', ({ user, count }) => {
    if (!joined) return;
    addPeer(user);
    setCount(count);
  });

  socket.on('user:left', ({ id, count }) => {
    if (!joined) return;
    removePeer(id);
    setCount(count);
  });

  socket.on('cursor:move', (data) => {
    const peer = peers.get(data.id);
    if (!peer) return;
    peer.cursor = { dx: data.dx, y: data.y, screen: data.screen };
    renderPeer(peer);
  });

  socket.on('cursor:hide', ({ id }) => {
    const peer = peers.get(id);
    if (!peer) return;
    peer.cursor = null;
    renderPeer(peer);
  });

  socket.on('disconnect', () => {
    clearPeers();
  });

  socket.on('connect', () => {
    if (myName) join(myName);
  });

  function join(nickname) {
    return new Promise((resolve) => {
      socket.timeout(5000).emit('join', nickname, (err, res) => {
        if (err || !res) {
          resolve({ ok: false, message: '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.' });
          return;
        }
        if (res.ok) {
          myName = nickname;
          me = res.me;
          joined = true;
          clearPeers();
          for (const u of res.others) addPeer(u);
          setCount(res.count);
          sendNow();
        }
        resolve(res);
      });
    });
  }

  /* ---------------- Sending my cursor ---------------- */

  let pointer = null; // { clientX, clientY } in viewport coordinates
  let lastSent = 0;
  let timer = null;

  function payload() {
    const width = document.documentElement.clientWidth;
    return {
      dx: Math.round(pointer.clientX - width / 2),
      y: Math.round(pointer.clientY + window.scrollY),
      screen: currentScreen(),
    };
  }

  function sendNow() {
    if (!joined || !pointer || !socket.connected) return;
    lastSent = Date.now();
    socket.emit('cursor:move', payload());
  }

  function scheduleSend() {
    if (!joined) return;
    const wait = SEND_INTERVAL - (Date.now() - lastSent);
    if (wait <= 0) {
      clearTimeout(timer);
      timer = null;
      sendNow();
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        sendNow();
      }, wait);
    }
  }

  function hideMine() {
    pointer = null;
    clearTimeout(timer);
    timer = null;
    if (joined && socket.connected) socket.emit('cursor:hide');
  }

  window.addEventListener('pointermove', (e) => {
    pointer = { clientX: e.clientX, clientY: e.clientY };
    scheduleSend();
  }, { passive: true });

  window.addEventListener('pointerdown', (e) => {
    pointer = { clientX: e.clientX, clientY: e.clientY };
    scheduleSend();
  }, { passive: true });

  window.addEventListener('scroll', () => {
    if (pointer) scheduleSend();
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', hideMine);
  window.addEventListener('blur', hideMine);

  window.addEventListener('resize', renderAll);

  window.addEventListener('zoo:screen', () => {
    renderAll();
    if (pointer) sendNow();
  });

  window.CTBCursors = { join };
})();
