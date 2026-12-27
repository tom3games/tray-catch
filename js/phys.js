// 物理の芯（PhysicsWorld / FixedStepRunner / TrayController / ItemFactory / ItemStateTracker / SupportGraph / StackCounter / MissTracker / StackSnapshotManager / ReplayRecorder）
// 描画とは切り離す。three は数学（Quaternion）にだけ使う
import { Quaternion, Euler, Vector3 } from '../vendor/three.core.min.js'
import { ITEMS } from './items.js'

let R = null
export async function initPhysics(RAPIER) { if (R) return; R = RAPIER; await R.init() }

// 当たりの組（上位16bit=自分、下位16bit=当たる相手）
// 空中の物同士は当てない（転倒の瞬間にトレーの上で重なっていた物同士が弾け合うのを防ぐ）。一度何かに触れたら全部に当たる
const grp = (mem, filt) => ((mem << 16) | filt) >>> 0
const GR = { tray: grp(1, 2 | 4), air: grp(2, 1 | 4 | 8), item: grp(4, 1 | 2 | 4 | 8), floor: grp(8, 2 | 4) }

export const TUNE = {
  dt: 1 / 120, iters: 8, pgs: 1,
  // トレー（brief 13 の初期案: 幅45〜50cm・奥行き32〜38cm・縁1〜2cm・400〜700g）
  trayW: 0.46, trayD: 0.39, trayTh: 0.012, rimH: 0.03, trayFr: 0.9, trayRest: 0.1, restMul: 2, trayMass: 0.55,
  // 手の動き（物理時間で。brief 20: 水平1.5〜3.0m/s・垂直1.0〜2.0m/s・加速度5〜12m/s²）
  vmaxH: 3.0, vmaxV: 1.5, amax: 10, follow: 18, amaxLoad: 0.2, amaxLoadX: 0.1, slowHand: 1, slowCarry: 1,  // 2026-12-26 夕 本人「スロー中も指どおりに」で 1（スロー中も手は実時間）。上の物へは同じ割合の速さを渡して滑りを普段どおりに・waves/bot を作り直した。以下は前の記録: 2026-12-26 横だけ載せた重さでの減速を半分に（積むほど指に遅れる）。slowHand=スロー中に手を実時間へ寄せる指数（0=しない・1=完全）。0.5 でスロー中の遅れは約180→60msになるが、human 10.2→8.7・expert 10.3→7 で human<expert が崩れるので 0 に戻した slowHand: 0,  // 2026-12-25 夜 本人「左右がふらふら・指に合ってない」: 指を止めて 0.4〜0.5秒遅れていた→上限を上げて 0.35秒に（14 にすると 0.1秒だが bot の積む数が 9.8→7.3 個に落ちた）  // 2026-12-25 載せた重さで手の加速が落ちる（amax/(1+0.2·kg)・揺らしで落ちる量を減らす）
  xRange: 0.62, y0: 0.9, y1: 1.3, z0: 0.06, z1: -0.12,
  // 傾き（brief 16: 通常3〜6度・急な時8〜12度）
  // 2026-12-25 加速で手首が倒れる分を 0.0065→0.03 に（急に動かした時に上の物が慣性で滑る量が減る。揺らしの計測 spill.html で 12/57→5/56 個）
  tiltAcc: 0.03, tiltMax: 0.19, tiltK: 140, tiltZeta: 0.75, impactTilt: 0.6,
  // 受けるたびの傾き（lean・左右の roll に足す）。受けた位置×重さで傾き、載せた重さがあると放っておくほど増える。下がった側へトレーを動かすと戻る
  leanKick: 1.4, leanMom: 1.2, leanGrow: 0.6, leanFix: 2.0, leanCalm: 0.8, leanMax: 0.55,
  // 積載の判定（brief 42: 0.3〜0.7秒支えられたら）
  stableT: 0.45, graceT: 0.3, supNy: 0.35, supRelV: 1.6,
  // 重さで手が少し沈む
  sagPerKg: 0.006,
  // 下げながら受けた時の衝撃吸収: トレーが下がる速さ absV0〜absV1 m/s で反発が 100%→0
  absV0: 0.05, absV1: 0.3, absZone: 0.08, absK: 0.35, absH: 1, absBase: 0.6,
  // 2026-12-27 段6: トレーを深く（0.34→0.40）・縁を高く（2→3cm）＝皿が縁からはみ出して落ちる量を減らす。着地目標を奥寄り 0.07→0.03。着いた物の回転を落ち着かせる（空中の回転 3〜9rad/s のまま山に着くと縁で跳ねて転がる）。landAd=着いてからの角速度の減衰（転がりにくさ）・landSpin=最初に触れた瞬間に回転へ掛ける割合
  landAd: 8, landSpin: 0.3, landLd: 0, landZ: 0.03,
  floorKeep: 4, maxFloor: 28,
}

