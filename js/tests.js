// 物理テストシーン（brief 60 の検証ケースを数値で確かめる）。?test=phys で動く
import { createPhys, TUNE } from './phys.js'
import { ITEMS } from './items.js'

const up = (x, y, z) => ({ x, y, z })
function run(P, sec, each) { const n = Math.round(sec / TUNE.dt); for (let i = 0; i < n; i++) { each && each(P, i); P.step() } }
function mk() { const P = createPhys(); P.tray.override = () => ({ level: true }); run(P, 0.3); return P }
const top = P => P.tray.p.y + P.tray.top
const sp = b => { const v = b.linvel(); return Math.hypot(v.x, v.y, v.z) }
const r3 = v => Math.round(v * 1000) / 1000
const qUp = b => { const q = b.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z) } // 体の上向きの y 成分（1=直立）
const lay = (a) => ({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) })
// 接触の最大の力積を拾う
function impWatch(P, id) { let m = 0; return { tick() { for (const e of P.events) if (e.type === 'hit' && e.id === id) m = Math.max(m, e.imp); P.events.length = 0 }, get max() { return m } } }

export function runPhysTests() {
  const out = []
  const T = (name, expect, fn) => { const t0 = performance.now(); let r; try { r = fn() } catch (e) { r = { pass: false, err: String(e && e.stack || e) } } r.ms = Math.round(performance.now() - t0); out.push({ name, expect, ...r }); console.log('TEST', name, r.pass, r.ms, JSON.stringify(r.m || r.err)) }

  T('1 水平なトレーに牛乳パックを落とす', '自然に着地し、安定する（震えない・めり込まない）', () => {
    const P = mk(); const it = P.spawn('milk', { p: up(0, top(P) + 0.4, 0), landed: true })
    let maxLate = 0
    run(P, 2.5, (P, i) => { if (i > 120 * 2) maxLate = Math.max(maxLate, sp(it.body)) })
    const bottom = it.body.translation().y - 0.095 - top(P)
    return { pass: maxLate < 0.01 && Math.abs(bottom) < 0.004 && P.cur === 1, m: { '最後0.5秒の最大速度': r3(maxLate), 底とトレー面の差m: r3(bottom), 積載数: P.cur, 直立: r3(qUp(it.body)) } }
  })

  T('2 牛乳パックを載せたトレーを右へ急加速', '相対的に左へ滑る、または傾く', () => {
    const P = mk(); const it = P.spawn('milk', { p: up(0, top(P) + 0.1, 0), landed: true }); run(P, 1.5)
    const x0 = it.body.translation().x - P.tray.p.x
    P.tray.override = () => ({ v: { x: 2.4 }, level: true }); run(P, 0.27)
    const rel = it.body.translation().x - P.tray.p.x - x0
    return { pass: rel < -0.01 || qUp(it.body) < 0.98, m: { トレーに対する横のずれm: r3(rel), 直立: r3(qUp(it.body)), トレー速度: r3(P.tray.v.x) } }
  })

  T('3 移動中のトレーを急停止', '食品が進行方向へ滑る', () => {
    const P = mk(); const it = P.spawn('bread', { p: up(-0.05, top(P) + 0.05, 0), landed: true }); run(P, 1)
    P.tray.override = () => ({ v: { x: 1.8 }, level: true }); run(P, 0.6)
    const x0 = it.body.translation().x - P.tray.p.x
    P.tray.override = () => ({ v: { x: 0 }, level: true }); run(P, 0.6)
    const rel = it.body.translation().x - P.tray.p.x - x0
    const P2 = mk(); const it2 = P2.spawn('apple', { p: up(-0.05, top(P2) + 0.05, 0), landed: true }); run(P2, 1)
    P2.tray.override = () => ({ v: { x: 1.8 }, level: true }); run(P2, 0.6); const a0 = it2.body.translation().x - P2.tray.p.x
    P2.tray.override = () => ({ v: { x: 0 }, level: true }); run(P2, 0.4); const relA = it2.body.translation().x - P2.tray.p.x - a0
    return { pass: rel > 0.005 && relA > 0.02, m: { 食パンの前へのずれm: r3(rel), りんごの前へのずれm: r3(relA) } }
  })

  const dropCatch = (vTray) => {
    const P = mk(); const it = P.spawn('milk', { p: up(0, top(P) + 0.9, 0), landed: true })
    const w = impWatch(P, it.id); let contactT = -1, maxUp = 0
    // 着く直前からトレーを上下に動かす
    run(P, 1.2, (P, i) => {
      const gap = it.body.translation().y - 0.1 - top(P)
      if (contactT < 0 && gap < 0.12) { contactT = P.t; P.tray.override = () => ({ v: { y: vTray }, a: 'inf', level: true }) }
      if (contactT > 0 && P.t - contactT > 0.12) P.tray.override = () => ({ v: { y: 0 }, level: true })
      if (contactT > 0) maxUp = Math.max(maxUp, it.body.linvel().y - P.tray.v.y)
      w.tick()
    })
    return { imp: w.max, bounce: maxUp, upright: qUp(it.body) }
  }
  T('4 落ちてくる物をトレーを下げながらキャッチ', '相対速度が小さくなり、衝撃が減る', () => {
    const still = dropCatch(0), down = dropCatch(-1.5)
    return { pass: down.imp < still.imp * 0.8, m: { 止めて受けた力積: r3(still.imp), 下げて受けた力積: r3(down.imp), 減り: Math.round((1 - down.imp / still.imp) * 100) + '%' } }
  })
  T('5 落ちてくる物をトレーで突き上げる', '食品が跳ね返る', () => {
    const still = dropCatch(0), upv = dropCatch(1.5)
    return { pass: upv.imp > still.imp * 1.2 && upv.bounce >= still.bounce, m: { 止めて受けた力積: r3(still.imp), 突き上げた力積: r3(upv.imp), 跳ね返りの上向き相対速度: r3(upv.bounce), 止めた時: r3(still.bounce) } }
  })

  T('6 皿の上に皿を積む', '安定して積み重ねられる', () => {
    const P = mk(); const a = P.spawn('plate', { p: up(0, top(P) + 0.03, 0), landed: true }); run(P, 1)
    const b = P.spawn('plate', { p: up(0.005, top(P) + 0.08, 0), landed: true }); let late = 0
    run(P, 3, (P, i) => { if (i > 240) late = Math.max(late, sp(b.body), sp(a.body)) })
    const dy = b.body.translation().y - a.body.translation().y
    return { pass: late < 0.01 && dy > 0.002 && dy < 0.03 && P.cur === 2, m: { 上下の皿の高さの差m: r3(dy), 最後1秒の最大速度: r3(late), 積載数: P.cur } }
  })

  T('7 皿の上に食パンを落とす', '自然に皿に載る', () => {
    const P = mk(); const a = P.spawn('plate', { p: up(0, top(P) + 0.03, 0), landed: true }); run(P, 1)
    const b = P.spawn('bread', { p: up(0.01, top(P) + 0.3, 0.01), landed: true }); run(P, 2.5)
    const onPlate = P.supports(a.cols[0], b.cols[0], a.body, b.body) || a.cols.some(c => P.supports(c, b.cols[0], a.body, b.body))
    return { pass: onPlate && b.counted && a.counted, m: { 皿が食パンを支えている: onPlate, 食パンの高さ: r3(b.body.translation().y - top(P)), 積載数: P.cur } }
  })

  T('8 空のコップにゆで卵を落とす', '中に入る', () => {
    const P = mk(); const c = P.spawn('cup', { p: up(0, top(P) + 0.05, 0), landed: true }); run(P, 1)
    const e = P.spawn('egg', { p: up(0.003, top(P) + 0.35, 0), landed: true }); run(P, 2.5)
    const cp = c.body.translation(), ep = e.body.translation()
    const inside = Math.hypot(ep.x - cp.x, ep.z - cp.z) < 0.03 && ep.y < cp.y + 0.04 && ep.y > cp.y - 0.045
    return { pass: inside, m: { 卵とコップ中心の横距離m: r3(Math.hypot(ep.x - cp.x, ep.z - cp.z)), 卵の高さ_コップ中心から: r3(ep.y - cp.y) } }
  })

  T('9 牛乳パックの横にりんごを転がす', '牛乳パックが壁になり転落を防ぐ', () => {
    const P = mk(); const m = P.spawn('milk', { p: up(0.1, top(P) + 0.04, 0), q: { x: 0, y: 0, z: Math.sin(Math.PI / 4), w: Math.cos(Math.PI / 4) }, landed: true }); run(P, 1)
    const a = P.spawn('apple', { p: up(-0.12, top(P) + 0.045, 0), v: up(1.0, 0, 0), landed: true }); run(P, 2)
    const ax = a.body.translation().x, mx = m.body.translation().x
    const P2 = mk(); const a2 = P2.spawn('apple', { p: up(-0.12, top(P2) + 0.045, 0), v: up(1.0, 0, 0), landed: true }); run(P2, 2)
    return { pass: ax < mx && a.state !== 'LOST', m: { りんごx: r3(ax), 牛乳x: r3(mx), りんごの状態: a.state, 牛乳が無い時のりんご: a2.state } }
  })

  T('10 積んだ食品の上に重いどんぶりを落とす', '押し出される、または崩れる', () => {
    const P = mk(); const ids = []
    const seq = ['plate', 'bread', 'bread', 'onigiri', 'pudding']
    let y = top(P) + 0.03
    for (const k of seq) { const it = P.spawn(k, { p: up(0.05, y, 0), landed: true }); ids.push(it); run(P, 0.7); y = P.topOf(it) + ITEMS[k].size[1] / 2 + 0.02 }
    const before = ids.map(i => ({ ...i.body.translation() }))
    const b = P.spawn('bowl', { p: up(0.08, y + 0.5, 0.02), landed: true }); run(P, 2.5)
    const moved = ids.map((it, k) => P.items.has(it.id) ? Math.hypot(it.body.translation().x - before[k].x, it.body.translation().z - before[k].z) : 1)
    return { pass: Math.max(...moved) > 0.01, m: { 最大の横ずれm: r3(Math.max(...moved)), 落ちた数: ids.filter(i => i.state === 'LOST').length, どんぶり: b.state, 積載数: P.cur } }
  })

  T('11 トレーの縁にバナナを落とす', '形と重心で引っかかる場合がある', () => {
    const res = []
    for (const dz of [0.165, 0.185, 0.2, 0.215, 0.225]) {
      const P = mk(); const b = P.spawn('banana', { p: up(0, top(P) + 0.12, dz), q: { x: 0, y: Math.sin(Math.PI / 4), z: 0, w: Math.cos(Math.PI / 4) }, landed: true }); run(P, 2.5)
      res.push(b.state === 'LOST' ? '落ちた' : b.counted ? '残った' : b.state)
    }
    return { pass: res.includes('残った') && res.includes('落ちた'), m: { 縁からの位置ごと: res.join('/') } }
  })

  T('12 20〜30個を積み上げる', '破綻せず、安定と不安定が自然に起きる', () => {
    const P = mk(); const kinds = ['plate', 'bread', 'bread', 'milk', 'onigiri', 'pudding', 'plate', 'sandwich', 'apple', 'smallplate', 'bread', 'can', 'orange', 'coppe', 'donut', 'egg', 'bread', 'plate', 'burger', 'banana', 'bread', 'smallplate', 'cup', 'bread', 'spoon', 'onigiri', 'bread', 'pudding']
    let k = 0
    // 少しずつずらしながら、今の山のてっぺんの上から落とす
    const cols = [[-0.14, -0.08], [0, -0.08], [0.14, -0.08], [-0.14, 0.08], [0, 0.08], [0.14, 0.08]]
    for (const kind of kinds) {
      const [x, z] = cols[k % cols.length]; k++
      let h = top(P)
      for (const it of P.items.values()) if (it.state !== 'LOST') { const p = it.body.translation(); if (Math.abs(p.x - x) < 0.09 && Math.abs(p.z - z) < 0.09) h = Math.max(h, P.topOf(it)) }
      P.spawn(kind, { p: up(x, h + ITEMS[kind].size[1] / 2 + 0.04, z), landed: true }); run(P, 0.5)
    }
    run(P, 3)
    let jitter = 0, explode = 0, sink = 0
    run(P, 1, () => { for (const it of P.items.values()) if (it.counted) { const s = sp(it.body); jitter = Math.max(jitter, s); if (s > 0.5) explode++ } })
    for (const it of P.items.values()) if (it.counted) { const p = it.body.translation(); if (p.y < top(P) - 0.002) sink++ }
    const still = P.cur
    // ゆっくり動かしても崩れないか、急に切り返すと崩れるか
    P.tray.override = (t) => ({ p: { x: 0.25 * Math.sin((t) * 1.2) } }); run(P, 3)
    const afterSlow = P.cur
    P.tray.override = () => ({ v: { x: 2.4 } }); run(P, 0.25); P.tray.override = () => ({ v: { x: -2.4 } }); run(P, 0.5); P.tray.override = () => ({ v: { x: 0 } }); run(P, 2)
    return { pass: still >= 18 && explode === 0 && sink === 0 && jitter < 0.05, m: { 落とした数: kinds.length, 静止で積載: still, 最後1秒の最大速度: r3(jitter), 爆発: explode, めり込み: sink, ゆっくり揺らした後: afterSlow, 急な切り返しの後: P.cur, 最高積載: P.max } }
  })

  T('13 スローと通常速度を切り替える', '位置・速度・回転が不自然に変化しない', () => {
    // 物理は固定の刻みで進み、スローは1実時間あたりの刻みの数だけを変える。同じ刻み数なら同じ結果になるか
    const go = (scales) => { const P = mk(); const it = P.spawn('apple', { p: up(0, top(P) + 0.5, 0), v: up(0.3, 0.5, 0), landed: true }); let acc = 0, steps = 0; for (const s of scales) { for (let f = 0; f < 60; f++) { acc += s / 60; while (acc >= TUNE.dt) { acc -= TUNE.dt; P.step(); steps++ } } } return { p: it.body.translation(), steps } }
    const a = go([1, 0.25, 1, 0.25, 0.25, 0.25, 0.25]), b = go([1, 1, 0.25, 0.25, 0.25, 0.25, 0.25])
    // 同じ刻み数になる組み合わせ同士の差
    const d = Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y, a.p.z - b.p.z)
    // 切り替えの瞬間の速度の飛び
    const P = mk(); const it = P.spawn('bread', { p: up(0, top(P) + 0.6, 0), landed: true }); const vs = []; for (let i = 0; i < 40; i++) { P.step(); vs.push(it.body.linvel().y) }
    let jump = 0; for (let i = 1; i < vs.length; i++) jump = Math.max(jump, Math.abs(vs[i] - vs[i - 1]))
    return { pass: d < 1e-4 && a.steps === b.steps && jump < 9.81 * TUNE.dt * 1.05, m: { 刻み数: a.steps + '/' + b.steps, 位置の差m: d.toExponential(1), '1刻みの最大速度変化': r3(jump) } }
  })

  T('14 30fpsと60fpsで同じ初期条件', '極端な挙動差が出ない', () => {
    const go = (fps) => { const P = mk(); const it = P.spawn('milk', { p: up(0.05, top(P) + 0.6, 0), w: up(2, 1, 0), landed: true }); let acc = 0; for (let f = 0; f < fps * 2; f++) { acc += 1 / fps; let n = 0; while (acc >= TUNE.dt && n < 8) { acc -= TUNE.dt; P.step(); n++ } } return it.body.translation() }
    const a = go(30), b = go(60)
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    return { pass: d < 0.002, m: { '30fpsと60fpsの位置の差m': d.toExponential(1) } }
  })

  T('15 高速で落ちる小さな食品', 'トレーをすり抜けない', () => {
    const res = []
    for (const k of ['egg', 'spoon', 'orange']) {
      const P = mk(); const it = P.spawn(k, { p: up(0, top(P) + 0.4, 0), v: up(0, -14, 0), landed: true }); let minY = 9
      run(P, 1, () => { minY = Math.min(minY, it.body.translation().y) })
      res.push(minY > top(P) - 0.004 ? 'ok' : 'NG')
    }
    // トレーを速く上げた時もすり抜けない
    const P = mk(); const it = P.spawn('bread', { p: up(0, top(P) + 0.25, 0), landed: true }); P.tray.override = () => ({ v: { y: 1.5 }, level: true }); let below = 0
    run(P, 0.3, () => { if (it.body.translation().y < P.tray.p.y - 0.005) below++ })
    res.push(below ? 'NG' : 'ok')
    return { pass: !res.includes('NG'), m: { '卵/スプーン/みかん/上げた時': res.join('/') } }
  })

  T('16 一度跳ねて再びトレーに戻る', 'スコアが二重に加算されない', () => {
    const P = mk(); const it = P.spawn('bread', { p: up(0, top(P) + 0.05, 0), landed: true }); run(P, 1)
    const c1 = P.totalCaught
    it.body.applyImpulse(up(0, 0.18, 0), true); run(P, 2)
    return { pass: c1 === 1 && P.totalCaught === 1 && P.cur === 1 && P.max === 1, m: { 跳ねる前の累計: c1, 跳ねた後の累計: P.totalCaught, 現在: P.cur, 最高: P.max } }
  })

  T('17 ハンバーガーが分かれる', '元の数を超えてスコアが増えない', () => {
    const P = mk(); const b = P.spawn('burger', { p: up(0, top(P) + 1.2, 0), landed: true }); run(P, 3)
    const parts = [...P.items.values()].filter(i => i.root === b.root).length
    let missesBefore = P.misses
    // 部品を全部床に落とす
    for (const it of P.items.values()) if (it.root === b.root) it.body.setLinvel(up(3, 1.5, 0), true)
    run(P, 3)
    return { pass: parts >= 3 && P.max <= 1 && P.totalCaught <= 1 && P.misses - missesBefore === 1, m: { 分かれた部品: parts, 最高積載: P.max, 累計: P.totalCaught, 部品が落ちた後のミス: P.misses - missesBefore } }
  })

  T('18 最高を更新した後に全部崩れる', '最高記録が残り、その時の状態が写っている', () => {
    const P = mk(); const kinds = ['plate', 'bread', 'milk', 'apple', 'onigiri', 'pudding']
    kinds.forEach((k, i) => { P.spawn(k, { p: up(-0.15 + (i % 3) * 0.15, top(P) + 0.08 + Math.floor(i / 3) * 0.12, i < 3 ? -0.07 : 0.07), landed: true }); run(P, 0.4) })
    run(P, 1.5); const maxBefore = P.max
    P.tray.override = () => ({ p: { x: 0, y: 0.03 } }); run(P, 0.2); P.tray.override = () => ({ v: { x: 2.4 }, a: 'inf' }); run(P, 0.3); P.tray.override = () => ({ v: { x: -2.4 }, a: 'inf' }); run(P, 3)
    return { pass: maxBefore >= 6 && P.max === maxBefore && P.snap && P.snap.items.length === P.max && P.cur < P.max, m: { 最高: P.max, 崩れた後: P.cur, 写しの物の数: P.snap?.items.length, ミス: P.misses } }
  })
  return out
}
