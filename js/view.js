// 見た目（食堂・食品・トレー・手・人物・結果の3D・共有画像）。物理の値を読むだけで、物理は動かさない
import * as THREE from 'three'
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js'
import { ITEMS } from './items.js'
import { TUNE } from './phys.js'
import { PARTS, J, P as BP, NPART, S, fk, newParts, hingeAxis } from './skel.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const DRIVE = [['pelvis', 0], ['spine_02', 1], ['head', 2], ['upperarm_l', 3], ['lowerarm_l', 4], ['upperarm_r', 5], ['lowerarm_r', 6], ['thigh_l', 7], ['calf_l', 8], ['thigh_r', 9], ['calf_r', 10]]

// ---------- 絵（canvas で描く模様） ----------
function ctex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 4
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...o.repeat) }
  return t
}
function rnd(seed) { let a = seed | 0 || 1; return () => { a = (a * 16807) % 2147483647; return a / 2147483647 } }
const M = {}
function mats() {
  if (M.ok) return M
  const r = rnd(7)
  M.floor = new THREE.MeshStandardMaterial({ map: ctex(512, 512, (g, w, h) => { g.fillStyle = '#e9e2d4'; g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const k = (x + y) % 2; g.fillStyle = k ? '#e3dac9' : '#ece6da'; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(120,100,80,${r() * 0.08})`; g.fillRect(x * 128 + r() * 124, y * 128 + r() * 124, 2, 2) } } g.fillStyle = '#b9ae9c'; for (let i = 0; i <= 4; i++) { g.fillRect(i * 128 - 2, 0, 4, h); g.fillRect(0, i * 128 - 2, w, 4) } }, { repeat: [10, 10] }), roughness: 0.35, metalness: 0 })
  M.wall = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.9 })
  M.wallLow = new THREE.MeshStandardMaterial({ color: 0x8fa79a, roughness: 0.7 })
  M.ceil = new THREE.MeshStandardMaterial({ color: 0xf4f3ef, roughness: 1 })
  M.lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.4 })
  M.wood = new THREE.MeshStandardMaterial({ map: ctex(256, 64, (g, w, h) => { g.fillStyle = '#c99a63'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(120,70,30,${0.08 + r() * 0.12})`; g.beginPath(); const y = r() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + r() * 6 - 3, w * 0.6, y + r() * 6 - 3, w, y + r() * 4 - 2); g.stroke() } }), roughness: 0.55 })
  M.metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.8 })
  M.steel = new THREE.MeshStandardMaterial({ color: 0xd5d9dd, roughness: 0.25, metalness: 0.9 })
  M.chair = new THREE.MeshStandardMaterial({ color: 0xd8572f, roughness: 0.5 })
  M.chair2 = new THREE.MeshStandardMaterial({ color: 0x3d7f8a, roughness: 0.5 })
  M.sky = new THREE.MeshBasicMaterial({ map: ctex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9fd0f2'); gr.addColorStop(0.7, '#dff0fa'); gr.addColorStop(0.72, '#9cc48a'); gr.addColorStop(1, '#7aa86a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(r() * w, r() * h * 0.5, 30 + r() * 30, 8 + r() * 6, 0, 0, 7); g.fill() } g.fillStyle = '#6f9a5e'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(r() * w, h * 0.72, 14 + r() * 20, Math.PI, 0); g.fill() } }) })
  M.frame = new THREE.MeshStandardMaterial({ color: 0xe9eaec, roughness: 0.4, metalness: 0.3 })
  M.counter = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.3, metalness: 0.6 })
  M.menu = new THREE.MeshStandardMaterial({ map: ctex(512, 192, (g, w, h) => { g.fillStyle = '#23412f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b48a4a'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#fff7e2'; g.font = 'bold 30px sans-serif'; g.fillText('本日のメニュー', 24, 44); g.font = '24px sans-serif'; const L = [['A定食（からあげ）', '480'], ['カレーライス', '390'], ['醤油ラーメン', '420'], ['きつねうどん', '330']]; L.forEach(([a, b], i) => { g.fillText(a, 30 + (i % 2) * 250, 92 + Math.floor(i / 2) * 44); g.fillText('¥' + b, 190 + (i % 2) * 250, 92 + Math.floor(i / 2) * 44) }) }), roughness: 0.8 })
  M.vend = new THREE.MeshStandardMaterial({ map: ctex(128, 256, (g, w, h) => { g.fillStyle = '#c8322c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f5f5f5'; g.fillRect(10, 20, w - 20, 120); const cs = ['#e74c3c', '#f1c40f', '#2e86c1', '#27ae60', '#ff8c00', '#8e44ad']; for (let i = 0; i < 12; i++) { g.fillStyle = cs[i % 6]; g.fillRect(16 + (i % 4) * 25, 28 + Math.floor(i / 4) * 38, 16, 28) } g.fillStyle = '#222'; g.fillRect(30, 190, 70, 30) }), roughness: 0.4 })
  M.trash = new THREE.MeshStandardMaterial({ color: 0x5c7c5a, roughness: 0.6 })
  M.tray = new THREE.MeshStandardMaterial({ map: ctex(256, 256, (g, w, h) => { g.fillStyle = '#9a6a45'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2400; i++) { g.fillStyle = `rgba(${r() > 0.5 ? 255 : 40},${r() > 0.5 ? 220 : 30},${r() > 0.5 ? 200 : 20},0.06)`; g.fillRect(r() * w, r() * h, 1.5, 1.5) } g.strokeStyle = 'rgba(255,240,220,.18)'; for (let i = 0; i < 22; i++) { g.beginPath(); const x = r() * w, y = r() * h; g.moveTo(x, y); g.lineTo(x + r() * 40 - 20, y + r() * 12 - 6); g.stroke() } }), roughness: 0.42, metalness: 0 })
  M.npcTray = new THREE.MeshStandardMaterial({ color: 0x3e3a36, roughness: 0.45 })
  M.skin = new THREE.MeshStandardMaterial({ color: 0xe9b997, roughness: 0.62 })
  M.sleeve = new THREE.MeshStandardMaterial({ color: 0x2f4f7a, roughness: 0.85 })
  M.cuff = new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.8 })
  M.ring = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false })
  M.blob = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
  M.ok = true
  return M
}

