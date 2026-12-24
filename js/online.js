// Bảng xếp hạng chung qua Firebase REST. Chỉ gửi khi người chơi phá kỷ lục của chính mình.
(function () {
  'use strict';
  const CG = window.CG, LIMIT = 300;

  CG.createOnline = function (store, board, device, onChange) {
    const url = String(window.SANGA_DB || '').trim().replace(/\/+$/, '');
    const lists = { time: null, snake: null }, full = {};
    let status = url ? 'load' : 'off', queue = Promise.resolve();
    // Mã người chơi: 1 ký tự loại máy (m: điện thoại, w: máy tính) + 15 ký tự ngẫu nhiên.
    let pid = String(store.get('pid', ''));
    if (!/^[mw0-9a-f][0-9a-f]{15}$/.test(pid)) pid = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
    if (pid[0] !== device) {
      if (!/^[mw]/.test(pid)) store.set('sent', {}); // mã kiểu cũ: gửi lại điểm một lần để gắn loại máy
      pid = device + pid.slice(1);
      store.set('pid', pid);
    }

    async function call(path, body) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
      try {
        const r = await fetch(url + path, { signal: stop.signal, cache: 'no-store', method: body ? 'PUT' : 'GET', body: body && JSON.stringify(body) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } finally { clearTimeout(timer); }
    }
    async function push(mode) {
      const e = board.mine(mode), sent = store.get('sent', {}), key = mode + '|' + board.name + '|' + device;
      if (!board.name || CG.badName(board.name) || !e || e.s <= (sent[key] || 0) || e.s >= 1e6) return;
      // Khóa bắt đầu bằng loại máy rồi tới điểm, nhờ vậy lấy được top riêng từng loại máy mà không cần thêm chỉ mục.
      const id = device + String(Math.round(e.s)).padStart(6, '0') + pid.slice(1) + Date.now().toString(36);
      await call(`/scores/${mode}/${id}.json`, { n: e.n, s: e.s, k: e.k || 0, t: e.t || 0, p: pid, d: { '.sv': 'timestamp' } });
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
    return {
      get status() { return status; },
      sync() { if (url) queue = queue.then(run); return queue; },
      device,
      list: (mode, dev) => lists[mode] && (dev ? lists[mode].filter((e) => e.v === dev) : lists[mode]),
      mine: (mode) => (lists[mode] || []).find((e) => e.p === pid && e.n === board.name) || null,
      complete: (mode, dev) => !!(full[mode] && full[mode][dev]) // đã tải hết mọi người, nên biết được tổng số
    };
  };
})();
