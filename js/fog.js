// Sương mù: nấm khói mọc sẵn và trứng sương mù. Con vật vào sương thì choáng một nhịp, sau đó đi chậm khi còn ở trong.
(function () {
  'use strict';
  const CG = window.CG, { part, merge, clamp, smooth, rand } = CG;
  const MAX = 3, PUFFS = 16; // số đám sương cùng lúc, số cụm khói mỗi đám

  function capGeometry() {
    const ball = new THREE.SphereGeometry(1, 14, 10), dome = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), stem = new THREE.CylinderGeometry(0.17, 0.26, 0.9, 9);
    const parts = [
      part(stem, 0xf3e6d2, [0, 0.42, 0]),
      part(dome, 0x8e44c9, [0, 0.72, 0], null, [0.78, 0.62, 0.78]),
      part(ball, 0xd9b8f2, [0, 0.74, 0], null, [0.74, 0.1, 0.74])
    ];
    [[0, 0.05], [0.9, 0.55], [2.2, 0.6], [3.4, 0.5], [4.5, 0.62], [5.6, 0.52]].forEach(([a, r]) => {
      const y = 0.72 + 0.62 * Math.sqrt(1 - r * r);
      parts.push(part(ball, 0xfff3ff, [Math.cos(a) * r * 0.78, y, Math.sin(a) * r * 0.78], null, [0.12, 0.07, 0.12]));
    });
    return merge(parts);
  }

  // Chọn chỗ mọc bằng bộ số ngẫu nhiên riêng để bản đồ cũ không bị xê dịch.
  function findSpots(world, n) {
    const rng = CG.seeded(777), A = world.AREA, out = [];
    for (let i = 0; out.length < n && i < 4000; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * (A.r - 1), x = A.x + Math.cos(a) * d, z = A.z + Math.sin(a) * d;
      if (Math.hypot(x, z) < 9 || world.heightAt(x, z) < world.WATER_Y + 0.35 || out.some((s) => Math.hypot(s.x - x, s.z - z) < 13)) continue;
      if (world.bushes.some((b) => Math.hypot(b.x - x, b.z - z) < b.s * 1.3 + 1.4) || world.hard.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 1.4) || world.pushOut({ x, z })) continue;
      out.push({ x, z });
    }
    return out;
  }

  function buildSmoke(scene) {
    const n = MAX * PUFFS, geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), op = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    at.setUsage(THREE.DynamicDrawUsage); op.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('at', at); geo.setAttribute('op', op);
    geo.instanceCount = 0;
    const color = new THREE.Color(), mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { color: { value: color } },
      vertexShader: `attribute vec4 at; attribute float op; varying vec2 p; varying float o;
        void main(){
          p = position.xy * 2.;
          vec4 c = modelViewMatrix * vec4(at.xyz, 1.);
          o = op * smoothstep(1.5, 6., -c.z); // sát mắt thì tan bớt để còn thấy đường ngắm
          c.xy += position.xy * at.w * step(.001, o);
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: `uniform vec3 color; varying vec2 p; varying float o;
        void main(){
          float a = 1. - smoothstep(.1, 1., length(p));
          gl_FragColor = vec4(color, a * o);
          #include <colorspace_fragment>
        }`
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 5;
    scene.add(mesh);
    return { geo, at, op, color };
  }

  CG.createFog = function (game) {
    const { scene, world, rules: R } = game;
    const geo = capGeometry(), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // Cùng kiểu với trứng thưởng (shootable, center, radius) nên dùng chung cách tính trúng đạn.
    const caps = findSpots(world, R.fogCaps).map(({ x, z }, i) => {
      const mesh = new THREE.Mesh(geo, mat), y = world.heightAt(x, z);
      mesh.position.set(x, y - 0.05, z); mesh.rotation.y = i * 1.7; mesh.castShadow = true;
      scene.add(mesh);
      return { x, z, mesh, center: new THREE.Vector3(x, y + 0.95, z), radius: 0.75, shootable: true, wait: 0, grow: 1 };
    });
    const smoke = buildSmoke(scene), day = new THREE.Color(0xe6d8f7), night = new THREE.Color(0x6f5f9c);
    let clouds = [], stars = [], t = 0, starMat = null;

    function star() {
      if (!starMat) {
        const c = document.createElement('canvas'), x = c.getContext('2d');
        c.width = c.height = 96;
        x.font = '72px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText('💫', 48, 52);
        const map = new THREE.CanvasTexture(c);
        map.colorSpace = THREE.SRGBColorSpace;
        starMat = new THREE.SpriteMaterial({ map, fog: false, toneMapped: false, depthWrite: false });
      }
      const s = new THREE.Sprite(starMat);
      s.renderOrder = 6; // vẽ sau sương để không bị mờ
      return s;
    }
    const dropStar = (s) => { scene.remove(s.icon); };

    const fog = {
      caps, star,
      get clouds() { return clouds; },
      cloud(x, z) {
        if (clouds.length >= MAX) clouds.shift();
        const puffs = Array.from({ length: PUFFS }, (_, i) => {
          const a = i * 2.4 + rand(-0.3, 0.3), d = Math.sqrt((i + 0.5) / PUFFS) * R.fogSize * 0.82, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
          return { dx: px - x, dz: pz - z, y: Math.max(world.heightAt(px, pz), world.WATER_Y) + rand(0.7, 2), s: rand(5, 7.5), o: rand(0.26, 0.38), p: rand(0, 6) };
        });
        clouds.push({ x, z, t: 0, met: new WeakSet(), puffs });
      },
      burst(cap) {
        cap.shootable = false; cap.mesh.visible = false; cap.wait = R.fogRegrow;
        fog.cloud(cap.x, cap.z);
        game.fx.dust(cap.center, 16, 0xb07be0);
        game.audio.poof(cap.center);
      },
      // Con vật này được đi nhanh bao nhiêu phần: 0 là đang choáng, 1 là bình thường.
      pace(c, dt) {
        if (!c.alive || !c.shootable) return 1;
        let inside = false;
        for (const k of clouds) {
          if (Math.hypot(c.pos.x - k.x, c.pos.z - k.z) > R.fogSize * smooth(-0.15, 0.35, k.t)) continue;
          inside = true;
          // Gà trùm và gà đang ở trên không chỉ bị chậm. Mỗi đám chỉ làm choáng một lần.
          if (c.type === 'boss' || c.state === 'fly' || c.state === 'pop' || k.met.has(c)) continue;
          k.met.add(c);
          c.stun = R.fogStun;
          if (!stars.some((s) => s.c === c)) { const icon = star(); scene.add(icon); stars.push({ c, icon }); }
        }
        if (c.stun > 0) { c.stun -= dt; return 0; }
        return inside ? R.fogSlow : 1;
      },
      update(dt) {
        t += dt;
        for (const c of caps) {
          if (!c.shootable) {
            if ((c.wait -= dt) > 0) continue;
            c.shootable = c.mesh.visible = true; c.grow = 0;
          }
          c.grow = Math.min(1, c.grow + dt * 1.6);
          const k = smooth(0, 1, c.grow), w = Math.sin(t * 2 + c.x) * 0.025;
          c.mesh.scale.set(k * (1 + w), k * (1 - w), k * (1 + w));
        }
        mat.emissive.setRGB(0.36, 0.13, 0.62).multiplyScalar(0.06 + world.dark * 0.5); // ban đêm hơi phát sáng
        clouds = clouds.filter((k) => (k.t += dt) < R.fogTime);
        smoke.color.copy(day).lerp(night, world.dark);
        let n = 0;
        for (const k of clouds) {
          const open = smooth(-0.15, 0.5, k.t), fade = 1 - smooth(R.fogTime - 1.1, R.fogTime, k.t);
          for (const p of k.puffs) {
            const a = Math.sin(t * 0.7 + p.p) * 0.5;
            smoke.at.setXYZW(n, k.x + p.dx * open + a, p.y + Math.sin(t * 0.9 + p.p) * 0.15, k.z + p.dz * open + a, p.s * (0.45 + 0.55 * open));
            smoke.op.setX(n++, p.o * fade);
          }
        }
        smoke.geo.instanceCount = n;
        if (n) smoke.at.needsUpdate = smoke.op.needsUpdate = true;
        stars = stars.filter((s) => {
          const { c, icon } = s;
          if (!(c.stun > 0) || !c.alive || c.removed) { dropStar(s); return false; }
          const p = c.center, d = p.distanceTo(game.camera.position);
          icon.position.set(p.x, p.y + c.radius + 0.75 + Math.sin(t * 9) * 0.06, p.z);
          icon.scale.setScalar(1.25 * clamp(d / 14, 1, 3));
          return true;
        });
      },
      reset() {
        clouds = []; smoke.geo.instanceCount = 0;
        stars.forEach(dropStar); stars = [];
        caps.forEach((c) => { c.shootable = c.mesh.visible = true; c.wait = 0; c.grow = 1; });
      }
    };
    return fog;
  };
})();
