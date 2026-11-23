import { useEffect, useState } from 'react';
import type { Engine } from '@/engine/engine';
import { IconAction } from '@/components/ui/IconButtons';
import { DuplicateIcon, LockIcon, ShareIcon, TrashIcon } from '@/components/ui/icons';
import { UngroupIcon } from './styleIcons';
import { Section } from './rows';

/** A frame: its name, exporting it, and taking it away (with or without what is in it). */
export function FrameProps({
  engine,
  frame,
  onExport,
}: {
  engine: Engine;
  frame: { id: string; name: string };
  onExport?: () => void;
}) {
  const [name, setName] = useState(frame.name);
  useEffect(() => setName(frame.name), [frame.name]);
  return (
    <>
      <Section label="Name">
        <input
          className="props__input"
          aria-label="Frame name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => engine.renameFrame(frame.id, name)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </Section>
      <Section label="Actions">
        <div className="icon-choice">
          {onExport && <IconAction label="Export this frame" icon={<ShareIcon />} onPress={onExport} />}
          <IconAction
            label="Duplicate with its contents"
            icon={<DuplicateIcon />}
            onPress={() => engine.duplicateSelection()}
          />
          <IconAction
            label="Remove the frame, keep its contents"
            icon={<UngroupIcon />}
            onPress={() => engine.removeFramesKeepContents()}
          />
          <IconAction label="Lock" icon={<LockIcon />} onPress={() => engine.setSelectionLocked(true)} />
          <IconAction
            label="Delete with its contents"
            icon={<TrashIcon />}
            danger
            onPress={() => engine.deleteSelection()}
          />
        </div>
      </Section>
    </>
  );
}
