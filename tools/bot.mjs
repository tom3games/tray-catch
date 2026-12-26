// 実際の指（マウスのドラッグ）でトレーを動かして遊ぶ bot。最高積載・何人目まで・ミスを数える
// node tools/bot.mjs <chromium|webkit> <idle|human|expert> <回数> [seed0] [miss]
import '../mute-auto.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const [engN = 'chromium', mode = 'human', runsS = '3', seed0S = '100', missS = '3', limitS = '240'] = process.argv.slice(2)
const PORT = 5600 + Math.floor(Math.random() * 300)
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, cwd: new URL('..', import.meta.url).pathname })
await new Promise(r => setTimeout(r, 500))
const eng = engN === 'webkit' ? webkit : chromium
const b = await eng.launch(eng === chromium ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : {})
const W = Number(process.env.VW || 390), H = Number(process.env.VH || 844)
const results = []
for (let run = 0; run < Number(runsS); run++) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  const seed = Number(seed0S) + run
  // 並べて動かすと読み込みがたまに止まるので3回まで読み直す
  for (let k = 0; ; k++) { try { await p.goto(`http://localhost:${PORT}/?seed=${seed}&miss=${missS}${mode === 'auto' ? '&auto=1' : ''}${process.env.Q ? '&' + process.env.Q : ''}`); await p.waitForFunction(() => window.__trayReady, null, { timeout: 30000 }); break } catch (e) { if (k >= 2) throw e } }
  await p.click('#btnStart'); for (let i = 0; i < 3; i++) { await p.waitForTimeout(120); await p.click('#btnHowNext') }
  const t0 = Date.now(); let cx = W / 2, cy = H * 0.6
  await p.mouse.move(cx, cy); await p.mouse.down()
  const hist = []; let fpsMin = 99, maxSeen = 0, lastLog = 0
  const plan = { noise: new Map() }
  while (Date.now() - t0 < Number(limitS) * 1000) {
    const s = await p.evaluate(() => ({ st: window.tray.state(), pk: window.tray.peek(), tr: window.tray.trayPos(), low: window.tray.lowSpot() }))
    if (s.st.mode !== 'play') break
    if (s.st.phase === 'over') { await p.waitForTimeout(400); continue }
    if (s.st.fps && s.st.tp > 2) fpsMin = Math.min(fpsMin, s.st.fps)
    maxSeen = Math.max(maxSeen, s.st.max || 0)
    hist.push({ t: Date.now(), pk: s.pk, lean: s.tr.lean })
    if (mode !== 'idle' && mode !== 'auto') {
      // 人の速さ: 0.3秒前に見えていた物（と傾き）で判断し、狙いが毎回少しずれる
      const lag = mode === 'human' ? 300 : 0
      const seen = (hist.filter(h => h.t <= Date.now() - lag).pop() || hist[0])
      const view = seen.pk, lean = seen.lean
      const tgt = view.find(q => q.t > 0.02)
      // 2026-12-26 夕 傾きの直し方。手が実時間になり、expert の細かい直し（0.04rad から・0.7秒あれば動く）は山を揺らして human より積めなかった。EXL=1 で expert も human と同じ直し方
      const calm = mode === 'human' || process.env.EXL !== '0'   // 既定で expert も human と同じ直し方
      let wantX = s.tr.tx, wantH = 0.3
      if (tgt) {
        if (!plan.noise.has(tgt.id)) plan.noise.set(tgt.id, (mode === 'human' ? (Math.random() * 2 - 1) * 0.035 : 0) + (((tgt.id * 37) % 5) - 2) * 0.025)
        // 迎えに行く。傾いていたら高い側で受けて重さで戻す（lean>0 は左が下がっている＝右で受ける）
        const bal = Math.max(-0.1, Math.min(0.1, lean * (calm ? 0.3 : 0.6)))
        const off = bal + plan.noise.get(tgt.id) + (mode === 'expert' && process.env.LOWSPOT ? s.low * 0.5 : 0)
        wantX = tgt.x - off
        // 2026-12-26 夕 expert: 受けた直後は HOLD ミリ秒その場で待ってから次へ（human は 0.3 秒遅れで見ているので自然に待っている）。次が近くて間に合わない時は待たない
        const hold = mode === 'expert' ? Number(process.env.HOLD ?? 300) : 0
        if (hold && plan.lastId != null && plan.lastId !== tgt.id) { const need = Math.abs(wantX - s.tr.x) / 1.5 + 0.1 + hold / 1000; if (tgt.t / Math.max(0.3, s.st.ts || 1) > need) plan.holdUntil = Date.now() + hold }
        plan.lastId = tgt.id
        if (plan.holdUntil && Date.now() < plan.holdUntil) wantX = s.tr.tx
        // 受ける瞬間に下げる
        if (tgt.t < 0.25) wantH = 0.12
      }
      // 次の物まで間があり、傾いていたら下がった側へ動かして戻す（逆へ動かしても増えない）
      const th = calm ? 0.1 : 0.04
      // 2026-12-26 夕: 手は実時間で動くので、間があるかは実時間（物理時間 t ÷ スローの倍率）で見る（前は物理時間 0.6 / 0.4）
      if (!process.env.NOFIX && Math.abs(lean) > th && (!tgt || tgt.t / Math.max(0.3, s.st.ts || 1) > (calm ? 1.0 : 0.7))) {
        const sg = -Math.sign(lean)
        wantX = s.tr.x + sg * 0.25
        if (Math.abs(wantX) > 0.6) wantX = 0   // 端なら一度真ん中へ戻ってから
      }
      // 急に動かしすぎない（1回の指の動きはトレーの可動の 6% まで）
      const stepX = Number(process.env.STEP || 0.075) * (mode === 'expert' ? Number(process.env.EXSTEP || 1.6) : 1)   // 2026-12-26 夕 手が指どおりになったので指の速さが効く。EXSTEP で expert だけ速く
      // expert は指を滑らかに（残りの距離の SMOOTH 割合ずつ近づける＝止まる前にゆるめる）。急な止め・動き出しで山が崩れるのを避ける上手さ
      const sm = mode === 'expert' ? Number(process.env.SMOOTH ?? 0.45) : 0
      const dX = Math.max(-stepX, Math.min(stepX, (wantX - s.tr.tx) * (sm || 1))), dH = Math.max(-0.08, Math.min(0.08, wantH - s.tr.th))
      const px = dX * (W * 0.55) / (0.62 * 2), py = -dH * H * 0.35
      let nx = cx + px, ny = cy + py
      if (nx < 15 || nx > W - 15 || ny < 80 || ny > H - 15) { await p.mouse.up(); cx = W / 2; cy = H * 0.6; await p.mouse.move(cx, cy); await p.mouse.down(); nx = cx + px; ny = cy + py }
      await p.mouse.move(nx, ny); cx = nx; cy = ny
    }
    if (Date.now() - lastLog > 15000) { lastLog = Date.now(); process.stderr.write(`[${mode} ${seed}] ${((Date.now() - t0) / 1000).toFixed(0)}s wave=${s.st.wave + 1} cur=${s.st.cur} max=${s.st.max} miss=${s.st.misses}\n`) }
    if (!plan.shot && Date.now() - t0 > 14000 && run === 0) { plan.shot = 1; await p.screenshot({ path: `shots/bot-${engN}-${mode}-play.png` }) }
    await p.waitForTimeout(40)
  }
  await p.mouse.up()
  await p.waitForTimeout(3600)
  const fin = await p.evaluate(() => ({ ...window.tray.state(), leanMax: window.tray.G.leanMaxSeen, cushionN: window.tray.G.P.cushionN || 0, snapN: window.tray.G.P.snap?.items.length || 0, fellOff: window.tray.G.P.missLog.filter(m => m.ever).length, neverCaught: window.tray.G.P.missLog.filter(m => !m.ever).length, touchedNever: window.tray.G.P.missLog.filter(m => !m.ever && m.touched).length, missLog: window.tray.G.P.missLog, title: document.getElementById('sTitle')?.textContent, resN: document.getElementById('rN')?.textContent }))
  const r = { engine: engN, mode, seed, max: fin.max, waves: fin.wave + 1, misses: fin.misses, grace: fin.grace, caught: fin.caught, saved: fin.saved, encountered: fin.encountered, sec: Math.round((Date.now() - t0) / 1000), fpsMin: Math.round(fpsMin), snapN: fin.snapN, fellOff: fin.fellOff, touchedNever: fin.touchedNever, cushionN: fin.cushionN, leanMax: Math.round((fin.leanMax || 0) * 573) / 10, never: fin.neverCaught, resN: fin.resN, title: fin.title, mode_end: fin.mode, errs: errs.slice(0, 3) }
  if (process.env.MISSLOG) r.missLog = fin.missLog
  results.push(r); console.log(JSON.stringify(r))
  if (run === 0) await p.screenshot({ path: `shots/bot-${engN}-${mode}-result.png` })
  await ctx.close()
}
writeFileSync(new URL(`../tmp-bot-${engN}-${mode}.json`, import.meta.url), JSON.stringify(results, null, 1))
await b.close(); srv.kill()
