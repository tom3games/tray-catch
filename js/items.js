// 食品・食器のデータ（ItemDatabase）。物理の形（コライダー）と見た目は同じ寸法から作る
// 単位: m・kg。形の部品は体の中心からの位置。m は部品ごとの質量（合計がその物の重さ。重心は部品の質量から決まる）
// s: box(h:[hx,hy,hz]) / rbox(h, br) / cyl(hh, r) / rcyl(hh, r, br) / ball(r) / cap(hh, r) / hull(pts) / rhull(pts, br)
import { Quaternion, Vector3 } from '../vendor/three.core.min.js'

const qz = a => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a)
const qy = a => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a)
const qx = a => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), a)
const arr = q => [q.x, q.y, q.z, q.w]

// 筒や器の壁: 下の半径 r0（高さ y0）から上の半径 r1（高さ y1）へ、n 枚の板を輪に並べる
function ringWall(n, r0, r1, y0, y1, th, mTotal) {
  const out = [], h = y1 - y0, dr = r1 - r0, len = Math.hypot(h, dr), tilt = Math.atan2(dr, h)
  const rm = (r0 + r1) / 2 + th / 2, seg = Math.PI * 2 * Math.max(r0, r1) / n * 0.56
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2
    // 板は x の外側に向けて傾け、y 軸まわりに回して並べる
    const q = qy(-a).multiply(qz(-tilt))
    out.push({ s: 'box', h: [th / 2, len / 2, seg], p: [Math.cos(a) * rm, (y0 + y1) / 2, Math.sin(a) * rm], q: arr(q), m: mTotal / n })
  }
  return out
}
// 三角柱（おにぎり・サンドイッチ）の点
function prism(pts2, depth) { const o = []; for (const [x, y] of pts2) { o.push(x, y, -depth / 2, x, y, depth / 2) } return o }
// 円錐台（プリン）の点
function frustum(r0, r1, h, n = 12) { const o = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.push(Math.cos(a) * r0, -h / 2, Math.sin(a) * r0, Math.cos(a) * r1, h / 2, Math.sin(a) * r1) } return o }
// 楕円体（ゆで卵）の点
function ellipsoid(rx, ry, rz, n = 8) { const o = []; for (let i = 0; i <= n; i++) { const v = i / n * Math.PI; for (let j = 0; j < n * 2; j++) { const u = j / (n * 2) * Math.PI * 2; const sy = Math.cos(v); const k = sy > 0 ? 1 : 0.86; o.push(Math.sin(v) * Math.cos(u) * rx * (sy < 0 ? 1 : 0.9), sy * ry, Math.sin(v) * Math.sin(u) * rz * (sy < 0 ? 1 : 0.9)); void k } } return o }
// ドーム（ハンバーガーの上のバンズ）
function dome(r, h, n = 10) { const o = []; for (let i = 0; i <= 4; i++) { const v = i / 4 * Math.PI / 2; for (let j = 0; j < n; j++) { const u = j / n * Math.PI * 2; o.push(Math.cos(u) * Math.cos(v) * r, Math.sin(v) * h - h * 0.35, Math.sin(u) * Math.cos(v) * r) } } return o }

