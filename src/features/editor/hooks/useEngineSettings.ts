import { useEffect, useRef } from 'react';
import type { Engine } from '@/engine/engine';
import { useHandwriting } from '@/features/handwriting';
import { browserLang, PALM_CONTACT, parseMyWords, useSettings } from '@/features/settings';
import { toolConfig, type ToolsState } from '../tools';

/**
 * The engine follows the toolbar and the settings: the tool in hand, snapping, palm
 * rejection, neat writing, Write as letters, gestures, text defaults and the pen.
 * `say` reports a change of what fingers do.
 */
export function useEngineSettings(engine: Engine, tools: ToolsState, say: (text: string, ms?: number) => void) {
  // The engine does whatever the toolbar currently has selected.
  useEffect(() => {
    engine.setTool(toolConfig(tools));
  }, [engine, tools]);

  const snap = useSettings((s) => s.snap ?? true);
  useEffect(() => engine.setSnapping(snap), [engine, snap]);
  const connect = !!tools.shapeStyle.connect;
  useEffect(() => engine.setConnecting(connect), [engine, connect]);
  const palm = useSettings((s) => s.palm);
  useEffect(() => engine.setPalmContact(PALM_CONTACT[palm]), [engine, palm]);
  const neat = useSettings((s) => s.neat);
  useEffect(() => engine.setNeat(neat), [engine, neat]);
  const letters = useSettings((s) => s.letters);
  const lettersLang = useSettings((s) => s.lettersLang);
  const letterStyle = useSettings((s) => s.letterStyle);
  const myWordsText = useSettings((s) => s.myWords);
  const matchStyle = useSettings((s) => s.matchStyle);
  const mineReady = useHandwriting((s) => s.ready);
  useEffect(
    () =>
      engine.setLetters({
        on: letters,
        langs: lettersLang === 'both' ? ['en', 'de'] : [lettersLang],
        prefer: lettersLang === 'both' ? browserLang() : lettersLang,
        // Mine needs the lowercase letters written; until then, print stands in.
        style: letterStyle === 'mine' && !mineReady ? 'print' : letterStyle,
        myWords: parseMyWords(myWordsText),
        matchStyle,
      }),
    [engine, letters, lettersLang, letterStyle, myWordsText, matchStyle, mineReady],
  );
  const threeFinger = useSettings((s) => s.threeFinger);
  const scribble = useSettings((s) => s.scribble);
  useEffect(() => engine.setGestures({ threeFinger, scribble }), [engine, threeFinger, scribble]);
  useEffect(
    () =>
      engine.setTextDefaults({
        fontSize: tools.textSize,
        font: tools.textFont,
        weight: tools.textWeight,
        color: tools.penColor,
      }),
    [engine, tools.textSize, tools.textFont, tools.textWeight, tools.penColor],
  );
  const stylusAuto = useSettings((s) => s.stylusAuto);
  const penSeen = useSettings((s) => s.penSeen);
  const barrelAction = useSettings((s) => s.barrelAction);
  const fingers = useSettings((s) => s.fingers);
  const penLift = useSettings((s) => s.penLift ?? 0.02);
  const fingersShown = useRef(fingers);
  useEffect(() => {
    if (fingersShown.current === fingers) return;
    fingersShown.current = fingers;
    if (fingers === 'pan') say('Fingers move the page; only the pen draws', 2500);
    else if (fingers === 'draw') say('Fingers draw too', 2500);
  }, [fingers]); // eslint-disable-line react-hooks/exhaustive-deps
  const eraserMode = tools.eraserMode;
  const eraserRadius = tools.eraserRadius;
  useEffect(
    () =>
      engine.setStylus({
        auto: stylusAuto,
        penSeen,
        barrel: barrelAction,
        eraser: { mode: eraserMode, radius: eraserRadius },
        fingers,
        liftAt: penLift,
      }),
    [engine, stylusAuto, penSeen, barrelAction, eraserMode, eraserRadius, fingers, penLift],
  );
}
