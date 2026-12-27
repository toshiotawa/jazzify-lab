(() => {
  'use strict'
  const { parseNote, matches, advance, detector, balloons, instruments, targets } = globalThis.BalloonRules
  const byId = id => document.getElementById(id)
  const stage = byId('stage'), template = byId('piece')
  const start = byId('start'), status = byId('status'), close = byId('close')
  const pause = byId('pause'), config = byId('config')
  const clock = byId('clock'), scoreLabel = byId('score')
  const transpose = byId('transpose'), octaves = byId('octaves')
  const result = byId('result'), promo = byId('promo')
  const params = new URLSearchParams(location.search)
  const mode = ['practice', 'challenge'].includes(params.get('mode')) ? params.get('mode') : 'demo'
  const demo = mode === 'demo', practice = mode === 'practice'
  const seconds = practice ? Infinity : demo ? 60 : Math.min(3600, Math.max(1, Math.floor(Number(params.get('seconds')) || 60)))
  const custom = (params.get('notes') || '').split(',', 128).map(parseNote).filter(note => note && /[3-6]$/.test(note.label))
  const categories = { white: '臨時記号なし', black: '臨時記号あり', mixed: '混合' }
  const key = params.get('category')
  const category = demo ? 'demo' : Object.hasOwn(categories, key) ? key : null
  const random = !demo && params.get('order') === 'random'
  const selector = byId('instrument')
  const preview = byId('preview')
  const initial = instruments.find(item => item.id === params.get('instrument')) ||
    instruments.find(item => item.id === 'flute')
  let instrument = category ? initial : null
  let notes = custom
  let welcome = Boolean(category)
  close.hidden = demo
  byId('instrumentRow').hidden = !category
  if (instrument) {
    for (const item of instruments) selector.add(new Option(item.label.split(' in ')[0].replace('単音楽器（コンサートキー）', 'その他の単音楽器').replace('ピアノ / キーボード', 'ピアノ・鍵盤'), item.id))
    selector.value = instrument.id
    transpose.value = String(instrument.transpose)
    notes = targets(instrument, category, custom)
  } else {
    transpose.value = params.get('transpose') || '0'
    if (!transpose.value) transpose.value = '0'
  }
  octaves.checked = demo || params.get('octaves') !== '0'

  function describeSetup() {
    if (!category) return
    const choice = instruments[selector.selectedIndex]
    const pool = targets(choice, category, custom)
    const shift = Number(transpose.value)
    const flat = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']
    const sounding = n => flat[(n.midi + shift) % 12] + (Math.floor((n.midi + shift) / 12) - 1)
    byId('apply').disabled = !pool.length
    byId('type').textContent = demo ? '60秒チャレンジ' :
      categories[category] + ' ・ ' + (practice ? '練習' : '本番 ' + seconds + '秒')
    byId('written').textContent = !pool.length ? '音域内に出題できる音がありません' :
      demo ? pool.map(n => n.label).join('  ') : pool[0].label + ' 〜 ' + pool.at(-1).label + '（' + pool.length + '音）'
    byId('concert').textContent = !pool.length ? '' : demo ?
      '実音　' + pool.map(sounding).join('  ') :
      '実音　' + sounding(pool[0]) + ' 〜 ' + sounding(pool.at(-1)) +
      (category === 'white' ? ' ・ ' + flat[(shift + 36) % 12] + 'メジャー' : '')
  }

  selector.onchange = () => {
    transpose.value = String(instruments[selector.selectedIndex].transpose)
    describeSetup()
  }
  transpose.onchange = describeSetup

  function openSettings() {
    byId('welcome').hidden = !welcome
    byId('configTitle').textContent = welcome ? '風船ロングトーン' : '設定'
    byId('exitSetup').hidden = !welcome || demo
    byId('apply').textContent = welcome ? 'マイクでスタート' : '閉じる'
    byId('octaveRow').hidden = welcome
    selector.disabled = running
    preview.hidden = !category
    describeSetup()
    config.showModal()
  }

  let pausedAt, resumeAfterConfig
  let score, current, previous, progress, lastClock, transitionUntil
  let frame, startedAt, lastSample, lastState, runId = 0
  let stream, audio, analyser, buffer, detect, running = false

  function notify(type, payload = {}) {
    if (demo) return
    const event = { type: 'balloon:' + type, ...payload }
    if (parent !== window) parent.postMessage(event, location.origin)
    window.webkit?.messageHandlers?.balloon?.postMessage(event)
  }

  function drawNote(el, note) {
    el.querySelector('strong').textContent = note.label
    const bass = instrument && instrument.clef !== 'grand' ? instrument.clef === 'bass' : note.step < 0
    el.querySelector('.treble').style.display = bass ? 'none' : ''
    el.querySelector('.bass').style.display = bass ? '' : 'none'
    const mark = el.querySelector('.high')
    let y = (bass ? 20 : 80) - note.step * 5
    let shift = 0
    while (y < -5) { y += 35; shift++ }
    while (y > 105) { y -= 35; shift-- }
    mark.textContent = shift === 0 ? '' : shift > 1 ? '15ma' : shift < -1 ? '15mb' : shift > 0 ? '8va' : '8vb'
    mark.setAttribute('x', '42')
    mark.setAttribute('y', shift > 0 ? '17' : '92')
    const margin = Math.max(0, 12 - y, y - 88)
    if (margin) el.querySelector('.sheet svg').setAttribute('viewBox', '0 ' + -margin + ' 110 ' + (100 + 2 * margin))
    el.querySelector('.note').setAttribute('transform', 'translate(76 ' + y + ')')
    el.querySelector('.stem').setAttribute('d', y > 50 ? 'M6 0v-31' : 'M-6 0v31')
    el.querySelector('.accidental').textContent = note.accidental
    let lines = ''
    for (let i = 20; i >= y; i -= 10) lines += 'M65 ' + i + 'h22'
    for (let i = 80; i <= y; i += 10) lines += 'M65 ' + i + 'h22'
    el.querySelector('.ledger').setAttribute('d', lines)
  }

  // The first breath unfolds the rubber. Once taut, only scale changes.
  const limp = [127,224,117,194,131,160,147,123,78,116,85,64,94,14,220,29,207,89,194,136,209,143,187,178,176,198,164,223,150,229]
  const full = [132,229,107.25,214.25,87,191.5,66.75,168.75,51,138,51,106,51,-24,249,-24,249,106,249,170,186,229,150,229]
  function inflate(item, fraction) {
    const { skin, rubber, shine, balloon } = item
    const width = .26 + (balloon.scale - .26) * fraction
    const height = .39 + (balloon.scale - .39) * fraction
    skin.style.transform = 'scale(' + width + ',' + height + ')'
    if (fraction > .33 && item.taut) return
    const stretch = Math.min(1, fraction / .33)
    let path = 'M150 229C'
    for (let i = 0; i < limp.length; i++) {
      path += (limp[i] + (full[i] - limp[i]) * stretch).toFixed(1) + ' '
    }
    rubber.setAttribute('d', path + 'Z')
    shine.style.opacity = stretch
    item.taut = stretch === 1
  }

  function piece() {
    const note = notes[random ? Math.floor(Math.random() * notes.length) : score % notes.length]
    const balloon = balloons[score % balloons.length]
    const el = template.content.firstElementChild.cloneNode(true)
    drawNote(el, note)
    for (const property of ['light', 'base', 'dark']) el.style.setProperty('--' + property, balloon[property])
    // Adjacent pieces coexist during a slide. SVG paint servers need distinct IDs.
    for (const id of ['rubber', 'rim', 'body']) {
      el.querySelector('#' + id).id = id + score
      if (id === 'body') el.querySelector('use').setAttribute('href', '#' + id + score)
      else el.querySelector('[fill="url(#' + id + ')"]').setAttribute('fill', 'url(#' + id + score + ')')
    }
    const magic = el.querySelector('.magic')
    for (let i = 0; i < 12; i++) {
      const star = document.createElement('i')
      const angle = Math.PI * i / 6
      star.style.left = 44 + 42 * Math.cos(angle) + '%'
      star.style.top = 43 + 44 * Math.sin(angle) + '%'
      star.style.animationDelay = -i * .63 + 's'
      magic.append(star)
    }
    stage.append(el)
    const item = { note, balloon, el, skin: el.querySelector('.skin'), rubber: el.querySelector('#body' + score), shine: el.querySelector('.shine') }
    inflate(item, 0)
    return item
  }

  function updateClock(value) {
    if (value === lastClock) return
    lastClock = value
    clock.textContent = Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0')
  }

  function cue(state) {
    if (lastState === state) return
    lastState = state
    const { note, balloon } = current
    current.el.classList.toggle('good', state === 'good')
    status.textContent = state === 'wrong' ? '音を合わせよう　' + note.label :
      state === 'good' ? 'そのままキープ！' :
      note.label + ' を ' + balloon.seconds + '秒、伸ばそう'
  }

  function reset() {
    stage.classList.remove('paused')
    previous?.el.remove()
    current?.el.remove()
    previous = null
    progress = score = transitionUntil = 0
    scoreLabel.textContent = '0'
    current = piece()
    lastState = null
    cue('silent')
    updateClock(practice ? 0 : seconds)
    pause.hidden = true
    pause.textContent = '一時停止'
    pausedAt = null
    start.textContent = 'マイクでスタート'
    start.disabled = false
    document.body.classList.remove('playing')
  }

  function complete(now) {
    scoreLabel.textContent = String(++score)
    previous = current
    previous.el.classList.add('done')
    current = piece()
    current.el.classList.add('incoming')
    progress = 0
    transitionUntil = now + 710
    lastState = null
    status.textContent = 'できた！'
  }

  // AnalyserNode exposes no data event. Sample only during play, capped
  // near 30 Hz, with wall-clock timing independent of rendering frequency.
  function tick(now) {
    if (!running) return
    frame = requestAnimationFrame(tick)
    if (now - lastSample < 31) return
    const elapsed = (now - startedAt) / 1000
    const dt = Math.min(.1, (Math.min(now, startedAt + seconds * 1000) - lastSample) / 1000)
    lastSample = now
    updateClock(practice ? Math.floor(elapsed) : Math.max(0, Math.ceil(seconds - elapsed)))
    if (now >= transitionUntil) {
      if (previous) {
        previous.el.remove()
        previous = null
        current.el.classList.remove('incoming')
      }
      analyser.getFloatTimeDomainData(buffer)
      const pitch = audio.state === 'running' ? detect(buffer) : null
      const correct = matches(pitch, current.note.midi, Number(transpose.value), octaves.checked)
      cue(correct ? 'good' : pitch === null ? 'silent' : 'wrong')
      const { seconds: duration } = current.balloon
      const value = advance(progress, dt, correct, duration)
      if (value !== progress) {
        progress = value
        inflate(current, progress / duration)
        if (value === duration) complete(now)
      }
    }
    if (!practice && elapsed >= seconds) finish(true)
  }

  function stop() {
    runId++
    running = false
    cancelAnimationFrame(frame)
    stream?.getTracks().forEach(track => track.stop())
    if (audio && audio.state !== 'closed') void audio.close()
    stream = audio = analyser = buffer = detect = null
  }

  async function begin() {
    const id = ++runId
    start.disabled = true
    status.textContent = 'マイクを準備中…'
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unavailable')
      audio = new AudioContext()
      const ready = audio.resume()
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      if (id !== runId) {
        mic.getTracks().forEach(track => track.stop())
        return
      }
      stream = mic
      await ready
      if (id !== runId) return
      analyser = audio.createAnalyser()
      analyser.fftSize = audio.sampleRate > 80000 ? 8192 : 4096
      buffer = new Float32Array(analyser.fftSize)
      detect = detector(audio.sampleRate, buffer.length)
      audio.createMediaStreamSource(stream).connect(analyser)
      mic.getAudioTracks()[0].addEventListener('ended', () => {
        if (id !== runId) return
        stop()
        reset()
        status.textContent = 'マイクの接続が切れました。再接続してください。'
      }, { once: true })
      lastState = null
      cue('silent')
      running = true
      start.disabled = false
      pause.hidden = false
      start.textContent = mode === 'challenge' ? '中断する（記録なし）' : '終了する'
      document.body.classList.add('playing')
      startedAt = lastSample = performance.now()
      frame = requestAnimationFrame(tick)
    } catch (error) {
      if (id !== runId) return
      stop()
      start.disabled = false
      status.textContent = error.message === 'unavailable' ? 'マイクに対応したブラウザでHTTPSから開いてください。' :
        error.name === 'NotAllowedError' ? 'マイクへのアクセスを許可して再試行してください。' :
        'マイクを開始できません。接続を確認してください。'
    }
  }

  function finish(timedOut = false) {
    if (!running) return
    stop()
    byId('total').textContent = score + ' 個'
    byId('message').textContent = score >= 10 ? 'よっ風船大職人！' :
      score >= 6 ? 'いい響き！空まで届け！' :
      score >= 1 ? '風船がふくらんだ！' : 'まずは青をひとつ！'
    result.showModal()
    if (practice || timedOut) notify('result', { score, mode, playId: Date.now() + '-' + runId })
  }

  function togglePause() {
    if (!running) return
    const now = performance.now()
    if (pausedAt === null) {
      cancelAnimationFrame(frame)
      pausedAt = now
      pause.textContent = '再開'
      status.textContent = '一時停止中'
      current.el.classList.remove('good')
      stage.classList.add('paused')
      void audio.suspend()
    } else {
      startedAt += now - pausedAt
      transitionUntil += now - pausedAt
      pausedAt = null
      lastSample = now
      lastState = null
      pause.textContent = '一時停止'
      stage.classList.remove('paused')
      void audio.resume()
      frame = requestAnimationFrame(tick)
    }
  }

  pause.onclick = togglePause
  byId('settings').onclick = () => {
    resumeAfterConfig = running && pausedAt === null
    if (resumeAfterConfig) togglePause()
    openSettings()
  }
  byId('exitSetup').onclick = close.onclick = () => { stop(); notify('close') }
  config.oncancel = event => {
    if (welcome) {
      event.preventDefault()
      if (!demo) close.click()
    } else if (instrument) selector.value = instrument.id
  }
  byId('apply').onclick = () => {
    if (category && !running) {
      instrument = instruments[selector.selectedIndex]
      notes = targets(instrument, category, custom)
      reset()
    }
    config.close()
    if (welcome) {
      welcome = false
      void begin()
    }
  }
  config.onclose = () => { if (resumeAfterConfig && pausedAt !== null) togglePause() }
  start.onclick = () => running ? finish() : begin()
  result.oncancel = event => event.preventDefault()
  byId('retry').onclick = () => { result.close(); reset(); void begin() }
  byId('next').onclick = () => demo ? promo.showModal() : notify('close')
  byId('back').onclick = () => promo.close()
  byId('share').onclick = () => {
    const text = '風船ロングトーンで風船を' + score + '個ふくらませました！ #Jazzify https://jazzify.jp/games/balloon/'
    if (demo) window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text), '_blank', 'noopener')
    else notify('share', { text })
  }
  window.addEventListener('pagehide', stop)
  window.addEventListener('pageshow', event => { if (event.persisted) reset() })
  if (!category && !notes.length) {
    start.disabled = true
    byId('settings').hidden = true
    status.textContent = '出題する音がありません。課題の設定を確認してください。'
    return
  }
  if (notes.length) reset()
  if (welcome) openSettings()
})()