// 材質ごとの音の種類: paper / bread / dish / metal / fruit / soft / glass / plastic
export const ITEMS = {
  milk: {
    ja: '牛乳パック', en: 'Milk carton', cat: 'drink', snd: 'paper', fr: 0.5, rest: 0.1, w: 1, minWave: 0, liquid: 0,
    parts: [
      { s: 'box', h: [0.035, 0.0825, 0.035], p: [0, -0.0125, 0], m: 0.51 },
      { s: 'hull', pts: [-0.035, 0.07, -0.035, 0.035, 0.07, -0.035, -0.035, 0.07, 0.035, 0.035, 0.07, 0.035, -0.035, 0.1, 0, 0.035, 0.1, 0], p: [0, 0, 0], m: 0.02 },
    ], size: [0.07, 0.2, 0.07],
  },
  bread: {
    ja: '食パン', en: 'Toast', cat: 'bread', snd: 'bread', fr: 0.85, rest: 0.03, w: 1, minWave: 0, ad: 0.4,
    parts: [{ s: 'rbox', h: [0.054, 0.006, 0.056], br: 0.004, p: [0, 0, 0], m: 0.06 }], size: [0.116, 0.02, 0.12],
  },
  apple: {
    ja: 'りんご', en: 'Apple', cat: 'fruit', snd: 'fruit', fr: 0.5, rest: 0.25, w: 1, minWave: 0, ad: 0.9,
    parts: [{ s: 'ball', r: 0.043, p: [0, 0, 0], m: 0.28 }], size: [0.086, 0.086, 0.086],
  },
  plate: {
    ja: '平皿', en: 'Plate', cat: 'dish', snd: 'dish', fr: 0.4, rest: 0.1, w: 1, minWave: 0,
    parts: [{ s: 'cyl', hh: 0.004, r: 0.07, p: [0, -0.006, 0], m: 0.22 }, ...ringWall(14, 0.07, 0.106, -0.01, 0.008, 0.005, 0.23)], size: [0.21, 0.022, 0.21],
  },
  smallplate: {
    ja: '小皿', en: 'Small plate', cat: 'dish', snd: 'dish', fr: 0.4, rest: 0.1, w: 0.8, minWave: 0,
    parts: [{ s: 'cyl', hh: 0.004, r: 0.04, p: [0, -0.005, 0], m: 0.08 }, ...ringWall(10, 0.04, 0.062, -0.008, 0.007, 0.005, 0.08)], size: [0.124, 0.02, 0.124],
  },
  burger: {
    ja: 'ハンバーガー', en: 'Burger', cat: 'bread', snd: 'bread', fr: 0.7, rest: 0.05, w: 1, minWave: 0, breakImp: 1.2,
    frags: ['bun_bottom', 'patty', 'bun_top'],
    parts: [{ s: 'rcyl', hh: 0.026, r: 0.044, br: 0.012, p: [0, 0, 0], m: 0.24 }], size: [0.112, 0.076, 0.112],
  },
  bun_bottom: { ja: 'バンズ', en: 'Bun', cat: 'bread', snd: 'bread', fr: 0.75, rest: 0.04, frag: true, parts: [{ s: 'rcyl', hh: 0.006, r: 0.047, br: 0.007, p: [0, 0, 0], m: 0.06 }], size: [0.108, 0.026, 0.108], fragY: -0.024 },
  patty: { ja: 'パティ', en: 'Patty', cat: 'food', snd: 'soft', fr: 0.8, rest: 0.03, frag: true, parts: [{ s: 'cyl', hh: 0.009, r: 0.052, p: [0, 0, 0], m: 0.1 }], size: [0.104, 0.018, 0.104], fragY: 0.0 },
  bun_top: { ja: 'バンズ', en: 'Bun', cat: 'bread', snd: 'bread', fr: 0.75, rest: 0.04, frag: true, parts: [{ s: 'hull', pts: dome(0.054, 0.032), p: [0, 0, 0], m: 0.08 }], size: [0.108, 0.032, 0.108], fragY: 0.026 },
  onigiri: {
    ja: 'おにぎり', en: 'Rice ball', cat: 'rice', snd: 'soft', fr: 0.8, rest: 0.04, w: 1, minWave: 0,
    parts: [{ s: 'rhull', br: 0.008, pts: prism([[-0.04, -0.03], [0.04, -0.03], [0, 0.04]], 0.022), p: [0, 0, 0], m: 0.11 }], size: [0.096, 0.086, 0.038],
  },
  pudding: {
    ja: 'プリン', en: 'Pudding', cat: 'sweets', snd: 'plastic', fr: 0.6, rest: 0.08, w: 0.9, minWave: 0, squish: 0.5,
    parts: [{ s: 'hull', pts: frustum(0.029, 0.038, 0.05), p: [0, 0, 0], m: 0.11 }], size: [0.076, 0.05, 0.076],
  },
  sandwich: {
    ja: 'サンドイッチ', en: 'Sandwich', cat: 'bread', snd: 'bread', fr: 0.8, rest: 0.04, w: 0.9, minWave: 0,
    parts: [{ s: 'rhull', br: 0.004, pts: prism([[-0.05, -0.04], [0.06, -0.04], [-0.05, 0.07]], 0.036), p: [0, 0, 0], m: 0.14 }].map(p => ({ ...p, q: arr(qx(Math.PI / 2)) })), size: [0.12, 0.044, 0.12],
  },
  banana: {
    ja: 'バナナ', en: 'Banana', cat: 'fruit', snd: 'soft', fr: 0.5, rest: 0.1, w: 0.8, minWave: 2,
    parts: [
      { s: 'cap', hh: 0.028, r: 0.017, p: [-0.058, 0.012, 0], q: arr(qz(Math.PI / 2 - 0.5)), m: 0.055 },
      { s: 'cap', hh: 0.03, r: 0.018, p: [0, -0.002, 0], q: arr(qz(Math.PI / 2)), m: 0.065 },
      { s: 'cap', hh: 0.028, r: 0.017, p: [0.058, 0.012, 0], q: arr(qz(Math.PI / 2 + 0.5)), m: 0.055 },
    ], size: [0.19, 0.05, 0.036],
  },
  donut: {
    ja: 'ドーナツ', en: 'Donut', cat: 'sweets', snd: 'bread', fr: 0.75, rest: 0.05, w: 0.7, minWave: 1,
    parts: Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return { s: 'cap', hh: 0.0105, r: 0.016, p: [Math.cos(a) * 0.034, 0, Math.sin(a) * 0.034], q: arr(qy(-a).multiply(qx(Math.PI / 2))), m: 0.06 / 8 } }), size: [0.1, 0.032, 0.1],
  },
  cup: {
    ja: 'コップ', en: 'Glass', cat: 'dish', snd: 'glass', fr: 0.4, rest: 0.1, w: 0.7, minWave: 1, hollow: true,
    parts: [{ s: 'cyl', hh: 0.004, r: 0.031, p: [0, -0.041, 0], m: 0.08 }, ...ringWall(12, 0.031, 0.038, -0.037, 0.045, 0.004, 0.14)], size: [0.084, 0.09, 0.084],
  },
  egg: {
    ja: 'ゆで卵', en: 'Boiled egg', cat: 'food', snd: 'soft', fr: 0.5, rest: 0.15, w: 0.8, minWave: 1, ad: 0.5,
    parts: [{ s: 'hull', pts: ellipsoid(0.021, 0.028, 0.021), p: [0, 0, 0], m: 0.06 }], size: [0.042, 0.056, 0.042],
  },
  can: {
    ja: '缶ジュース', en: 'Soda can', cat: 'drink', snd: 'metal', fr: 0.35, rest: 0.1, w: 0.9, minWave: 1,
    parts: [{ s: 'cyl', hh: 0.061, r: 0.033, p: [0, 0, 0], m: 0.37 }], size: [0.066, 0.122, 0.066],
  },
  coppe: {
    ja: 'コッペパン', en: 'Bread roll', cat: 'bread', snd: 'bread', fr: 0.75, rest: 0.05, w: 0.8, minWave: 1, ad: 0.5,
    parts: [{ s: 'cap', hh: 0.048, r: 0.03, p: [0, 0, 0], q: arr(qz(Math.PI / 2)), m: 0.08 }], size: [0.156, 0.06, 0.06],
  },
  orange: {
    ja: 'みかん', en: 'Mandarin', cat: 'fruit', snd: 'fruit', fr: 0.6, rest: 0.2, w: 0.8, minWave: 1, ad: 0.9,
    parts: [{ s: 'ball', r: 0.032, p: [0, 0, 0], m: 0.1 }], size: [0.064, 0.058, 0.064],
  },
  bottle: {
    ja: 'ペットボトル', en: 'Water bottle', cat: 'drink', snd: 'plastic', fr: 0.4, rest: 0.12, w: 0.6, minWave: 2,
    parts: [{ s: 'cyl', hh: 0.085, r: 0.034, p: [0, -0.012, 0], m: 0.53 }, { s: 'cyl', hh: 0.014, r: 0.015, p: [0, 0.087, 0], m: 0.02 }], size: [0.068, 0.202, 0.068],
  },
  bowl: {
    ja: 'どんぶり', en: 'Ramen bowl', cat: 'dish', snd: 'dish', fr: 0.45, rest: 0.05, w: 0.7, minWave: 3, heavy: true, liquid: 1,
    parts: [
      { s: 'cyl', hh: 0.006, r: 0.044, p: [0, -0.034, 0], m: 0.22 },
      ...ringWall(14, 0.046, 0.088, -0.03, 0.04, 0.008, 0.4),
      // 麺とスープ（中に物が落ちると、この面に載る）
      { s: 'cyl', hh: 0.018, r: 0.062, p: [0, -0.012, 0], m: 0.48 },
    ], size: [0.18, 0.082, 0.18],
  },
  spoon: {
    ja: 'スプーン', en: 'Spoon', cat: 'cutlery', snd: 'metal', fr: 0.3, rest: 0.2, w: 0.6, minWave: 2,
    parts: [{ s: 'box', h: [0.055, 0.0018, 0.006], p: [-0.03, 0, 0], m: 0.022 }, { s: 'hull', pts: ellipsoid(0.022, 0.006, 0.016, 6), p: [0.046, 0.001, 0], m: 0.018 }], size: [0.17, 0.012, 0.032],
  },
}

