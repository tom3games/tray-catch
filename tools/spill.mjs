// 揺らしで落ちる量: node tools/spill.mjs ["amax=8&tiltAcc=0.01"]
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const q = process.argv[2] || ''
const PORT = 6200 + Math.floor(Math.random() * 2000)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 600))
const b = await chromium.launch(); const p = await b.newPage()
const errs = []; p.on('pageerror', e => errs.push(String(e)))
await p.goto(`http://localhost:${PORT}/spill.html?${q}`)
await p.waitForFunction(() => window.__spill || document.getElementById('out').textContent !== 'running…', null, { timeout: 300000 }).catch(() => {})
console.log(q || '(既定)', JSON.stringify(await p.evaluate(() => window.__spill)), errs.join(' '))
await b.close(); srv.kill()
