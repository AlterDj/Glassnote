/** Neat writing, write as letters, hold to snap and long press to select. */
import { type Patch } from '../history';
import { type CancelReason } from '../input/arbiter';
import {
  applyTransform,
  IDENTITY,
  isIdentity,
  NEAT,
  polishLine,
  smoothStroke,
  transformMetrics,
  wordMetrics,
  WORD_PAUSE_MS,
  type FinishedWord,
} from '../ink/neaten';
import { readWord, type Reading } from '../letters/recognize';
import { canTypeset, typesetWord } from '../letters/typeset';
import { PENS } from '../pens';
import { recognizeShape } from '../shapes/recognize';
import { type StrokeElement } from '../types';
import { screenToWorld } from '../viewport';
import { type LetterLine, newLetterLine, PRESS_MS, PRESS_SLOP, easeOutCubic } from './shared';
import { ZoomWritingPart } from './zoomWriting';

export abstract class WritingPart extends ZoomWritingPart {
  // ── Neat writing ────────────────────────────────────────────────────────────

  /**
   * A writing stroke lifts while neat writing or letters (or both) are on. With neat
   * writing it settles into a smooth line; either way it may finish the word before it.
   */
  protected addWritingStroke(live: StrokeElement): void {
    let done = this.anchorStroke(live);
    if (this.neat !== 'off') {
      this.lastEvent = 'neat stroke';
      const { from, to } = smoothStroke(live.points, this.neat, this.inkZoom());
      done = { ...done, points: to };
      this.commit(this.addStroke(done));
      this.tween([{ from, to: done }], 110);
    } else {
      this.lastEvent = this.letters.on ? 'letter stroke' : 'lined stroke';
      this.commit(this.addStroke(done));
    }
    const finished = this.words.add({ id: done.id, points: done.points, t: performance.now() });
    if (finished) this.finishWord(finished);
    this.wordTimer = setTimeout(this.onWordPause, WORD_PAUSE_MS);
  }

  /** The pen has rested long enough: the word in progress is done. */
  protected onWordPause = (): void => {
    if (this.busy()) return;
    const finished = this.words.finishPending();
    if (finished) this.finishWord(finished);
  };

  /** A word is finished: read it into letters, or just tidy it. */
  protected finishWord(word: FinishedWord): void {
    if (this.letters.on) this.convertWord(word);
    else this.polishWord(word);
  }

  // ── Write as letters ────────────────────────────────────────────────────────

  /**
   * Sends a finished word to be read, in every chosen language at once. Readings are
   * placed in writing order. When one comes back and the word is still exactly as it was,
   * its ink is swapped for the same word in the handwriting font, as one undo step.
   */
  protected convertWord(word: FinishedWord): void {
    this.finishTweens(word.ids);
    const els = word.ids.map((id) => this.scene.byId(id));
    if (els.some((el) => el?.type !== 'stroke')) return;
    const strokes = els as StrokeElement[];
    if (word.line.length === 0) this.letterLine = newLetterLine();
    const line = this.letterLine;
    const { langs, prefer, style, myWords } = this.letters;
    const reading = readWord(
      strokes.map((el) => el.points),
      {
        langs,
        prefer: line.lang ?? prefer,
        myWords,
        context: line.texts.join(' '),
        zoom: this.camera.zoom,
        accept: (text) => canTypeset(text, style),
      },
    );
    this.letterQueue = this.letterQueue
      .then(() => reading)
      .then((r) => this.placeWord(word, strokes, line, r))
      .catch((err) => console.error('Could not place the letters', err));
  }

