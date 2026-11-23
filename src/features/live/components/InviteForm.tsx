import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { useSettings } from '@/features/settings';
import type { Host, Keep, Rights } from '../session';

const RIGHTS: { value: Rights; label: string }[] = [
  { value: 'edit', label: 'Can edit' },
  { value: 'view', label: 'View only' },
];

const KEEPS: { value: Keep; label: string }[] = [
  { value: 'copy', label: 'Keep a copy' },
  { value: 'live', label: 'Live only' },
];

interface InviteFormProps {
  host: Host;
  /** The choices, kept by the panel so a new invite starts from the last one's. */
  rights: Rights;
  keep: Keep;
  onRights(rights: Rights): void;
  onKeep(keep: Keep): void;
  /** There is an invite already, to go back to. */
  canGoBack: boolean;
  onBack(): void;
  onMade(): void;
}

/** Before an invite: what the people invited can do and keep, and the host's name. */
export function InviteForm({ host, rights, keep, onRights, onKeep, canGoBack, onBack, onMade }: InviteFormProps) {
  const [busy, setBusy] = useState(false);
  const name = useSettings((s) => s.myName);
  return (
    <>
      <p className="sheet__note">Choose what the people you invite can do, then share the code.</p>
      <Segmented<Rights> label="What they can do" value={rights} onChange={onRights} options={RIGHTS} />
      <Segmented<Keep> label="What they keep" value={keep} onChange={onKeep} options={KEEPS} />
      <label className="live__field">
        <span className="handoff__type-label">Your name, as others see it</span>
        <input
          className="live__name-input"
          value={name}
          placeholder="Your name"
          maxLength={40}
          onChange={(e) => useSettings.getState().set({ myName: e.target.value })}
        />
      </label>
      <div className="handoff__foot">
        {canGoBack && <Button onClick={onBack}>Back</Button>}
        <span />
        <Button
          variant="solid"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void host.invite(rights, keep).finally(() => {
              setBusy(false);
              onMade();
            });
          }}
        >
          Create invite
        </Button>
      </div>
    </>
  );
}
