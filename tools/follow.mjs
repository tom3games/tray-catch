// 指とトレーのずれを測る: node tools/follow.mjs [chromium|webkit]
import '../mute-auto.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
const [engN = 'chromium'] = process.argv.slice(2)
const W = 390, H = 844
const PORT = 6400 + Math.floor(Math.random() * 300)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 600))
const b = await (engN === 'webkit' ? webkit : chromium).launch()
const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage()
const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?seed=7&wave=1&miss=99`)
await p.waitForFunction(() => window.tray && window.__trayReady, null, { timeout: 30000 })
await p.click('#btnStart'); for (let i = 0; i < 3; i++) { await p.waitForTimeout(150); await p.click('#btnHowNext') }
await p.waitForTimeout(800)
// 毎フレーム記録（実時間）
await p.evaluate(() => { const L = window.__log = []; const t0 = performance.now(); const f = () => { const T = window.tray, P = T.G.P; if (P) { const v = T.view, c = v.camera; const q = new v.THREE.Vector3(P.tray.p.x, P.tray.p.y, P.tray.p.z).project(c); L.push({ t: performance.now() - t0, tx: P.tray.tx, x: P.tray.p.x, sx: (q.x + 1) / 2 * innerWidth, roll: P.tray.roll, ts: T.G.ts }) } if (L.length < 2000) requestAnimationFrame(f) }; requestAnimationFrame(f) })
const cx = W * 0.3, cy = H * 0.6
const marks = []
const tNow = () => p.evaluate(() => performance.now())
await p.mouse.move(cx, cy); await p.mouse.down()
for (const [dx, ms] of [[W * 0.35, 300], [0, 900], [-W * 0.35, 150], [0, 900], [W * 0.1, 80], [-W * 0.1, 80], [W * 0.1, 80], [-W * 0.1, 80], [0, 700]]) {
  const n = Math.max(1, Math.round(ms / 16)); const x0 = marks.length ? marks.at(-1).fx : cx
  for (let i = 1; i <= n; i++) { await p.mouse.move(x0 + dx * i / n, cy); await p.waitForTimeout(ms / n) }
  marks.push({ fx: x0 + dx, at: await tNow() })
}
await p.mouse.up()
const log = await p.evaluate(() => { const t0 = 0; return window.__log })
const t0 = await p.evaluate(() => performance.now() - window.__log.at(-1).t) // 不要
// 目標に止まってから、トレーが目標の 3cm 以内に入るまでの時間・行き過ぎ・ロールの揺れ
const sum = []
let k = 0
for (let s = 0; s < log.length; s += 1) {}
const lag = (i0) => { const tgt = log[i0].tx; for (let i = i0; i < log.length; i++) if (Math.abs(log[i].x - tgt) < 0.03) return Math.round(log[i].t - log[i0].t); return -1 }
// 区間ごと: 目標が止まった最初のフレーム
let prev = log[0].tx, segs = []
for (let i = 1; i < log.length; i++) { if (Math.abs(log[i].tx - log[i - 1].tx) > 1e-4) prev = i; else if (prev && i - prev === 2) { segs.push(i - 2); prev = 0 } }
for (const i0 of segs) {
  const tgt = log[i0].tx; let over = 0, rmax = 0, rsw = 0, lastSign = 0
  const end = Math.min(log.length, log.findIndex((q, j) => j > i0 && q.t > log[i0].t + 900) >>> 0)
  for (let i = i0; i < end; i++) { const d = (log[i].x - tgt) * Math.sign(log[i0].tx - log[Math.max(0, i0 - 5)].tx || 1); over = Math.max(over, d); rmax = Math.max(rmax, Math.abs(log[i].roll)); const sg = Math.sign(log[i].roll); if (sg && sg !== lastSign && Math.abs(log[i].roll) > 0.01) { rsw++; lastSign = sg } }
  sum.push({ at: Math.round(log[i0].t), tgt: +tgt.toFixed(2), behind: +(Math.abs(log[i0].x - tgt)).toFixed(2), lagMs: lag(i0), overshootCm: Math.round(over * 100), rollMaxDeg: Math.round(rmax * 57.3), rollFlips: rsw, ts: +log[i0].ts.toFixed(2) })
}
// 指が動く量と画面上のトレーが動く量（最初の 0.35W の右へ）
const a = log.find(q => q.t > 0), z = log.find(q => q.t > (segs[0] ? log[segs[0]].t + 600 : 900))
console.log(JSON.stringify({ engN, finger: Math.round(W * 0.35), trayOnScreen: Math.round(z.sx - a.sx), segs: sum, minTs: Math.min(...log.map(q => q.ts)).toFixed(2), errs }, null, 0))
await b.close(); srv.kill()
