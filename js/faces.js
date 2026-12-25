// Gắn ảnh mặt lên gà và rắn. Có vài ảnh sẵn (js/faces-default.js). Ảnh người chơi thêm được cắt nhỏ và chỉ lưu trong trình duyệt này, không gửi đi đâu.
(function () {
  'use strict';
  const CG = window.CG, SIZE = 256, MAX = 8, W = 256, H = 320, CX = 128, CY = 196, R = 104;
  const $ = (id) => document.getElementById(id);

  // Khung vẽ: mặt tròn ở giữa, thêm mào gà, vương miện hoặc mang rắn.
  function paint(img, kind) {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = W; c.height = H;
    const disc = (cx, cy, rx, ry, color) => { x.fillStyle = color; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); };
    if (kind === 'snake') { disc(CX, CY + 4, 126, 112, '#d8342b'); disc(CX, CY + 2, 113, 109, '#ffd23f'); }
    else if (kind === 'boss') {
      x.fillStyle = '#ffcf33';
      x.beginPath(); x.moveTo(48, 122); x.lineTo(40, 22); x.lineTo(86, 74); x.lineTo(128, 8); x.lineTo(170, 74); x.lineTo(216, 22); x.lineTo(208, 122); x.fill();
      disc(CX, CY, 111, 111, '#7b3fa0');
    } else { disc(84, 84, 30, 34, '#e02437'); disc(128, 62, 36, 46, '#e02437'); disc(172, 84, 30, 34, '#e02437'); disc(CX, CY, 111, 111, '#fff6e3'); }
    x.save();
    x.beginPath(); x.arc(CX, CY, R, 0, 7); x.clip();
    x.drawImage(img, CX - R, CY - R, R * 2, R * 2);
    x.restore();
    if (kind === 'snake') { // lưỡi chẻ
      x.strokeStyle = '#ff2f5f'; x.lineWidth = 8; x.lineCap = 'round';
      x.beginPath(); x.moveTo(CX, 286); x.lineTo(CX, 302); x.lineTo(CX - 12, 314); x.moveTo(CX, 302); x.lineTo(CX + 12, 314); x.stroke();
    }
    return c;
  }

  // Kéo riêng độ sâu về phía người chơi để cổ và thân không đâm xuyên qua mặt.
  function pull(shader) {
    shader.vertexShader = shader.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
      vec4 front = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + 0.7 * length(modelMatrix[0].xyz), -0.15), 1.0);
      gl_Position.z = front.z / front.w * gl_Position.w;`);
  }
  const material = (map) => { const m = new THREE.SpriteMaterial({ map, alphaTest: 0.4, toneMapped: false }); m.onBeforeCompile = pull; return m; };

  CG.createFaces = function (store, renderer) {
    const ok = (f) => f && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f.img) && ['chicken', 'snake', 'both'].includes(f.on);
    let list = store.get('faces', []);
    list = Array.isArray(list) ? list.filter(ok).slice(0, MAX) : [];
    // Ảnh có sẵn: người chơi xóa tấm nào thì nhớ tên tấm đó để không hiện lại.
    const stock = (CG.FACES || []).map((f) => ({ id: f.id, img: f.img, on: 'both' }));
    let off = store.get('facesOff', []), round = 0;
    off = Array.isArray(off) ? off.filter((id) => stock.some((f) => f.id === id)) : [];
    const shown = () => stock.filter((f) => !off.includes(f.id)).concat(list);
    const mats = { chicken: [], boss: [], snake: [] }, shade = new THREE.Color();

    // Dựng sẵn texture để không khựng khi con vật xuất hiện.
    function rebuild() {
      for (const k in mats) { mats[k].forEach((m) => { m.map.dispose(); m.dispose(); }); mats[k] = []; }
      const now = ++round;
      shown().forEach((f) => {
        const img = new Image();
        img.onload = () => {
          if (now !== round) return; // danh sách đã đổi trong lúc chờ ảnh
          for (const k in mats) if (f.on === 'both' || f.on === (k === 'snake' ? 'snake' : 'chicken')) {
            const map = new THREE.CanvasTexture(paint(img, k));
            map.colorSpace = THREE.SRGBColorSpace;
            renderer.initTexture(map);
            mats[k].push(material(map));
          }
        };
        img.src = f.img;
      });
    }
    // Trả về false nếu bộ nhớ trình duyệt đầy.
    function save() { store.set('faces', list); return store.get('faces', []).length === list.length; }
    function hide(ids) { off = ids; store.set('facesOff', off); }
    rebuild();
    return {
      MAX, shown,
      get hidden() { return off.length; },
      get list() { return list; },
      dummy: () => { const c = document.createElement('canvas'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Sprite(material(t)); }, // để dựng sẵn shader
      add(img, on) {
        if (list.length >= MAX) return false;
        const f = { img, on };
        list.push(f);
        if (!ok(f) || !save()) { list.pop(); save(); return false; }
        rebuild();
        return true;
      },
      remove(f) { if (f.id) hide(off.concat(f.id)); else { list = list.filter((e) => e !== f); save(); } rebuild(); },
      clear() { list = []; save(); hide(stock.map((f) => f.id)); rebuild(); },
      restore() { hide([]); rebuild(); },
      light(dark) { shade.setScalar(1 - dark * 0.35); for (const k in mats) mats[k].forEach((m) => m.color.copy(shade)); },
      // Gà và rắn chỉ thỉnh thoảng mang mặt (bắn được nhiều điểm hơn), Gà trùm thì luôn mang.
      sprite(kind, size) {
        const from = mats[kind];
        if (!from.length || (kind !== 'boss' && Math.random() >= CG.game.rules.faceRate)) return null;
        const s = new THREE.Sprite(CG.pick(from));
        s.center.set(0.5, 1 - CY / H);
        s.scale.set(size, size * H / W, 1);
        return s;
      }
    };
  };

  // Giao diện thêm ảnh: chọn ảnh, kéo và phóng để căn mặt, xác nhận đồng ý, rồi lưu.
  CG.createFaceTab = function (faces) {
    const cv = $('faceCrop'), x = cv.getContext('2d');
    let pic = null, px = 0, py = 0, base = 1, last = 1, drag = null;
    const say = (t) => { $('faceMsg').textContent = t; };
    const k = () => base * +$('faceZoom').value;

    function draw() {
      if (!pic) return;
      const w = pic.width * k(), h = pic.height * k();
      px = CG.clamp(px, SIZE - w, 0); py = CG.clamp(py, SIZE - h, 0);
      x.fillStyle = '#fff'; x.fillRect(0, 0, SIZE, SIZE);
      x.drawImage(pic, px, py, w, h);
    }
    function ready() { $('faceSave').disabled = !pic || !$('faceOk').checked; }
    function reset() { if (pic) pic.close(); pic = null; $('faceFile').value = ''; $('faceEdit').hidden = true; $('faceOk').checked = false; ready(); }
    function show() {
      const box = $('faceList');
      box.textContent = '';
      faces.shown().forEach((f) => {
        const d = document.createElement('div'), i = new Image(), b = document.createElement('button');
        i.src = f.img; i.alt = f.id ? 'Ảnh có sẵn' : 'Ảnh đã thêm';
        b.textContent = 'Xóa';
        b.addEventListener('click', () => { faces.remove(f); show(); say('Đã xóa ảnh.'); });
        d.append(i, f.id ? 'Mặc định' : { chicken: 'Gà', snake: 'Rắn', both: 'Cả hai' }[f.on], b);
        box.append(d);
      });
      $('faceClear').hidden = !faces.shown().length;
      $('faceRestore').hidden = !faces.hidden;
      $('facePick').hidden = faces.list.length >= faces.MAX;
    }

    $('faceFile').addEventListener('change', async () => {
      const file = $('faceFile').files[0];
      if (!file) return;
      reset(); say('');
      try { pic = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { say('Không mở được ảnh này. Hãy dùng ảnh JPG hoặc PNG.'); return; }
      base = SIZE / Math.min(pic.width, pic.height);
      $('faceZoom').value = last = 1;
      px = (SIZE - pic.width * base) / 2; py = (SIZE - pic.height * base) / 2;
      $('faceEdit').hidden = false;
      draw(); ready();
      $('faceEdit').scrollIntoView({ block: 'nearest' });
    });

    $('faceZoom').addEventListener('input', () => { // phóng quanh tâm khung
      const z = +$('faceZoom').value, r = z / last, c = SIZE / 2;
      px = c - (c - px) * r; py = c - (c - py) * r; last = z;
      draw();
    });
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; last = +$('faceZoom').value; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const s = SIZE / cv.clientWidth;
      px += (e.clientX - drag.x) * s; py += (e.clientY - drag.y) * s;
      drag = { x: e.clientX, y: e.clientY };
      draw();
    });
    ['pointerup', 'pointercancel'].forEach((n) => cv.addEventListener(n, () => { drag = null; }));
    $('faceOk').addEventListener('change', ready);
    $('faceSave').addEventListener('click', () => {
      if (!pic || !$('faceOk').checked) return;
      // Vẽ lại qua canvas nên thông tin kèm theo ảnh (vị trí chụp, máy chụp) cũng bị bỏ.
      if (faces.add(cv.toDataURL('image/jpeg', 0.85), $('faceOn').value)) { reset(); show(); say('Đã thêm. Vào chơi là thấy!'); } else say('Bộ nhớ trình duyệt đã đầy, hãy xóa bớt ảnh.');
    });
    $('faceCancel').addEventListener('click', () => { reset(); say(''); });
    $('faceClear').addEventListener('click', () => { faces.clear(); show(); say('Đã xóa hết ảnh.'); });
    $('faceRestore').addEventListener('click', () => { faces.restore(); show(); say('Đã khôi phục ảnh mặc định.'); });
    show();
  };
})();