// 載せた重さ（kg）で手の最大加速度が落ちる
export const amaxOf = w => TUNE.amax / (1 + TUNE.amaxLoad * w)

const tq = new Quaternion(), te = new Euler(), tv = new Vector3()

export function createPhys(opt = {}) {
  if (!R) throw new Error('initPhysics first')
  const T = TUNE
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = T.dt
  world.numSolverIterations = T.iters
  if ('numInternalPgsIterations' in world) world.numInternalPgsIterations = T.pgs
  const eq = new R.EventQueue(true)
  const P = {
    R, world, t: 0, steps: 0, items: new Map(), roots: new Map(), colItem: new Map(), nextId: 1, nextRoot: 1,
    events: [], misses: 0, missLog: [], cur: 0, max: 0, maxAt: -1, snap: null, totalCaught: 0, caughtKinds: new Set(),
    maxWeight: 0, maxHeight: 0, curWeight: 0, curHeight: 0, combo: 0, maxCombo: 0,
    onMiss: null, onMax: null, rec: { frames: [], defs: new Map(), every: 4, keep: 30 },
  }
  const ev = o => P.events.push(o)

  // ---------- 床と壁（食堂の床は広く。壁は遠くに） ----------
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed())
  P.floorCol = world.createCollider(R.ColliderDesc.cuboid(12, 0.5, 12).setTranslation(0, -0.5, 0).setFriction(0.6).setRestitution(0.15).setCollisionGroups(GR.floor), fixed)

  // ---------- トレー（位置で動かすキネマティック剛体。速さは物理エンジンが前後の位置から出し、上の物へ摩擦で伝わる） ----------
  const tb = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, T.y0 + 0.1, T.z0))
  const hw = T.trayW / 2, hd = T.trayD / 2, th = T.trayTh / 2, rh = T.rimH / 2, rt = 0.005
  const mkT = (hx, hy, hz, x, y, z) => world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(T.trayFr).setRestitution(T.trayRest).setCollisionGroups(GR.tray).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), tb)
  const tcols = [
    mkT(hw, th, hd, 0, 0, 0),
    mkT(hw, rh, rt, 0, th + rh, hd - rt), mkT(hw, rh, rt, 0, th + rh, -hd + rt),
    mkT(rt, rh, hd, hw - rt, th + rh, 0), mkT(rt, rh, hd, -hw + rt, th + rh, 0),
  ]
  const tray = {
    body: tb, cols: tcols, handles: new Set(tcols.map(c => c.handle)),
    p: { x: 0, y: T.y0 + 0.1, z: T.z0 }, v: { x: 0, y: 0, z: 0 }, a: { x: 0, y: 0, z: 0 },
    tx: 0, th: 0.25, roll: 0, pitch: 0, rv: 0, pv: 0, kick: 0, kickP: 0, override: null, top: th, lean: 0, noLean: false,
    q: new Quaternion(),
  }
  P.tray = tray
  tray.th = 0.25
  {
    const y = T.y0 + (T.y1 - T.y0) * tray.th, z = T.z0 + (T.z1 - T.z0) * tray.th
    tray.p.y = y; tray.p.z = z; tb.setTranslation({ x: 0, y, z }, true)
  }

  // 入力の目標（-1..1 の横と 0..1 の高さ）。トレー本体の位置とは別に持つ
  P.setTarget = (x, h) => { tray.tx = Math.max(-T.xRange, Math.min(T.xRange, x)); tray.th = Math.max(0, Math.min(1, h)) }

  function trayStep(dt) {
    const tgt = tray.override ? tray.override(P.t) : null
    let tx = tray.tx, ty = T.y0 + (T.y1 - T.y0) * tray.th, tz = T.z0 + (T.z1 - T.z0) * tray.th
    ty -= Math.min(0.05, P.curWeight * T.sagPerKg)
    const vOld = { ...tray.v }
    // 受ける瞬間にトレーを下げていると、跳ね返りが小さくなる（brief 21: 衝撃吸収は物理で）。下がる速さに応じて反発を0へ寄せ、組み合わせは小さい方
    {
      const sink = clamp((-tray.v.y - T.absV0) / (T.absV1 - T.absV0), 0, 1)
      const ab = sink > 0
      if (ab !== tray.absorbing || ab) {
        tray.absorbing = ab
        for (const c of tray.cols) { c.setRestitution(T.trayRest * (1 - sink)); c.setRestitutionCombineRule(ab ? R.CoefficientCombineRule.Min : R.CoefficientCombineRule.Average) }
      }
    }
    if (tgt && tgt.v) {
      // テスト用: 速度を直接指定（加速度の上限はかける）
      for (const k of ['x', 'y', 'z']) { const dv = Math.max(-T.amax * dt, Math.min(T.amax * dt, (tgt.v[k] ?? 0) - tray.v[k])); tray.v[k] += tgt.a === 'inf' ? (tgt.v[k] ?? 0) - tray.v[k] : dv }
    } else {
      if (tgt && tgt.p) { tx = tgt.p.x ?? tx; ty = tgt.p.y ?? ty; tz = tgt.p.z ?? tz }
      // 止まれる速さ（√2ad）と追従（距離×強さ）の小さい方を目標の速さにし、加速度の上限で近づける（行き過ぎない）
      // 2026-12-26 本人「まだふらふら・指に合ってない」: スロー中（timeScale≒0.48）は手の物理も遅く進み、指を止めてから追いつくまで約180ms（通常60ms）だった。手は実時間で動く＝速さ・追従を 1/ts、加速を 1/ts² に割り戻す（横だけ。縦は物を受ける間合いなのでそのまま）
      const hs = 1 / Math.max(0.3, P.timeScale ?? 1), hx = Math.pow(hs, T.slowHand); tray.hx = hx
      const am = amaxOf(P.curWeight)
      const ax = (d, vmax, k = 1) => Math.sign(d) * Math.min(vmax * k, Math.sqrt(2 * am * k * k * 0.85 * Math.abs(d)), T.follow * k * Math.abs(d))
      const want = { x: ax(tx - tray.p.x, T.vmaxH, hx), y: ax(ty - tray.p.y, T.vmaxV), z: ax(tz - tray.p.z, T.vmaxV) }
      for (const k of ['x', 'y', 'z']) { const a2 = k === 'x' ? TUNE.amax / (1 + TUNE.amaxLoadX * P.curWeight) * hx * hx : am; const dv = Math.max(-a2 * dt, Math.min(a2 * dt, want[k] - tray.v[k])); tray.v[k] += dv }
    }
    // 2026-12-26 slowHand=1 にした分: スロー中に手を実時間で動かすと物理時間での加速が hx² 倍になり、上の物が滑って落ちる。
    // 載っている物にも手の速さの変化の (1-1/hx²) を渡し、物が感じる加速を実時間で動かした時と同じにする（見た目は指どおり・崩れ方は普段どおり）
    { const hx = tray.hx || 1; if (hx > 1.0001 && T.slowCarry) { const dvx = (tray.v.x - vOld.x) * (1 - 1 / (hx * hx)); if (Math.abs(dvx) > 1e-6) for (const it of P.items.values()) if ((it.sup || it.carry) && it.state !== 'LOST') { const v = it.body.linvel(); it.body.setLinvel({ x: v.x + dvx, y: v.y, z: v.z }, true) } } }
    for (const k of ['x', 'y', 'z']) { tray.a[k] = (tray.v[k] - vOld[k]) / dt; tray.p[k] += tray.v[k] * dt }
    // 傾き: 加速度（手首が遅れる）＋片寄った重さ＋強い衝撃。人の腕が水平に戻す（ばねと減衰）
    let lx = 0, lz = 0, lm = 0
    for (const it of P.items.values()) if (it.sup) { const p = it.body.translation(); lx += it.def.mass * (p.x - tray.p.x); lz += it.def.mass * (p.z - tray.p.z); lm += it.def.mass }
    // 受けた物の傾き（lean）: 片寄った重さで増え、載せた重さがあるほど放っておくと大きくなる。下がった側へ動かす速さで戻る（逆へ動かしても増えない）
    if (!tray.noLean && !(tgt && tgt.level)) {
      let L = tray.lean
      const grow = T.leanGrow * Math.min(1, lm / 0.8)
      L += (grow * L - T.leanMom * lx) * dt
      if (lm < 0.05) L *= 1 - T.leanCalm * dt
      const toward = -Math.sign(L) * tray.v.x
      if (toward > 0.05) L = Math.sign(L) * Math.max(0, Math.abs(L) - T.leanFix * toward * dt)
      tray.lean = clamp(L, -T.leanMax, T.leanMax)
    } else tray.lean = 0
    const rollT = clamp(-tray.a.x / ((tray.hx || 1) ** 2) * T.tiltAcc, -T.tiltMax, T.tiltMax) + tray.lean
    const pitchT = clamp(tray.a.z * T.tiltAcc * 0.6, -T.tiltMax * 0.6, T.tiltMax * 0.6)
    const c = 2 * Math.sqrt(T.tiltK) * T.tiltZeta
    tray.rv += (T.tiltK * (rollT - tray.roll) - c * tray.rv) * dt + tray.kick; tray.kick = 0
    tray.pv += (T.tiltK * (pitchT - tray.pitch) - c * tray.pv) * dt + tray.kickP; tray.kickP = 0
    tray.roll = clamp(tray.roll + tray.rv * dt, -T.tiltMax - T.leanMax, T.tiltMax + T.leanMax)
    tray.pitch = clamp(tray.pitch + tray.pv * dt, -T.tiltMax, T.tiltMax)
    if (tgt && tgt.level) { tray.roll = 0; tray.pitch = 0; tray.rv = 0; tray.pv = 0 }
    tray.q.setFromEuler(te.set(tray.pitch, 0, tray.roll))
    tb.setNextKinematicTranslation(tray.p)
    tb.setNextKinematicRotation(tray.q)
  }

  // ---------- 物を作る ----------
  function colliderDesc(part) {
    const C = R.ColliderDesc
    switch (part.s) {
      case 'box': return C.cuboid(...part.h)
      case 'rbox': return C.roundCuboid(...part.h, part.br)
      case 'cyl': return C.cylinder(part.hh, part.r)
      case 'rcyl': return C.roundCylinder(part.hh, part.r, part.br)
      case 'ball': return C.ball(part.r)
      case 'cap': return C.capsule(part.hh, part.r)
      case 'hull': return C.convexHull(new Float32Array(part.pts))
      case 'rhull': return C.roundConvexHull(new Float32Array(part.pts), part.br)
    }
  }
  P.spawn = (defId, o = {}) => {
    const def = ITEMS[defId]
    const id = P.nextId++
    const rootId = o.root ?? P.nextRoot++
    const p = o.p || { x: 0, y: 1.5, z: 0 }, q = o.q || { x: 0, y: 0, z: 0, w: 1 }
    const bd = R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q)
      .setLinvel(o.v?.x ?? 0, o.v?.y ?? 0, o.v?.z ?? 0).setAngvel(o.w || { x: 0, y: 0, z: 0 })
      .setLinearDamping(def.ld ?? 0.02).setAngularDamping(def.ad ?? 0.2).setCcdEnabled(true).setCanSleep(true)
    const body = world.createRigidBody(bd)
    const cols = []
    const it = { id, root: rootId, def, body, cols, state: o.state || 'AIRBORNE', landed: !!o.landed, sup: false, supT: 0, unsupT: 0, counted: false, born: P.t, lostT: -1, wave: o.wave ?? -1, squish: 0, hits: 0, liquid: def.liquid ? 1 : 0, lastSnd: -9 }
    for (const part of def.parts) {
      const cd = colliderDesc(part).setTranslation(...part.p).setMass(part.m).setFriction(def.fr).setRestitution(Math.min(0.6, def.rest * T.restMul))
        .setCollisionGroups(it.landed ? GR.item : GR.air).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS | R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(def.mass * 9.81 * 2.5)
      if (part.q) cd.setRotation({ x: part.q[0], y: part.q[1], z: part.q[2], w: part.q[3] })
      const c = world.createCollider(cd, body)
      cols.push(c); P.colItem.set(c.handle, it)
    }
    if (it.landed) settle(it, false)
    P.items.set(id, it)
    if (!P.roots.has(rootId)) P.roots.set(rootId, { id: rootId, def: o.rootDef ? ITEMS[o.rootDef] : def, parts: new Set(), counted: false, ever: false, lost: false, wave: it.wave })
    P.roots.get(rootId).parts.add(id)
    P.rec.defs.set(id, defId)
    ev({ type: 'spawn', id, def: defId })
    return it
  }
  function settle(it, first) {
    if (T.landAd > 0) it.body.setAngularDamping(Math.max(it.def.ad ?? 0.2, T.landAd))
    if (T.landLd > 0) it.body.setLinearDamping(Math.max(it.def.ld ?? 0.02, T.landLd))
    if (first && T.landSpin !== 1) { const w = it.body.angvel(); it.body.setAngvel({ x: w.x * T.landSpin, y: w.y * T.landSpin, z: w.z * T.landSpin }, true) }
  }
  function land(it) {
    if (it.landed) return
    it.landed = true
    for (const c of it.cols) c.setCollisionGroups(GR.item)
    settle(it, true); P.lastLandT = P.t
  }
  P.land = land
  function removeItem(it) {
    for (const c of it.cols) P.colItem.delete(c.handle)
    world.removeRigidBody(it.body)
    P.items.delete(it.id)
    const r = P.roots.get(it.root); if (r) { r.parts.delete(it.id); if (!r.parts.size && r.lost) P.roots.delete(it.root) }
    ev({ type: 'despawn', id: it.id })
  }
  P.remove = removeItem

  // ハンバーガーが強い衝撃で分かれる（元の1個の ID を引き継ぐ。数は増えない）
  function breakItem(it) {
    const def = it.def; if (!def.frags || it.broken) return
    it.broken = true
    const p = it.body.translation(), q = it.body.rotation(), v = it.body.linvel(), w = it.body.angvel()
    const qq = new Quaternion(q.x, q.y, q.z, q.w)
    const wasCounted = it.counted, st = it.state
    removeItem(it)
    def.frags.forEach((fid, i) => {
      const fd = ITEMS[fid]
      // 部品の位置: 元の向きで上下にずらす
      const up = tv.set(0, fd.fragY, 0).applyQuaternion(qq)
      const f = P.spawn(fid, { p: { x: p.x + up.x, y: p.y + up.y, z: p.z + up.z }, q, v: { x: v.x + (i - 1) * 0.08, y: v.y + 0.15, z: v.z }, w: { x: w.x + (i - 1) * 2, y: w.y, z: w.z }, root: it.root, rootDef: def.id, landed: true, wave: it.wave, state: st })
      f.counted = wasCounted; f.supT = wasCounted ? T.stableT : 0
    })
    ev({ type: 'break', id: it.id, root: it.root, def: def.id })
  }

  // ---------- 受ける瞬間に下げる＝衝撃吸収 ----------
  // トレーが下がっている間、受ける面（トレーか積んだ物）に着く直前の物の「面に対する速さ」を下げる速さに応じて削る
  const rayQ = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
  const QG = ((0xFFFF << 16) | 5) >>> 0
  function cushion() {
    // 2026-12-25 下げなくても着く直前は最低限の吸収をかける（真上に間に合ったのに山で跳ねて落ちるのを減らす）
    const sink = Math.max(T.absBase, clamp((-tray.v.y - T.absV0) / (T.absV1 - T.absV0), 0, 1))
    if (sink <= 0) return
    for (const it of P.items.values()) {
      if (it.landed || it.state === 'LOST') continue
      const v = it.body.linvel(); if (v.y > -0.6) continue
      const p = it.body.translation()
      rayQ.origin.x = p.x; rayQ.origin.y = p.y; rayQ.origin.z = p.z
      const hit = world.castRay(rayQ, T.absZone + 0.5, true, undefined, QG)
      if (!hit) continue
      const gap = hit.timeOfImpact - it.def.size[1] / 2
      if (gap > T.absZone) continue
      // 2026-12-25 横の勢いも同じだけ削る（下げて受けると、飛んできた勢いで山から転げ落ちにくい）
      const k = T.absK * sink; P.cushionN = (P.cushionN || 0) + 1; it.cushioned = (it.cushioned || 0) + 1
      it.body.setLinvel({ x: v.x - (v.x - tray.v.x) * k * T.absH, y: v.y - (v.y - tray.v.y) * k, z: v.z - (v.z - tray.v.z) * k * T.absH }, true)
    }
  }

  // ---------- 1ステップ ----------
  P.step = () => {
    const dt = T.dt
    trayStep(dt)
    cushion()
    world.step(eq)
    P.t += dt; P.steps++
    eq.drainCollisionEvents((h1, h2, started) => {
      if (!started) return
      const a = P.colItem.get(h1), b = P.colItem.get(h2)
      if (a) land(a); if (b) land(b)
      // 調べ用: トレーか積んだ物に触れたか（受け損ねの理由を分ける）
      for (const [x, hy, y] of [[a, h2, b], [b, h1, a]]) if (x && !x.touched && (tray.handles.has(hy) || (y && y.sup))) { x.touched = true; const p = x.body.translation(), v = x.body.linvel(); x.touchInfo = { dx: Math.round((p.x - tray.p.x) * 100) / 100, vz: Math.round(v.z * 10) / 10, vy: Math.round((v.y - tray.v.y) * 10) / 10, tvx: Math.round(tray.v.x * 10) / 10, onTray: tray.handles.has(hy), cu: x.cushioned || 0, sink: Math.round(-tray.v.y * 100) / 100 } }
    })
    const toBreak = []
    eq.drainContactForceEvents(e => {
      const h1 = e.collider1(), h2 = e.collider2(), f = e.totalForceMagnitude(), imp = f * dt
      const a = P.colItem.get(h1), b = P.colItem.get(h2)
      const onTray = tray.handles.has(h1) || tray.handles.has(h2)
      for (const it of [a, b]) {
        if (!it) continue
        if (it.def.breakImp && imp > it.def.breakImp && !it.broken) toBreak.push(it)
        if (it.def.squish && imp > it.def.squish) it.squish = Math.min(1, it.squish + (imp - it.def.squish) * 0.8)
        if (it.liquid > 0 && imp > 0.4) { const sp = Math.min(it.liquid, (imp - 0.4) * 0.12); it.liquid -= sp; if (sp > 0.01) ev({ type: 'spill', id: it.id, amt: sp }) }
        if (P.t - it.lastSnd > 0.09 && imp > 0.02) { it.lastSnd = P.t; ev({ type: 'hit', id: it.id, mat: it.def.snd, imp, floor: h1 === P.floorCol.handle || h2 === P.floorCol.handle }) }
      }
      if (onTray) {
        const it = a || b
        if (it && imp > 0.15) {
          // 端に強く当たったら短い間だけ追加で傾く
          const p = it.body.translation(); const k = Math.min(1, imp) * T.impactTilt
          tray.kick += -(p.x - tray.p.x) * k * 2.2; tray.kickP += (p.z - tray.p.z) * k * 2.2
        }
      }
    })
    for (const it of toBreak) if (P.items.has(it.id)) breakItem(it)
    // トレーが動いている間は上の物を起こしておく（眠らせて固定しない）
    const moving = Math.abs(tray.v.x) + Math.abs(tray.v.y) + Math.abs(tray.v.z) + Math.abs(tray.rv) + Math.abs(tray.pv) > 0.003
    if (moving) for (const it of P.items.values()) if (it.sup || it.state === 'SUPPORTED' || it.counted) it.body.wakeUp()
    if (P.steps % 3 === 0) track(dt * 3)
    if (P.steps % P.rec.every === 0) record()
  }

  // ---------- 支え（トレーから接触をたどる） ----------
  // supporter の上に other が載っている: 接触があり、法線が上向き・相対速度が小さい
  function supports(cA, cB, bodyA, bodyB) {
    let ok = false
    world.contactPair(cA, cB, (m, flipped) => {
      if (ok || m.numSolverContacts() === 0) return
      const n = m.normal(); const ny = flipped ? -n.y : n.y
      if (ny < T.supNy) return
      const va = bodyA.linvel(), vb = bodyB.linvel()
      if (Math.hypot(va.x - vb.x, va.y - vb.y, va.z - vb.z) > T.supRelV) return
      ok = true
    })
    return ok
  }
  P.supports = supports
  function track(dt) {
    const sup = new Set(), queue = []
    for (const tc of tray.cols) world.contactPairsWith(tc, oc => {
      const it = P.colItem.get(oc.handle); if (!it || sup.has(it)) return
      if (supports(tc, oc, tray.body, it.body)) { sup.add(it); queue.push(it) }
    })
    while (queue.length) {
      const x = queue.shift()
      for (const c of x.cols) world.contactPairsWith(c, oc => {
        const y = P.colItem.get(oc.handle); if (!y || y === x || sup.has(y)) return
        if (supports(c, oc, x.body, y.body)) { sup.add(y); queue.push(y) }
      })
    }
    // 2026-12-26 夕 slowCarry の相手: トレーから接触でつながる物（法線・相対速度は問わない）。着いた直後で跳ねている物も、手の速い加速で滑らないように含める
    if ((tray.hx || 1) > 1.0001) {
      const tc = new Set(), q2 = []
      const touch = (cA, cB) => { let ok = false; world.contactPair(cA, cB, m => { if (!ok && m.numSolverContacts() > 0) ok = true }); return ok }
      for (const c of tray.cols) world.contactPairsWith(c, oc => { const it = P.colItem.get(oc.handle); if (it && !tc.has(it) && touch(c, oc)) { tc.add(it); q2.push(it) } })
      while (q2.length) { const x = q2.shift(); for (const c of x.cols) world.contactPairsWith(c, oc => { const y = P.colItem.get(oc.handle); if (y && y !== x && !tc.has(y) && touch(c, oc)) { tc.add(y); q2.push(y) } }) }
      for (const it of P.items.values()) it.carry = tc.has(it)
    } else for (const it of P.items.values()) it.carry = false
    // 床に触れた物
    const onFloor = new Set()
    world.contactPairsWith(P.floorCol, oc => { const it = P.colItem.get(oc.handle); if (it) onFloor.add(it) })
    for (const it of P.items.values()) {
      it.sup = sup.has(it)
      if (it.state === 'LOST') { if (P.t - it.lostT > T.floorKeep) it.dead = true; continue }
      const y = it.body.translation().y
      if (onFloor.has(it) || y < -0.5) { markLost(it); continue }
      if (it.state === 'ON_NPC_TRAY') continue
      if (it.sup) {
        // 初めて受けた瞬間: 受けた位置（トレーの中心からの横のずれ）×重さで傾く
        if (!it.kicked) { it.kicked = true; if (!it.def.frag) tray.lean = clamp(tray.lean - T.leanKick * it.def.mass * (it.body.translation().x - tray.p.x), -T.leanMax, T.leanMax) }
        it.supT += dt; it.unsupT = 0
        if (!it.counted && it.supT >= T.stableT) { it.counted = true; it.state = 'STABLY_CAUGHT'; caught(it) }
        else if (!it.counted) it.state = 'SUPPORTED'
      } else {
        if (it.unsupT === 0 && it.counted) it.leave = { ay: Math.round(tray.a.y * 10) / 10, vy: Math.round(tray.v.y * 10) / 10, az: Math.round(tray.a.z * 10) / 10, pitch: Math.round(tray.pitch * 100) / 100, ts: Math.round((P.timeScale ?? 1) * 100) / 100, ax: Math.round(tray.a.x * 10) / 10, vx: Math.round(tray.v.x * 10) / 10, roll: Math.round(tray.roll * 100) / 100, sl: Math.round((P.t - (P.lastLandT ?? -9)) * 100) / 100, px: Math.round((it.body.translation().x - tray.p.x) * 100) / 100, pz: Math.round((it.body.translation().z - tray.p.z) * 100) / 100, py: Math.round((it.body.translation().y - tray.p.y - tray.top) * 100) / 100, lv2: (v => Math.round(Math.hypot(v.x, v.y, v.z) * 10) / 10)(it.body.linvel()), lean: Math.round(tray.lean * 100) / 100, n: P.cur, wt: Math.round(P.curWeight * 100) / 100 }
        it.unsupT += dt
        if (it.counted && it.unsupT > T.graceT) { it.counted = false; it.supT = 0; it.state = 'FALLING_OFF' }
        else if (!it.counted) { it.supT = 0; if (it.state === 'SUPPORTED') it.state = it.landed ? 'FALLING_OFF' : 'AIRBORNE' }
        else it.state = 'UNSTABLE'
      }
      // 空中に長く残った物（どこかに引っかかった等）は回収不能とみなす
      if (!it.landed && P.t - it.born > 6) markLost(it)
    }
    // 床の物を古い順に片づける（積まれている物は消さない）
    let floorN = 0
    for (const it of [...P.items.values()]) {
      if (it.dead) { removeItem(it); continue }
      if (it.state === 'LOST') floorN++
    }
    if (floorN > T.maxFloor) { const lost = [...P.items.values()].filter(i => i.state === 'LOST').sort((a, b) => a.lostT - b.lostT); for (let i = 0; i < floorN - T.maxFloor; i++) removeItem(lost[i]) }
    count()
  }
  function caught(it) {
    const r = P.roots.get(it.root)
    if (r && !r.ever) { r.ever = true; P.totalCaught++; P.caughtKinds.add(r.def.id); P.combo++; P.maxCombo = Math.max(P.maxCombo, P.combo); ev({ type: 'caught', id: it.id, root: it.root }) }
  }
  function markLost(it) {
    if (it.state === 'LOST') return
    it.state = 'LOST'; it.lostT = P.t; it.counted = false; it.sup = false
    const r = P.roots.get(it.root)
    if (!r || r.lost) return
    // 分かれた物は、全部の部品が支えを失い、どれかが床に落ちた時に1回だけミス
    const anyHeld = [...r.parts].some(pid => { const p = P.items.get(pid); return p && p !== it && p.state !== 'LOST' && (p.sup || p.counted) })
    if (anyHeld) return
    r.lost = true; P.misses++; P.combo = 0
    P.missLog.push({ t: P.t, root: r.id, def: r.def.id, wave: r.wave, ever: r.ever, touched: !!it.touched, ti: it.touchInfo, dx: Math.round((it.body.translation().x - tray.p.x) * 100) / 100, lean: Math.round(tray.lean * 100) / 100, lv: it.leave })
    ev({ type: 'miss', root: r.id, def: r.def.id, ever: r.ever })
    P.onMiss && P.onMiss(r)
  }
  P.markLost = markLost
  function count() {
    let n = 0, w = 0, h = 0
    const done = new Set()
    for (const it of P.items.values()) {
      if (!it.counted) continue
      const top = topOf(it) - (tray.p.y + tray.top)
      if (top > h) h = top
      if (done.has(it.root)) continue
      done.add(it.root); n++
      w += (P.roots.get(it.root)?.def.mass) || it.def.mass
    }
    P.cur = n; P.curWeight = w; P.curHeight = h
    if (w > P.maxWeight) P.maxWeight = w
    if (h > P.maxHeight) P.maxHeight = h
    if (n > P.max) { P.max = n; P.maxAt = P.t; P.snap = snapshot(); ev({ type: 'max', n }); P.onMax && P.onMax(n) }
  }
  // 物の一番高い所（外形の箱の角を回して見積もる）
  function topOf(it) {
    const p = it.body.translation(), q = it.body.rotation(), s = it.def.size
    tq.set(q.x, q.y, q.z, q.w)
    let m = -1e9
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const ry = tv.set(sx * s[0] / 2, sy * s[1] / 2, sz * s[2] / 2).applyQuaternion(tq).y
      if (ry > m) m = ry
    }
    return p.y + m
  }
  P.topOf = topOf

  // ---------- 最高積載の瞬間を写す ----------
  function snapshot() {
    const tp = tray.body.translation(), tr = tray.body.rotation()
    const items = []
    for (const it of P.items.values()) {
      if (!it.counted) continue
      const p = it.body.translation(), q = it.body.rotation()
      items.push({ id: it.id, root: it.root, def: it.def.id, p: [p.x - tp.x, p.y - tp.y, p.z - tp.z], q: [q.x, q.y, q.z, q.w], squish: it.squish, liquid: it.liquid, broken: !!it.broken })
    }
    return { n: P.max, t: P.t, at: Date.now(), tray: { p: [tp.x, tp.y, tp.z], q: [tr.x, tr.y, tr.z, tr.w] }, items, weight: P.curWeight, height: P.curHeight }
  }
  P.snapshot = snapshot

  // ---------- 記録（リプレイ用。物理時間で30回/秒・最後の30秒だけ） ----------
  function record() {
    const tp = tray.body.translation(), tr = tray.body.rotation()
    const n = P.items.size, a = new Float32Array(n * 8)
    let i = 0
    for (const it of P.items.values()) { const p = it.body.translation(), q = it.body.rotation(); a.set([it.id, p.x, p.y, p.z, q.x, q.y, q.z, q.w], i); i += 8 }
    P.rec.frames.push({ t: P.t, tray: [tp.x, tp.y, tp.z, tr.x, tr.y, tr.z, tr.w], a, ts: P.timeScale ?? 1 })
    const keepN = P.rec.keep / (T.dt * P.rec.every)
    if (P.rec.frames.length > keepN) P.rec.frames.splice(0, P.rec.frames.length - keepN)
  }

  P.free = () => { try { eq.free(); world.free() } catch (e) {} }
  return P
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
