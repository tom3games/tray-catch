import '../mute-auto.mjs'
import { webkit } from 'playwright'
import { spawn } from 'node:child_process'
const PORT = 6500 + Math.floor(Math.random() * 200)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 600))
const b = await webkit.launch(); const ctx = await b.newContext({ viewport: { width: 375, height: 553 } }); const p = await ctx.newPage()
const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?seed=122&miss=5`); await p.waitForFunction(() => window.__trayReady)
await p.click('#btnStart'); for (let i = 0; i < 3; i++) { await p.waitForTimeout(150); await p.click('#btnHowNext') }
for (let i = 0; i < 25; i++) { const t0 = Date.now(); const s = await p.evaluate(() => ({ ...window.tray.state(), hidden: document.hidden })); console.log(i, Date.now() - t0, 'ms', s.mode, s.phase, 'wave', s.wave, 'tp', s.tp.toFixed(1), 'fps', s.fps.toFixed(0), 'items', s.items, 'cur', s.cur, 'miss', s.misses, s.hidden); await p.waitForTimeout(2000) }
console.log(errs); await b.close(); srv.kill()
