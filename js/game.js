// ゲームの進行（GameController / GameStateMachine / TimeScaleController / InputController / RecordManager / UIController）
window.__jsUp = true
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import RAPIER from '../vendor/rapier.mjs?v=4'
import { initPhysics, createPhys, TUNE } from './phys.js?v=7'
import { ITEMS } from './items.js?v=4'
import { makeWave, solveLaunch, rng, DIFF } from './waves.js?v=7'
import { createView, loadAssets } from './view.js?v=4'
import { t, lang, setLang, apply as applyLang, onLang, titleFor, LANGS } from './i18n.js?v=4'

const $ = id => document.getElementById(id)
const Q = new URLSearchParams(location.search)
// 2026-12-26 調整用: ?T.名前=値 で TUNE、?D.名前=値 で DIFF を上書き（bot で数字を振るため。普段の遊びでは使わない）
for (const [k, v] of Q) { const n = k.slice(2); if (k.startsWith('T.') && n in TUNE) TUNE[n] = Number(v); if (k.startsWith('D.') && n in DIFF) DIFF[n] = Number(v) }
const DEV = Q.has('dev')
const URL_GAME = 'https://tom3games.com/play/tray-catch/'
const Snd = window.Snd

// ---------- 調整できる決まり（?dev=1 で切り替え。初期値の理由は PROGRESS.md） ----------
const CFG = {
  missLimit: Number(Q.get('miss') || 5),       // 3 か 5（brief 38 の有力案は3。bot の分布で決める）
  graceFirst: Q.get('grace') !== '0',          // 1人目のミスは数えない（brief 38「一人目は猶予」）
  aid: Q.get('aid') !== '0',                   // 着地の目安の輪（1〜2人目だけ）
  slowMul: 1,
  seed: Number(Q.get('seed') || 0) || (Date.now() % 100000),
  startWave: Number(Q.get('wave') || 0),
}

// ---------- 音 ----------
Snd.def({
  dish: ['snd/dish1.mp3', 'snd/dish2.mp3', 'snd/dish3.mp3'], glass: ['snd/glass1.mp3', 'snd/glass2.mp3'], metal: ['snd/metal1.mp3', 'snd/metal2.mp3'],
  paper: ['snd/paper1.mp3', 'snd/paper2.mp3'], soft: ['snd/soft1.mp3', 'snd/soft2.mp3', 'snd/soft3.mp3'], cloth: 'snd/cloth.mp3',
  whoosh: ['snd/whoosh1.mp3', 'snd/whoosh2.mp3'], slip: 'snd/slip1.mp3', squeak: 'snd/squeak.mp3', heart: 'snd/heart.mp3', sigh1: 'snd/sigh1.mp3', sigh2: 'snd/sigh2.mp3', sigh3: 'snd/sigh3.mp3', grunt: ['snd/grunt1.mp3', 'snd/grunt2.mp3', 'snd/grunt3.mp3'],
})
const MAT_SND = { paper: 'paper', bread: 'soft', soft: 'soft', fruit: 'soft', dish: 'dish', metal: 'metal', glass: 'glass', plastic: 'paper' }
let muted = localStorage.getItem('trayhero.mute') === '1'; Snd.setMute(muted)

// ---------- 読み込み ----------
const ld = $('ldBar'); let ldp = 0; const setLd = v => { ldp = Math.max(ldp, v); ld.style.width = Math.round(ldp * 100) + '%' }
applyLang({ n: CFG.missLimit })
await initPhysics(RAPIER); setLd(0.35)
const assets = await loadAssets(new GLTFLoader(), p => setLd(0.35 + p * 0.55))
const view = createView($('stage'), assets)
setLd(1)

// ---------- 状態 ----------
const G = {
  mode: 'title', phase: 'idle', P: null, wave: -1, waveDef: null, r: null, tp: 0, ts: 1, tsT: 1, acc: 0, paused: false,
  sched: [], waveItems: new Set(), npcWaves: [], encountered: 0, savedFull: 0, savedHalf: 0, firstPlay: !localStorage.getItem('trayhero.played'),
  graceMisses: 0, misses: 0, phaseT: 0, overT: 0, best: Number(localStorage.getItem('trayhero.best') || 0), inputSeen: false, stats: { frames: 0, steps: 0 },
}
const realNow = () => performance.now() / 1000

