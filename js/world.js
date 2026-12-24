// Thảo nguyên: địa hình, hồ nước, cỏ, bụi rậm, cây, trời mây, cối xay gió.
(function () {
  'use strict';
  const CG = window.CG;
  const { part, merge, noise, smooth, lerp } = CG;

  const { area: AREA, lake: LAKE, beach: BEACH, stones: STONES, boat: BOAT, mounds: MOUNDS } = CG.MAP; // số liệu nằm ở js/map.js
  const WATER_Y = -0.55;
  const SUN = new THREE.Vector3(-0.72, 0.5, -0.32).normalize(); // hướng mặt trời hoặc mặt trăng, đổi theo giờ

  // Bảng màu ba thời điểm: 0 = ngày, 1 = hoàng hôn, 2 = đêm. Giá trị ở giữa được pha dần.
  const DIRS = { day: [-0.72, 0.5, -0.32], dusk: [-0.36, 0.3, -0.88], set: [-0.32, -0.08, -0.94], moon: [0.3, 0.4, -0.86] };
  const PAL = {
    horizon: [[0.80, 0.80, 0.66], [1.05, 0.46, 0.17], [0.060, 0.115, 0.20]],
    mid:     [[0.30, 0.58, 0.86], [0.80, 0.30, 0.22], [0.024, 0.050, 0.125]],
    zenith:  [[0.10, 0.30, 0.66], [0.20, 0.13, 0.34], [0.007, 0.014, 0.050]],
    glow:    [[1.00, 0.72, 0.38], [1.60, 0.62, 0.16], [0.10, 0.15, 0.25]],
    fog:     [[0.546, 0.610, 0.485], [0.66, 0.31, 0.17], [0.030, 0.058, 0.105]],
    light:   [[3.10, 2.35, 1.35], [3.60, 1.60, 0.62], [0.75, 1.05, 1.65]],
    hemiSky: [[1.06, 1.35, 1.70], [1.45, 0.92, 0.88], [0.48, 0.70, 1.18]],
    hemiGnd: [[0.43, 0.43, 0.12], [0.46, 0.27, 0.16], [0.09, 0.14, 0.20]],
    cloud:   [[0.47, 0.54, 0.63], [0.62, 0.22, 0.16], [0.012, 0.022, 0.045]],
    waterA:  [[0.42, 0.62, 0.74], [1.05, 0.46, 0.20], [0.055, 0.110, 0.20]],
    waterB:  [[0.12, 0.38, 0.72], [0.34, 0.20, 0.38], [0.016, 0.038, 0.10]],
    deep:    [[0.02, 0.20, 0.27], [0.07, 0.09, 0.17], [0.005, 0.020, 0.045]],
    spec:    [[1.40, 1.19, 0.84], [2.60, 1.25, 0.45], [0.60, 0.75, 1.00]],
    window:  [[0.075, 0.16, 0.24], [1.30, 0.62, 0.20], [2.20, 1.15, 0.36]]
  };
  const now = {};
  for (const k in PAL) now[k] = new THREE.Vector3(...PAL[k][0]);
  const extra = { moon: { value: 0 }, foam: { value: 1 }, disc: { value: 1 } };

  function heightAt(x, z) {
    const d = Math.hypot(x, z);
    let h = 0.5 + noise(x * 0.035 + 40, z * 0.035 + 40) * 2.4 + noise(x * 0.1, z * 0.1) * 0.35;
    h += 1.3 * Math.exp(-(d * d) / 160);                       // gò đất người chơi đứng
    for (const m of MOUNDS) h += m.high * Math.exp(-((x - m.x) * (x - m.x) + (z - m.z) * (z - m.z)) / (2 * m.wide * m.wide));
    h += smooth(80, 210, d) * noise(x * 0.013 + 9, z * 0.013) * 26; // đồi xa
    const ld = Math.hypot(x - LAKE.x, z - LAKE.z) + (noise(x * 0.12, z * 0.12) - 0.5) * 5;
    return lerp(-2.6, h, smooth(LAKE.r - 6, LAKE.r + 9, ld));
  }

  // Mức cát và đá ở một điểm, từ 0 tới 1, mép loang lổ tự nhiên.
  const ragged = (x, z) => (noise(x * 0.35 + 11, z * 0.35 + 5) - 0.5) * 0.35;
  const sandAt = (x, z) => 1 - smooth(0.75, 1.05, Math.hypot((x - BEACH.x) / BEACH.rx, (z - BEACH.z) / BEACH.rz) + ragged(x, z));
  const stoneAt = (x, z) => 1 - smooth(0.75, 1.1, Math.hypot(x - STONES.x, z - STONES.z) / STONES.r + ragged(x, z));

  const lambert = (o) => new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, o));

  function buildSky(scene) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: SUN }, hor: { value: now.horizon }, mid: { value: now.mid }, zen: { value: now.zenith }, glow: { value: now.glow }, moon: extra.moon, disc: extra.disc },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `
        varying vec3 d; uniform vec3 sun, hor, mid, zen, glow; uniform float moon, disc;
        void main(){
          vec3 v = normalize(d);
          float h = max(v.y, 0.);
          vec3 c = mix(hor, mid, smoothstep(0., .28, h));
          c = mix(c, zen, smoothstep(.25, .95, h));
          float s = max(dot(v, sun), 0.);
          c += glow * (pow(s, 6.) * .22 + pow(s, 60.) * .35);
          c += vec3(1.,.93,.75) * smoothstep(.9988, .9994, s) * 4. * disc;
          // Mặt trăng có vài vệt tối.
          vec3 q = (v - sun * s) * 26.;
          float spots = .5 + .5 * sin(q.x*3.1 + 1.) * sin(q.y*4.3 + q.z*2.);
          c = mix(c, vec3(1.5,1.5,1.3) * (.72 + .28*spots), smoothstep(.9990, .9993, s) * moon);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), mat);
    sky.renderOrder = -10;
    scene.add(sky);
  }

  function buildClouds(scene, rng) {
    const ico = new THREE.IcosahedronGeometry(1, 2);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: 0x000000 });
    const clouds = [];
    for (let i = 0; i < 16; i++) {
      const parts = [], n = 4 + Math.floor(rng() * 4);
      for (let k = 0; k < n; k++) {
        const s = 9 + rng() * 11;
        parts.push(part(ico, 0xffffff, [(k - n / 2) * 11 + rng() * 5, rng() * 4, rng() * 12], null, [s, s * 0.5, s * 0.75]));
      }
      const m = new THREE.Mesh(merge(parts), mat);
      const a = (i / 16) * Math.PI * 2 + rng() * 0.3, r = 270 + rng() * 170;
      m.position.set(Math.cos(a) * r, 75 + rng() * 75, Math.sin(a) * r);
      m.rotation.y = -a + Math.PI / 2;
      scene.add(m);
      clouds.push(m);
    }
    return { clouds, mat };
  }

  function buildTerrain(scene) {
    const g = new THREE.PlaneGeometry(560, 560, 190, 190);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const c = new THREE.Color(), tone = new THREE.Color(), dry = new THREE.Color(0x9a9a48), lush = new THREE.Color(0x557f35),
      sand = new THREE.Color(0xcdb57f), mud = new THREE.Color(0x4d5a3e), beach = new THREE.Color(0xe0c98f), gravel = new THREE.Color(0x8f8b7d);
    // Lưới dày ở giữa (khoảng 1 m) và thưa dần ra xa, số tam giác không đổi.
    const spread = (v) => { const u = v / 280; return 280 * u * (0.35 + 0.65 * u * u); };
    for (let i = 0; i < p.count; i++) {
      const x = spread(p.getX(i)), z = spread(p.getZ(i)), h = heightAt(x, z);
      p.setXYZ(i, x, h, z);
      c.copy(lush).lerp(dry, smooth(0.3, 0.75, noise(x * 0.045 + 7, z * 0.045 + 3)));
      c.multiplyScalar(0.86 + noise(x * 0.4, z * 0.4) * 0.28);
      const tint = 0.9 + noise(x * 0.9, z * 0.9) * 0.2;
      c.lerp(tone.copy(gravel).multiplyScalar(tint), stoneAt(x, z) * 0.9);
      c.lerp(tone.copy(beach).multiplyScalar(tint), sandAt(x, z));
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 14) {
        c.lerp(sand, 1 - smooth(-0.2, 0.55, h));
        c.lerp(mud, 1 - smooth(-1.6, -0.6, h));
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, lambert());
    m.receiveShadow = true;
    scene.add(m);
  }

  function buildMountains(scene, rng) {
    const parts = [];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + rng() * 0.12, r = 330 + rng() * 90, h = 45 + rng() * 75;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const rot = rng() * 3;
      const cone = new THREE.ConeGeometry(1, 1, 7, 1);
      parts.push(part(cone, 0x6d8696, [x, h / 2 - 6, z], [0, rot, 0], [h * 1.05, h, h * 0.9]));
      if (h > 85) parts.push(part(cone, 0xf2f5f7, [x, h * 0.86 - 5.6, z], [0, rot, 0], [h * 0.31, h * 0.29, h * 0.267]));
    }
    scene.add(new THREE.Mesh(merge(parts, true), lambert()));
  }

  function buildWater(scene) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { t: { value: 0 }, sun: { value: SUN }, wa: { value: now.waterA }, wb: { value: now.waterB }, deep: { value: now.deep }, spec: { value: now.spec }, foam: extra.foam },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `
        varying vec3 w; uniform float t, foam; uniform vec3 sun, wa, wb, deep, spec;
        void main(){
          vec2 p = w.xz;
          float a = cos(p.x*.9 + t*1.1)*.030 + cos((p.x+p.y)*1.7 + t*1.7)*.026 + cos(p.x*2.9 - p.y*3.7 + t*2.3)*.022;
          float b = cos(p.y*1.1 - t*.9)*.030 + cos((p.x-p.y)*1.9 - t*1.5)*.026 + cos(p.x*3.3 + p.y*2.6 - t*2.6)*.022;
          vec3 n = normalize(vec3(a, 1., b));
          vec3 v = normalize(cameraPosition - w);
          float f = pow(1. - max(dot(n, v), 0.), 3.);
          vec3 r = reflect(-v, n);
          vec3 sky = mix(wa, wb, smoothstep(0., .4, r.y));
          vec3 c = mix(deep, sky, .18 + .62*f);
          c += spec * pow(max(dot(r, sun), 0.), 90.);
          c += vec3(.9) * smoothstep(.066, .078, a + b*.4) * .16 * foam;
          gl_FragColor = vec4(c, .93);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 9, 48), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(LAKE.x, WATER_Y, LAKE.z);
    scene.add(m);
    return mat;
  }

  // Vật liệu lay động theo gió, pháp tuyến hướng lên để cỏ ăn sáng cùng mặt đất.
  function windMaterial(time, strength) {
    const mat = lambert({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uT = time;
      s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec4 ip = instanceMatrix * vec4(0.,0.,0.,1.);
        float sway = sin(uT*1.7 + ip.x*.33 + ip.z*.27) + .45*sin(uT*3.3 + ip.x*.9 - ip.z*.6);
        transformed.x += sway * ${strength.toFixed(3)} * position.y * position.y;`);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
        'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    return mat;
  }

  function bladeGeometry(blades, w, h, base, tip, rng) {
    const pos = [], nor = [], col = [], a = new THREE.Color(base), b = new THREE.Color(tip);
    for (let i = 0; i < blades; i++) {
      const an = rng() * Math.PI * 2, ox = (rng() - 0.5) * 0.35, oz = (rng() - 0.5) * 0.35;
      const dx = Math.cos(an) * w, dz = Math.sin(an) * w, hh = h * (0.65 + rng() * 0.5);
      const lx = (rng() - 0.5) * 0.35 * hh, lz = (rng() - 0.5) * 0.35 * hh;
      pos.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox + lx, hh, oz + lz);
      for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
      col.push(a.r, a.g, a.b, a.r, a.g, a.b, b.r, b.g, b.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  function scatter(scene, geo, mat, count, place, rng) {
    const im = new THREE.InstancedMesh(geo, mat, count);
    const o = new THREE.Object3D(), c = new THREE.Color();
    let n = 0;
    for (let tries = 0; n < count && tries < count * 6; tries++) {
      const p = place(rng);
      if (!p) continue;
      o.position.set(p.x, heightAt(p.x, p.z) - 0.03, p.z);
      o.rotation.y = rng() * Math.PI * 2;
      o.scale.setScalar(p.s);
      o.updateMatrix();
      im.setMatrixAt(n, o.matrix);
      im.setColorAt(n, c.set(p.c || 0xffffff));
      n++;
    }
    im.count = n;
    im.frustumCulled = false;
    scene.add(im);
    return im;
  }

  const dry = (x, z, margin) => heightAt(x, z) > WATER_Y + margin;

  function buildGrass(scene, time, rng) {
    const mat = windMaterial(time, 0.16);
    const c = new THREE.Color(), A = new THREE.Color(0xffffff), B = new THREE.Color(0xffdf86);
    const grass = scatter(scene, bladeGeometry(5, 0.035, 0.5, 0x456f2c, 0xa3c05c, rng), mat, 30000, (r) => {
      const a = r() * Math.PI * 2, d = 0.8 + Math.pow(r(), 0.8) * 74;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!dry(x, z, 0.5) || sandAt(x, z) > r() * 0.7 || stoneAt(x, z) > 0.15 + r() * 0.8) return null;
      c.copy(A).lerp(B, smooth(0.3, 0.8, noise(x * 0.045 + 7, z * 0.045 + 3)));
      return { x, z, s: 0.65 + r() * 0.7 + noise(x * 0.2, z * 0.2) * 0.4, c: c.clone() };
    }, rng);
    grass.receiveShadow = true;

    // Hoa dại mọc theo cụm.
    const petals = new THREE.SphereGeometry(0.07, 6, 4);
    const stem = merge([part(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 4), 0x5f9038, [0, 0.25, 0])]);
    const flower = merge([
      ...[0, 1, 2, 3, 4].map((i) => part(petals, 0xffffff, [Math.cos(i * 1.257) * 0.07, 0.52, Math.sin(i * 1.257) * 0.07], null, [1, 0.5, 1])),
      part(petals, 0xffc93c, [0, 0.54, 0], null, 0.7)
    ]);
    const tones = [0xff8fb1, 0xffffff, 0xc79bff, 0xffd54a, 0xff6f59];
    const spots = [];
    scatter(scene, flower, windMaterial(time, 0.16), 1100, (r) => {
      const a = r() * Math.PI * 2, d = 3 + Math.pow(r(), 0.7) * 60;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, n = noise(x * 0.09 + 60, z * 0.09);
      if (n < 0.55 || !dry(x, z, 0.6) || sandAt(x, z) > 0.2 || stoneAt(x, z) > 0.3) return null;
      const f = { x, z, s: 0.6 + r() * 0.5, c: tones[Math.floor(noise(x * 0.06, z * 0.06 + 90) * 4.99)] };
      spots.push({ x, z, s: f.s });
      return f;
    }, rng);
    let si = 0;
    scatter(scene, stem, windMaterial(time, 0.16), spots.length, () => spots[si++], rng);

    // Lau sậy ven hồ.
    const reed = merge([
      part(new THREE.CylinderGeometry(0.02, 0.03, 1.7, 4), 0x7d9448, [0, 0.85, 0]),
      part(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 6), 0x6b4423, [0, 1.65, 0]),
      part(new THREE.ConeGeometry(0.05, 1.3, 3), 0x8aa850, [0.14, 0.62, 0.05], [0, 0, -0.18]),
      part(new THREE.ConeGeometry(0.05, 1.1, 3), 0x94b05a, [-0.12, 0.54, -0.06], [0, 0, 0.2])
    ]);
    scatter(scene, reed, windMaterial(time, 0.035), 420, (r) => {
      const a = r() * Math.PI * 2, d = LAKE.r - 3 + r() * 9;
      const x = LAKE.x + Math.cos(a) * d, z = LAKE.z + Math.sin(a) * d, h = heightAt(x, z);
      if (h < WATER_Y - 0.45 || h > WATER_Y + 0.5 || noise(x * 0.16, z * 0.16 + 30) < 0.47 || sandAt(x, z) > 0.2) return null;
      return { x, z, s: 0.8 + r() * 0.6 };
    }, rng);
    return grass;
  }

  function buildLilies(scene, rng) {
    const parts = [], pad = new THREE.CircleGeometry(0.6, 9, 0.3, 5.7);
    for (let i = 0; i < 26; i++) {
      const a = rng() * 6.28, d = LAKE.r - 9 + rng() * 7;
      const x = LAKE.x + Math.cos(a) * d, z = LAKE.z + Math.sin(a) * d;
      if (heightAt(x, z) > WATER_Y - 0.1) continue;
      parts.push(part(pad, 0x4f8f3f, [x, WATER_Y + 0.03, z], [-Math.PI / 2, 0, rng() * 6], 0.7 + rng() * 0.8));
      if (rng() < 0.45) parts.push(part(new THREE.ConeGeometry(0.2, 0.3, 6, 1, true), 0xff9ec4, [x, WATER_Y + 0.17, z], [Math.PI, 0, 0]));
    }
    scene.add(new THREE.Mesh(merge(parts), lambert({ side: THREE.DoubleSide })));
  }

  function buildTrees(scene, rng) {
    const ico = new THREE.IcosahedronGeometry(1, 1), cyl = new THREE.CylinderGeometry(0.6, 1, 1, 6);
    const acacia = merge([
      part(cyl, 0x6e4e33, [0, 1.6, 0], [0, 0, 0.08], [0.32, 3.4, 0.32]),
      part(cyl, 0x6e4e33, [-0.95, 3.9, 0], [0, 0, 0.75], [0.19, 2.6, 0.19]),
      part(cyl, 0x6e4e33, [0.75, 4.0, 0.2], [0.15, 0, -0.65], [0.19, 2.6, 0.19]),
      part(ico, 0x6b8f3a, [-1.9, 5.1, 0.2], [0, 1, 0], [2.7, 0.75, 2.3]),
      part(ico, 0x7da043, [1.7, 5.3, 0.3], [0, 2, 0], [2.5, 0.7, 2.4]),
      part(ico, 0x89ab4b, [0, 5.8, -0.4], [0, 0.4, 0], [2.4, 0.65, 2.1])
    ], true);
    const oak = merge([
      part(cyl, 0x71543a, [0, 1.2, 0], null, [0.4, 2.6, 0.4]),
      part(ico, 0x4f7f38, [0, 3.9, 0], [0, 0.6, 0], [2.1, 1.9, 2.1]),
      part(ico, 0x5f9142, [1.1, 3.3, 0.6], [0, 2, 0], 1.35),
      part(ico, 0x578a3c, [-1.2, 3.4, -0.4], [1, 0, 0], 1.45)
    ], true);
    const mat = lambert(), trees = [];
    [[acacia, 26], [oak, 26]].forEach(([geo, n], k) => {
      const im = scatter(scene, geo, mat, n, (r) => {
        const a = r() * Math.PI * 2, d = 26 + Math.pow(r(), 0.8) * 120;
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 9 || Math.hypot(x + 46, z + 62) < 14 || sandAt(x, z) > 0.1 || stoneAt(x, z) > 0.1) return null;
        if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 8)) return null;
        const s = (k ? 1 : 1.15) * (0.85 + r() * 0.6);
        trees.push({ x, z, r: 0.6 * s });
        return { x, z, s };
      }, rng);
      im.castShadow = true;
    });
    return trees;
  }

  function buildBushes(scene, trees, rng) {
    const ico = new THREE.IcosahedronGeometry(1, 1), mat = lambert(), bushes = [];
    const greens = [0x4c7d33, 0x5b8e3a, 0x6c9c42, 0x3f6f2f];
    const variants = [0, 1, 2, 3].map((v) => {
      const parts = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.28 + rng(), d = i ? 0.55 + rng() * 0.45 : 0, s = 0.6 + rng() * 0.35;
        parts.push(part(ico, greens[(i + v) % 4], [Math.cos(a) * d, 0.45 + rng() * 0.4 + (i ? 0 : 0.35), Math.sin(a) * d], [rng() * 3, rng() * 3, 0], [s, s * 0.85, s]));
      }
      const dot = new THREE.IcosahedronGeometry(0.075, 0), tone = [0xe23e57, 0xffe082, 0xf48fb1, 0x7e57c2][v];
      for (let i = 0; i < 16; i++) {
        const a = rng() * 6.28, e = 0.15 + rng() * 1.1;
        parts.push(part(dot, tone, [Math.cos(a) * Math.cos(e) * 1.45, 0.55 + Math.sin(e) * 0.95, Math.sin(a) * Math.cos(e) * 1.45]));
      }
      return merge(parts, true);
    });
    for (let tries = 0; bushes.length < 52 && tries < 5000; tries++) {
      // 2/3 số bụi nằm phía trước (hướng hồ), rải từ gần tới xa.
      const a = tries % 3 ? -Math.PI / 2 + (rng() - 0.5) * 2.5 : rng() * Math.PI * 2;
      const d = 11 + Math.pow(rng(), 0.85) * 66, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 5.5 || !dry(x, z, 0.6) || sandAt(x, z) > 0.3 || stoneAt(x, z) > 0.2) continue;
      if (bushes.some((b) => Math.hypot(b.x - x, b.z - z) < 5.5)) continue;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
      const s = 0.95 + rng() * 0.5, mesh = new THREE.Mesh(variants[bushes.length % 4], mat);
      mesh.position.set(x, heightAt(x, z) - 0.12, z);
      mesh.rotation.y = rng() * 6;
      mesh.scale.setScalar(s);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      bushes.push({ x, z, s, mesh, shake: 0, busy: false });
    }
    return bushes;
  }

  function buildFarm(scene) {
    const box = new THREE.BoxGeometry(1, 1, 1), x = -46, z = -62, y = heightAt(x, z);
    const parts = [
      part(new THREE.CylinderGeometry(1.7, 2.7, 9, 8), 0xe9dfc8, [0, 4.5, 0]),
      part(new THREE.ConeGeometry(2.3, 2.4, 8), 0xa8432f, [0, 10.2, 0]),
      part(box, 0x6b4a2f, [0, 1.2, 2.45], null, [1.3, 2.4, 0.3]),
      part(box, 0x4d6f86, [0, 6, 2], null, [0.8, 0.9, 0.3]),
      part(box, 0xb0472f, [9, 2, -2], null, [7, 4, 5.5]),
      part(box, 0xf1e8d8, [9, 1.4, 0.8], null, [2.2, 2.8, 0.15]),
      part(box, 0x5c4636, [9, 4.6, -0.6], [0.72, 0, 0], [7.6, 0.25, 4.1]),
      part(box, 0x5c4636, [9, 4.6, -3.4], [-0.72, 0, 0], [7.6, 0.25, 4.1])
    ];
    const g = new THREE.Group();
    const base = new THREE.Mesh(merge(parts, true), lambert());
    base.castShadow = true;
    const blades = [part(box, 0x5c4636, [0, 0, 0], null, 0.6)];
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      blades.push(part(box, 0x6b4a2f, [Math.cos(a) * 2.8, Math.sin(a) * 2.8, 0], [0, 0, a], [5.4, 0.16, 0.12]));
      blades.push(part(box, 0xf6efe0, [Math.cos(a) * 3.3 - Math.sin(a) * 0.5, Math.sin(a) * 3.3 + Math.cos(a) * 0.5, 0], [0, 0, a], [4, 0.9, 0.06]));
    }
    const rotor = new THREE.Mesh(merge(blades, true), lambert());
    rotor.position.set(0, 8.4, 2.6);
    g.add(base, rotor);
    g.position.set(x, y - 0.3, z);
    g.rotation.y = 0.62;
    g.scale.setScalar(1.25);
    scene.add(g);
    // Cửa sổ và cửa kho sáng đèn khi trời tối.
    const winMat = new THREE.MeshBasicMaterial();
    g.add(new THREE.Mesh(merge([
      part(box, 0xffffff, [0, 6, 2.17], null, [0.66, 0.76, 0.02]),
      part(box, 0xffffff, [9, 1.4, 0.89], null, [1.9, 2.5, 0.02])
    ]), winMat));
    return { rotor, winMat };
  }

  function buildProps(scene, rng, solids, hard) {
    const box = new THREE.BoxGeometry(1, 1, 1), parts = [];
    // Hàng rào gỗ chạy bên trái.
    let prev = null;
    for (let i = 0; i < 15; i++) {
      const x = -13 - i * 1.9, z = -9 - i * 2.2 - Math.sin(i * 0.5) * 2, y = heightAt(x, z);
      parts.push(part(box, 0x8a6a47, [x, y + 0.6, z], [0, rng(), 0.05 - rng() * 0.1], [0.17, 1.5, 0.17]));
      if (prev) {
        solids.push({ ax: prev.x, az: prev.z, x, z, r: 0.45 });
        const dx = x - prev.x, dz = z - prev.z, dy = y - prev.y, L = Math.hypot(dx, dz);
        for (const h of [0.55, 1.05]) {
          parts.push(part(box, 0x9b7a54, [(x + prev.x) / 2, (y + prev.y) / 2 + h, (z + prev.z) / 2],
            [0, Math.atan2(-dz, dx), Math.atan2(dy, L)], [L + 0.15, 0.1, 0.07]));
        }
      }
      prev = { x, y, z };
    }
    const rock = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 46; i++) {
      const a = rng() * 6.28, d = 8 + rng() * 70, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.2 + rng() * rng() * 1.1;
      if (s > 0.35) solids.push({ ax: x, az: z, x, z, r: s * 0.95 + 0.3 });
      parts.push(part(rock, rng() < 0.5 ? 0x8f8d84 : 0xa39f92, [x, heightAt(x, z) + s * 0.15, z], [rng() * 3, rng() * 3, 0], [s, s * 0.7, s * 0.9]));
    }
    // Bãi đá: tảng lớn chừa lối đi ở giữa, xen đá vụn.
    const big = [], grey = [0x8f8d84, 0xa39f92, 0x7c7a72, 0xb0aa9a];
    for (let i = 0; i < 400 && big.length < 20; i++) {
      const a = rng() * 6.28, d = Math.sqrt(rng()) * STONES.r, x = STONES.x + Math.cos(a) * d, z = STONES.z + Math.sin(a) * d;
      const s = 0.5 + rng() * rng() * 1.5, r = s * 0.95 + 0.3;
      if (big.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + r + 0.7)) continue;
      big.push({ x, z, r });
      solids.push({ ax: x, az: z, x, z, r });
      hard.push({ x, z, r: s });
      parts.push(part(rock, grey[big.length % 4], [x, heightAt(x, z) + s * 0.25, z], [rng() * 3, rng() * 3, 0], [s, s * (0.7 + rng() * 0.5), s * 0.92]));
    }
    for (let i = 0; i < 90; i++) {
      const a = rng() * 6.28, d = Math.sqrt(rng()), s = 0.06 + rng() * 0.14, shell = i < 24;
      const x = shell ? BEACH.x + Math.cos(a) * d * BEACH.rx * 0.8 : STONES.x + Math.cos(a) * d * STONES.r, z = shell ? BEACH.z + Math.sin(a) * d * BEACH.rz * 0.8 : STONES.z + Math.sin(a) * d * STONES.r;
      parts.push(part(rock, shell ? [0xfff1dc, 0xf3b9a4, 0xe8d9c0][i % 3] : grey[i % 4], [x, heightAt(x, z) + s * 0.3, z], [rng() * 3, rng() * 3, 0], shell ? [s * 0.8, s * 0.4, s * 0.6] : [s, s * 0.7, s]));
    }
    // Thuyền gỗ kéo lên bãi cát.
    const bx = BOAT.x, bz = BOAT.z, by = heightAt(bx, bz), wood = [0x9c5f34, 0x7d4a28, 0xc98f55];
    const plank = (color, p, r, s) => { const c = Math.cos(0.5), n = Math.sin(0.5); parts.push(part(box, color, [bx + p[0] * c + p[2] * n, by + p[1], bz - p[0] * n + p[2] * c], [r[0], r[1] + 0.5, r[2]], s)); };
    plank(wood[1], [0, 0.12, 0], [0, 0, 0], [0.9, 0.12, 3.0]);
    for (const s of [-1, 1]) {
      plank(wood[0], [s * 0.58, 0.38, 0], [0, 0, -s * 0.35], [0.09, 0.62, 2.7]);
      plank(wood[0], [s * 0.3, 0.4, 1.62], [0, -s * 0.85, 0], [0.09, 0.58, 0.95]);
    }
    plank(wood[0], [0, 0.4, -1.38], [0, 0, 0], [1.2, 0.58, 0.09]);
    plank(wood[2], [0, 0.45, -0.5], [0, 0, 0], [1.15, 0.07, 0.34]);
    plank(wood[2], [0, 0.45, 0.65], [0, 0, 0], [1.15, 0.07, 0.34]);
    solids.push({ ax: bx - Math.sin(0.5), az: bz - Math.cos(0.5), x: bx + Math.sin(0.5), z: bz + Math.cos(0.5), r: 1.15 });
    hard.push({ x: bx, z: bz, r: 1.2 });

    const m = new THREE.Mesh(merge(parts, true), lambert());
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }

  // Cọc gỗ thấp căng dây quanh vùng đi được, để thấy rõ đâu là giới hạn.
  function buildRing(scene) {
    const box = new THREE.BoxGeometry(1, 1, 1), tri = new THREE.ConeGeometry(1, 1, 3), parts = [], N = Math.round(AREA.r * 2.2), R = AREA.r + 0.9, ball = new THREE.SphereGeometry(1, 10, 8);
    const at = (i) => { const a = i / N * Math.PI * 2, x = AREA.x + Math.cos(a) * R, z = AREA.z + Math.sin(a) * R, h = heightAt(x, z), wet = h < WATER_Y; return { a, x, z, wet, y: h, top: wet ? WATER_Y + 0.08 : h + 0.78 }; };
    for (let i = 0; i < N; i++) {
      const p = at(i), q = at(i + 1), dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz);
      if (p.wet) parts.push(part(ball, i % 2 ? 0xf47b20 : 0xf6f1e0, [p.x, WATER_Y + 0.1, p.z], null, 0.24)); // dưới nước thì dùng phao
      else parts.push(part(box, 0x8a6a47, [p.x, p.y + 0.4, p.z], [0, -p.a, 0], [0.11, 1.0, 0.11]));
      const rope = [0, Math.atan2(-dz, dx), Math.atan2(q.top - p.top, L)];
      parts.push(part(box, 0xe9dcb0, [(p.x + q.x) / 2, (p.top + q.top) / 2, (p.z + q.z) / 2], rope, [L, 0.035, 0.035]));
      if (!p.wet && !q.wet) for (const t of [0.25, 0.5, 0.75]) parts.push(part(tri, t === 0.5 ? 0xf6f1e0 : 0xe2412f, [p.x + dx * t, p.top + (q.top - p.top) * t - 0.11, p.z + dz * t], [Math.PI, rope[1], 0], [0.09, 0.2, 0.02]));
    }
    const m = new THREE.Mesh(merge(parts, true), lambert());
    m.castShadow = true;
    scene.add(m);
  }

  function buildBirds(scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.35, 1.5, 0.7, -0.2, 0, 0, -0.35, 0, 0, 0.35, -1.5, 0.7, -0.2], 3));
    const mat = new THREE.MeshBasicMaterial({ color: 0x36424c, side: THREE.DoubleSide }), birds = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(g, mat), k = Math.ceil(i / 2);
      b.position.set((i % 2 ? 1 : -1) * k * 2.3, 0, -k * 2.1);
      birds.add(b);
    }
    scene.add(birds);
    return birds;
  }

  // Sao trên trời và đom đóm trên cỏ: chấm sáng nhấp nháy, chỉ vẽ khi trời tối.
  function buildDots(scene, time, points, size, color, wander) {
    const pos = [], ph = [];
    for (const p of points) { pos.push(p[0], p[1], p[2]); ph.push(p[3]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 1));
    const vis = { value: 0 };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { t: time, vis, col: { value: new THREE.Color(color) } },
      vertexShader: `
        attribute float ph; uniform float t; varying float a;
        void main(){
          vec3 p = position;
          ${wander ? 'p += vec3(sin(t*.5+ph*7.), sin(t*.8+ph*11.)*.4, cos(t*.43+ph*5.)) * 1.3; a = pow(.5+.5*sin(t*1.9+ph*20.), 3.);' : 'a = (.55+.45*sin(t*1.6+ph*40.)) * (.35+ph*.65);'}
          vec4 v = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * v;
          gl_PointSize = ${wander ? `clamp(${size.toFixed(1)} / -v.z, 2., 26.)` : `${size.toFixed(1)} * (.6 + ph)`};
        }`,
      fragmentShader: `
        uniform float vis; uniform vec3 col; varying float a;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(col, a * vis * pow(max(0., 1. - d), 1.6)); }`
    }));
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return { m, vis };
  }

  CG.createWorld = function (scene) {
    const rng = CG.seeded(20261);
    const time = { value: 0 };
    scene.fog = new THREE.Fog(0xc3cdb9, 70, 470);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    const sun = new THREE.DirectionalLight(0xffe2b0, 3.1);
    sun.target.position.set(0, 0, -20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -58; sc.right = sc.top = 58; sc.near = 10; sc.far = 190;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.06;
    scene.add(hemi, sun, sun.target);

    buildSky(scene);
    const { clouds, mat: cloudMat } = buildClouds(scene, rng);
    buildTerrain(scene);
    buildMountains(scene, rng);
    const water = buildWater(scene);
    const grass = buildGrass(scene, time, rng);
    const grassFull = grass.count;
    buildLilies(scene, rng);
    const trees = buildTrees(scene, rng);
    const bushes = buildBushes(scene, trees, rng);
    const { rotor, winMat } = buildFarm(scene);
    const solids = bushes.map((b) => ({ ax: b.x, az: b.z, x: b.x, z: b.z, r: b.s * 1.3 + 0.35 }));
    trees.forEach((t) => solids.push({ ax: t.x, az: t.z, x: t.x, z: t.z, r: t.r + 0.35 }));
    const hard = trees.map((t) => ({ x: t.x, z: t.z, r: t.r })); // vật mà gà và rắn phải đi vòng
    buildProps(scene, rng, solids, hard);
    buildRing(scene);
    const near = solids.filter((o) => CG.segDist(o.ax, o.az, o.x, o.z, AREA.x, AREA.z) < AREA.r + o.r);
    const birds = buildBirds(scene);

    const starPts = [], flyPts = [], A0 = new THREE.Vector3(), moonDir = new THREE.Vector3(...DIRS.moon).normalize();
    for (let i = 0; i < 850; i++) {
      const a = rng() * 6.283, y = 0.04 + rng() * 0.95, r = Math.sqrt(1 - y * y) * 570;
      if (A0.set(Math.cos(a) * r, y * 570, Math.sin(a) * r).normalize().dot(moonDir) > 0.997) continue; // không đè lên mặt trăng
      starPts.push([Math.cos(a) * r, y * 570, Math.sin(a) * r, rng() * rng()]);
    }
    for (let i = 0; i < 130; i++) {
      const a = rng() * 6.283, d = 4 + rng() * 48, x = Math.cos(a) * d, z = Math.sin(a) * d;
      flyPts.push([x, Math.max(heightAt(x, z), WATER_Y) + 0.7 + rng() * 1.6, z, rng()]);
    }
    const stars = buildDots(scene, time, starPts, 5.5, 0xdfe9ff, false);
    const flies = buildDots(scene, time, flyPts, 130, 0xd6ff5a, true);

    let hour = -1;
    const A = new THREE.Vector3(), B = new THREE.Vector3();
    // k: 0 ngày, 1 hoàng hôn, 2 đêm. Mặt trời lặn hẳn ở 1.5 rồi mặt trăng mới lên.
    function setTime(k) {
      if (Math.abs(k - hour) < 0.0005) return;
      hour = k;
      const i = k < 1 ? 0 : 1, f = k - i;
      for (const n in PAL) now[n].fromArray(PAL[n][i]).lerp(A.fromArray(PAL[n][i + 1]), f);
      let power = 1;
      if (k <= 1) SUN.copy(A.fromArray(DIRS.day)).lerp(B.fromArray(DIRS.dusk), k);
      else if (k < 1.5) { SUN.copy(A.fromArray(DIRS.dusk)).lerp(B.fromArray(DIRS.set), (k - 1) * 2); power = 1 - smooth(1.1, 1.45, k); }
      else { SUN.fromArray(DIRS.moon); SUN.y -= (2 - k) * 0.5; power = smooth(1.55, 1.95, k); }
      SUN.normalize();
      const L = now.light, m = Math.max(L.x, L.y, L.z);
      sun.color.setRGB(L.x / m, L.y / m, L.z / m);
      sun.intensity = m * power;
      // Giữ nguồn sáng cao hơn chân trời một chút để bóng đổ không bị kéo vô tận.
      sun.position.copy(SUN).setY(Math.max(SUN.y, 0.22)).normalize().multiplyScalar(90).add(sun.target.position);
      hemi.color.setRGB(now.hemiSky.x, now.hemiSky.y, now.hemiSky.z);
      hemi.groundColor.setRGB(now.hemiGnd.x, now.hemiGnd.y, now.hemiGnd.z);
      scene.fog.color.setRGB(now.fog.x, now.fog.y, now.fog.z);
      cloudMat.emissive.setRGB(now.cloud.x, now.cloud.y, now.cloud.z);
      winMat.color.setRGB(now.window.x, now.window.y, now.window.z);
      now.spec.multiplyScalar(power);
      const dark = smooth(1.15, 1.9, k);
      extra.disc.value = k < 1.5 ? 1 : 0;
      extra.moon.value = k >= 1.5 ? smooth(1.55, 1.9, k) : 0;
      extra.foam.value = 1 - dark * 0.85;
      stars.vis.value = dark; stars.m.visible = dark > 0;
      flies.vis.value = smooth(0.9, 1.7, k); flies.m.visible = k > 0.9;
      birds.visible = k < 1.4;
    }
    setTime(0);

    return {
      // Đẩy một điểm ra khỏi bụi, đá, hàng rào. Trả về true nếu điểm đó đang nằm trong vật.
      pushOut(p) {
        let hit = false;
        for (const o of near) {
          const dx = o.x - o.ax, dz = o.z - o.az, t = CG.clamp(((p.x - o.ax) * dx + (p.z - o.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          const cx = o.ax + dx * t, cz = o.az + dz * t, ex = p.x - cx, ez = p.z - cz, d = Math.hypot(ex, ez);
          if (d >= o.r - 1e-6 || d === 0) continue;
          hit = hit || o.r - d > 0.01;
          p.x = cx + ex / d * o.r; p.z = cz + ez / d * o.r;
        }
        return hit;
      },
      // Rắn trườn vòng qua đá và gốc cây.
      goRound(p) {
        for (const o of hard) {
          const ex = p.x - o.x, ez = p.z - o.z, d = Math.hypot(ex, ez), r = o.r + 0.25;
          if (d < r && d > 0) { p.x = o.x + ex / d * r; p.z = o.z + ez / d * r; }
        }
      },
      AREA, hard, LAKE, WATER_Y, SUN, heightAt, sandAt, stoneAt, bushes, trees, sun, hemi, setTime,
      get hour() { return hour; },
      get dark() { return smooth(1.15, 1.9, hour); },
      isWater: (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 9 && heightAt(x, z) < WATER_Y,
      setQuality(high) {
        grass.count = high ? grassFull : Math.floor(grassFull * 0.38);
        sun.castShadow = high;
      },
      update(dt) {
        const t = (time.value += dt);
        water.uniforms.t.value = t;
        rotor.rotation.z -= dt * 0.7;
        for (const c of clouds) c.position.x += dt * 0.9, c.position.x > 460 && (c.position.x = -460);
        const a = t * 0.05;
        birds.position.set(Math.cos(a) * 120, 48 + Math.sin(t * 0.3) * 4, -70 + Math.sin(a) * 90);
        birds.rotation.y = -a;
        birds.children.forEach((b, i) => { b.scale.y = Math.sin(t * 7 + i * 1.3); });
        for (const b of bushes) {
          b.shake = Math.max(0, b.shake - dt * 1.6);
          const k = b.shake * 0.11;
          b.mesh.rotation.z = Math.sin(t * 34 + b.x) * k;
          b.mesh.rotation.x = Math.cos(t * 29 + b.z) * k;
          b.mesh.scale.set(b.s * (1 + k * 0.6), b.s * (1 - Math.sin(t * 31) * k * 0.7), b.s * (1 + k * 0.6));
        }
      }
    };
  };
})();
