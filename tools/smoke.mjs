import '../mute-auto.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
const PORT = 5600 + Math.floor(Math.random() * 300)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 500))
const eng = process.argv[2] === 'webkit' ? webkit : chromium
const b = await eng.launch(eng === chromium ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : {})
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: eng === chromium })
const p = await ctx.newPage()
const errs = []; p.on('pageerror', e => errs.push('PE ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text().slice(0, 200)) })
await p.goto(`http://localhost:${PORT}/?seed=42${process.argv[3] || ''}`)
await p.waitForFunction(() => window.__trayReady, null, { timeout: 30000 })
await p.screenshot({ path: 'shots/s1-title.png' })
await p.click('#btnStart')
for (let i = 0; i < 3; i++) { await p.waitForTimeout(250); await p.click('#btnHowNext') }
await p.waitForTimeout(3500)
await p.screenshot({ path: 'shots/s2-play.png' })
await p.waitForTimeout(3000)
await p.screenshot({ path: 'shots/s3-play.png' })
console.log(JSON.stringify(await p.evaluate(() => window.tray.state())))
console.log(errs.slice(0, 20).join('\n'))
await b.close(); srv.kill()