// ---------- 入力（指やマウスの動きで目標を動かす。トレーは物理で追いかける） ----------
const IN = { x: 0, h: 0.25, drag: null }
const stage = $('stage')
function onMove(dx, dy) {
  const w = innerWidth, h = innerHeight
  // 画面の大きさで正規化（横は画面幅の 55% でトレーの可動範囲の端から端、縦は画面の高さの 35% で上下いっぱい）
  // 2026-12-25 夜: 横に動かす途中の小さな上下のずれは拾わない（トレーが上下にふらつく）
  if (Math.abs(dy) < Math.abs(dx) * 0.6) dy = 0
  IN.x = Math.max(-TUNE.xRange, Math.min(TUNE.xRange, IN.x + dx / (w * 0.55) * TUNE.xRange * 2))
  IN.h = Math.max(0, Math.min(1, IN.h - dy / (h * 0.35)))
  if (G.P) G.P.setTarget(IN.x, IN.h)
  if (!G.inputSeen && (Math.abs(dx) + Math.abs(dy) > 2) && G.mode === 'play') { G.inputSeen = true; $('dragTip').hidden = true }
}
stage.addEventListener('pointerdown', e => { if (G.mode !== 'play') return; IN.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { stage.setPointerCapture(e.pointerId) } catch (_) {} Snd.init() })
stage.addEventListener('pointermove', e => {
  if (G.mode !== 'play') return
  if (IN.drag && e.pointerId === IN.drag.id) { onMove(e.clientX - IN.drag.x, e.clientY - IN.drag.y); IN.drag.x = e.clientX; IN.drag.y = e.clientY }
  else if (e.pointerType === 'mouse' && !IN.drag) { if (IN.mouse) onMove(e.clientX - IN.mouse.x, e.clientY - IN.mouse.y); IN.mouse = { x: e.clientX, y: e.clientY } }
})
const endDrag = e => { if (IN.drag && e.pointerId === IN.drag.id) IN.drag = null; IN.mouse = null }
stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag)
stage.addEventListener('contextmenu', e => e.preventDefault())

// ---------- 画面 ----------
const views = ['title', 'how', 'play', 'result']
function show(v) { for (const k of views) $(k).hidden = k !== v; document.body.dataset.view = v }
function refreshTitle() { $('bestRow').hidden = !G.best; $('bestV').textContent = G.best + t('unit'); $('langL').textContent = lang().toUpperCase(); $('btnSnd').classList.toggle('off', muted) }
onLang(() => { applyLang({ n: CFG.missLimit }); refreshTitle(); if (G.mode === 'result') fillResult() })
$('btnLang').onclick = () => { const i = LANGS.indexOf(lang()); setLang(LANGS[(i + 1) % LANGS.length]) }
$('btnSnd').onclick = () => { muted = !muted; Snd.setMute(muted); localStorage.setItem('trayhero.mute', muted ? '1' : '0'); refreshTitle(); Snd.init() }
let hp = 0, howReturn = 'title'
function openHow(ret) { hp = 0; howReturn = ret; show('how'); G.mode = 'how'; howPage() }
function howPage() { document.querySelectorAll('.hp').forEach(e => e.hidden = Number(e.dataset.p) !== hp); const n = document.querySelectorAll('.hp').length; $('hPg').textContent = `${hp + 1}/${n}`; $('hNextL').textContent = hp === n - 1 ? (howReturn === 'play' ? t('go') : t('close')) : t('next') }
$('btnHowNext').onclick = () => { Snd.init(); const n = document.querySelectorAll('.hp').length; if (hp < n - 1) { hp++; howPage(); return } if (howReturn === 'play') startGame(); else { show('title'); G.mode = 'title' } }
$('btnHow').onclick = () => { Snd.init(); openHow('title') }
$('btnStart').onclick = () => { Snd.init(); startBgm(); if (G.firstPlay || !sessionStorage.getItem('trayhero.howSeen')) { sessionStorage.setItem('trayhero.howSeen', '1'); openHow('play') } else startGame() }
$('btnAgain').onclick = () => { Snd.init(); stopViewer(); startGame(true) }
$('btnToRes').onclick = () => toResult()
function startBgm() { Snd.loop('bgm', 'snd/bgm.mp3', 0.16); Snd.loop('amb', 'snd/amb.mp3', 0.09) }

