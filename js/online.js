// Bảng xếp hạng chung qua Firebase REST. Chỉ gửi khi người chơi phá kỷ lục của chính mình.
(function () {
  'use strict';
  const CG = window.CG, LIMIT = 300;

  CG.createOnline = function (store, board, onChange) {
    const url = String(window.SANGA_DB || '').trim().replace(/\/+$/, '');
    const lists = { time: null, snake: null }, full = {};
    let status = url ? 'load' : 'off', queue = Promise.resolve();
    let pid = store.get('pid', '');
    if (!/^[0-9a-f]{16}$/.test(pid)) {
      pid = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
      store.set('pid', pid);
    }

    async function call(path, body) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
      try {
        const r = await fetch(url + path, { signal: stop.signal, cache: 'no-store', method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } finally { clearTimeout(timer); }
    }
    async function push(mode) {
      const e = board.mine(mode), sent = store.get('sent', {}), key = mode + '|' + board.name;
      if (!board.name || CG.badName(board.name) || !e || e.s <= (sent[key] || 0) || e.s >= 1e6) return;
      await call(`/scores/${mode}.json`, { n: e.n, s: e.s, k: e.k || 0, t: e.t || 0, p: pid, d: { '.sv': 'timestamp' } });
      sent[key] = e.s;
      store.set('sent', sent);
    }
    // Mỗi người (máy + nickname) chỉ giữ lượt cao nhất.
    async function pull(mode) {
      const raw = Object.values((await call(`/scores/${mode}.json?orderBy=%22s%22&limitToLast=${LIMIT}`)) || {});
      const best = new Map();
      for (const e of raw) {
        if (!e || typeof e.n !== 'string' || !Number.isFinite(e.s)) continue;
        const key = e.p + '|' + e.n, old = best.get(key);
        if (!old || e.s > old.s) best.set(key, { n: CG.badName(e.n) ? '(đã ẩn)' : e.n.slice(0, 14), s: e.s, k: e.k, t: e.t, d: e.d, p: e.p });
      }
      lists[mode] = [...best.values()].sort((a, b) => b.s - a.s || a.d - b.d);
      full[mode] = raw.length < LIMIT;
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
      list: (mode) => lists[mode],
      mine: (mode) => (lists[mode] || []).find((e) => e.p === pid && e.n === board.name) || null,
      complete: (mode) => !!full[mode] // đã tải hết mọi người, nên biết được tổng số
    };
  };
})();
