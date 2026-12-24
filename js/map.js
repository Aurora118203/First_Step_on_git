// Bản đồ khu săn. Đơn vị là mét, người chơi bắt đầu ở (0, 0) và nhìn về phía z âm.
// Mở so-do/sua-ban-do.html để kéo thả rồi lấy lại file này.
window.CG = window.CG || {};
CG.MAP = {
  area: { x: 3, z: -12, r: 30 }, // vùng đi được
  lake: { x: 15, z: -50, r: 22 }, // hồ nước
  beach: { x: 9, z: -27, rx: 15, rz: 7 }, // bãi cát
  stones: { x: 22, z: -6, r: 8.5 }, // bãi đá
  boat: { x: 1.5, z: -28.5 }, // thuyền gỗ
  mounds: [ // gò đất: high là độ cao, wide là độ thoải
    { x: -16, z: -31, high: 3, wide: 5 },
    { x: -19, z: -1, high: 2.7, wide: 4.8 },
    { x: 12, z: 9, high: 2.4, wide: 4.5 }
  ]
};