// ---------- ゲームの始まり ----------
function clearWorld() {
  if (G.P) { G.P.free(); }
  for (const id of [...view.meshes.keys()]) view.dropMesh(id)
  for (const v of [...view.npcs]) view.removeNpc(v)
}
function startGame(retry = false) {
  clearWorld()
  G.P = createPhys(); G.P.timeScale = 1
  G.P.onMiss = r => onMiss(r)
  G.P.onMax = n => { if (n >= 3 && n > G.lastPopMax) { G.lastPopMax = n; if (n > G.best && G.best > 0 && !G.bestPopped) { G.bestPopped = true; popText(t('newBest')) } } }
  G.lastPopMax = 0; G.bestPopped = false
  G.r = rng(CFG.seed + (retry ? (G.retries = (G.retries || 0) + 1) * 7919 : 0))
  G.wave = CFG.startWave - 1; G.tp = 0; G.ts = 1; G.tsT = 1; G.acc = 0; G.sched = []; G.npcWaves = []; G.encountered = 0; G.savedFull = 0; G.savedHalf = 0; G.graceMisses = 0; G.misses = 0
  IN.x = 0; IN.h = 0.25; G.P.setTarget(0, 0.25)
  G.mode = 'play'; G.phase = 'intro'; G.leanMaxSeen = 0; G.phaseT = 0; G.overT = 0; G.inputSeen = false
  show('play'); $('btnToRes').hidden = true; $('dragTip').hidden = false
  drawMiss(); $('curV').textContent = '0'; $('maxV').textContent = '0'
  // 1人目: 初回は少し長く歩いてくる（2.6秒）、2回目以降は短く（1.0秒）
  nextWave(G.firstPlay && !retry ? 2.6 : 1.0)
  localStorage.setItem('trayhero.played', '1'); G.firstPlay = false
  G.startReal = realNow()
}

// 次の人を歩かせる（walkSec 物理秒後に滑る）
function nextWave(walkSec) {
  G.wave++
  const W = makeWave(G.wave, G.r, { trayX: G.P.tray.p.x, load: G.P.curWeight })
  G.waveDef = W
  const ws = { n: G.wave, def: W, npcs: [], items: new Set(), released: 0, total: W.count, lastAt: 0, slipT: -1, done: false }
  for (const nd of W.npcs) {
    const tint = [0x7a8a99, 0xc8553d, 0x3d5a80, 0xc9962e, 0x5f8f6a, 0x4a4e57, 0x8d6a9f][Math.floor(G.r() * 7)]
    const walk = 1.45, dist = walk * (walkSec + nd.delay)
    // 斜め前から歩いてきて、トレーの前で滑る
    const dirX = -nd.side * 0.45, dirZ = 1, L = Math.hypot(dirX, dirZ)
    const v = view.addNpc({ x: nd.x - dirX / L * dist, z: nd.z - dirZ / L * dist, yaw: Math.atan2(dirX, dirZ), model: G.r() < 0.5 ? 'man_staff' : 'man_boss', tint })
    v.walk = { vx: dirX / L * walk, vz: dirZ / L * walk, until: walkSec + nd.delay, t: 0 }
    v.nd = nd; v.ws = ws
    // トレーの上の物（まだ物理ではない。滑った時に飛ぶ）
    const cols = 3
    nd.items.forEach((it, i) => {
      const mesh = view.buildItemMesh(it.k); view.scene.add(mesh)
      const gx = (i % cols - 1) * 0.12, gz = (Math.floor(i / cols) % 3 - 1) * 0.09, gy = 0.03 + ITEMS[it.k].size[1] / 2 + Math.floor(i / 9) * 0.06
      v.slots.push({ it, mesh, local: new THREE.Vector3(gx, gy, gz), released: false })
    })
    // 放る時刻: 着く時刻から空中の時間を引く。最初の放り上げは転倒の 0.15 秒後より前にしない
    let minRel = 9
    for (const s of v.slots) {
      const vy0 = Math.sqrt(2 * 9.81 * s.it.rise), y0 = 1.05, yt = TUNE.y0 + 0.2
      s.T = (vy0 + Math.sqrt(vy0 * vy0 + 2 * 9.81 * Math.max(0, y0 - yt))) / 9.81
      s.rel = s.it.at - s.T; minRel = Math.min(minRel, s.rel - nd.delay)
    }
    const shift = Math.max(0, 0.15 - minRel)
    for (const s of v.slots) { s.rel += shift; s.it.at += shift }
    v.slipLen = Math.max(...v.slots.map(s => s.rel - nd.delay)) + 0.35
    ws.npcs.push(v)
  }
  ws.startTp = G.tp
  G.npcWaves.push(ws)
  G.encountered += W.npcs.length
  // 古い倒れた人は片づける（最後の4人まで）
  while (view.npcs.length > 6) view.removeNpc(view.npcs[0])
}

