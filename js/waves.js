// 転ぶ人と飛ぶ物の生成（SpawnTrajectoryGenerator / WaveController / DifficultyManager）
// 制御されたランダム: 飛ばす物→着く時刻→着く位置→初速を逆算→前の物からトレーで間に合うか確かめる
import { ITEMS, FIRST_WAVE, SPAWNABLE } from './items.js'
import { TUNE, amaxOf } from './phys.js'

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export const DIFF = {
  // 一人目: 8個・中央寄り・間隔0.3秒（物理時間）・回転少なめ・スロー0.25
  scale0: 0.45, scaleStep: 0.03, scaleMax: 0.7,   // 2026-12-25 間隔を長くした分だけスローを弱める（0.25→0.45）
}

// 何人目か（0始まり）から1回の転倒の中身を作る
export function makeWave(n, r, o = {}) {
  const cx = o.trayX ?? 0
  const npcs = []
  const double = n >= 5 && r() < Math.min(0.45, 0.12 + (n - 5) * 0.06)
  const count = n === 0 ? 8 : n === 1 ? 6 + Math.floor(r() * 3) : n === 2 ? 8 + Math.floor(r() * 3) : n === 3 ? 8 + Math.floor(r() * 5) : n === 4 ? 10 + Math.floor(r() * 3) : Math.min(15, 10 + Math.floor(r() * 3) + Math.floor((n - 5) / 2))
  // 2026-12-25 作り直し: 着く位置を毎回大きくばらけさせ、前の物から必ず minJump 以上離す（動かないと受けられない）。
  // 間隔は長め（トレーの加速の上限で間に合う距離から逆算）・その分スローを弱めて実時間の速さを保つ
  const gap = n === 0 ? 0.6 : Math.max(0.5, 0.8 - n * 0.04)     // 次の物が着くまでの物理時間
  const minJump = n === 0 ? 0.22 : Math.min(0.42, 0.3 + n * 0.02)
  const spin = n === 0 ? 2 : Math.min(9, 3 + n * 0.8)
  const rise = n === 0 ? 0.5 : Math.min(0.9, 0.48 + n * 0.05) // 放り上げる高さ
  const pool = SPAWNABLE.filter(k => (ITEMS[k].minWave ?? 0) <= n)
  const pick = () => { let tot = 0; for (const k of pool) tot += ITEMS[k].w ?? 1; let x = r() * tot; for (const k of pool) { x -= ITEMS[k].w ?? 1; if (x <= 0) return k } return pool[0] }
  const kinds = n === 0 ? FIRST_WAVE.slice() : Array.from({ length: count }, pick)
  // 4人目からは重いどんぶりを必ず1つ
  if (n >= 3 && !kinds.includes('bowl') && r() < 0.7) kinds[Math.floor(r() * kinds.length)] = 'bowl'
  const people = double ? 2 : 1
  const per = Math.ceil(kinds.length / people)
  const all = []
  for (let p = 0; p < people; p++) {
    const side = people === 1 ? (r() < 0.5 ? -1 : 1) : (p === 0 ? -1 : 1)
    const npc = { side, x: side * (0.3 + r() * 0.3), z: -0.8 - r() * 0.1, delay: p * 0.55, items: [] }   // 2026-12-25 z を -0.95 から手前へ（飛んでくる横の勢いを弱め、山に当たって転げ落ちるのを減らす）
    kinds.slice(p * per, (p + 1) * per).forEach((k, i) => {
      // 着く時刻（転倒からの物理時間）: 間隔に少しゆらぎ。2人なら交互に近い間隔で着く
      const at = npc.delay + 0.55 + i * gap * people * (0.85 + r() * 0.3)
      const z = (r() * 2 - 1) * (n === 0 ? 0.025 : 0.06)
      const o = { k, x: 0, z, at, rise: rise * (0.85 + r() * 0.3), spin: spin * (0.5 + r()) }
      npc.items.push(o); all.push(o)
    })
    npcs.push(npc)
  }
  // 着く順に位置を決める: 前の着地点から minJump〜届く距離の間で左右どちらかへ跳ぶ
  all.sort((a, b) => a.at - b.at)
  const XM = TUNE.xRange * 0.9
  const amx = amaxOf((o.load ?? 0) + 0.12 * all.length)   // この波で載りそうな重さで見積もる
  const reachOf = dt => Math.min(TUNE.vmaxH * 0.7 * dt, amx * dt * dt / 4) + 0.06   // 加速の上限で動き出して止まれる距離＋受ける時のずれの許し
  let px = cx, pt = 0
  all.forEach((o, i) => {
    if (n >= 4 && i > 0 && r() < 0.18) { o.at = pt + 0.12; o.x = Math.max(-XM, Math.min(XM, px + (r() * 2 - 1) * 0.05)) }  // ほぼ同じ所へ続けて2つ
    else {
      let x
      if (n === 0) x = i === 0 ? cx : cx + (i % 2 ? -1 : 1) * (0.14 + r() * 0.1)   // 1人目: 中央→左右交互（迎えに行く練習）
      else {
        let sgn = r() < 0.5 ? -1 : 1
        const room = s => s > 0 ? XM - px : px + XM
        if (room(sgn) < minJump) sgn = -sgn
        const d = minJump + Math.sqrt(r()) * Math.max(0, Math.min(minJump + 0.3, room(sgn)) - minJump)   // 遠めに寄せる
        x = px + sgn * d
      }
      o.x = Math.max(-XM, Math.min(XM, x))
      // 間に合わない近さなら着く時刻を遅らせる
      let dt = Math.max(0.05, o.at - pt)
      while (reachOf(dt) < Math.abs(o.x - px) + 0.02) dt += 0.05
      o.at = pt + dt
    }
    // 後ろの物の時刻もずらした分だけ押す（順番を保つ）
    for (let j = i + 1; j < all.length; j++) if (all[j].at < o.at + 0.1) all[j].at = o.at + 0.1
    px = o.x; pt = o.at
  })
  const scale = Math.min(DIFF.scaleMax, DIFF.scale0 + n * DIFF.scaleStep)
  return { n, npcs, scale, count: kinds.length }
}

// 放る瞬間の位置 p0 と、着かせたい点（トレーの高さ）と、空中の時間 T から初速を出す
export function solveLaunch(p0, target, T) {
  const g = -9.81
  return { x: (target.x - p0.x) / T, y: (target.y - p0.y - 0.5 * g * T * T) / T, z: (target.z - p0.z) / T }
}
