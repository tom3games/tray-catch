// SNS 用画像（1200x630）: 実際のプレイ画面（1人目の物が飛んでいる所）に題を重ねて撮る
import './mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const PORT = 5600 + Math.floor(Math.random() * 300)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: import.meta.dirname })
await new Promise(r => setTimeout(r, 500))
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage()
await p.goto(`http://localhost:${PORT}/?seed=5&aid=0`)
await p.waitForFunction(() => window.__trayReady)
await p.click('#btnStart'); for (let i = 0; i < 3; i++) { await p.waitForTimeout(150); await p.click('#btnHowNext') }
await p.evaluate(() => window.tray.stackN(7))
await p.waitForTimeout(7800)
await p.evaluate(() => {
  window.tray.pause(true)
  document.getElementById('play').hidden = true
  const d = document.createElement('div')
  d.style.cssText = 'position:fixed;left:40px;top:40px;color:#fff;font-family:"Hiragino Sans",sans-serif;text-shadow:0 4px 0 #b4401d,0 8px 24px rgba(0,0,0,.5);line-height:.9'
  d.innerHTML = '<div style="font-weight:900;font-size:34px;margin-bottom:10px;text-shadow:0 2px 10px rgba(0,0,0,.6)">なんでみんな滑るんだよ</div><div style="font-weight:900;font-size:120px">TRAY</div><div style="font-weight:900;font-size:120px;color:#ffd54a">HERO</div><div style="margin-top:18px;font-weight:800;font-size:28px;text-shadow:0 2px 8px rgba(0,0,0,.7)">何個まで積める？</div>'
  document.body.appendChild(d)
})
await p.waitForTimeout(300)
await p.screenshot({ path: 'og.png' })
await b.close(); srv.kill()