// ---------- 物理の1刻み（ゲームの時間割は物理時間で進む） ----------
function tick(dt) {
  const P = G.P
  G.tp += dt
  for (const ws of G.npcWaves) for (const v of ws.npcs) {
    if (v.mode === 'walk') {
      v.walk.t += dt; v.x += v.walk.vx * dt; v.z += v.walk.vz * dt
      if (v.walk.t >= v.walk.until) { v.mode = 'slip'; v.u = 0; v.t = 0; v.slipT = G.tp; onSlip(ws, v) }
    } else if (v.slipT >= 0) {
      const ts = G.tp - v.slipT
      for (const s of v.slots) if (!s.released && ts >= s.rel - v.nd.delay) release(ws, v, s)
    }
  }
  P.timeScale = G.ts
  P.step()
  G.stats.steps++
}
function onSlip(ws, v) {
  if (ws.slipT < 0) { ws.slipT = G.tp; G.tsT = Math.min(1, ws.def.scale * CFG.slowMul); Snd.play('heart', { vol: 0.7 }); Snd.duck && Snd.duck(0.35, 1.5) }
  Snd.play('slip', { vol: 0.9 }); Snd.play('squeak', { vol: 0.55, rate: 0.9 + G.r() * 0.2 }); setTimeout(() => Snd.play('grunt', { vol: 0.7 }), 120)
  view.cam.shake = Math.max(view.cam.shake, 0.6)
  if (G.phase === 'intro' || G.phase === 'relief') G.phase = 'catch'
}
function release(ws, v, s) {
  s.released = true
  const p0 = view.slotWorld(v, s)
  const tgt = { x: s.it.x, y: TUNE.y0 + 0.2 + 0.04, z: G.P.tray.p.z - TUNE.landZ + s.it.z }
  const T = Math.max(0.35, s.it.at - (G.tp - ws.slipT))
  const vel = solveLaunch(p0, tgt, T)
  const sp = s.it.spin, r = G.r
  const it = G.P.spawn(s.it.k, { p: p0, q: s.mesh.quaternion, v: vel, w: { x: (r() - 0.5) * sp, y: (r() - 0.5) * sp, z: (r() - 0.5) * sp }, wave: ws.n })
  // 見た目は同じ物を引き継ぐ
  view.meshes.set(it.id, s.mesh)
  ws.items.add(it.root); (v.roots ||= new Set()).add(it.root); ws.released++; ws.lastAt = Math.max(ws.lastAt, s.it.at)
  if (ws.released % 2 === 1) Snd.play('whoosh', { vol: 0.35, rate: 0.7 })
}
function onMiss(r) {
  const ws = G.npcWaves.find(w => w.items.has(r.id))
  if (CFG.graceFirst && r.wave === 0) { G.graceMisses++; drawMiss(); return }
  G.misses++; drawMiss()
  if (G.misses >= CFG.missLimit && G.phase !== 'over') gameOver()
  void ws
}
function waveResolved(ws) {
  if (ws.released < ws.total) return false
  const t = G.tp - ws.slipT
  if (t < ws.lastAt + 0.35) return false
  let pending = 0
  for (const rid of ws.items) { const r = G.P.roots.get(rid); if (!r) continue; if (r.lost) continue; const parts = [...r.parts].map(id => G.P.items.get(id)).filter(Boolean); if (!parts.some(p => p.counted)) pending++ }
  return pending === 0 || t > ws.lastAt + 4
}
// 救った人 = その人が飛ばした物の半分以上を床に落とさなかった人。全部守れた人は「完全救出」として別に数える（指示書の救った人数の章: 遭遇・完全救出を分けて出す）
// 2026-12-24 最初は「波の中で1つも落とさない」だけで数え、上手く受けても 3人中0人 と出ていた
function keptRatio(v) { if (!v.slots.length) return 0; let kept = 0; for (const rid of v.roots || []) { const r = G.P.roots.get(rid); if (r && !r.lost) kept++ } return kept / v.slots.length }
function savedIn(ws) { let saved = 0, full = 0; for (const v of ws.npcs) { const k = keptRatio(v); if (k >= 0.5) saved++; if (k >= 1) full++ } return { saved, full } }

function gameOver() {
  G.phase = 'over'; G.overT = 0; G.tsT = 1
  view.cam.shake = 0.8
  Snd.play('dish', { vol: 0.9 }); setTimeout(() => Snd.play('dish', { vol: 0.8, rate: 0.85 }), 140); setTimeout(() => Snd.play('metal', { vol: 0.6 }), 260)
  setTimeout(() => { if (G.mode === 'play' && G.phase === 'over') $('btnToRes').hidden = false }, 600)
}

