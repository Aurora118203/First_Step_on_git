// Bảng điểm mỗi chế độ (lưu trong trình duyệt) và trang hướng dẫn.
(function () {
  'use strict';
  const CG = window.CG, TOP = 10, KEEP = 100;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  CG.clock = clock;

  const tidy = (name) => name.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);

  // Từ tục: không cho đặt làm nickname, và che đi nếu có người gửi thẳng lên bảng chung.
  const BAD = new RegExp('(^|[^\\p{L}])(địt|đjt|đụ|đù|đéo|lồn|loz|cặc|buồi|đĩ|cave|dcm|đcm|dkm|đkm|vcl|vkl|clm|fuck\\p{L}*|bitch\\p{L}*|shit|cunt|dick|porn|nigg\\p{L}+|hitler|nazi)(?=$|[^\\p{L}])', 'iu');
  CG.badName = (n) => BAD.test(String(n).normalize('NFC'));

  CG.createBoard = function (store) {
    let name = tidy(String(store.get('name', '') || ''));
    const saved = store.get('board', null) || {}, data = {};
    for (const m of ['time', 'snake']) data[m] = (Array.isArray(saved[m]) ? saved[m] : []).filter((e) => e && Number.isFinite(e.s)).slice(0, KEEP);
    // Giữ lại kỷ lục có từ trước khi có bảng điểm.
    const old = store.get('best', 0);
    if (!data.time.length && old > 0) data.time.push({ n: name || 'Bạn', s: old });
    const save = () => store.set('board', data);
    return {
      get name() { return name; },
      setName(v) {
        v = tidy(v);
        if (!v || v === name) return;
        // Điểm ghi trước khi có nickname là của người chơi này.
        if (!name) { for (const m in data) data[m].forEach((e) => { if (e.n === 'Bạn') e.n = v; }); save(); }
        name = v;
        store.set('name', name);
      },
      save,
      best: (mode) => (data[mode][0] ? data[mode][0].s : 0),
      list: (mode) => data[mode],
      // Lượt cao nhất mang tên người đang chơi.
      mine: (mode) => data[mode].find((e) => e.n === (name || 'Bạn')) || null,
      // Trả về hạng (từ 1), hoặc 0 nếu không lọt bảng.
      add(mode, entry) {
        if (entry.s <= 0) return 0;
        const L = data[mode];
        let i = L.findIndex((e) => entry.s > e.s);
        if (i < 0) i = L.length;
        if (i >= KEEP) return 0;
        L.splice(i, 0, entry);
        L.length = Math.min(L.length, KEEP);
        save();
        return i + 1;
      }
    };
  };

  const DEVICE = { m: ['📱', 'Điện thoại'], w: ['💻', 'Máy tính'] };
  const medal = (rank) => ['🥇', '🥈', '🥉'][rank - 1] || rank;
  // Các dòng cần hiện: top n, và nếu người chơi ở ngoài thì nhường dòng cuối cho họ.
  function topRows(L, mine, n) {
    const rows = L.slice(0, n).map((e, i) => ({ e, rank: i + 1 })), at = L.indexOf(mine);
    if (at >= n) rows.splice(n - 1, 1, { e: mine, rank: at + 1, gap: at > n - 1 });
    return rows;
  }
  function device(e) { const s = el('span', 'dev', e.v ? DEVICE[e.v][0] : ''); if (e.v) s.title = 'Chơi trên ' + DEVICE[e.v][1].toLowerCase(); return s; }
  // Chọn nguồn: bảng chung nếu tải được, không thì điểm trên máy này.
  CG.rankSource = function (board, online, mode, last, dev) {
    if (dev === undefined) dev = online.device; // mặc định chỉ xếp với người cùng loại máy
    const shared = online.status !== 'off' && online.list(mode, dev), mine = shared && online.mine(mode);
    const L = shared || board.list(mode);
    return {
      L, shared: !!shared, group: shared && dev ? DEVICE[dev].join(' ') : '',
      played: !!board.mine(mode) && !online.waiting[mode] && (!dev || dev === online.device),
      mine: shared ? (L.includes(mine) ? mine : null) : L.includes(last) ? last : last === null ? null : board.mine(mode),
      total: shared ? (online.complete(mode, dev) ? L.length + ' người chơi' : '') : L.length + ' lượt chơi',
      note: shared ? (online.status === 'fail' ? 'Mất kết nối, bảng có thể chưa mới nhất.' : online.waiting[mode] ? 'Điểm mới của bạn sẽ lên bảng chung sau ít phút.' : '')
        : online.status === 'load' ? 'Đang tải bảng xếp hạng chung…'
          : online.status === 'fail' ? 'Không kết nối được, đang hiện điểm trên máy này.' : ''
    };
  };
  // Bảng xếp hạng thu gọn cạnh menu và bảng kết quả.
  CG.drawRank = function (panel, src, modeName) {
    const { L, mine } = src;
    const box = panel.querySelector('.rankList');
    panel.querySelector('.rankMode').textContent = modeName + (src.group && ' · ' + src.group);
    box.textContent = '';
    if (!L.length) { box.append(el('p', 'empty', 'Chưa có ai. Chơi một ván để giữ hạng 1!')); if (src.note) box.append(el('p', 'where', src.note)); return; }
    const n = window.innerHeight <= 480 ? 6 : window.innerWidth < 640 ? 5 : 10, list = el('ol');
    topRows(L, mine, n).forEach(({ e, rank, gap }) => {
      const r = el('li', (e === mine ? 'mine' : '') + (gap ? ' gap' : ''));
      r.append(el('span', '', medal(rank)), el('span', 'who', e.n), device(e), el('b', '', e.s));
      list.append(r);
    });
    box.append(list);
    const at = L.indexOf(mine);
    if (at >= 0) box.append(el('p', 'where', `Bạn đứng hạng ${at + 1}${src.total && ' trên ' + src.total}`));
    else if (src.shared && src.played) box.append(el('p', 'where', `Bạn đang ngoài top ${L.length}, cần hơn ${L[L.length - 1].s} điểm`));
    if (src.note) box.append(el('p', 'where', src.note));
  };

  CG.createInfo = function (game, board, online, thumb) {
    const R = game.rules;
    let mode = 'time', dev, guideReady = false, from = 'menu';

    function drawBoard() {
      document.querySelectorAll('#boardTabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
      const box = $('boardList'), src = CG.rankSource(board, online, mode, game.lastEntry || undefined, dev), { L, mine } = src;
      $('deviceTabs').hidden = !src.shared;
      document.querySelectorAll('#deviceTabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.dev === dev));
      box.textContent = '';
      document.querySelector('#boardTab .note').textContent = src.note || (src.shared ? 'Bảng chung của mọi người chơi, mỗi người tính lượt cao nhất.' : 'Bảng điểm lưu trên máy này, trong trình duyệt này.');
      if (!L.length) { box.append(el('p', 'empty', 'Chưa có điểm nào. Chơi một ván để ghi tên đầu tiên!')); return; }
      const t = el('table'), head = el('tr');
      ['Hạng', 'Tên', 'Máy', 'Điểm', mode === 'snake' ? 'Sống sót' : 'Gà hạ', 'Ngày'].forEach((h) => head.append(el('th', '', h)));
      t.append(head);
      topRows(L, mine, TOP).forEach(({ e, rank, gap }) => {
        const r = el('tr', (e === mine ? 'mine' : '') + (gap ? ' gap' : ''));
        const d = e.d ? new Date(e.d) : null;
        [medal(rank), e.n, device(e), e.s, mode === 'snake' ? (e.t === undefined ? '–' : clock(e.t)) : (e.k === undefined ? '–' : e.k), d ? d.getDate() + '/' + (d.getMonth() + 1) : '–'].forEach((v) => { const c = el('td'); c.append(v); r.append(c); });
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
          `Khoảng ${R.faceRate * 100}% gà và rắn mang mặt, bắn trúng được ×${R.face} điểm. Gà trùm luôn mang mặt nhưng điểm như thường. Đổi hoặc thêm ảnh ở mục Gắn mặt.`,
          `Cứ ${R.level} giây lên một cấp, gà ra dày và chạy nhanh hơn. Từ cấp ${R.topLevel} gà không nhanh thêm nữa.`
        ])]),
        section('Trứng thưởng (bắn vào trứng để nhận)', [
          el('h3', '', 'Tính giờ'),
          card(P.time.icon, 'Thêm giờ', '', `Cộng ${R.addTime} giây.`),
          card(P.frenzy.icon, 'Đạn vô hạn', '', `Trong ${R.frenzy} giây, bắn không cần nạp.`),
          card(P.slow.icon, 'Gà chậm', '', `Gà chạy chậm lại trong ${R.slow} giây.`),
          card(P.fog.icon, 'Sương mù', '', 'Tỏa sương quanh bạn. Có ở cả hai chế độ.'),
          el('h3', '', 'Sinh tồn'),
          card(P.heart.icon, 'Máu', '', `Hồi 1 máu, tối đa ${R.hp}.`),
          card(P.shield.icon, 'Khiên', '', `Đỡ trọn 1 lần bị tấn công. Giữ được tối đa ${R.shield} khiên.`),
          card(P.immune.icon, 'Miễn thương', '', `Không mất máu trong ${R.immune} giây.`)
        ]),
        section('Sương mù', [
          card('🍄', 'Nấm khói', '', `${R.fogCaps} cây nấm tím trong khu săn. Bắn vào thì nổ ra đám sương tỏa ra ${R.fogSize} m quanh nấm trong ${R.fogTime} giây, ${R.fogRegrow} giây sau mọc lại.`),
          lines([
            `Con vật vào sương bị choáng ${R.fogStun} giây (hiện 💫), rồi chỉ còn ${R.fogSlow * 100}% tốc độ khi còn ở trong.`,
            'Gà trùm và gà đang bay không bị choáng, chỉ chậm lại.',
            'Bắn nấm không làm mất chuỗi.'
          ])
        ]),
        section('Khu săn', [lines([
          'Hàng cọc dây cờ và phao là ranh giới. Bên trong có bãi cát, bãi đá, vài gò đất và một góc hồ.',
          'Đứng trên gò thì nhìn xa hơn. Gà có thể khuất sau gò, bước sang bên để thấy.',
          'Lội được xuống hồ nhưng đi chậm gần một nửa. Rắn và Gà trùm vẫn đuổi theo dưới nước.'
        ])]),
        section('Gà trùm và điểm yếu', [lines([
          `Vòng đỏ trên mình Gà trùm là điểm yếu. Bắn trúng vòng thì sát thương ×${R.weak}.`,
          'Sau mỗi phát bắn, vòng đỏ nhảy sang chỗ khác, nên phải ngắm lại.',
          `Gà trùm có ${T.boss.hp} máu: bắn thường mất ${T.boss.hp} phát, toàn trúng điểm yếu thì ${Math.ceil(T.boss.hp / R.weak)} phát.`
        ])]),
        section('Rắn hoạt động thế nào', [lines([
          'Bụi rung kèm tiếng xì xì là rắn sắp chui ra. Mũi tên đỏ quanh tâm ngắm chỉ hướng con rắn ngoài tầm nhìn.',
          'Tới gần, rắn ngóc đầu một nhịp rồi lao vào cắn, mất 1 máu. Bắn trúng trước lúc đó là an toàn.',
          `Càng về sau rắn càng nhanh và ra càng dày, tối đa ${R.snakes} con cùng lúc. Sau ${clock(R.snakeTop)} rắn không nhanh thêm nữa.`,
          `Từ phút thứ ${R.waveFrom / 60}, cứ ${R.push} giây dồn dập thì có ${R.rest} giây nghỉ không ra rắn mới.`,
          `Gà trùm cũng có mặt: để nó tới gần mất ${R.bossDmg} máu, hạ được thì hồi ${R.bossHeal} máu. Ở chế độ Tính giờ thì là mất ${R.bossSteal} giây và được ${R.bossTime} giây.`
        ])])
      );
      const fps = section('Tăng FPS cho mượt hơn', online.device === 'm' ? [lines([
        'Bỏ chọn "Đồ họa cao" ở màn hình chính.',
        'Tắt chế độ tiết kiệm pin và đóng bớt ứng dụng đang chạy.'
      ])] : [el('p', '', 'FPS phụ thuộc vào card đồ họa. Laptop có hai card thường chạy trình duyệt bằng card yếu, và trang web không tự đổi được. Trên Windows bạn đổi như sau:'), lines([
        'Mở Cài đặt (Settings) → Hệ thống (System) → Màn hình (Display) → Đồ họa (Graphics).',
        'Chọn Google Chrome hoặc Microsoft Edge. Nếu chưa có trong danh sách, bấm thêm ứng dụng và tìm tới chrome.exe hoặc msedge.exe.',
        'Chọn Hiệu suất cao (High performance), rồi bấm Lưu nếu có.',
        'Đóng hết cửa sổ trình duyệt và mở lại. Tên card ở màn hình chính phải đổi sang card rời, ví dụ GeForce hoặc Radeon RX.'
      ]), el('p', '', 'Vẫn chậm thì thử:'), lines([
        'Cắm sạc, vì nhiều laptop giảm sức mạnh khi chạy pin.',
        'Trong cài đặt trình duyệt, mục Hệ thống, bật tăng tốc phần cứng (hardware acceleration).',
        'Bỏ chọn "Đồ họa cao" ở màn hình chính.'
      ])]);
      fps.id = 'fpsGuide';
      $('guide').append(fps);
    }

    function tab(name) {
      document.querySelectorAll('#infoTabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === name));
      $('boardTab').hidden = name !== 'board';
      $('guide').hidden = name !== 'guide';
      $('facesTab').hidden = name !== 'faces';
      if (name === 'board') drawBoard(); else if (name === 'guide') drawGuide();
      $('infoBody').scrollTop = 0;
    }
    const info = {
      refresh() { if (info.open && !$('boardTab').hidden) drawBoard(); },
      get open() { return !$('info').hidden; },
      show(name, back) { from = back; mode = game.mode; dev = online.device; game.show('info'); tab(name); },
      showFps() { info.show('guide', 'menu'); $('fpsGuide').scrollIntoView(); },
      close() { game.show(from); }
    };
    document.querySelectorAll('#infoTabs button').forEach((b) => b.addEventListener('click', () => tab(b.dataset.tab)));
    document.querySelectorAll('#boardTabs button').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; drawBoard(); }));
    document.querySelectorAll('#deviceTabs button').forEach((b) => b.addEventListener('click', () => { dev = b.dataset.dev; drawBoard(); }));
    $('gpuHelp').addEventListener('click', info.showFps);
    document.querySelectorAll('[data-info]').forEach((b) => b.addEventListener('click', () => info.show(b.dataset.info, b.closest('.panel').id)));
    $('infoClose').addEventListener('click', info.close);
    return info;
  };
})();
