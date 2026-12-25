// 日本語・英語。画面の文は data-i（本文）・data-ia（aria-label）で鍵を引く
export const LANGS = ['ja', 'en']
const touch = matchMedia('(pointer: coarse)').matches
const D = {
  kicker: { ja: 'なんでみんな滑るんだよ', en: 'WHY IS EVERYONE SLIPPING?' },
  tagline: { ja: '飛んでくる食べ物をトレーでキャッチ。<br>落とさずに何個積み上げられる？', en: 'Catch the flying food on your tray.<br>How many can you stack?' },
  loading: { ja: '学食、本日も営業中', en: 'Cafeteria is open' },
  start: { ja: 'はじめる', en: 'Start' },
  how: { ja: '遊び方', en: 'How to play' },
  sound: { ja: '音', en: 'Sound' },
  lang: { ja: '言語', en: 'Language' },
  next: { ja: '次へ', en: 'Next' },
  go: { ja: 'トレーを持つ', en: 'Grab the tray' },
  best: { ja: '自己ベスト', en: 'Best' },
  memo: { ja: '学食のおしらせ', en: 'Cafeteria notice' },
  h1a: touch ? { ja: '<b>指を左右・上下に動かす</b>と、トレーがついてくる', en: '<b>Slide your finger</b> left, right, up and down to move the tray' } : { ja: '<b>マウスを動かす</b>（ドラッグでも）と、トレーがついてくる', en: '<b>Move the mouse</b> (or drag) to move the tray' },
  h1b: { ja: '誰かが滑ったら時間がゆっくりに。物はあちこちへ飛ぶ。<b>落ちる所へ迎えに行って</b>受け止める', en: 'When someone slips, time slows and things fly everywhere. <b>Get under each one</b> and catch it' },
  h2a: { ja: '端で受けるとトレーが<b>傾き</b>、放っておくと傾きが増えて崩れる。<b>下がった側へ動かす</b>と水平に戻る', en: 'Catch off-center and the tray <b>tilts</b>, and keeps tilting if you leave it. <b>Move toward the low side</b> to level it' },
  h2b: { ja: '急に動かすと上の物が滑る。受ける瞬間に<b>少し下げる</b>と跳ねにくい', en: 'Sudden moves make the top slide. <b>Lower the tray</b> as things land so they do not bounce off' },
  h3a: { ja: '床に落とすと<b>ミス</b>。<b>{n}回</b>落としたら終わり（1人目の分は数えない）', en: 'Dropping something on the floor is a <b>miss</b>. <b>{n} misses</b> and it is over (the first person does not count)' },
  h3b: { ja: '記録は<b>同時に積めた最高の数</b>。その瞬間のトレーが結果に残る', en: 'Your score is the <b>most items stacked at once</b>. That exact tray is saved' },
  stack: { ja: '積載', en: 'Stacked' },
  hi: { ja: '最高', en: 'Max' },
  dragHint: touch ? { ja: '指で動かす', en: 'Slide to move' } : { ja: 'マウスで動かす', en: 'Move the mouse' },
  resLabel: { ja: '最高積載記録', en: 'Most stacked at once' },
  unit: { ja: '個', en: '' },
  again: { ja: 'もう一回', en: 'Play again' },
  replay: { ja: 'リプレイ', en: 'Replay' },
  shareImg: { ja: '画像で自慢', en: 'Share image' },
  toResult: { ja: '結果へ', en: 'Results' },
  sSaved: { ja: '救った人', en: 'Saved' },
  sMet: { ja: '出会った人', en: 'Met' },
  sFull: { ja: '完璧に救えた', en: 'Perfect saves' },
  sCaught: { ja: '累計キャッチ', en: 'Total caught' },
  sWeight: { ja: '最大積載重量', en: 'Max weight' },
  sHeight: { ja: '最大の高さ', en: 'Max height' },
  sTitle: { ja: '称号', en: 'Title' },
  newBest: { ja: '自己ベスト更新', en: 'New best' },
  rotHint: { ja: '指で回して見られます', en: 'Drag to rotate' },
  site: { ja: 'ひまつぶし横丁', en: 'Himatsubushi Yokocho' },
  shareText: { ja: '食堂でトレーに{n}個積み上げた。\nこれ以上積める人いる？', en: 'I stacked {n} items on a single cafeteria tray.\nCan you beat my record?' },
  by: { ja: '作 @ktomo_dev', en: 'by @ktomo_dev' },
  ppl: { ja: '{n}人', en: '{n}' },
  replayNote: { ja: '最後の{s}秒を通常の速さで', en: 'Last {s} s at real speed' },
  close: { ja: '閉じる', en: 'Close' },
}
export const TITLES = [
  [30, { ja: '配膳の神', en: 'God of Serving' }],
  [25, { ja: '物理法則への挑戦者', en: 'Defier of Physics' }],
  [20, { ja: '人間フォークリフト', en: 'Human Forklift' }],
  [16, { ja: 'トレーの魔術師', en: 'Tray Wizard' }],
  [12, { ja: '配膳の達人', en: 'Serving Master' }],
  [8, { ja: '学食の救世主', en: 'Cafeteria Savior' }],
  [4, { ja: '反射神経のいい一般人', en: 'Quick Bystander' }],
  [1, { ja: '普通の人', en: 'Ordinary Person' }],
  [0, { ja: 'トレーを持っただけの人', en: 'Just Holding a Tray' }],
]
let L = (localStorage.getItem('trayhero.lang') || (navigator.language || 'ja')).slice(0, 2)
if (!LANGS.includes(L)) L = 'en'
const subs = []
export const lang = () => L
export function setLang(l) { L = l; localStorage.setItem('trayhero.lang', l); document.documentElement.lang = l; apply(); subs.forEach(f => f(l)) }
export const onLang = f => subs.push(f)
export function t(k, vars) { let s = (D[k] && (D[k][L] ?? D[k].ja)) ?? k; if (vars) for (const v in vars) s = s.replaceAll('{' + v + '}', vars[v]); return s }
export function apply(vars) {
  document.documentElement.lang = L
  document.querySelectorAll('[data-i]').forEach(e => { e.innerHTML = t(e.dataset.i, vars) })
  document.querySelectorAll('[data-ia]').forEach(e => e.setAttribute('aria-label', t(e.dataset.ia)))
}
export const titleFor = n => { for (const [k, v] of TITLES) if (n >= k) return v[L] ?? v.ja; return '' }