// ---------- 1フレーム ----------
let last = realNow(), fpsAcc = 0, fpsN = 0, fps = 0
function frame() {
  requestAnimationFrame(frame)
  const now = realNow(); let dtR = Math.min(0.1, now - last); last = now
  fpsAcc += dtR; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0 }
  if (document.hidden || G.paused) return
  G.stats.frames++
  if (G.mode === 'play' && G.P) {
    // 時間の倍率は実時間でなめらかに変える（物理の刻みの長さは変えない）
    G.ts += (G.tsT - G.ts) * Math.min(1, dtR * (G.tsT < G.ts ? 9 : 4))
    G.acc += dtR * G.ts
    let n = 0
    while (G.acc >= TUNE.dt && n < 8) { G.acc -= TUNE.dt; tick(TUNE.dt); n++ }
    if (n >= 8) G.acc = 0
    const dtP = n * TUNE.dt
    for (const v of view.npcs) view.updateNpc(v, v.mode === 'fallen' ? dtR : dtP, G.tp)
    for (const ws of G.npcWaves) if (!ws.done && G.phase !== 'over') {
      if (waveResolved(ws)) {
        ws.done = true
        { const c = savedIn(ws); G.savedHalf += c.saved; G.savedFull += c.full }
        for (const v of ws.npcs) v.relief = 1
        if (ws === G.npcWaves[G.npcWaves.length - 1]) relief(ws)
      }
    }
    G.phaseT += dtR
    if (G.phase === 'relief' && G.reliefEnd && now >= G.reliefEnd) { G.reliefEnd = 0 }
    if (G.phase === 'over') { G.overT += dtR; if (G.overT > 3.2 && !G.autoRes) { G.autoRes = true; toResult() } }
    // 後半は前の波が落ち着く前でも次の人が来る（波が重なる）
    const lw = G.npcWaves[G.npcWaves.length - 1]
    if (G.phase === 'catch' && lw && !lw.done && lw.def.n >= 6 && lw.released === lw.total && G.tp - lw.slipT > lw.lastAt + 0.2 && !lw.overlapNext) { lw.overlapNext = true; nextWave(0.9) }
    if (Q.has('auto')) { const pk = window.tray.peek().find(q => q.t > 0.01); if (pk) { IN.x = Math.max(-TUNE.xRange, Math.min(TUNE.xRange, pk.x)); G.P.setTarget(IN.x, IN.h) } }
    G.leanMaxSeen = Math.max(G.leanMaxSeen || 0, Math.abs(G.P.tray.lean))
    updateHud()
  } else if (G.mode === 'title' || G.mode === 'how') {
    G.tTitle = (G.tTitle || 0) + dtR
  }
  const P = G.P
  if (P && G.mode !== 'replay') { view.sync(P, { aid: CFG.aid && G.wave <= 2 && G.phase !== 'over' }); }
  const tp = P ? P.tray.p : { x: 0, y: 1, z: 0 }
  if (G.mode === 'replay') replayFrame(dtR)
  else { view.cam.dip = G.phase === 'relief' && G.reliefT0 ? Math.sin(Math.min(1, (now - G.reliefT0) / 1.3) * Math.PI) : 0; view.placeCamera(tp, dtR, 'first') }
  view.updateDiners(now, G.phase === 'relief' || G.phase === 'over')
  view.render()
  if (DEV) devTick()
}
function relief(ws) {
  if (G.phase === 'over') return
  G.phase = 'relief'; G.tsT = 1
  // 安堵の間（1〜2秒）。この間に次の人が歩いてきて滑る
  const sec = ws.n === 0 ? 1.6 : ws.n < 5 ? 1.3 : 0.8
  // 主人公のため息（1人目「ふぅ」→2人目も「ふぅ」→3人目は無言→4人目から諦めの「はぁ」）。言葉の台詞にはしない
  const sg = ws.n === 0 ? 'sigh1' : ws.n === 1 ? 'sigh3' : ws.n === 2 ? null : 'sigh2'
  setTimeout(() => { if (G.mode === 'play' && G.phase === 'relief') { if (sg) Snd.play(sg, { vol: ws.n >= 4 ? 0.55 : 0.8, jitter: 0.01 }); Snd.play('cloth', { vol: 0.35 }) } }, 200)
  G.reliefT0 = realNow()
  if (!ws.overlapNext) nextWave(sec)
}
function popText(s) { const e = $('pop'); e.hidden = false; e.textContent = s; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = '' ; clearTimeout(popText.t); popText.t = setTimeout(() => e.hidden = true, 950) }
function drawMiss() { const el = $('miss'); let h = ''; for (let i = 0; i < CFG.missLimit; i++) h += `<i class="${i < G.misses ? 'x' : ''}"></i>`; el.innerHTML = h }
let lastCur = -1, lastMax = -1
function updateHud() { const P = G.P; if (P.cur !== lastCur) { lastCur = P.cur; $('curV').textContent = P.cur } if (P.max !== lastMax) { lastMax = P.max; $('maxV').textContent = P.max } handleEvents() }
function handleEvents() {
  const P = G.P; if (!P.events.length) return
  for (const e of P.events) {
    if (e.type === 'hit' && e.imp > 0.05) { const it = P.items.get(e.id); const vol = Math.min(1, 0.15 + e.imp * 0.6); const s = MAT_SND[e.mat] || 'soft'; Snd.play(s, { vol: e.floor ? vol : vol * 0.9, rate: (0.75 + Math.random() * 0.1) * (e.floor ? 0.9 : 1) }); void it }
    else if (e.type === 'break') { Snd.play('soft', { vol: 0.8 }); view.cam.shake = Math.max(view.cam.shake, 0.25) }
  }
  P.events.length = 0
}

