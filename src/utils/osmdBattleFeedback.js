// Loaded as a classic script in WKWebView and a side-effect import in Vite.
// Keep OSMD 1.9 / VexFlow SVG details here, outside either platform's audio clock.
(() => {
  // The same OSMD instance can be rebound on retries. A new render creates
  // a new instance, so old references can be collected with the evicted slot.
  const indexes = new WeakMap();
  const green = '#4ADE80';
  const frames = [{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }];
  const position = (part, staff, measure, beat) =>
    [part, staff, measure, Math.round(beat * 10000)].join('/');

  function indexScore(osmd) {
    const cached = indexes.get(osmd);
    if (cached) return cached;
    const index = new Map();
    const parts = osmd.Sheet?.Instruments ?? [];
    const rows = osmd.GraphicSheet?.MeasureList ?? [];
    for (let i = 0; i < rows.length; i += 1) {
      for (const measure of rows[i] ?? []) {
        const staff = measure?.ParentStaff;
        const part = staff?.ParentInstrument;
        const partIndex = parts.indexOf(part);
        const staffNumber = (part?.Staves?.indexOf(staff) ?? -1) + 1;
        if (partIndex < 0 || !staffNumber) continue;
        const number = measure.MeasureNumber > 0 ? measure.MeasureNumber : i + 1;
        for (const entry of measure.staffEntries ?? []) {
          const time = entry.relInMeasureTimestamp?.RealValue;
          if (!Number.isFinite(time)) continue;
          const key = position(partIndex, staffNumber, number, 1 + 4 * time);
          for (const voice of entry.graphicalVoiceEntries ?? []) {
            const notes = (voice.notes ?? []).filter(note => {
              const source = note.sourceNote;
              return source?.Pitch && source.PrintObject !== false && !source.IsGraceNote &&
                (!source.NoteTie || source.NoteTie.StartNote === source);
            });
            if (!notes.length) continue;
            const voiceId = notes[0].sourceNote.ParentVoiceEntry?.ParentVoice?.VoiceId;
            if (voiceId === 4) continue;
            const candidates = index.get(key) ?? [];
            candidates.push({ voiceId, notes });
            index.set(key, candidates);
          }
        }
      }
    }
    indexes.set(osmd, index);
    return index;
  }

  function collectGlyphs(notes) {
    const first = notes[0];
    const group = first.getSVGGElement?.();
    if (!group || notes.some(note => note.getSVGGElement?.() !== group)) return null;
    const allHeads = group.querySelectorAll('.vf-notehead');
    const heads = [];
    const colors = [];
    function collect(root, attribute) {
      if (!root) return;
      const paths = root.matches('path') ? [root] : root.querySelectorAll('path');
      for (const path of paths) {
        const original = path.getAttribute(attribute);
        if (original !== 'none') colors.push({ path, attribute, original });
      }
    }
    for (const note of notes) {
      const head = allHeads[note.vfnoteIndex];
      if (!head || heads.includes(head)) return null;
      heads.push(head);
      collect(head, 'fill');
    }
    if (heads.length === allHeads.length) {
      // Beamed stems are separate SVG groups. Never color the shared beam.
      const stem = group.querySelector('.vf-stem') ?? first.getStemSVG?.();
      if (stem && stem.ownerSVGElement === group.ownerSVGElement) collect(stem, 'stroke');
      collect(group.querySelector('.vf-flag'), 'fill');
    }
    return { heads, colors };
  }

  window.createOsmdBattleFeedback = osmd => {
    const targets = new Map();
    const active = new Set();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    function forget() {
      active.delete(this);
    }
    function stop() {
      for (const animation of active) animation.cancel();
      active.clear();
    }
    function reset() {
      stop();
      for (const target of targets.values()) {
        if (!target.completed) continue;
        for (const { path, attribute, original } of target.colors) {
          if (original === null) path.removeAttribute(attribute);
          else path.setAttribute(attribute, original);
        }
      }
      targets.clear();
    }
    return {
      bind(descriptors) {
        reset();
        if (!descriptors.length) return;
        const index = indexScore(osmd);
        const owners = new Map();
        for (const item of descriptors) {
          const key = position(item.partIndex, item.staff, item.measureNumber, item.beatStartInMeasure);
          const candidates = index.get(key)?.filter(candidate =>
            (item.voice == null || candidate.voiceId === item.voice) &&
            candidate.notes.length === item.count);
          if (candidates?.length !== 1) continue;
          const candidate = candidates[0];
          const { notes } = candidate;
          // Two targets claiming the same attack are ambiguous. Skip both.
          if (owners.has(notes)) {
            targets.delete(owners.get(notes));
            continue;
          }
          owners.set(notes, item.id);
          candidate.glyphs ??= collectGlyphs(notes);
          if (candidate.glyphs) {
            targets.set(item.id, { ...candidate.glyphs, completed: false, pulsed: false });
          }
        }
      },
      hit(id) {
        const target = targets.get(id);
        if (!target || target.completed) return;
        target.completed = true;
        for (const { path, attribute } of target.colors) path.setAttribute(attribute, green);
      },
      pulse(id, durationMs) {
        const target = targets.get(id);
        if (!target || target.completed || target.pulsed || durationMs <= 0) return;
        target.pulsed = true;
        if (reduce?.matches || document.hidden) return;
        for (const head of target.heads) {
          if (!head.animate) continue;
          head.style.transformBox = 'fill-box';
          head.style.transformOrigin = 'center';
          const animation = head.animate(frames, Math.min(100, durationMs));
          active.add(animation);
          animation.onfinish = forget;
          animation.oncancel = forget;
        }
      },
      stop,
      reset,
    };
  };
})();