// 一人目の8個（平らで取りやすい物を中心に、転がる物を少し）。brief 08 の仮の構成から
export const FIRST_WAVE = ['milk', 'bread', 'burger', 'apple', 'onigiri', 'pudding', 'smallplate', 'sandwich']

const IQ = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()   // 試験用: ?I.frAdd=・?I.restMul=・?I.frX=
export const ITEM_FR_ADD = Number(IQ.get('I.frAdd') ?? 0.2), ITEM_REST_MUL = Number(IQ.get('I.restMul') ?? 0.5), ITEM_FR_X = Number(IQ.get('I.frX') ?? 1)
// 物の外接（見積もり用）: 半径
for (const k in ITEMS) {
  const d = ITEMS[k]
  d.id = k
  d.mass = d.parts.reduce((s, p) => s + p.m, 0)
  d.rad = Math.hypot(...d.size) / 2
  // 2026-12-25 物どうしの摩擦を +0.2・反発を半分に（飛んできた物が山に当たって転げ落ちる量を減らす。pile.html で 30/48→39/48 個が残る）
  d.fr = Math.min(1, d.fr + ITEM_FR_ADD) * ITEM_FR_X; d.rest *= ITEM_REST_MUL
}
export const SPAWNABLE = Object.keys(ITEMS).filter(k => !ITEMS[k].frag)