  /**
   * Draws a read word in place of its ink. With neat writing on, the letters also move
   * towards the line: its level (or the rule), its letter size and its word spacing.
   */
  protected placeWord(word: FinishedWord, strokes: StrokeElement[], line: LetterLine, reading: Reading | null): void {
    // Erased, moved or undone while it was being read: leave things as they are.
    if (!this.letters.on || strokes.some((el) => this.scene.byId(el.id) !== el)) return;
    if (!reading) {
      if (!this.lettersWarned) {
        this.lettersWarned = true;
        this.request('letters-offline');
      }
      // Unread words still get tidied when neat writing is on.
      this.polishWord(word);
      return;
    }
    // Written in a table cell: the word becomes the cell's text.
    if (strokes[0].anchor) {
      this.wordIntoCell(word, strokes, reading.text);
      return;
    }

    const m = wordMetrics(strokes.map((el) => el.points));
    const k = this.neat === 'off' ? 0 : NEAT.levels[this.neat].k;
    const placed = line === this.letterLine ? line.words : [];
    const median = (v: number[]) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
    let xHeight = m.xHeight;
    let baseline = m.baseline;
    let x = m.minX;
    if (placed.length) {
      const lineX = median(placed.map((w) => w.xHeight));
      const lineBase = median(placed.map((w) => w.baseline));
      const onRule = this.ruleAt(m.minX, lineBase);
      const target = onRule && (k || this.linesOn()) ? onRule(lineBase) : lineBase;
      xHeight = Math.min(xHeight * 1.18, Math.max(xHeight * 0.85, xHeight + k * (lineX - xHeight)));
      baseline += (k || (this.linesOn() ? 1 : 0)) * (target - baseline);
      const prev = placed[placed.length - 1];
      const gaps = placed.slice(1).map((w, i) => w.minX - placed[i].maxX);
      const minGap = xHeight * 0.45;
      if (gaps.length && k) x += k * (prev.maxX + Math.max(minGap, median(gaps)) - x);
      x = Math.max(x, prev.maxX + minGap);
    } else if (k || this.linesOn()) {
      // The first word on a rule sets the line; it goes onto its rule.
      const onRule = this.ruleAt(m.minX, baseline);
      if (onRule) baseline = onRule(baseline);
    }

    const first = strokes[0];
    const letters = typesetWord(reading.text, {
      x,
      baseline,
      xHeight,
      style: this.letters.style,
      pen: first.pen,
      color: first.color,
      size: first.size,
      // As wide as it was written (at the size it is now drawn), leaning the same way.
      match: this.letters.matchStyle ? { slant: m.slant, width: (m.maxX - m.minX) * (xHeight / m.xHeight) } : undefined,
    });
    if (letters.length === 0) return;
    const patches: Patch[] = [];
    for (const el of strokes) {
      const removed = this.scene.remove(el);
      if (removed) patches.push(removed);
    }
    for (const el of letters) patches.push(this.scene.add(el));
    this.lastEvent = `letters (${reading.lang}): ${reading.text}`;
    this.commit(patches, true);
    this.reveal(letters, 240);

    const after = wordMetrics(letters.map((el) => el.points));
    this.words.settle(word.ids, after);
    if (line === this.letterLine) {
      line.texts.push(reading.text);
      line.lang = reading.lang;
      line.words.push({ baseline, xHeight, minX: after.minX, maxX: after.maxX });
    }
  }

  /** Let new strokes draw themselves in, all together, start to end. */
  protected reveal(els: StrokeElement[], ms: number): void {
    const start = performance.now();
    for (const el of els) {
      this.tweens.set(el.id, { from: null, to: el, start, ms });
      this.scene.replace(el, { ...el, points: el.points.slice(0, 6) });
    }
    if (this.tweens.size && !this.tweenRaf) this.tweenRaf = requestAnimationFrame(this.stepTweens);
  }