// ---------- 食品・食器の形（コライダーと同じ寸法） ----------
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0, ...o.x })
const IM = {}
function itemMats() {
  if (IM.ok) return IM
  const r = rnd(3)
  IM.milk = new THREE.MeshStandardMaterial({ map: ctex(256, 128, (g, w, h) => { g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f6fc4'; g.fillRect(0, h * 0.72, w, h * 0.28); for (let s = 0; s < 4; s++) { g.save(); g.translate(s * 64, 0); g.fillStyle = '#2f6fc4'; g.font = 'bold 15px sans-serif'; g.fillText('まきば', 10, 34); g.font = 'bold 22px sans-serif'; g.fillText('牛乳', 12, 60); g.fillStyle = '#222'; g.beginPath(); g.ellipse(44, 78, 9, 6, 0.3, 0, 7); g.fill(); g.restore() } }), roughness: 0.55 })
  IM.milkTop = std(0xf6f6f2, { r: 0.6 })
  IM.breadIn = new THREE.MeshStandardMaterial({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#c98a45'; g.fillRect(0, 0, w, h); g.fillStyle = '#f6e7c8'; g.beginPath(); g.roundRect(8, 10, w - 16, h - 18, 18); g.fill(); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(190,150,90,${0.2 + r() * 0.3})`; g.beginPath(); g.arc(12 + r() * (w - 24), 14 + r() * (h - 28), 0.6 + r() * 1.6, 0, 7); g.fill() } }), roughness: 0.9 })
  IM.crust = std(0xc4813f, { r: 0.8 })
  IM.apple = new THREE.MeshStandardMaterial({ map: ctex(128, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#b9202a'); gr.addColorStop(0.5, '#d4352f'); gr.addColorStop(1, '#e5a23b'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,230,150,${r() * 0.35})`; g.fillRect(r() * w, r() * h, 1, 2) } }), roughness: 0.32 })
  IM.stem = std(0x5b3a1f)
  IM.leaf = std(0x4c8a2e)
  IM.china = std(0xfbfaf6, { r: 0.18 })
  IM.chinaLine = std(0x3a5fa8, { r: 0.2 })
  IM.bun = std(0xd08a3e, { r: 0.55 })
  IM.bunIn = std(0xf1d7a5, { r: 0.85 })
  IM.patty = std(0x5a3220, { r: 0.8 })
  IM.cheese = std(0xf3b928, { r: 0.5 })
  IM.lettuce = std(0x7cc04a, { r: 0.6 })
  IM.sesame = std(0xfff3d6)
  IM.rice = new THREE.MeshStandardMaterial({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(200,195,185,${0.3 + r() * 0.4})`; g.beginPath(); g.ellipse(r() * w, r() * h, 3, 1.4, r() * 3, 0, 7); g.fill() } }), roughness: 0.8 })
  IM.nori = std(0x1d2a1d, { r: 0.7 })
  IM.pudding = std(0xf6cf6a, { r: 0.35 })
  IM.caramel = std(0x7a3a12, { r: 0.25 })
  IM.sandBread = std(0xf5e9cf, { r: 0.85 })
  IM.egg = std(0xf7d64a, { r: 0.7 })
  IM.banana = new THREE.MeshStandardMaterial({ map: ctex(128, 32, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#5a3d14'); gr.addColorStop(0.06, '#e8c63a'); gr.addColorStop(0.94, '#f1d54a'); gr.addColorStop(1, '#4a3510'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(110,80,20,.35)'; g.fillRect(r() * w, r() * h, 1.5, 1.5) } }), roughness: 0.5 })
  IM.donut = std(0xc8873f, { r: 0.7 })
  IM.choco = std(0x4a2615, { r: 0.35 })
  IM.glass = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, roughness: 0.05, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.45, thickness: 0.004, side: THREE.DoubleSide, depthWrite: false })
  IM.eggW = std(0xfbf8f0, { r: 0.3 })
  IM.can = new THREE.MeshStandardMaterial({ map: ctex(256, 128, (g, w, h) => { g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText('ORANGE', 20, 74); g.fillText('ORANGE', 150, 74); g.fillStyle = '#ffd23a'; g.fillRect(0, 98, w, 10) }), roughness: 0.3, metalness: 0.55 })
  IM.alu = std(0xc9ccd0, { r: 0.25, m: 0.9 })
  IM.coppe = std(0xcd8742, { r: 0.7 })
  IM.orange = std(0xf08a19, { r: 0.55 })
  IM.bottleLabel = new THREE.MeshStandardMaterial({ map: ctex(256, 64, (g, w, h) => { g.fillStyle = '#e8f6ff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b78c8'; g.font = 'bold 30px sans-serif'; g.fillText('おいしい水', 20, 42); g.fillText('おいしい水', 150, 42) }), roughness: 0.5 })
  IM.cap = std(0x2b77d1, { r: 0.4 })
  IM.bowl = std(0xb23a2a, { r: 0.25 })
  IM.bowlIn = std(0xf6f2ea, { r: 0.25 })
  IM.soup = new THREE.MeshStandardMaterial({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#c88a3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f2dc8f'; g.lineWidth = 3; for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(r() * w, r() * h); g.bezierCurveTo(r() * w, r() * h, r() * w, r() * h, r() * w, r() * h); g.stroke() } g.fillStyle = '#fff'; g.beginPath(); g.arc(80, 44, 14, 0, 7); g.fill(); g.strokeStyle = '#e0607e'; g.lineWidth = 3; g.beginPath(); g.arc(80, 44, 7, 0, 5); g.stroke(); g.fillStyle = '#9b5a34'; g.beginPath(); g.arc(44, 82, 20, 0, 7); g.fill(); g.fillStyle = '#2d6e2d'; for (let i = 0; i < 20; i++) g.fillRect(r() * w, r() * h, 4, 3) }), roughness: 0.3 })
  IM.spoon = std(0xd9dde2, { r: 0.15, m: 1 })
  IM.ok = true
  return IM
}
function lathe(prof, mat, seg = 28) { const m = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat); return m }
function triShape(pts, br) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s }

export function buildItemMesh(defId) {
  const m = itemMats(), d = ITEMS[defId], g = new THREE.Group()
  const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); g.add(mesh); return mesh }
  switch (defId) {
    case 'milk': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.165, 0.07), m.milk), 0, -0.0125, 0)
      const roof = new THREE.BufferGeometry(); const v = [-0.035, 0.07, -0.035, 0.035, 0.07, -0.035, 0, 0.1, -0.035, -0.035, 0.07, 0.035, 0, 0.1, 0.035, 0.035, 0.07, 0.035]
      // 屋根（切妻）: x 方向に傾く2面＋妻の三角
      const P = [[-0.035, 0.07, -0.035], [-0.035, 0.07, 0.035], [0, 0.1, 0.035], [0, 0.1, -0.035], [0.035, 0.07, -0.035], [0.035, 0.07, 0.035]]
      const idx = [0, 1, 2, 0, 2, 3, 4, 3, 2, 4, 2, 5, 0, 3, 4, 1, 5, 2]
      void v; roof.setAttribute('position', new THREE.Float32BufferAttribute(idx.flatMap(i => P[i]), 3)); roof.computeVertexNormals()
      add(new THREE.Mesh(roof, m.milkTop)); add(new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.07), m.milkTop), 0, 0.104, 0)
      break
    }
    case 'bread': {
      const geo = new THREE.BoxGeometry(0.116, 0.02, 0.12, 1, 1, 1)
      add(new THREE.Mesh(geo, [m.crust, m.crust, m.breadIn, m.breadIn, m.crust, m.crust]))
      break
    }
    case 'apple': {
      const a = add(new THREE.Mesh(new THREE.SphereGeometry(0.043, 24, 18), m.apple)); a.scale.set(1, 0.93, 1)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.022, 5), m.stem), 0, 0.045, 0)
      const lf = add(new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 4), m.leaf), 0.009, 0.05, 0); lf.scale.set(1.6, 0.25, 0.8)
      break
    }
    case 'plate': case 'smallplate': {
      const k = defId === 'plate' ? 1 : 0.59
      const prof = [[0, -0.01], [0.07, -0.01], [0.072, -0.012], [0.11, 0.008], [0.106, 0.009], [0.07, -0.0035], [0, -0.0035]].map(([x, y]) => [x * k, y])
      add(lathe(prof, m.china, 36))
      const ln = add(new THREE.Mesh(new THREE.TorusGeometry(0.098 * k, 0.0016, 4, 40), m.chinaLine), 0, 0.0055, 0); ln.rotation.x = Math.PI / 2
      break
    }
    case 'burger': case 'bun_bottom': case 'patty': case 'bun_top': {
      const yb = defId === 'burger'
      if (yb || defId === 'bun_bottom') add(new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.05, 0.022, 24), m.bun), 0, yb ? -0.026 : 0, 0)
      if (yb || defId === 'patty') { add(new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.016, 24), m.patty), 0, yb ? -0.007 : 0, 0); if (yb) { const ch = add(new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.003, 0.085), m.cheese), 0, 0.002, 0); ch.rotation.y = 0.4; const le = add(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.056, 0.005, 12), m.lettuce), 0, 0.006, 0); le.rotation.y = 0.2 } }
      if (yb || defId === 'bun_top') {
        const dm = add(new THREE.Mesh(new THREE.SphereGeometry(0.054, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.bun), 0, yb ? 0.009 : -0.011, 0); dm.scale.y = 0.6
        const rr = rnd(9); for (let i = 0; i < 14; i++) { const a = rr() * 6.28, rad = rr() * 0.04; const s = new THREE.Mesh(new THREE.SphereGeometry(0.0025, 4, 3), m.sesame); const yy = Math.sqrt(Math.max(0, 0.054 ** 2 - rad ** 2)) * 0.6; s.position.set(Math.cos(a) * rad, yy + dm.position.y, Math.sin(a) * rad); s.scale.set(1.5, 0.6, 1); g.add(s) }
      }
      break
    }
    case 'onigiri': {
      const sh = triShape([[-0.04, -0.03], [0.04, -0.03], [0, 0.04]])
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3 }); geo.translate(0, 0, -0.011)
      add(new THREE.Mesh(geo, m.rice)); add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.04), m.nori), 0, -0.026, 0)
      break
    }
    case 'pudding': {
      add(lathe([[0, -0.025], [0.029, -0.025], [0.038, 0.022], [0, 0.022]], m.pudding))
      add(lathe([[0, 0.021], [0.0375, 0.021], [0.03, 0.026], [0, 0.027]], m.caramel))
      break
    }
    case 'sandwich': {
      const sh = triShape([[-0.05, -0.04], [0.06, -0.04], [-0.05, 0.07]])
      const lay = (y, h, mt, ins = 0) => { const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003 - ins, bevelSegments: 1 }); geo.rotateX(Math.PI / 2); geo.translate(0, y + h / 2, 0); add(new THREE.Mesh(geo, mt)) }
      lay(-0.022, 0.011, m.sandBread); lay(-0.009, 0.009, m.egg, 0.001); lay(0.0, 0.004, m.lettuce, 0.002); lay(0.008, 0.011, m.sandBread)
      break
    }
    case 'banana': {
      const c = new THREE.CatmullRomCurve3([V(-0.095, 0.03, 0), V(-0.05, 0.002, 0), V(0, -0.006, 0), V(0.05, 0.002, 0), V(0.095, 0.03, 0)])
      const tb = new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.017, 7), m.banana); g.add(tb)
      break
    }
    case 'donut': {
      const t = add(new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.016, 12, 28), m.donut)); t.rotation.x = Math.PI / 2
      const c = add(new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0165, 8, 28, Math.PI * 2), m.choco), 0, 0.004, 0); c.rotation.x = Math.PI / 2; c.scale.set(1, 1, 0.7)
      break
    }
    case 'cup': {
      add(lathe([[0, -0.045], [0.031, -0.045], [0.038, 0.045], [0.034, 0.045], [0.027, -0.037], [0, -0.037]], m.glass))
      break
    }
    case 'egg': { const e = add(new THREE.Mesh(new THREE.SphereGeometry(0.021, 18, 14), m.eggW)); e.scale.y = 1.33; break }
    case 'can': {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.11, 24, 1, true), m.can))
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.033, 0.006, 24), m.alu), 0, 0.058, 0); add(new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.029, 0.006, 24), m.alu), 0, -0.058, 0)
      break
    }
    case 'coppe': { const c = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.096, 6, 14), m.coppe)); c.rotation.z = Math.PI / 2; c.scale.set(1, 1, 0.9); break }
    case 'orange': { const o = add(new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 14), m.orange)); o.scale.y = 0.9; add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 6), m.leaf), 0, 0.029, 0); break }
    case 'bottle': {
      add(lathe([[0, -0.097], [0.034, -0.097], [0.034, 0.05], [0.026, 0.075], [0.015, 0.082], [0.015, 0.09], [0, 0.09]], m.glass))
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0345, 0.0345, 0.05, 24, 1, true), m.bottleLabel), 0, -0.02, 0)
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.014, 16), m.cap), 0, 0.094, 0)
      break
    }
    case 'bowl': {
      add(lathe([[0, -0.04], [0.044, -0.04], [0.046, -0.03], [0.096, 0.04], [0.088, 0.041], [0.044, -0.026], [0, -0.026]], m.bowl, 36))
      add(lathe([[0.087, 0.04], [0.044, -0.025], [0.0, -0.025]], m.bowlIn, 36))
      const s = add(new THREE.Mesh(new THREE.CircleGeometry(0.07, 32), m.soup), 0, 0.006, 0); s.rotation.x = -Math.PI / 2; g.userData.liquid = s
      break
    }
    case 'spoon': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.0036, 0.012), m.spoon), -0.03, 0, 0)
      const b = add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.spoon), 0.046, 0.005, 0); b.scale.set(1.1, 0.35, 0.8)
      break
    }
    default: add(new THREE.Mesh(new THREE.BoxGeometry(...d.size), std(0xff00ff)))
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true } })
  g.userData.def = defId
  return g
}

// ---------- トレーの形（角の丸い長方形＋浅い縁） ----------
function rrect(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s }
export function buildTray(mat) {
  const T = TUNE, g = new THREE.Group()
  const base = new THREE.ExtrudeGeometry(rrect(T.trayW, T.trayD, 0.03), { depth: T.trayTh, bevelEnabled: false }); base.rotateX(-Math.PI / 2); base.translate(0, -T.trayTh / 2, 0)
  const b = new THREE.Mesh(base, mat); g.add(b)
  const outer = rrect(T.trayW, T.trayD, 0.03), hole = rrect(T.trayW - 0.02, T.trayD - 0.02, 0.022); outer.holes.push(hole)
  const rim = new THREE.ExtrudeGeometry(outer, { depth: T.rimH, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }); rim.rotateX(-Math.PI / 2); rim.translate(0, T.trayTh / 2, 0)
  g.add(new THREE.Mesh(rim, mat))
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return g
}

// ---------- 人の姿勢（skel.js の部位を回す） ----------
const qA = (x, y, z, a) => new THREE.Quaternion().setFromAxisAngle(V(x, y, z).normalize(), a)
const I = () => new THREE.Quaternion()
const armDown = (side, e = 0) => qA(0, 0, 1, side * -(0.73 + e))
const elbow = (part, a) => new THREE.Quaternion().setFromAxisAngle(hingeAxis(part), a)
function pose(name, t = 0, u = 0) {
  const q = Array.from({ length: NPART }, I)
  if (name === 'walk' || name === 'carry') {
    const s = Math.sin(t * 7.5), k = name === 'walk' ? 1 : 0
    q[BP.thL] = qA(1, 0, 0, -0.42 * s * k); q[BP.thR] = qA(1, 0, 0, 0.42 * s * k)
    q[BP.shL] = qA(1, 0, 0, Math.max(0, s) * 0.7 * k); q[BP.shR] = qA(1, 0, 0, Math.max(0, -s) * 0.7 * k)
    q[BP.chest] = qA(1, 0, 0, 0.05)
    // トレーを両手で前に持つ
    q[BP.uaL] = armDown(1, -0.18).premultiply(qA(1, 0, 0, -0.5)); q[BP.uaR] = armDown(-1, -0.18).premultiply(qA(1, 0, 0, -0.5))
    q[BP.faL] = elbow(BP.faL, -1.25); q[BP.faR] = elbow(BP.faR, -1.25)
  } else if (name === 'slip') {
    // 足が前へ滑り、体が後ろへ、腕が上がってトレーを放り上げる
    const e = Math.min(1, u)
    q[BP.thL] = qA(1, 0, 0, -1.45 * e); q[BP.shL] = qA(1, 0, 0, 0.2 * e)
    q[BP.thR] = qA(1, 0, 0, -0.6 * e); q[BP.shR] = qA(1, 0, 0, 0.9 * e)
    q[BP.chest] = qA(1, 0, 0, 0.35 * e); q[BP.head] = qA(1, 0, 0, 0.45 * e)
    q[BP.uaL] = armDown(1, -0.18 * (1 - e)).premultiply(qA(1, 0, 0, -0.5 - 2.0 * e)).premultiply(qA(0, 0, 1, 0.5 * e)); q[BP.uaR] = armDown(-1, -0.18 * (1 - e)).premultiply(qA(1, 0, 0, -0.5 - 2.0 * e)).premultiply(qA(0, 0, 1, -0.5 * e))
    q[BP.faL] = elbow(BP.faL, -1.25 * (1 - e) - 0.2); q[BP.faR] = elbow(BP.faR, -1.25 * (1 - e) - 0.2)
  } else if (name === 'fallen') {
    // 床に尻もち。こちらを見上げる
    q[BP.thL] = qA(1, 0, 0, -1.45).multiply(qA(0, 0, 1, 0.12)); q[BP.thR] = qA(1, 0, 0, -1.35).multiply(qA(0, 0, 1, -0.15))
    q[BP.shL] = qA(1, 0, 0, 0.25); q[BP.shR] = qA(1, 0, 0, 0.5)
    q[BP.chest] = qA(1, 0, 0, -0.35 + 0.05 * Math.sin(t * 2)); q[BP.head] = qA(1, 0, 0, -0.35 - 0.12 * u)
    q[BP.uaL] = armDown(1, 0.1).premultiply(qA(1, 0, 0, 0.7)); q[BP.uaR] = armDown(-1, 0.1).premultiply(qA(1, 0, 0, 0.7))
    q[BP.faL] = elbow(BP.faL, -0.2); q[BP.faR] = elbow(BP.faR, -0.2)
  } else if (name === 'sit') {
    q[BP.thL] = qA(1, 0, 0, -1.5); q[BP.thR] = qA(1, 0, 0, -1.5); q[BP.shL] = qA(1, 0, 0, 1.5); q[BP.shR] = qA(1, 0, 0, 1.5)
    q[BP.chest] = qA(1, 0, 0, 0.12); q[BP.head] = qA(0, 1, 0, u).multiply(qA(1, 0, 0, 0.1 + 0.04 * Math.sin(t * 1.3)))
    q[BP.uaL] = armDown(1, -0.1).premultiply(qA(1, 0, 0, -0.55)); q[BP.uaR] = armDown(-1, -0.1).premultiply(qA(1, 0, 0, -0.55))
    q[BP.faL] = elbow(BP.faL, -1.0 - 0.15 * Math.sin(t * 2.1)); q[BP.faR] = elbow(BP.faR, -0.9)
  }
  return q
}

export async function loadAssets(loader, onProgress) {
  const names = ['man_staff', 'man_boss']; const models = {}; let done = 0
  await Promise.all(names.map(async n => { models[n] = await loader.loadAsync(`models/${n}.glb?v=2`); done++; onProgress && onProgress(done / names.length) }))
  return { models }
}

export function createView(canvas, assets, opt = {}) {
  const mobile = matchMedia('(pointer: coarse)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile || devicePixelRatio < 2, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.6 : 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe8e4dc); scene.fog = new THREE.Fog(0xe8e4dc, 9, 22)
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40)
  const m = mats()
  // 光: 窓（左）からの自然光＋天井の照明
  const hemi = new THREE.HemisphereLight(0xfffaf0, 0x9a8f80, 1.15); scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.1); sun.position.set(-3.2, 5.5, 1.6); sun.target.position.set(0, 0.9, -0.3)
  sun.castShadow = true; sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); const sc = sun.shadow.camera; sc.left = -1.6; sc.right = 1.6; sc.top = 1.8; sc.bottom = -1.4; sc.near = 1; sc.far = 12; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025
  scene.add(sun, sun.target)
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(3, 3, 3); scene.add(fill)

  // ---------- 食堂（学食） ----------
  const room = new THREE.Group(); scene.add(room)
  const W = 7, ZB = -11, ZF = 3, H = 3.2
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, ZF - ZB), m.floor); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, (ZB + ZF) / 2); fl.receiveShadow = true; room.add(fl)
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, ZF - ZB), m.ceil); ce.rotation.x = Math.PI / 2; ce.position.set(0, H, (ZB + ZF) / 2); room.add(ce)
  for (let z = ZB + 1.5; z < ZF; z += 3) for (const x of [-3.2, 0, 3.2]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.3), m.lamp); l.position.set(x, H - 0.02, z); room.add(l) }
  // 右の壁（腰壁つき）・奥の壁・左は大きな窓
  const wr = new THREE.Mesh(new THREE.PlaneGeometry(ZF - ZB, H), m.wall); wr.rotation.y = -Math.PI / 2; wr.position.set(W, H / 2, (ZB + ZF) / 2); room.add(wr)
  const wl = new THREE.Mesh(new THREE.PlaneGeometry(ZF - ZB, 1.0), m.wallLow); wl.rotation.y = -Math.PI / 2; wl.position.set(W - 0.01, 0.5, (ZB + ZF) / 2); room.add(wl)
  const wb = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, H), m.wall); wb.position.set(0, H / 2, ZB); room.add(wb)
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(ZF - ZB, H - 0.6), m.sky); sky.rotation.y = Math.PI / 2; sky.position.set(-W - 0.6, 0.6 + (H - 0.6) / 2, (ZB + ZF) / 2); room.add(sky)
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.6, ZF - ZB), m.wallLow); sill.position.set(-W, 0.3, (ZB + ZF) / 2); room.add(sill)
  for (let z = ZB; z <= ZF; z += 1.75) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, H - 0.6, 0.08), m.frame); f.position.set(-W, 0.6 + (H - 0.6) / 2, z); room.add(f) }
  const fh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, ZF - ZB), m.frame); fh.position.set(-W, 1.9, (ZB + ZF) / 2); room.add(fh)
  // 配膳カウンターと厨房・メニュー看板
  const ctr = new THREE.Mesh(new THREE.BoxGeometry(7, 1.0, 0.8), m.counter); ctr.position.set(0.5, 0.5, ZB + 1.3); ctr.castShadow = true; room.add(ctr)
  const glassGuard = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 })); glassGuard.position.set(0.5, 1.3, ZB + 1.1); room.add(glassGuard)
  const kitchen = new THREE.Mesh(new THREE.BoxGeometry(7, 1.6, 0.4), m.steel); kitchen.position.set(0.5, 0.8, ZB + 0.25); room.add(kitchen)
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), m.menu); menu.position.set(0.5, 2.35, ZB + 0.02); room.add(menu)
  // 飲み物の自販機・給水機・ゴミ箱・返却口
  const vend = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.7), [m.wallLow, m.wallLow, m.wallLow, m.wallLow, m.vend, m.wallLow]); vend.position.set(W - 0.5, 0.9, -5.5); vend.rotation.y = -Math.PI / 2; room.add(vend)
  const water = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 0.4), m.steel); water.position.set(W - 0.35, 0.55, -3.8); room.add(water)
  for (const [x, z] of [[W - 0.4, -2.6], [W - 0.4, -2.1]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.7, 16), m.trash); t.position.set(x, 0.35, z); room.add(t) }
  const ret = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 0.5), m.steel); ret.position.set(-4.6, 0.55, ZB + 0.3); room.add(ret)
  // 長いテーブルと椅子
  const tableGeo = new THREE.BoxGeometry(0.8, 0.04, 3.2), legGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8), seatGeo = new THREE.BoxGeometry(0.38, 0.04, 0.38), backGeo = new THREE.BoxGeometry(0.38, 0.32, 0.03)
  const tables = [[-3.6, -4.4], [-3.6, -8.2], [3.4, -4.4], [3.4, -8.2], [-0.1, -8.4], [-3.6, -0.6], [3.4, -0.6]]
  const seats = []
  for (const [x, z] of tables) {
    const t = new THREE.Mesh(tableGeo, m.wood); t.position.set(x, 0.72, z); t.castShadow = true; t.receiveShadow = true; room.add(t)
    for (const dx of [-0.32, 0.32]) for (const dz of [-1.45, 1.45]) { const l = new THREE.Mesh(legGeo, m.metal); l.position.set(x + dx, 0.35, z + dz); room.add(l) }
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const cz = z - 1.15 + i * 0.77, cx = x + side * 0.62
      const s = new THREE.Mesh(seatGeo, i % 2 ? m.chair : m.chair2); s.position.set(cx, 0.45, cz); room.add(s)
      const bk = new THREE.Mesh(backGeo, i % 2 ? m.chair : m.chair2); bk.position.set(cx + side * 0.18, 0.66, cz); bk.rotation.y = Math.PI / 2; room.add(bk)
      seats.push({ x: cx, z: cz, side })
    }
  }

  // ---------- 人物 ----------
  const restInfo = new Map(), matCache = {}
  function prepModel(src) { src.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; const mt = o.material; if (mt) { if ('metalness' in mt) { mt.metalness = 0; mt.roughness = Math.max(0.55, mt.roughness ?? 0.8) } const hairy = /eyebrow|short|hair|eyelash/i.test(mt.name); mt.transparent = hairy; mt.alphaTest = hairy ? 0.4 : 0 } } }) }
  for (const k in assets.models) prepModel(assets.models[k])
  const TINTS = [0x3d5a80, 0xc8553d, 0x5f8f6a, 0xe0b04a, 0x8d6a9f, 0x4a4e57, 0xd98f8f, 0x6f8fb3]
  function makePerson(model, tint) {
    const src = assets.models[model]; const root = skClone(src.scene); root.scale.setScalar(S)
    root.traverse(o => { if (o.isMesh && /suit/i.test(o.material.name)) { const k = model + tint; if (!matCache[k]) { const mm = o.material.clone(); mm.map = null; mm.color.set(tint); mm.roughness = 0.85; mm.metalness = 0; mm.emissive.set(tint).multiplyScalar(0.45); matCache[k] = mm } o.material = matCache[k] } })
    const bones = {}; root.traverse(o => { if (o.isBone) bones[o.name] = o })
    if (!restInfo.has(model)) { root.position.set(0, 0, 0); root.updateMatrixWorld(true); restInfo.set(model, DRIVE.map(([bn, pi]) => { const c = PARTS[pi].c; return new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z).multiply(bones[bn].matrixWorld) })) }
    scene.add(root)
    return { root, bones, model, parts: newParts() }
  }
  const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _s = V(1, 1, 1)
  function posePerson(v) {
    const off = restInfo.get(v.model)
    for (let k = 0; k < DRIVE.length; k++) { const [bn, pi] = DRIVE[k], b = v.bones[bn], o = v.parts[pi]; _w.compose(o.p, o.q, _s).multiply(off[k]); b.parent.updateWorldMatrix(true, false); _inv.copy(b.parent.matrixWorld).invert(); _m.multiplyMatrices(_inv, _w); _m.decompose(b.position, b.quaternion, b.scale); b.updateMatrixWorld(true) }
  }
  // 座って食べている人（こちらを見る）
  const diners = []
  const rr = rnd(21)
  for (const s of seats) { if (rr() > 0.32) continue; if (Math.abs(s.x) < 1.2 && s.z > -2) continue; const v = makePerson(rr() > 0.5 ? 'man_staff' : 'man_boss', TINTS[Math.floor(rr() * TINTS.length)]); v.seat = s; v.ph = rr() * 6; v.look = 0; diners.push(v) }
  const tmpQ = new THREE.Quaternion()
  function updateDiners(t, lookAt) {
    for (const v of diners) {
      const yaw = v.seat.side > 0 ? -Math.PI / 2 : Math.PI / 2
      const want = lookAt ? Math.atan2(-(v.seat.x - 0), -(v.seat.z - 0.3)) - yaw : 0
      v.look += (Math.max(-1.1, Math.min(1.1, want)) * (lookAt ? 1 : 0) - v.look) * 0.08
      const q = pose('sit', t + v.ph, v.look)
      tmpQ.setFromAxisAngle(V(0, 1, 0), yaw)
      fk(V(v.seat.x, 0.55, v.seat.z), tmpQ, q, v.parts); posePerson(v)
    }
  }

  // 転ぶ人（NPC）
  const npcs = []
  function addNpc(o) {
    const v = makePerson(o.model || 'man_staff', o.tint ?? 0xffffff)
    v.tray = new THREE.Group(); const tm = buildTray(m.npcTray); tm.scale.set(0.95, 1, 0.95); v.tray.add(tm); scene.add(v.tray)
    v.x = o.x; v.z = o.z; v.yaw = o.yaw ?? 0; v.mode = 'walk'; v.t = 0; v.u = 0; v.slots = []; v.fade = 1
    npcs.push(v); return v
  }
  const _hand = V(0, 0, 0)
  function npcHands(v) {
    const a = v.parts[BP.faL], b = v.parts[BP.faR]
    const pa = J.wrL.clone().sub(PARTS[BP.faL].c).applyQuaternion(a.q).add(a.p), pb = J.wrR.clone().sub(PARTS[BP.faR].c).applyQuaternion(b.q).add(b.p)
    return _hand.copy(pa).add(pb).multiplyScalar(0.5)
  }
  function updateNpc(v, dtPhys, tPhys) {
    v.t += dtPhys
    const qy = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), v.yaw)
    let root, q, trayTilt = 0
    if (v.mode === 'walk') { q = pose('walk', v.t); root = V(v.x, 0.93 + Math.abs(Math.sin(v.t * 7.5)) * 0.02, v.z) }
    else if (v.mode === 'slip') {
      v.u = Math.min(1, v.u + dtPhys / Math.max(0.45, v.slipLen || 0.45))
      const fall = Math.max(0, (v.u - 0.35) / 0.65)
      q = pose('slip', v.t, v.u)
      root = V(v.x, 0.93 - fall * fall * 0.7, v.z + v.u * 0.15)
      qy.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -v.u * 0.55 - fall * 0.35))
      trayTilt = v.u * 1.1
      if (v.u >= 1) { v.mode = 'fallen'; v.t = 0 }
    } else { q = pose('fallen', v.t, v.relief || 0); root = V(v.x, 0.22, v.z + 0.15); qy.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.05)) }
    fk(root, qy, q, v.parts); posePerson(v)
    // 手の前にトレー。転ぶ時は上へ放り上げる
    const h = npcHands(v)
    v.tray.position.copy(h).add(V(0, 0.03, 0.06).applyQuaternion(qy))
    v.tray.quaternion.setFromAxisAngle(V(0, 1, 0), v.yaw).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -trayTilt))
    if (v.mode === 'fallen') { v.tray.position.set(v.x + 0.5, 0.02, v.z + 0.4); v.tray.quaternion.setFromAxisAngle(V(0.3, 0, 1).normalize(), 0.15) }
    v.tray.updateMatrixWorld(true)
    for (const s of v.slots) if (s.mesh && !s.released) { s.mesh.position.copy(s.local).applyMatrix4(v.tray.matrixWorld); s.mesh.quaternion.copy(v.tray.quaternion) }
  }
  function slotWorld(v, s) { return s.local.clone().applyMatrix4(v.tray.matrixWorld) }
  function removeNpc(v) { scene.remove(v.root); scene.remove(v.tray); const i = npcs.indexOf(v); if (i >= 0) npcs.splice(i, 1) }

  // ---------- 自分のトレーと手 ----------
  const tray = buildTray(m.tray); scene.add(tray)
  const arms = new THREE.Group(); scene.add(arms)
  function makeArm(side) {
    const g = new THREE.Group()
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 1, 12), m.sleeve); fore.castShadow = true
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.03, 12), m.cuff)
    const hand = new THREE.Group()
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.024, 0.075), m.skin); palm.position.set(0, -0.016, 0); hand.add(palm)
    // 指4本はトレーの下、親指は縁の上
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.05, 3, 6), m.skin); f.rotation.z = Math.PI / 2; f.position.set(-side * 0.055, -0.012, -0.027 + i * 0.018); f.scale.set(1, 1 - Math.abs(i - 1.5) * 0.08, 1); hand.add(f) }
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.038, 3, 6), m.skin); th.rotation.z = Math.PI / 2; th.position.set(-side * 0.02, 0.028, 0.012); hand.add(th)
    const thb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), m.skin); thb.position.set(0.01 * side, 0.012, 0.02); hand.add(thb)
    hand.traverse(o => { if (o.isMesh) o.castShadow = true })
    g.add(fore, cuff, hand); arms.add(g)
    return { g, fore, cuff, hand, side }
  }
  const armL = makeArm(-1), armR = makeArm(1)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.045, 24), m.ring); ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring)
  const aidRings = []
  for (let i = 0; i < 6; i++) { const r2 = ring.clone(); r2.visible = false; scene.add(r2); aidRings.push(r2) }

  // ---------- 物のメッシュ ----------
  const meshes = new Map()
  function meshFor(id, defId) { let g = meshes.get(id); if (!g) { g = buildItemMesh(defId); scene.add(g); meshes.set(id, g) } return g }
  function dropMesh(id) { const g = meshes.get(id); if (g) { scene.remove(g); meshes.delete(id) } }

  // ---------- カメラ（一人称。体はトレーの横の動きに少し遅れてついていく） ----------
  const cam = { x: 0, shake: 0, fovBase: 70, eye: V(0, 1.62, 0.66) }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight
    renderer.setSize(w, h, false); camera.aspect = w / h
    // 縦長ほど広く（トレー全体と前の人が入る）
    cam.fovBase = camera.aspect < 0.62 ? 84 : camera.aspect < 1 ? 74 : 58
    camera.fov = cam.fovBase; camera.updateProjectionMatrix()
  }
  resize()
  function placeCamera(tp, dtReal, mode) {
    cam.x += (tp.x * 0.68 - cam.x) * Math.min(1, dtReal * 14) // 2026-12-26 倍率 0.78→0.68（指を動かした分の画面上の動き +37%・縦画面の x=0.62 は中心が右寄りになるが画面内）  // 2026-12-25 夜: 追いつく速さ 5 だと指を止めた後も画面が流れて「ふらふら」に見えた
    const sh = cam.shake; cam.shake = Math.max(0, cam.shake - dtReal * 2.5)
    const jx = (Math.random() - 0.5) * sh * 0.02, jy = (Math.random() - 0.5) * sh * 0.02
    if (mode === 'third') {
      // 第三者の目: トレーの右斜め前の少し上から。腕は一人称用なので隠す
      arms.visible = false
      const a = performance.now() / 1000 * 0.3
      cam.x += (tp.x - cam.x) * Math.min(1, dtReal * 3)
      camera.position.set(cam.x + 0.6 + Math.sin(a) * 0.15, 1.5, 0.95); camera.lookAt(cam.x, 1.08, -0.15)
      return
    }
    const dip = (cam.dip || 0)
    camera.position.set(cam.x + jx, 1.6 + jy - dip * 0.025, 0.62)
    camera.lookAt(cam.x * 0.92 + jx, 1.02 - dip * 0.05, -0.62)
  }

  // ---------- 毎フレームの同期 ----------
  const tq = new THREE.Quaternion(), tv = V(0, 0, 0)
  function sync(P, o = {}) {
    // トレー
    const tp = P.tray.body.translation(), tr = P.tray.body.rotation()
    tray.position.set(tp.x, tp.y, tp.z); tray.quaternion.set(tr.x, tr.y, tr.z, tr.w)
    // 腕: 肩（画面の下の外側）からトレーの左右の縁へ
    for (const a of [armL, armR]) {
      const grip = V(a.side * (TUNE.trayW / 2 - 0.01), 0.0, 0.03).applyQuaternion(tray.quaternion).add(tray.position)
      const sh = V(camera.position.x + a.side * 0.26, camera.position.y - 0.5, camera.position.z + 0.12)
      const dir = grip.clone().sub(sh); const len = dir.length()
      const mid = sh.clone().add(grip).multiplyScalar(0.5).add(V(a.side * 0.04, -0.06, 0))
      a.fore.position.copy(mid.clone().add(grip).multiplyScalar(0.5)); a.fore.scale.y = grip.distanceTo(mid) + 0.02
      a.fore.quaternion.setFromUnitVectors(V(0, 1, 0), grip.clone().sub(mid).normalize())
      a.cuff.position.copy(grip.clone().sub(grip.clone().sub(mid).normalize().multiplyScalar(0.06))); a.cuff.quaternion.copy(a.fore.quaternion)
      a.hand.position.copy(grip); a.hand.quaternion.copy(tray.quaternion)
      void len
    }
    // 物
    const seen = new Set()
    for (const it of P.items.values()) {
      const g = meshFor(it.id, it.def.id); seen.add(it.id)
      const p = it.body.translation(), q = it.body.rotation()
      g.position.set(p.x, p.y, p.z); g.quaternion.set(q.x, q.y, q.z, q.w)
      if (it.squish > 0) g.scale.set(1 + it.squish * 0.25, 1 - it.squish * 0.4, 1 + it.squish * 0.25)
      if (g.userData.liquid) g.userData.liquid.position.y = -0.02 + 0.026 * it.liquid
    }
    for (const id of [...meshes.keys()]) if (!seen.has(id) && !o.keep?.has(id)) dropMesh(id)
    // 着地の目安（薄い輪）: 空中の物の放物線とトレーの高さの交点
    let k = 0
    if (o.aid) for (const it of P.items.values()) {
      if (it.landed || it.state !== 'AIRBORNE' || k >= aidRings.length) continue
      const p = it.body.translation(), v = it.body.linvel(); const y0 = tp.y + 0.03
      const a = -4.905, b = v.y, c = p.y - y0; const disc = b * b - 4 * a * c; if (disc < 0) continue
      const t = (-b - Math.sqrt(disc)) / (2 * a); if (t < 0 || t > 3) continue
      const rg = aidRings[k++]; rg.visible = true; rg.position.set(p.x + v.x * t, y0, p.z + v.z * t); rg.material.opacity = Math.max(0.12, Math.min(0.45, 0.6 - t * 0.25))
    }
    for (; k < aidRings.length; k++) aidRings[k].visible = false
  }

  function render() { renderer.render(scene, camera) }

  // ---------- 結果の3D（最高積載の瞬間の写しを、物理を止めて並べる） ----------
  function buildSnapshotScene(snap) {
    const s = new THREE.Scene(); s.background = new THREE.Color(0xf1ece2)
    s.add(new THREE.HemisphereLight(0xfffaf0, 0x8a7f70, 1.3))
    const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(-1.5, 3, 1.5); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); const c = l.shadow.camera; c.left = -0.6; c.right = 0.6; c.top = 0.8; c.bottom = -0.6; s.add(l)
    const root = new THREE.Group(); s.add(root)
    const tg = buildTray(m.tray); const tq0 = new THREE.Quaternion(...snap.tray.q); tg.quaternion.copy(tq0); root.add(tg)
    let top = 0
    for (const it of snap.items) { const g = buildItemMesh(it.def); g.position.set(...it.p); g.quaternion.set(...it.q); if (it.squish) g.scale.set(1 + it.squish * 0.25, 1 - it.squish * 0.4, 1 + it.squish * 0.25); root.add(g); top = Math.max(top, it.p[1]) }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40), new THREE.MeshStandardMaterial({ color: 0xe0d7c8, roughness: 0.9 })); disc.rotation.x = -Math.PI / 2; disc.position.y = -0.05; disc.receiveShadow = true; s.add(disc)
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
    return { scene: s, top: Math.max(0.1, top + 0.08) }
  }
  function resultViewer(el, snap) {
    const r = new THREE.WebGLRenderer({ canvas: el, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true
    const { scene: s, top } = buildSnapshotScene(snap)
    const c = new THREE.PerspectiveCamera(36, 1, 0.02, 20)
    const st = { yaw: 0.6, pitch: 0.42, auto: true, drag: null, alive: true }
    el.style.touchAction = 'none'
    el.addEventListener('pointerdown', e => { st.drag = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch }; st.auto = false; el.setPointerCapture(e.pointerId) })
    el.addEventListener('pointermove', e => { if (!st.drag) return; st.yaw = st.drag.yaw - (e.clientX - st.drag.x) * 0.012; st.pitch = Math.max(-0.1, Math.min(1.45, st.drag.pitch + (e.clientY - st.drag.y) * 0.008)) })
    const end = () => { st.drag = null }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end)
    const dist = 0.95 + top * 1.5
    function frame() {
      if (!st.alive) return
      const w = el.clientWidth, h = el.clientHeight; if (w && h && (el.width !== Math.round(w * r.getPixelRatio()) || el.height !== Math.round(h * r.getPixelRatio()))) { r.setSize(w, h, false); c.aspect = w / h; c.updateProjectionMatrix() }
      if (st.auto) st.yaw += 0.006
      c.position.set(Math.sin(st.yaw) * Math.cos(st.pitch) * dist, top * 0.45 + Math.sin(st.pitch) * dist, Math.cos(st.yaw) * Math.cos(st.pitch) * dist); c.lookAt(0, top * 0.42, 0)
      r.render(s, c); requestAnimationFrame(frame)
    }
    frame()
    return { stop() { st.alive = false; r.dispose() }, renderer: r, cam: c, scene: s, top }
  }
  // 共有画像（4:5）。写しの3Dを専用のカメラで撮り、記録と題を重ねる
  function shareImage(snap, info) {
    const W2 = 1080, H2 = 1350
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W2, 980); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true
    const { scene: s, top } = buildSnapshotScene(snap)
    const c = new THREE.PerspectiveCamera(34, W2 / 980, 0.02, 20); const dist = 0.9 + top * 1.5
    c.position.set(Math.sin(0.55) * dist * 0.92, top * 0.45 + Math.sin(0.38) * dist, Math.cos(0.55) * dist * 0.92); c.lookAt(0, top * 0.42, 0)
    r.render(s, c)
    const cv = document.createElement('canvas'); cv.width = W2; cv.height = H2; const g = cv.getContext('2d')
    g.fillStyle = '#f1ece2'; g.fillRect(0, 0, W2, H2); g.drawImage(r.domElement, 0, 190)
    r.dispose()
    g.fillStyle = '#1f2a37'; g.font = '900 58px "Hiragino Sans","Noto Sans JP",sans-serif'; g.fillText(info.title, 56, 92)
    g.fillStyle = '#7a6a55'; g.font = '700 30px "Hiragino Sans","Noto Sans JP",sans-serif'; g.fillText(info.sub, 58, 142)
    g.fillStyle = '#c2401c'; g.font = '900 150px "Hiragino Sans",sans-serif'; const num = String(snap.n); g.fillText(num, 56, 340); const nw = g.measureText(num).width
    g.font = '800 48px "Hiragino Sans",sans-serif'; g.fillText(info.unit, 64 + nw, 338)
    g.fillStyle = '#1f2a37'; g.font = '700 30px "Hiragino Sans",sans-serif'; g.fillText(info.label, 60, 200 + 2)
    g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.roundRect(40, H2 - 210, W2 - 80, 170, 26); g.fill()
    g.fillStyle = '#1f2a37'; g.font = '700 34px "Hiragino Sans",sans-serif'; info.lines.forEach((t, i) => g.fillText(t, 70, H2 - 150 + i * 50))
    g.fillStyle = '#7a6a55'; g.font = '700 28px "Hiragino Sans",sans-serif'; g.textAlign = 'right'; g.fillText(info.site, W2 - 70, H2 - 100); g.fillText('tom3games.com', W2 - 70, H2 - 60)
    return cv
  }

  // ---------- リプレイ（記録から位置と回転を戻す・物理は動かさない） ----------
  const replayKeep = new Set()
  function applyFrame(f, defs) {
    replayKeep.clear()
    tray.position.set(f.tray[0], f.tray[1], f.tray[2]); tray.quaternion.set(f.tray[3], f.tray[4], f.tray[5], f.tray[6])
    const a = f.a
    for (let i = 0; i < a.length; i += 8) { const id = a[i]; const d = defs.get(id); if (!d) continue; const g = meshFor(id, d); g.visible = true; g.position.set(a[i + 1], a[i + 2], a[i + 3]); g.quaternion.set(a[i + 4], a[i + 5], a[i + 6], a[i + 7]); replayKeep.add(id) }
    for (const [id, g] of meshes) if (!replayKeep.has(id)) g.visible = false
  }
  function endReplay() { arms.visible = true; for (const g of meshes.values()) g.visible = true }

  return { THREE, scene, camera, renderer, cam, resize, placeCamera, sync, render, addNpc, updateNpc, removeNpc, npcs, slotWorld, meshes, meshFor, dropMesh, updateDiners, resultViewer, shareImage, tray, arms, applyFrame, endReplay, buildItemMesh }
}
