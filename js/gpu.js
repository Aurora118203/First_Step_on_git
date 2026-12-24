// Đọc tên card đồ họa mà trình duyệt đang dùng. Trang web chỉ xem được, không tự đổi card được trên Windows.
(function () {
  'use strict';
  const CG = window.CG;

  // Trả về { name, kind }: kind là 'integrated', 'discrete', 'software' hoặc '' nếu không chắc.
  CG.parseGpu = (raw) => {
    let n = String(raw || '');
    if (/SwiftShader|Basic Render|llvmpipe|softpipe/i.test(n)) return { name: '', kind: 'software' };
    if (/or similar/i.test(n)) return { name: '', kind: '' }; // Firefox cố ý báo tên gần đúng
    const m = /^ANGLE \((.*)\)$/.exec(n);
    if (m) n = m[1].split(', ')[1] || m[1];
    n = n.replace(/^ANGLE Metal Renderer: /, '').replace(/ \(0x.*$| Direct3D.*$| OpenGL.*$|\/PCIe.*$/i, '').replace(/\((TM|R)\)/gi, '').replace(/\s+/g, ' ').trim();
    if (!n || n.length > 60) return { name: '', kind: '' };
    const kind = /Intel/i.test(n) ? (/Arc [AB]\d{3}/i.test(n) ? 'discrete' : 'integrated')
      : /Radeon Graphics|Vega \d+ Graphics|Radeon \d{3}M/i.test(n) ? 'integrated'
        : /NVIDIA|GeForce|Quadro|Radeon (RX|Pro)/i.test(n) ? 'discrete' : '';
    return { name: n, kind };
  };
  CG.readGpu = (gl) => {
    try {
      const e = gl.getExtension('WEBGL_debug_renderer_info');
      return CG.parseGpu(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } catch (err) { return { name: '', kind: '' }; }
  };
})();
