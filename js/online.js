// Bảng xếp hạng chung qua Firebase REST. Chỉ gửi khi người chơi phá kỷ lục của chính mình.
(function () {
  'use strict';
  const CG = window.CG, LIMIT = 300;

  CG.createOnline = function (store, board, device, onChange) {
    const url = String(window.SANGA_DB || '').trim().replace(/\/+$/, '');
    const lists = { time: null, snake: null }, full = {};
    let status = url ? 'load' : 'off', queue = Promise.resolve();
    const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
    // Mã người chơi: 1 ký tự loại máy (m: điện thoại, w: máy tính) + 15 ký tự ngẫu nhiên.
    let pid = String(store.get('pid', ''));
    if (!/^[mw0-9a-f][0-9a-f]{15}$/.test(pid)) pid = hex(8);
    if (pid[0] !== device) {
      if (!/^[mw]/.test(pid)) store.set('sent', {}); // mã kiểu cũ: gửi lại điểm một lần để gắn loại máy
      pid = device + pid.slice(1);
      store.set('pid', pid);
    }

    // Vé của mỗi ván: máy chủ ghi giờ bắt đầu, điểm chỉ được nhận khi đã trôi qua đủ thời gian chơi, và mỗi vé dùng một lần.
    let ticket = null, waitT = 0;
    const waiting = {};
    async function open() {
      const g = hex(12), ga = Date.now();
      await call(`/plays/${g}.json`, { '.sv': 'timestamp' });
      return { g, ga };
    }

    async function call(path, body, method) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
      try {
        const r = await fetch(url + path, { signal: stop.signal, cache: 'no-store', method: method || (body ? 'PUT' : 'GET'), body: body && JSON.stringify(body) });
        if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
        return await r.json();
      } finally { clearTimeout(timer); }
    }
    async function push(mode) {
      waiting[mode] = false;
      const e = board.mine(mode), sent = store.get('sent', {}), key = mode + '|' + board.name + '|' + device;
      if (!board.name || CG.badName(board.name) || !e || e.s <= (sent[key] || 0) || e.s >= 1e6) return;
      // Khóa bắt đầu bằng loại máy rồi tới điểm, nhờ vậy lấy được top riêng từng loại máy mà không cần thêm chỉ mục.
      const id = device + String(Math.round(e.s)).padStart(6, '0') + pid.slice(1) + Date.now().toString(36);
      const row = { n: e.n, s: e.s, k: e.k || 0, t: e.t || 0, p: pid, d: { '.sv': 'timestamp' } };
      if (!e.g) { // lúc bắt đầu ván bị mất mạng: xin vé bây giờ, chờ đủ thời gian rồi gửi
        try { Object.assign(e, await open()); board.save(); } catch (err) { if (err.status !== 401) throw err; }
      }
      if (e.g) {
        const wait = e.ga + row.t * 1000 - Date.now();
        if (wait > 0) { waiting[mode] = true; clearTimeout(waitT); waitT = setTimeout(api.sync, wait + 500); return; }
        const { g } = e;
        try { await call('/.json', { [`scores/${mode}/${id}`]: Object.assign(row, { g }), [`plays/${g}`]: false }, 'PATCH'); }
        catch (err) { if (err.status === 401) { delete e.g; board.save(); } throw err; } // vé hỏng thì lần sau xin vé mới
        delete e.g; board.save();
      } else await call(`/scores/${mode}/${id}.json`, row); // Firebase còn dùng luật cũ, chưa có vé
      sent[key] = e.s;
      store.set('sent', sent);
    }
    // Mỗi người (máy + nickname) chỉ giữ lượt cao nhất. Dòng cũ chưa có loại máy thì nhập vào dòng mới của cùng người.
    async function pull(mode) {
      const top = async (query) => Object.values((await call(`/scores/${mode}.json?${query}&limitToLast=${LIMIT}`)) || {});
      let raw = await top('orderBy=%22s%22');
      const more = { '': raw.length < LIMIT, m: true, w: true };
      if (!more['']) for (const v of ['m', 'w']) { // quá đông: tải riêng để điểm điện thoại không bị đẩy khỏi bảng
        const part = await top(`orderBy=%22$key%22&startAt=%22${v}%22&endAt=%22${v}~%22`);
        more[v] = part.length < LIMIT;
        raw = raw.concat(part);
      }
      const best = new Map();
      for (const e of raw) {
        if (!e || typeof e.n !== 'string' || !Number.isFinite(e.s)) continue;
        const p = String(e.p), who = p.slice(1) + '|' + e.n, v = /^[mw]/.test(p) ? p[0] : '';
        const key = v + who, old = best.get(key);
        if (!old || e.s > old.s) best.set(key, { v, who, n: CG.badName(e.n) ? '(đã ẩn)' : e.n.slice(0, 14), s: e.s, k: e.k, t: e.t, d: e.d, p });
      }
      for (const [key, e] of best) if (!e.v && ['m', 'w'].some((v) => best.has(v + e.who) && best.get(v + e.who).s >= e.s)) best.delete(key);
      lists[mode] = [...best.values()].sort((a, b) => b.s - a.s || a.d - b.d);
      full[mode] = more;
    }
    async function run() {
      try {
        for (const m of ['time', 'snake']) {
          try { await push(m); } catch (e) { console.warn('Chưa gửi được điểm:', e.message); } // lần sau tự gửi lại
          await pull(m);
        }
        status = 'ok';
      } catch (e) { status = 'fail'; }
      onChange();
    }
    const api = {
      get status() { return status; },
      sync() { if (url) queue = queue.then(run); return queue; },
      device, waiting,
      begin() { const t = (ticket = {}); if (url) open().then((v) => Object.assign(t, v), () => { /* mất mạng: xin lại lúc gửi điểm */ }); },
      stamp: (entry) => Object.assign(entry, ticket),
      list: (mode, dev) => lists[mode] && (dev ? lists[mode].filter((e) => e.v === dev) : lists[mode]),
      mine: (mode) => (lists[mode] || []).find((e) => e.p === pid && e.n === board.name) || null,
      complete: (mode, dev) => !!(full[mode] && full[mode][dev]) // đã tải hết mọi người, nên biết được tổng số
    };
    return api;
  };
})();
