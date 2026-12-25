// Hàm dùng chung: số ngẫu nhiên có hạt giống, noise, ghép hình khối.
(function () {
  'use strict';
  const trapped = 'CG' in window; // đây là file đầu tiên, có sẵn CG tức là script lạ đã đặt bẫy từ trước
  const CG = (window.CG = window.CG || {});
  CG.trapped = trapped;

  CG.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  CG.lerp = (a, b, t) => a + (b - a) * t;
  CG.smooth = (a, b, v) => {
    const t = CG.clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  CG.rand = (a, b) => a + Math.random() * (b - a);
  CG.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  CG.wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // Bản đồ luôn giống nhau giữa các lần chơi nhờ hạt giống cố định.
  CG.seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  function hash(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  CG.noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    return CG.lerp(
      CG.lerp(hash(xi, yi), hash(xi + 1, yi), u),
      CG.lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
  };

  // Khoảng cách từ điểm (cx,cz) tới đoạn thẳng a-b trên mặt đất.
  CG.segDist = (ax, az, bx, bz, cx, cz) => {
    const dx = bx - ax, dz = bz - az;
    const t = CG.clamp(((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(ax + dx * t - cx, az + dz * t - cz);
  };

  // Một mảnh hình khối: geometry + màu + vị trí / xoay / tỉ lệ.
  CG.part = (geo, color, p, r, s) => {
    p = p || [0, 0, 0]; r = r || [0, 0, 0]; s = s === undefined ? 1 : s;
    if (typeof s === 'number') s = [s, s, s];
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p[0], p[1], p[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])),
      new THREE.Vector3(s[0], s[1], s[2]));
    return { geo, color: new THREE.Color(color), m };
  };

  // Ghép nhiều mảnh thành một geometry có màu theo đỉnh (giảm số lần vẽ).
  CG.merge = (parts, flat) => {
    const pos = [], nor = [], col = [];
    for (const p of parts) {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      g.applyMatrix4(p.m);
      const a = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < a.length; i += 3) {
        pos.push(a[i], a[i + 1], a[i + 2]);
        nor.push(n[i], n[i + 1], n[i + 2]);
        col.push(p.color.r, p.color.g, p.color.b);
      }
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (flat) out.computeVertexNormals();
    return out;
  };
})();