// ---------- 結果 ----------
let viewer = null
function stopViewer() { if (viewer) { viewer.stop(); viewer = null } }
function toResult() {
  if (G.mode !== 'play') return
  G.mode = 'result'; G.tsT = 1
  const P = G.P
  G.newBest = P.max > G.best; if (G.newBest) { G.best = P.max; localStorage.setItem('trayhero.best', String(G.best)) }
  show('result'); fillResult()
  stopViewer()
  if (P.snap) viewer = view.resultViewer($('rCanvas'), P.snap)
}
function fillResult() {
  const P = G.P; if (!P) return
  $('rN').textContent = P.max; $('rNew').hidden = !G.newBest
  $('sTitle').textContent = titleFor(P.max)
  let sv = G.savedHalf, fu = G.savedFull
  for (const ws of G.npcWaves) if (!ws.done) { const c = savedIn(ws); sv += c.saved; fu += c.full }
  $('sSaved').textContent = t('ppl', { n: sv }); $('sMet').textContent = t('ppl', { n: G.encountered }); $('sFull').textContent = t('ppl', { n: fu })
  $('sCaught').textContent = P.totalCaught + t('unit')
  $('sWeight').textContent = (P.maxWeight).toFixed(1) + 'kg'
  $('sHeight').textContent = Math.round(P.maxHeight * 100) + 'cm'
  $('sBest').textContent = G.best + t('unit')
}
function shareText() { const n = G.P.max; return `${t('shareText', { n })}\n${t('by')}\n#TRAYHERO` }
$('btnPost').onclick = () => { const u = 'https://x.com/intent/post?text=' + encodeURIComponent(shareText()) + '&url=' + encodeURIComponent(URL_GAME); window.open(u, '_blank') }
$('btnImg').onclick = async () => {
  const P = G.P; if (!P || !P.snap) return
  const cv = view.shareImage(P.snap, { title: 'TRAY HERO', sub: t('kicker'), label: t('resLabel'), unit: t('unit') || 'items', lines: [`${t('sWeight')} ${P.maxWeight.toFixed(1)}kg ・ ${t('sHeight')} ${Math.round(P.maxHeight * 100)}cm`, `${t('sTitle')} ${titleFor(P.max)}`], site: t('site') })
  window.__shareCanvas = cv
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'))
  const file = new File([blob], `trayhero-${P.max}.png`, { type: 'image/png' })
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: shareText() + '\n' + URL_GAME }); return } } catch (e) { if (e && e.name === 'AbortError') return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove()
  try { await navigator.clipboard.writeText(shareText() + '\n' + URL_GAME) } catch (e) {}
}

