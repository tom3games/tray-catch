import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const PORT = Number(process.env.TPORT || (5600 + Math.floor(Math.random() * 300)))
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 600))
const b = await chromium.launch()
const p = await b.newPage()
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { console.log('[page]', m.type(), m.text().slice(0, 400)) })
await p.goto(`http://localhost:${PORT}/test.html`)
await p.waitForFunction(() => window.__testResults, null, { timeout: 600000 })
const res = await p.evaluate(() => window.__testResults)
let md = ''
for (const r of res) md += `| ${r.name} | ${r.pass ? 'OK' : 'NG'} | ${r.err ? r.err.split('\n')[0] : Object.entries(r.m || {}).map(([k, v]) => k + '=' + v).join(' / ')} |\n`
console.log(md); if (errs.length) console.log('ERR', errs)
writeFileSync(new URL('../tmp-phys-results.md', import.meta.url), md)
await b.close(); srv.kill()
