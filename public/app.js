(function () {
  'use strict';

  /* ------------------------------------------------------------------
   * Data
   * ------------------------------------------------------------------ */
  const ZOO = {
    openTime: '09:30',
    closeTime: '18:00',
    lastEntry: '17:00',
  };

  const ZONES = {
    grass: '초원',
    forest: '숲',
    water: '물가',
  };

  const ANIMALS = [
    { name: '기린', emoji: '🦒', zone: 'grass', feed: '오전 11:00', status: 'open', desc: '목이 길어서 높은 나뭇잎도 냠냠 먹어요.' },
    { name: '사자', emoji: '🦁', zone: 'forest', feed: '오후 3:00', status: 'rest', desc: '하루에 20시간 가까이 쉬는 잠꾸러기예요.' },
    { name: '얼룩말', emoji: '🦓', zone: 'grass', feed: '오후 2:00', status: 'open', desc: '줄무늬가 모두 조금씩 달라요.' },
    { name: '코끼리', emoji: '🐘', zone: 'grass', feed: '오후 12:30', status: 'open', desc: '코로 물을 뿜어 샤워를 해요.' },
    { name: '펭귄', emoji: '🐧', zone: 'water', feed: '오전 10:00', status: 'open', desc: '물속에서는 새처럼 빠르게 헤엄쳐요.' },
    { name: '호랑이', emoji: '🐯', zone: 'forest', feed: '오후 4:00', status: 'open', desc: '줄무늬 덕분에 숲속에서 잘 숨어요.' },
    { name: '홍학', emoji: '🦩', zone: 'water', feed: '오후 1:30', status: 'open', desc: '한쪽 다리로 서서 잠을 자요.' },
  ];

  const TICKETS = [
    { id: 'adult', name: '어른', age: '19세 이상', price: 12000 },
    { id: 'teen', name: '청소년', age: '13~18세', price: 9000 },
    { id: 'child', name: '어린이', age: '4~12세', price: 7000, salePrice: 6000 },
    { id: 'baby', name: '유아', age: '3세 이하', price: 0 },
  ];

  const MAX_PER_TYPE = 10;
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const SCREENS = ['home', 'animals', 'ticket', 'done'];

  /* ------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const won = (n) => (n === 0 ? '0원' : n.toLocaleString('ko-KR') + '원');
  const priceLabel = (n) => (n === 0 ? '무료' : won(n));

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    }
    for (const child of [].concat(children)) {
      if (child != null) node.append(child);
    }
    return node;
  }

  function feedMinutes(label) {
    const [ampm, hm] = label.split(' ');
    let [h, m] = hm.split(':').map(Number);
    if (ampm === '오후') h += 12;
    return h * 60 + m;
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  /* ------------------------------------------------------------------
   * Router
   * ------------------------------------------------------------------ */
  let current = 'home';
  let lastBooking = null;

  function routeFromHash() {
    const name = location.hash.replace('#', '');
    return SCREENS.includes(name) ? name : 'home';
  }

  function show(name) {
    if (name === 'done' && !lastBooking) {
      location.replace('#home');
      return;
    }
    const changed = name !== current;
    current = name;
    for (const s of $$('.screen')) s.hidden = s.dataset.screen !== name;
    for (const a of $$('.nav a')) a.classList.toggle('is-active', a.dataset.route === name);
    closeMenu();
    if (name === 'ticket') renderDates();
    if (name === 'done') renderReceipt();
    if (changed) window.scrollTo(0, 0);
    window.dispatchEvent(new CustomEvent('zoo:screen', { detail: name }));
  }

  window.addEventListener('hashchange', () => show(routeFromHash()));

  window.ZooApp = { screen: () => current };

  /* ------------------------------------------------------------------
   * Header — mobile menu
   * ------------------------------------------------------------------ */
  const nav = $('#nav');
  const burger = $('#burger');

  function closeMenu() {
    nav.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', '메뉴 열기');
  }

  burger.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  });

  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeMenu();
  });

  document.addEventListener('click', (e) => {
    if (!nav.classList.contains('is-open')) return;
    if (e.target.closest('#nav') || e.target.closest('#burger')) return;
    closeMenu();
  });

  /* ------------------------------------------------------------------
   * S-01 Home
   * ------------------------------------------------------------------ */
  $('#info-hours').textContent = `${ZOO.openTime} – ${ZOO.lastEntry}`;
  $('#info-hours').nextElementSibling.textContent = `입장 마감 ${ZOO.lastEntry}`;

  /* ------------------------------------------------------------------
   * S-02 Animals
   * ------------------------------------------------------------------ */
  const animalState = { zone: 'all', sort: 'name' };
  const grid = $('#animal-grid');

  function renderAnimals() {
    let list = ANIMALS.filter((a) => animalState.zone === 'all' || a.zone === animalState.zone);
    if (animalState.sort === 'feed') {
      list = [...list].sort((a, b) => feedMinutes(a.feed) - feedMinutes(b.feed));
    } else {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    }

    $('#animal-count').textContent = list.length;
    grid.replaceChildren(
      ...list.map((a) => {
        const rest = a.status === 'rest';
        return el('li', { class: 'animal' + (rest ? ' is-rest' : '') }, [
          el('div', { class: `animal-art ${a.zone}`, 'aria-hidden': 'true', text: a.emoji }),
          el('div', { class: 'animal-body' }, [
            el('div', { class: 'animal-top' }, [
              el('h3', { class: 'animal-name', text: a.name }),
              el('span', { class: `zone ${a.zone}`, text: ZONES[a.zone] }),
            ]),
            el('div', { class: 'animal-meta' }, [
              el('span', { class: 'feed', text: `먹이 시간 ${a.feed}` }),
              el('span', { class: 'badge ' + (rest ? 'rest' : 'open'), text: rest ? '휴식 중' : '관람 가능' }),
            ]),
            el('p', { class: 'animal-desc', text: a.desc }),
          ]),
        ]);
      })
    );
  }

  $('#zone-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-zone]');
    if (!btn) return;
    animalState.zone = btn.dataset.zone;
    for (const b of $$('#zone-tabs button')) b.setAttribute('aria-selected', String(b === btn));
    renderAnimals();
  });

  $('#sort-select').addEventListener('change', (e) => {
    animalState.sort = e.target.value;
    renderAnimals();
  });

  /* ------------------------------------------------------------------
   * S-03 Ticket
   * ------------------------------------------------------------------ */
  const form = $('#ticket-form');
  const nameInput = $('#buyer-name');
  const phoneInput = $('#buyer-phone');
  const agreeInput = $('#agree');

  const order = {
    date: null,
    qty: Object.fromEntries(TICKETS.map((t) => [t.id, 0])),
  };

  function upcomingDays() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      return d;
    });
  }

  function shortDate(d) {
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function longDate(d, withYear) {
    const base = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
    return withYear ? `${d.getFullYear()}년 ${base}` : base;
  }

  function renderDates() {
    const days = upcomingDays();
    if (order.date && !days.some((d) => sameDay(d, order.date))) order.date = null;

    $('#date-row').replaceChildren(
      ...days.map((d) => {
        const closed = d.getDay() === 1;
        const selected = order.date && sameDay(order.date, d);
        const btn = el('button', {
          type: 'button',
          class: 'date-btn' + (selected ? ' is-selected' : ''),
          disabled: closed,
          'aria-pressed': selected ? 'true' : 'false',
          'aria-label': longDate(d) + (closed ? ' 휴무' : ''),
        }, [
          el('span', { class: 'd-date', text: shortDate(d) }),
          el('span', { class: 'd-day', text: closed ? '휴무' : `(${WEEKDAYS[d.getDay()]})` }),
        ]);
        btn.addEventListener('click', () => {
          order.date = d;
          clearError('date');
          renderDates();
          renderSummary();
        });
        return btn;
      })
    );
    renderSummary();
  }

  function renderTicketTypes() {
    $('#ticket-types').replaceChildren(
      ...TICKETS.map((t) => {
        const q = order.qty[t.id];
        const minus = el('button', { type: 'button', 'aria-label': `${t.name} 한 장 빼기`, disabled: q <= 0, text: '−' });
        const plus = el('button', { type: 'button', 'aria-label': `${t.name} 한 장 더하기`, disabled: q >= MAX_PER_TYPE, text: '+' });
        minus.addEventListener('click', () => changeQty(t.id, -1));
        plus.addEventListener('click', () => changeQty(t.id, +1));
        return el('li', { class: 'ttype' }, [
          el('div', { class: 'ttype-info' }, [
            el('p', {}, [el('span', { class: 'ttype-name', text: t.name }), el('span', { class: 'ttype-age', text: t.age })]),
            el('p', { class: 'ttype-price', text: priceLabel(t.price) }),
          ]),
          el('div', { class: 'stepper' }, [minus, el('output', { 'aria-live': 'polite', text: String(q) }), plus]),
        ]);
      })
    );
  }

  function changeQty(id, delta) {
    const next = Math.max(0, Math.min(MAX_PER_TYPE, order.qty[id] + delta));
    if (next === order.qty[id]) return;
    order.qty[id] = next;
    clearError('qty');
    renderTicketTypes();
    renderSummary();
  }

  function calc() {
    const lines = TICKETS.filter((t) => order.qty[t.id] > 0).map((t) => ({
      name: t.name,
      qty: order.qty[t.id],
      amount: t.price * order.qty[t.id],
    }));
    const count = lines.reduce((s, l) => s + l.qty, 0);
    const total = TICKETS.reduce((s, t) => s + (t.salePrice ?? t.price) * order.qty[t.id], 0);
    return { lines, count, total };
  }

  function renderSummary() {
    const { lines, count, total } = calc();
    $('#sum-date').textContent = order.date ? longDate(order.date) : '날짜를 골라 주세요';
    $('#sum-lines').replaceChildren(
      ...(lines.length
        ? lines.map((l) => el('li', {}, [el('span', { text: `${l.name} × ${l.qty}` }), el('span', { text: won(l.amount) })]))
        : [el('li', { class: 'empty', text: '선택한 입장권이 없어요' })])
    );
    $('#sum-count').textContent = `${count}장`;
    $('#sum-total').textContent = won(total);
  }

  /* --- Validation --- */
  function setError(key, msg) {
    const box = $(`[data-error="${key}"]`);
    box.textContent = msg;
    const input = { name: nameInput, phone: phoneInput }[key];
    if (input) input.classList.toggle('is-invalid', Boolean(msg));
  }

  function clearError(key) {
    setError(key, '');
  }

  phoneInput.addEventListener('input', () => {
    const digits = phoneInput.value.replace(/\D/g, '').slice(0, 11);
    if (digits !== phoneInput.value) phoneInput.value = digits;
    clearError('phone');
  });
  nameInput.addEventListener('input', () => clearError('name'));
  agreeInput.addEventListener('change', () => clearError('agree'));

  function validate() {
    let ok = true;
    const fail = (key, msg) => {
      setError(key, msg);
      ok = false;
    };

    if (!order.date) fail('date', '방문 날짜를 골라 주세요.');
    else clearError('date');

    if (calc().count < 1) fail('qty', '입장권을 1장 이상 골라 주세요.');
    else clearError('qty');

    const name = nameInput.value.trim();
    const len = [...name].length;
    if (len === 0) fail('name', '이름을 입력해 주세요.');
    else if (len < 2 || len > 20) fail('name', '이름은 2자 이상 10자 이하로 입력해 주세요.');
    else clearError('name');

    if (!/^010\d{8}$/.test(phoneInput.value)) fail('phone', '휴대폰 번호 11자리를 숫자로 입력해 주세요.');
    else clearError('phone');

    if (!agreeInput.checked) fail('agree', '관람 안내를 확인하고 체크해 주세요.');
    else clearError('agree');

    return ok;
  }

  function resetOrder() {
    order.date = null;
    for (const t of TICKETS) order.qty[t.id] = 0;
    form.reset();
    for (const key of ['date', 'qty', 'name', 'phone', 'agree']) clearError(key);
    renderTicketTypes();
    renderDates();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate()) {
      const firstError = $$('.error', form).find((n) => n.textContent);
      if (firstError) {
        const panel = firstError.closest('.panel');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    const { lines, total } = calc();
    const p = phoneInput.value;
    lastBooking = {
      code: 'ZOO-' + String(Math.floor(Math.random() * 1000000)).padStart(6, '0'),
      date: longDate(order.date, true),
      name: nameInput.value.trim(),
      phone: `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}`,
      tickets: lines.map((l) => `${l.name} ${l.qty}장`).join(', '),
      total,
    };
    resetOrder();
    location.hash = '#done';
  });

  /* ------------------------------------------------------------------
   * S-04 Done
   * ------------------------------------------------------------------ */
  function renderReceipt() {
    const b = lastBooking;
    const row = (label, value, cls) =>
      el('div', { class: 'receipt-row' + (cls ? ' ' + cls : '') }, [el('dt', { text: label }), el('dd', { text: value })]);
    $('#receipt').replaceChildren(
      row('예매 번호', b.code, 'code'),
      row('방문 날짜', b.date),
      row('예매자 이름', b.name),
      row('휴대폰 번호', b.phone),
      row('입장권', b.tickets),
      row('총 결제 금액', won(b.total), 'total')
    );
  }

  /* ------------------------------------------------------------------
   * S-00 Gate (nickname)
   * ------------------------------------------------------------------ */
  const gate = $('#gate');
  const gateForm = $('#gate-form');
  const gateInput = $('#gate-input');
  const gateError = $('#gate-error');
  const gateStatus = $('#gate-status');
  const gateSubmit = $('#gate-submit');

  try {
    const saved = sessionStorage.getItem('zoo-nickname');
    if (saved) gateInput.value = saved;
  } catch (_) { /* storage unavailable */ }

  gateInput.addEventListener('input', () => {
    gateError.textContent = '';
    gateInput.classList.remove('is-invalid');
  });

  gateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nickname = gateInput.value.trim();
    if (!nickname) {
      gateError.textContent = '닉네임을 입력해 주세요.';
      gateInput.classList.add('is-invalid');
      gateInput.focus();
      return;
    }
    gateSubmit.disabled = true;
    gateStatus.textContent = '입장하는 중…';
    const res = await window.CTBCursors.join(nickname);
    gateSubmit.disabled = false;
    gateStatus.textContent = '';
    if (!res.ok) {
      gateError.textContent = res.message || '입장하지 못했어요. 다시 시도해 주세요.';
      return;
    }
    try { sessionStorage.setItem('zoo-nickname', nickname); } catch (_) { /* ignore */ }
    gate.classList.add('is-hidden');
    document.body.style.overflow = '';
    for (const node of behindGate) node.inert = false;
  });

  const behindGate = $$('body > header, body > main, body > footer');

  /* ------------------------------------------------------------------
   * Init
   * ------------------------------------------------------------------ */
  document.body.style.overflow = 'hidden';
  for (const node of behindGate) node.inert = true;
  renderAnimals();
  renderTicketTypes();
  renderDates();
  show(routeFromHash());
  gateInput.focus();
})();
