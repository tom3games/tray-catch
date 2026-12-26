// 遊び方の文を1つずつ、その通りの指の操作で確かめる: node tools/howto.mjs [chromium|webkit] [W] [H]
import '../mute-auto.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
const [engN = 'chromium', WS = '390', HS = '844'] = process.argv.slice(2)
const W = Number(WS), H = Number(HS)
const PORT = 6000 + Math.floor(Math.random() * 300)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 600))
const b = await (engN === 'webkit' ? webkit : chromium).launch()
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
const out = []; const ok = (name, pass, m) => { out.push({ name, pass, m }); console.log(pass ? 'OK' : 'NG', name, JSON.stringify(m)) }
await p.goto(`http://localhost:${PORT}/?seed=7&wave=1&miss=99${process.env.Q ? "&" + process.env.Q : ""}`)
await p.waitForFunction(() => window.__trayReady, null, { timeout: 30000 })
await p.click('#btnStart'); for (let i = 0; i < 3; i++) { await p.waitForTimeout(150); await p.click('#btnHowNext') }
const st = () => p.evaluate(() => ({ ...window.tray.trayPos(), ts: window.tray.G.ts, caught: window.tray.G.P.totalCaught, pk: window.tray.peek(), phase: window.tray.G.phase }))
let cx = W / 2, cy = H * 0.6
const drag = async (dx, dy, steps = 8) => { await p.mouse.move(cx, cy); await p.mouse.down(); for (let i = 1; i <= steps; i++) await p.mouse.move(cx + dx * i / steps, cy + dy * i / steps); await p.mouse.up() }
// h1a: 指を左右・上下に動かすとトレーがついてくる
let a = await st(); await drag(W * 0.15, 0); await p.waitForTimeout(500); let c = await st()
ok('h1a 右へ動かすと右へ', c.x > a.x + 0.05, { before: a.x.toFixed(2), after: c.x.toFixed(2) })
a = c; await drag(0, -H * 0.1); await p.waitForTimeout(500); c = await st()
ok('h1a 上へ動かすと上へ', c.y > a.y + 0.02, { before: a.y.toFixed(2), after: c.y.toFixed(2) })
await drag(-W * 0.15, H * 0.1); await p.waitForTimeout(300)
// h1b: 滑ったら時間がゆっくり・物はあちこちへ・迎えに行くと受けられる
await p.waitForFunction(() => window.tray.peek().some(q => q.t > 0.45 && Math.abs(q.x) < 0.56 && Math.abs(q.x - window.tray.G.P.tray.p.x) > 0.25), null, { timeout: 30000, polling: 16 })
c = await st()
ok('h1b 滑ったら時間がゆっくり', c.ts < 0.9, { ts: c.ts.toFixed(2) })
const first = c.pk.find(q => q.t > 0.4 && Math.abs(q.x) < 0.56 && Math.abs(q.x - c.x) > 0.25) || c.pk[0]; console.log('first', JSON.stringify(first), 'trayz', c.z.toFixed(3), 'y', c.y.toFixed(3))
ok('h1b 物はトレーから離れた所へ飛ぶ（動かないと受けられない）', Math.abs(first.x - c.x) > 0.25, { land: first.x.toFixed(2), tray: c.x.toFixed(2) })
// 迎えに行く: 着地点へ指で動かす（1回のドラッグを小分けにして追う）
const caught0 = c.caught
for (let i = 0; i < 60; i++) { const s = await st(); const tg = s.pk.find(q => q.id === first.id); if (!tg) break; const d = tg.x - s.tx; if (i % 5 === 0) console.log('chase', JSON.stringify(tg), s.x.toFixed(2), s.z.toFixed(2), s.y.toFixed(2)); if (Math.abs(d) > 0.01) await drag(Math.max(-W * 0.4, Math.min(W * 0.4, d * W * 0.55 / 1.24)), 0, 1) }
for(let k=0;k<12;k++){await p.waitForTimeout(150); const d=await p.evaluate(id=>{const P=window.tray.G.P;const it=P.items.get(id);if(!it)return null;const t=it.body.translation(),v=it.body.linvel();return {st:it.state,sup:it.supT.toFixed(2),dx:(t.x-P.tray.p.x).toFixed(2),dz:(t.z-P.tray.p.z).toFixed(2),y:(t.y-P.tray.p.y).toFixed(3),v:[v.x,v.y,v.z].map(a=>a.toFixed(2)).join(',')}},first.id); if(process.env.DBG)console.log('t',k,JSON.stringify(d))}
await p.waitForFunction(id => { const P = window.tray.G.P; const it = P.items.get(id); return !it || P.roots.get(it.root)?.ever }, first.id, { timeout: 5000 }).catch(() => {}); c = await st()
const dbg = await p.evaluate(id => { const P = window.tray.G.P; const it = P.items.get(id); return { st: it?.state, def: it?.def.id, ti: it?.touchInfo, ml: P.missLog.slice(-3) } }, first.id); console.log('dbg', JSON.stringify(dbg))
const ever = await p.evaluate(id => { const P = window.tray.G.P; const it = P.items.get(id); return !!(it && P.roots.get(it.root)?.ever) }, first.id)
ok('h1b 迎えに行くと受け止められる', ever, { before: caught0, after: c.caught, trayX: c.x.toFixed(2), land: first.x.toFixed(2) })
// h2a: 端で受けると傾き、放っておくと増え、下がった側へ動かすと戻る
await p.evaluate(() => { window.tray.pause(false); const P = window.tray.G.P; window.tray.G.npcWaves.length = 0; for (const it of [...P.items.values()]) P.remove(it); P.tray.lean = 0 })
await p.waitForTimeout(600)
// 端だと下がった側へ動かせないので、先に真ん中へ戻す
{ const q = await st(); await drag(-q.tx * W * 0.55 / 1.24, 0, 4); await p.waitForTimeout(800); await p.evaluate(() => { window.tray.G.P.tray.lean = 0 }) }
const l0 = (await st()).lean
await p.evaluate(() => { const P = window.tray.G.P; P.spawn('milk', { p: { x: P.tray.p.x + 0.15, y: P.tray.p.y + 0.15, z: P.tray.p.z }, landed: true }) })
await p.waitForTimeout(1200); const l1 = (await st()).lean
ok('h2a 端で受けるとトレーが傾く（右で受けると右が下がる）', l1 < l0 - 0.03, { before: (l0 * 57.3).toFixed(1) + '°', after: (l1 * 57.3).toFixed(1) + '°' })
await p.waitForTimeout(2500); const l2 = (await st()).lean
ok('h2a 放っておくと傾きが増える', Math.abs(l2) > Math.abs(l1) + 0.02, { after: (l2 * 57.3).toFixed(1) + '°' })
const lowDir = l2 < 0 ? 1 : -1
const tr0 = await st()
await drag(lowDir * W * 0.12, 0, 4)
const trace = []; for (let i = 0; i < 8; i++) { const q = await st(); trace.push([(q.lean * 57.3).toFixed(1), q.vx.toFixed(2), q.x.toFixed(2)]); await p.waitForTimeout(50) }
const l3 = (await st()).lean
console.log('trace from x', tr0.x.toFixed(2), JSON.stringify(trace))
ok('h2a 下がった側へ動かすと水平に戻る', Math.abs(l3) < Math.abs(l2) - 0.05, { after: (l3 * 57.3).toFixed(1) + '°' })
const l3b = l3; await drag(-lowDir * W * 0.12, 0, 4); await p.waitForTimeout(400); const l4 = (await st()).lean
ok('h2a 逆へ戻しても傾きは急に増えない', Math.abs(l4) < Math.abs(l3b) + 0.08, { after: (l4 * 57.3).toFixed(1) + '°' })
console.log('errors', errs.length, errs.slice(0, 3).join(' | '))
await p.screenshot({ path: `shots/howto-${engN}-${W}x${H}.png` })
await b.close(); srv.kill()
process.exit(out.every(o => o.pass) && !errs.length ? 0 : 1)
