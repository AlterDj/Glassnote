import { useContext, useSyncExternalStore } from 'react';
import type { Engine, SelectionInfo } from '@/engine/engine';
import { CALLOUT_ICONS } from '@/engine/blocks';
import { SurfaceDark } from '@/components/ui/surface';
import type { SceneElement } from '@/engine/types';
import { IconAction } from '@/components/ui';
import {
  BackIcon,
  BackwardIcon,
  DuplicateIcon,
  ForwardIcon,
  FrontIcon,
  LockIcon,
  PasteIcon,
  TrashIcon,
  UnlockIcon,
} from '@/components/ui/icons';
import { StyleIcon, AlignIcon, DistributeIcon, FlipIcon, GroupIcon, TidyIcon, UngroupIcon } from './styleIcons';
import { ALIGNS } from './options';
import { Section } from './rows';
import type { Parts } from './StyleSections';
import { StyleSections } from './StyleSections';
import { FrameProps } from './FrameProps';
import { useFormatState } from './FormatBar';

export function SelectionProps({
  engine,
  selection,
  onExport,
}: {
  engine: Engine;
  selection: SelectionInfo;
  onExport?: () => void;
}) {
  const { style } = selection;
  const dark = useContext(SurfaceDark);
  // While typing, the paragraph options follow the caret, as the format bar does.
  const typing = useSyncExternalStore(engine.subscribe, () => engine.getState().typing);
  const writing = typing === 'text' || typing === 'sticky';
  const [format] = useFormatState(engine, writing);
  if (selection.frame && !selection.locked)
    return <FrameProps engine={engine} frame={selection.frame} onExport={onExport} />;
  if (selection.locked) {
    return (
      <Section label="Actions">
        <div className="icon-choice">
          <IconAction label="Unlock" icon={<UnlockIcon />} onPress={() => engine.setSelectionLocked(false)} />
        </div>
      </Section>
    );
  }
  const has = (k: SceneElement['type']) => style.types.includes(k);
  const closed = style.shapes.some((k) => k !== 'line' && k !== 'arrow');
  const lines = style.shapes.some((k) => k === 'line' || k === 'arrow');
  const roundable = style.shapes.some((k) => k !== 'line' && k !== 'arrow' && k !== 'ellipse') || has('image');
  const onlyShapes = style.types.every((k) => k === 'shape');
  const textual = has('text') || has('sticky') || has('table');
  return (
    <>
      <StyleSections
        look={
          writing
            ? {
                ...style,
                dark,
                block: format.block?.kind ?? null,
                calloutIcon: format.block?.kind === 'callout' ? (format.block.icon ?? CALLOUT_ICONS[0]) : undefined,
                calloutTone: format.block?.kind === 'callout' ? (format.block.tone ?? 'yellow') : undefined,
              }
            : { ...style, dark }
        }
        parts={{
          color:
            has('stroke') || has('shape') || has('text') || has('table')
              ? onlyShapes
                ? 'Stroke'
                : 'Colour'
              : undefined,
          noteColor: has('sticky'),
          fill: closed,
          shapeWidth: has('shape') && !has('stroke'),
          ink: has('stroke') && !has('shape'),
          dash: has('shape'),
          edges: roundable,
          heads: lines,
          route: lines,
          font: textual,
          textSize:
            style.types.length === 1
              ? ({ text: 'text', sticky: 'note', table: 'table' } as Record<string, Parts['textSize']>)[style.types[0]]
              : undefined,
          weight: (has('text') || has('sticky')) && !has('table'),
          marks: textual,
          blocks: (has('text') || has('sticky')) && !has('table'),
          align: (has('text') || has('sticky')) && !has('table'),
          valign: style.types.length === 1 && has('sticky'),
          noteSize: style.types.length === 1 && has('sticky'),
          opacity: true,
        }}
        apply={(p) => engine.setStyle(p)}
      />
      {(selection.units > 1 || selection.onPages) && (
        <Section label="Align">
          <div className="icon-choice">
            {ALIGNS.map(([how, label]) => (
              <IconAction
                key={how}
                label={label}
                icon={<AlignIcon how={how} />}
                onPress={() => engine.alignSelection(how)}
              />
            ))}
          </div>
        </Section>
      )}
      {selection.units > 2 && (
        <Section label="Spacing">
          <div className="icon-choice">
            <IconAction
              label="Even gaps across"
              icon={<DistributeIcon axis="x" />}
              onPress={() => engine.distributeSelection('x')}
            />
            <IconAction
              label="Even gaps down"
              icon={<DistributeIcon axis="y" />}
              onPress={() => engine.distributeSelection('y')}
            />
            <IconAction label="Tidy into a grid" icon={<TidyIcon />} onPress={() => engine.tidySelection()} />
          </div>
        </Section>
      )}
      <Section label="Layers">
        <div className="icon-choice">
          <IconAction label="To the back" icon={<BackIcon />} onPress={() => engine.sendToBack()} />
          <IconAction label="Back one" icon={<BackwardIcon />} onPress={() => engine.sendBackward()} />
          <IconAction label="Forward one" icon={<ForwardIcon />} onPress={() => engine.bringForward()} />
          <IconAction label="To the front" icon={<FrontIcon />} onPress={() => engine.bringToFront()} />
        </div>
      </Section>
      <Section label="Actions">
        <div className="icon-choice">
          <IconAction label="Duplicate" icon={<DuplicateIcon />} onPress={() => engine.duplicateSelection()} />
          {selection.units > 1 && (
            <IconAction label="Group" icon={<GroupIcon />} onPress={() => engine.groupSelection()} />
          )}
          {selection.grouped && (
            <IconAction label="Ungroup" icon={<UngroupIcon />} onPress={() => engine.ungroupSelection()} />
          )}
          <IconAction label="Flip across" icon={<FlipIcon axis="x" />} onPress={() => engine.flipSelection('x')} />
          <IconAction label="Flip down" icon={<FlipIcon axis="y" />} onPress={() => engine.flipSelection('y')} />
          <IconAction label="Copy style" icon={<StyleIcon />} onPress={() => engine.copyStyle()} />
          <IconAction
            label="Paste style"
            icon={<PasteIcon />}
            disabled={!engine.hasCopiedStyle()}
            onPress={() => engine.pasteStyle()}
          />
          <IconAction label="Lock" icon={<LockIcon />} onPress={() => engine.setSelectionLocked(true)} />
          <IconAction label="Delete" icon={<TrashIcon />} danger onPress={() => engine.deleteSelection()} />
        </div>
      </Section>
    </>
  );
}