// ---------- 通常速度のリプレイ（記録した位置と回転を第三者の目で） ----------
const RP = { i: 0, t0: 0, frames: null }
$('btnReplay').onclick = () => {
  const fr = G.P.rec.frames; if (!fr.length) return
  stopViewer()
  const keep = 14; const tEnd = fr[fr.length - 1].t
  RP.frames = fr.filter(f => f.t >= tEnd - keep); RP.i = 0; RP.tp = RP.frames[0].t
  for (const v of view.npcs) { v.root.visible = false; v.tray.visible = false; for (const s of v.slots) if (!s.released) s.mesh.visible = false }  // 人の動きは記録していないので隠す
  G.mode = 'replay'; show('none'); $('replayBar').hidden = false; $('rpNote').textContent = t('replayNote', { s: Math.round(tEnd - RP.frames[0].t) })
}
function replayFrame(dtR) {
  RP.tp += dtR  // 物理時間を実時間と同じ速さで進める＝通常速度
  while (RP.i < RP.frames.length - 1 && RP.frames[RP.i + 1].t <= RP.tp) RP.i++
  const f = RP.frames[RP.i]
  view.applyFrame(f, G.P.rec.defs)
  view.placeCamera({ x: f.tray[0] }, dtR, 'third')
  if (RP.i >= RP.frames.length - 1) closeReplay()
}
function closeReplay() { $('replayBar').hidden = true; view.endReplay(); for (const v of view.npcs) { v.root.visible = true; v.tray.visible = true; for (const s of v.slots) s.mesh.visible = true } G.mode = 'play'; toResultAgain() }
function toResultAgain() { G.mode = 'result'; show('result'); fillResult(); stopViewer(); if (G.P.snap) viewer = view.resultViewer($('rCanvas'), G.P.snap) }
$('btnRpClose').onclick = () => { RP.i = RP.frames.length - 1; closeReplay() }

// ---------- タブを離れたら止める（戻った瞬間に大量の刻みを回さない） ----------
document.addEventListener('visibilitychange', () => { if (document.hidden) { G.acc = 0 } else { last = realNow(); G.acc = 0 } })
addEventListener('resize', () => view.resize()); if (window.visualViewport) visualViewport.addEventListener('resize', () => view.resize())

// ---------- タイトルの後ろの食堂（物理なしで見せる） ----------
function idleScene() {
  G.P = createPhys(); G.P.setTarget(0, 0.25)
  for (let i = 0; i < 60; i++) G.P.step()
}
idleScene()
show('title'); refreshTitle()
$('loading').hidden = true
requestAnimationFrame(frame)

