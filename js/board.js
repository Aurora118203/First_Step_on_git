// Bảng điểm (10 lượt cao nhất mỗi chế độ, lưu trong trình duyệt) và trang hướng dẫn.
(function () {
  'use strict';
  const CG = window.CG, TOP = 10;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  CG.clock = clock;

  CG.createBoard = function (store) {
    const saved = store.get('board', null) || {}, data = {};
    for (const m of ['time', 'snake']) data[m] = (Array.isArray(saved[m]) ? saved[m] : []).filter((e) => e && Number.isFinite(e.s)).slice(0, TOP);
    // Giữ lại kỷ lục có từ trước khi có bảng điểm.
    const old = store.get('best', 0);
    if (!data.time.length && old > 0) data.time.push({ n: store.get('name', '') || 'Bạn', s: old });
    const save = () => store.set('board', data);
    return {
      best: (mode) => (data[mode][0] ? data[mode][0].s : 0),
      list: (mode) => data[mode],
      // Trả về hạng (từ 1), hoặc 0 nếu không lọt bảng.
      add(mode, entry) {
        if (entry.s <= 0) return 0;
        const L = data[mode];
        let i = L.findIndex((e) => entry.s > e.s);
        if (i < 0) i = L.length;
        if (i >= TOP) return 0;
        L.splice(i, 0, entry);
        L.length = Math.min(L.length, TOP);
        save();
        return i + 1;
      },
      rename(entry, name) { entry.n = name.trim().slice(0, 14) || 'Bạn'; store.set('name', name.trim().slice(0, 14)); save(); }
    };
  };

  CG.createInfo = function (game, board, thumb) {
    const R = game.rules;
    let mode = 'time', guideReady = false, from = 'menu';

    function drawBoard() {
      document.querySelectorAll('#boardTabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
      const box = $('boardList'), L = board.list(mode);
      box.textContent = '';
      if (!L.length) { box.append(el('p', 'empty', 'Chưa có điểm nào. Chơi một ván để ghi tên đầu tiên!')); return; }
      const t = el('table'), head = el('tr');
      ['Hạng', 'Tên', 'Điểm', mode === 'snake' ? 'Sống sót' : 'Gà hạ', 'Ngày'].forEach((h) => head.append(el('th', '', h)));
      t.append(head);
      L.forEach((e, i) => {
        const r = el('tr', e === game.lastEntry ? 'mine' : '');
        const d = e.d ? new Date(e.d) : null;
        [['🥇', '🥈', '🥉'][i] || i + 1, e.n, e.s, mode === 'snake' ? (e.t === undefined ? '–' : clock(e.t)) : (e.k === undefined ? '–' : e.k), d ? d.getDate() + '/' + (d.getMonth() + 1) : '–'].forEach((v) => r.append(el('td', '', v)));
        t.append(r);
      });
      box.append(t);
    }

    function card(img, name, value, about) {
      const c = el('div', 'card'), txt = el('div');
      if (typeof img === 'string') c.append(el('span', 'ico', img)); else c.append(img);
      const top = el('b', '', name);
      if (value) top.append(el('em', '', value));
      txt.append(top, el('span', '', about));
      c.append(txt);
      return c;
    }
    function section(title, items) { const s = el('section'); s.append(el('h2', '', title), ...items); return s; }
    function lines(arr) { const u = el('ul'); arr.forEach((t) => u.append(el('li', '', t))); return u; }

    function drawGuide() {
      if (guideReady) return;
      guideReady = true;
      const T = CG.TYPES, P = CG.PICKUPS;
      $('guide').append(
        section('Hai chế độ chơi', [
          card('⏱️', 'Tính giờ', '', `Có ${R.round} giây. Ăn điểm càng nhiều càng tốt, kiếm thêm giờ từ trứng và Gà trùm.`),
          card('🐍', 'Sinh tồn', '', `Không tính giờ. Có ${R.hp} máu, rắn trong bụi chui ra cắn. Hết máu là thua.`)
        ]),
        section('Điểm của từng con', [...Object.keys(T).map((k) => card(thumb(k), T[k].name, T[k].score + ' điểm', T[k].about)),
          card(thumb('snake'), CG.SNAKE.name, CG.SNAKE.score + ' điểm', 'Chỉ có ở Sinh tồn. Nghe xì xì thì tìm ngay!')]),
        section('Cách tính điểm', [lines([
          `Bắn xa: quá ${R.far} m thì cứ mỗi mét được cộng 1 điểm.`,
          `Bắn liên tiếp: cứ ${R.chainStep} con thì hệ số tăng thêm 1, cao nhất ×${R.maxMult}. Bắn trượt hoặc ${R.comboTime} giây không trúng là mất chuỗi.`,
          `Một phát nhiều con: mỗi con thêm được ${R.multi} điểm, nhân với hệ số.`,
          `Cứ ${R.level} giây lên một cấp, gà ra dày và chạy nhanh hơn.`
        ])]),
        section('Trứng thưởng (bắn vào trứng để nhận)', [
          el('h3', '', 'Tính giờ'),
          card(P.time.icon, 'Thêm giờ', '', `Cộng ${R.addTime} giây.`),
          card(P.frenzy.icon, 'Đạn vô hạn', '', `Trong ${R.frenzy} giây, bắn không cần nạp.`),
          card(P.slow.icon, 'Gà chậm', '', `Gà chạy chậm lại trong ${R.slow} giây.`),
          el('h3', '', 'Sinh tồn'),
          card(P.heart.icon, 'Máu', '', `Hồi 1 máu, tối đa ${R.hp}.`),
          card(P.shield.icon, 'Khiên', '', `Đỡ trọn 1 lần bị tấn công. Giữ được tối đa ${R.shield} khiên.`),
          card(P.immune.icon, 'Miễn thương', '', `Không mất máu trong ${R.immune} giây.`)
        ]),
        section('Rắn hoạt động thế nào', [lines([
          'Bụi rung kèm tiếng xì xì là rắn sắp chui ra. Mũi tên đỏ quanh tâm ngắm chỉ hướng con rắn ngoài tầm nhìn.',
          'Tới gần, rắn ngóc đầu một nhịp rồi lao vào cắn, mất 1 máu. Bắn trúng trước lúc đó là an toàn.',
          'Càng về sau rắn càng nhanh, càng nhiều con cùng lúc.',
          `Gà trùm cũng có mặt: để nó tới gần mất ${R.bossDmg} máu, hạ được thì hồi ${R.bossHeal} máu. Ở chế độ Tính giờ thì là mất ${R.bossSteal} giây và được ${R.bossTime} giây.`
        ])])
      );
    }

    function tab(name) {
      document.querySelectorAll('#infoTabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === name));
      $('boardTab').hidden = name !== 'board';
      $('guide').hidden = name !== 'guide';
      if (name === 'board') drawBoard(); else drawGuide();
      $('infoBody').scrollTop = 0;
    }
    const info = {
      get open() { return !$('info').hidden; },
      show(name, back) { from = back; mode = game.mode; game.show('info'); tab(name); },
      close() { game.show(from); }
    };
    document.querySelectorAll('#infoTabs button').forEach((b) => b.addEventListener('click', () => tab(b.dataset.tab)));
    document.querySelectorAll('#boardTabs button').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; drawBoard(); }));
    document.querySelectorAll('[data-info]').forEach((b) => b.addEventListener('click', () => info.show(b.dataset.info, b.closest('.panel').id)));
    $('infoClose').addEventListener('click', info.close);
    return info;
  };
})();