  /** A finished word eases onto its line, as one step that undo can take back. */
  protected polishWord(word: FinishedWord): void {
    if (this.neat === 'off' && !this.linesOn()) return;
    this.finishTweens(word.ids);
    const els = word.ids.map((id) => this.scene.byId(id));
    // Something in it was erased or changed meanwhile: leave it, and start afresh.
    if (els.some((el) => el?.type !== 'stroke')) {
      this.closeWords();
      return;
    }
    const strokes = els as StrokeElement[];
    const m = wordMetrics(strokes.map((el) => el.points));
    const rule = this.ruleAt(m.minX, m.baseline);
    let t;
    if (this.neat === 'off') {
      // Only onto the line: a word written near a rule settles its baseline on it.
      const target = rule ? rule(m.baseline) : m.baseline;
      const dy = target - m.baseline;
      t =
        Math.abs(dy) > 0.5 && Math.abs(dy) < m.xHeight * 1.2
          ? { ...IDENTITY, cx: m.cx, cy: m.cy, ty: Math.round(dy * 1000) / 1000 }
          : IDENTITY;
    } else {
      t = polishLine([...word.line, m], {
        level: this.neat,
        ruled: this.paper.pattern === 'ruled',
        rule: rule ?? undefined,
      });
    }
    if (isIdentity(t)) {
      this.words.settle(word.ids, m);
      return;
    }
    const moved = strokes.map((el) => ({ ...el, points: applyTransform(el.points, t) }));
    const patches = strokes.map((el, i) => this.scene.replace(el, moved[i])!);
    this.lastEvent = 'neat word';
    this.commit(patches, true);
    this.tween(
      strokes.map((el, i) => ({ from: el.points, to: moved[i] })),
      220,
    );
    this.words.settle(word.ids, transformMetrics(m, t));
  }

  /** Forget the line being written; the next stroke starts a new one. */
  protected closeWords(): void {
    clearTimeout(this.wordTimer);
    this.words.reset();
  }

  /** Ease strokes from their old points to where they now are. */
  protected tween(pairs: { from: number[]; to: StrokeElement }[], ms: number): void {
    const start = performance.now();
    for (const { from, to } of pairs) {
      if (from.length !== to.points.length) continue;
      this.tweens.set(to.id, { from, to, start, ms });
      this.scene.replace(to, { ...to, points: from });
    }
    if (this.tweens.size && !this.tweenRaf) this.tweenRaf = requestAnimationFrame(this.stepTweens);
  }

  protected stepTweens = (): void => {
    this.tweenRaf = 0;
    const now = performance.now();
    for (const [id, tw] of this.tweens) {
      const k = Math.min(1, (now - tw.start) / tw.ms);
      if (k >= 1) {
        this.scene.replace(tw.to, tw.to);
        this.tweens.delete(id);
        continue;
      }
      const e = easeOutCubic(k);
      const target = tw.to.points;
      const from = tw.from;
      const points = from
        ? from.map((v, i) => v + (target[i] - v) * e)
        : target.slice(0, Math.max(6, Math.round((target.length / 3) * e) * 3));
      this.scene.replace(tw.to, { ...tw.to, points });
    }
    this.sceneDirty = true;
    this.requestFrame();
    if (this.tweens.size) this.tweenRaf = requestAnimationFrame(this.stepTweens);
  };

  /** Put strokes that are still easing (these, or all) straight where they end up. */
  protected finishTweens(ids?: string[]): void {
    if (this.tweens.size === 0) return;
    for (const [id, tw] of this.tweens) {
      if (ids && !ids.includes(id)) continue;
      this.scene.replace(tw.to, tw.to);
      this.tweens.delete(id);
    }
    if (this.tweens.size === 0) {
      cancelAnimationFrame(this.tweenRaf);
      this.tweenRaf = 0;
    }
    this.sceneDirty = true;
    this.requestFrame();
  }