// ---------- 開発用（?dev=1）と検査の窓口 ----------
function devTick() {
  const d = $('dev'); if (!d.dataset.built) buildDev(d)
  const P = G.P; if (!P) return
  const air = [...P.items.values()].filter(i => i.state === 'AIRBORNE').length
  $('devInfo').textContent = `fps ${fps.toFixed(0)} | steps ${P.steps} | items ${P.items.size} air ${air} | wave ${G.wave + 1} ${G.phase} ts ${G.ts.toFixed(2)}\ncur ${P.cur} max ${P.max} miss ${G.misses}/${CFG.missLimit} (grace ${G.graceMisses}) caught ${P.totalCaught}\ntray v ${Math.hypot(P.tray.v.x, P.tray.v.y).toFixed(2)} roll ${(P.tray.roll * 57.3).toFixed(1)}° lean ${(P.tray.lean * 57.3).toFixed(1)}° pitch ${(P.tray.pitch * 57.3).toFixed(1)}° w ${P.curWeight.toFixed(2)}kg h ${(P.curHeight * 100).toFixed(0)}cm seed ${CFG.seed}`
}
function buildDev(d) {
  d.hidden = false; d.dataset.built = 1
  const sl = (k, obj, min, max, step, lab) => `<label>${lab || k}<input type="range" data-k="${k}" data-o="${obj}" min="${min}" max="${max}" step="${step}" value="${obj === 'T' ? TUNE[k] : CFG[k]}"><span>${obj === 'T' ? TUNE[k] : CFG[k]}</span></label>`
  d.innerHTML = `<pre id="devInfo"></pre>
  <label>ミス上限<select id="dvMiss"><option ${CFG.missLimit === 3 ? 'selected' : ''}>3</option><option ${CFG.missLimit === 5 ? 'selected' : ''}>5</option></select></label>
  <label>1人目の猶予<input type="checkbox" id="dvGrace" ${CFG.graceFirst ? 'checked' : ''}></label>
  <label>着地の目安<input type="checkbox" id="dvAid" ${CFG.aid ? 'checked' : ''}></label>
  ${sl('slowMul', 'C', 0.5, 3, 0.1, 'スロー倍率×')}${sl('vmaxH', 'T', 1, 4, 0.1, '横の最大速度')}${sl('vmaxV', 'T', 0.5, 3, 0.1, '縦の最大速度')}${sl('amax', 'T', 3, 16, 0.5, '最大加速度')}${sl('follow', 'T', 4, 30, 1, '追従')}${sl('tiltAcc', 'T', 0, 0.06, 0.001, '傾き(加速)')}${sl('leanKick', 'T', 0, 4, 0.1, '受けた傾き')}${sl('leanGrow', 'T', 0, 1.5, 0.05, '傾きの増え')}${sl('leanFix', 'T', 0, 1.5, 0.05, '傾きの戻り')}${sl('stableT', 'T', 0.1, 1, 0.05, '積載の判定秒')}
  <div><button id="dvDrop">物を落とす</button><select id="dvKind">${Object.keys(ITEMS).filter(k => !ITEMS[k].frag).map(k => `<option>${k}</option>`).join('')}</select><button id="dvStack">10個積む</button><button id="dvOver">終了させる</button></div>`
  d.querySelectorAll('input[type=range]').forEach(i => i.oninput = () => { const v = Number(i.value); if (i.dataset.o === 'T') TUNE[i.dataset.k] = v; else CFG[i.dataset.k] = v; i.nextElementSibling.textContent = v })
  $('dvMiss').onchange = e => { CFG.missLimit = Number(e.target.value); drawMiss(); applyLang({ n: CFG.missLimit }) }
  $('dvGrace').onchange = e => CFG.graceFirst = e.target.checked
  $('dvAid').onchange = e => CFG.aid = e.target.checked
  $('dvDrop').onclick = () => { const P = G.P; P.spawn($('dvKind').value, { p: { x: P.tray.p.x, y: P.tray.p.y + 0.6, z: P.tray.p.z }, landed: true }) }
  $('dvStack').onclick = () => stackN(10)
  $('dvOver').onclick = () => { if (G.mode === 'play') gameOver() }
}
function stackN(n) {
  const P = G.P; const ks = ['plate', 'bread', 'milk', 'onigiri', 'bread', 'pudding', 'smallplate', 'sandwich', 'apple', 'can']
  let k = 0; const iv = setInterval(() => { if (k >= n || !G.P) return clearInterval(iv); P.spawn(ks[k % ks.length], { p: { x: P.tray.p.x + ((k % 3) - 1) * 0.12, y: P.tray.p.y + 0.35, z: P.tray.p.z + ((Math.floor(k / 3) % 2) - 0.5) * 0.12 }, landed: true }); k++ }, 350)
}
window.tray = {
  G, CFG, TUNE, view,
  state: () => ({ mode: G.mode, phase: G.phase, wave: G.wave, cur: G.P?.cur, max: G.P?.max, misses: G.misses, grace: G.graceMisses, caught: G.P?.totalCaught, ts: G.ts, tp: G.tp, fps, items: G.P?.items.size, steps: G.P?.steps, encountered: G.encountered, saved: G.savedHalf, full: G.savedFull }),
  // 空中の物の着く場所と時刻（bot 用。物理時間）
  peek: () => { const P = G.P; if (!P) return []; const out = []; for (const it of P.items.values()) { if (it.state !== 'AIRBORNE') continue; const p = it.body.translation(), v = it.body.linvel(); const y0 = P.tray.p.y + 0.05; const a = -4.905, b = v.y, c = p.y - y0, disc = b * b - 4 * a * c; if (disc < 0) continue; const tt = (-b - Math.sqrt(disc)) / (2 * a); if (tt < 0) continue; out.push({ id: it.id, k: it.def.id, x: p.x + v.x * tt, z: p.z + v.z * tt, t: tt, vy: v.y + -9.81 * tt }) } return out.sort((a, b) => a.t - b.t) },
  // 山の一番低い所（トレー中心からの横のずれ m）。bot が低い所へ落とすのに使う
  lowSpot: () => { const P = G.P; if (!P || P.cur < 3) return 0; const items = [...P.items.values()].filter(i => i.counted).map(i => { const b = i.body.translation(); return { x: b.x - P.tray.p.x, h: P.topOf(i) - (P.tray.p.y + P.tray.top) } }); let best = 0, bh = 1e9; for (let dx = -0.16; dx <= 0.161; dx += 0.04) { let h = 0; for (const q of items) if (Math.abs(q.x - dx) < 0.06) h = Math.max(h, q.h); h += Math.abs(dx) * 0.15; if (h < bh - 1e-6) { bh = h; best = dx } } return best },
  trayPos: () => ({ ...G.P.tray.p, tx: IN.x, th: IN.h, lean: G.P.tray.lean, vx: G.P.tray.v.x }),
  screenOfTray: () => { const v = new THREE.Vector3(G.P.tray.p.x, G.P.tray.p.y, G.P.tray.p.z).project(view.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight } },
  stackN, pause: v => G.paused = v,
}
window.__trayReady = true