  protected strokeCancel(reason: CancelReason): void {
    this.clearTimers();
    // The touch was a pan or a palm, not the next letter: the word may still finish.
    if (this.words.pending) this.wordTimer = setTimeout(this.onWordPause, WORD_PAUSE_MS);
    this.report({ kind: 'end' });
    this.lastEvent = `cancelled (${reason})`;
    this.rulerDrag = null;
    this.handPan = null;
    if (this.laserLive) {
      // The touch was not a pointer after all: its trail goes at once.
      this.laser = this.laser.filter((trail) => trail !== this.laserLive);
      this.laserLive = null;
    }

    if (this.erasing) {
      // Holding the eraser still on one spot is deliberate; every other reason means the
      // touch was never meant to erase, so what it removed comes back.
      this.finishErase(reason === 'held');
      return;
    }

    if (this.colDrag) {
      const d = this.colDrag;
      this.colDrag = null;
      this.scene.replace(d.current, d.original);
      for (const ink of d.inkBefore) this.scene.replace(ink, ink);
      this.refreshFrame();
    }

    if (this.transforming) {
      const t = this.transforming;
      this.transforming = null;
      this.guides = [];
      if (t.added) t.current.forEach((el) => this.scene.remove(el));
      else t.current.forEach((el, i) => this.scene.replace(el, t.originals[i]));
      this.frame = t.frame0;
      this.sceneDirty = true;
      if (t.added) this.refreshFrame();
    }

    this.marquee = null;
    this.frameDraft = null;
    this.lasso = null;
    this.shapeDraft = null;
    this.live = null;
    this.builder = null;
    this.snapped = null;
    this.liveDirty = true;
    this.requestFrame();
  }

  protected clearTimers(): void {
    clearTimeout(this.holdTimer);
    clearTimeout(this.pressTimer);
  }

  // ── Hold to snap, long press to select ──────────────────────────────────────

  /** The pen has rested at the end of a stroke: tidy it into the shape it resembles. */
  protected onHold = (): void => {
    const live = this.live;
    if (!live || !this.builder || this.snapped || this.tool.type !== 'pen') return;
    const guess = recognizeShape(this.builder.points);
    if (!guess) return;
    if (Math.max(guess.w, guess.h) * this.camera.zoom < 40) return;

    if (guess.kind === 'line') {
      // A straight line keeps its pen, so pencil stays pencil and highlighter stays see-through.
      const dx = (Math.cos(guess.rotation) * guess.w) / 2;
      const dy = (Math.sin(guess.rotation) * guess.w) / 2;
      this.snapped = {
        ...live,
        points: [guess.cx - dx, guess.cy - dy, 0.5, guess.cx + dx, guess.cy + dy, 0.5],
      };
    } else if (!PENS[live.pen].tints) {
      this.snapped = {
        id: live.id,
        type: 'shape',
        kind: guess.kind,
        cx: guess.cx,
        cy: guess.cy,
        w: guess.w,
        h: guess.h,
        rotation: guess.rotation,
        apex: guess.apex,
        color: live.color,
        size: Math.max(1.5, live.size),
      };
    } else {
      return;
    }
    this.liveDirty = true;
    this.requestFrame();
  };

  protected armLongPress(): void {
    clearTimeout(this.pressTimer);
    this.pressTimer = setTimeout(this.onLongPress, PRESS_MS);
  }

  /** Pressing and holding on something selects it, whatever tool is in hand. */
  protected onLongPress = (): void => {
    if (this.arbiter.mode !== 'stroke' || this.arbiter.strokeTravel > PRESS_SLOP) return;
    const w = screenToWorld(this.camera, this.downX, this.downY);
    const hit = this.topmostAt(w.x, w.y);
    // Nothing there: offer to paste at that spot.
    // The stroke is kept going: a pen pausing before it writes must not lose its line. If
    // it lifts without moving, the dot goes and the menu stays; if it writes on, the menu goes.
    if (!hit) {
      this.pasteArmed = true;
      this.openMenu(this.downX, this.downY);
      return;
    }
    // Locked things, such as the pages of a document, are for writing on, not picking up.
    if (this.isLocked(hit)) return;
    this.arbiter.abandonStroke();
    this.lastEvent = 'long press';
    this.select([hit.id]);
    this.request('use-lasso');
    this.openMenu(this.downX, this.downY);
  };
}
