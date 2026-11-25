import type { ReactNode } from 'react';
import type { Arrowhead } from '@/engine/types';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const FillSolidIcon = () => (
  <Icon>
    <rect x="4.5" y="4.5" width="15" height="15" rx="3" fill="currentColor" />
  </Icon>
);

/** A see-through fill: a square tinted, not filled. */
export const FillSoftIcon = () => (
  <Icon>
    <rect x="4.5" y="4.5" width="15" height="15" rx="3" fill="currentColor" fillOpacity="0.3" />
  </Icon>
);

export const DashSolidIcon = () => (
  <Icon>
    <path d="M4 12h16" strokeWidth="2" />
  </Icon>
);

export const DashDashedIcon = () => (
  <Icon>
    <path d="M4 12h4.5M10.5 12h3M15.5 12H20" strokeWidth="2" />
  </Icon>
);

export const DashDottedIcon = () => (
  <Icon>
    <path d="M4.5 12h.01M8.5 12h.01M12.5 12h.01M16.5 12h.01M20 12h.01" strokeWidth="2.6" />
  </Icon>
);

/** A square corner. */
export const EdgeSharpIcon = () => (
  <Icon>
    <path d="M5 19V5h14" strokeDasharray="0" />
    <path d="M5 19h0M19 5h0" />
  </Icon>
);

/** A rounded corner. */
export const EdgeRoundIcon = () => (
  <Icon>
    <path d="M5 19v-7a7 7 0 0 1 7-7h7" />
  </Icon>
);

/** A line with one end shown: at the start (left) or the end (right). */
export function HeadIcon({ kind, end }: { kind: Arrowhead; end: boolean }) {
  const tip = end ? 20 : 4;
  const dir = end ? 1 : -1;
  const back = tip - dir * 6;
  let head: ReactNode = null;
  if (kind === 'arrow') head = <path d={`M${back} 7.5 ${tip} 12 ${back} 16.5`} />;
  if (kind === 'triangle') head = <path d={`M${tip} 12 ${back} 7.5v9z`} fill="currentColor" />;
  if (kind === 'dot') head = <circle cx={tip - dir * 2.6} cy="12" r="2.6" fill="currentColor" />;
  if (kind === 'bar') head = <path d={`M${tip} 7.5v9`} />;
  return (
    <Icon>
      <path d="M5 12h14" />
      {head}
    </Icon>
  );
}

export const AlignLeftIcon = () => (
  <Icon>
    <path d="M4.5 6.5h15M4.5 10.5h10M4.5 14.5h15M4.5 18.5h8" />
  </Icon>
);

export const AlignCenterIcon = () => (
  <Icon>
    <path d="M4.5 6.5h15M7 10.5h10M4.5 14.5h15M8 18.5h8" />
  </Icon>
);

export const AlignRightIcon = () => (
  <Icon>
    <path d="M4.5 6.5h15M9.5 10.5h10M4.5 14.5h15M11.5 18.5h8" />
  </Icon>
);

/** Text at the top of a note. */
export const VAlignTopIcon = () => (
  <Icon>
    <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />
    <path d="M8 8.5h8M8 11.5h5" />
  </Icon>
);

/** Text in the middle of a note. */
export const VAlignMiddleIcon = () => (
  <Icon>
    <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />
    <path d="M8 10.5h8M8 13.5h5" />
  </Icon>
);

/** A drop picking up a colour from the screen. */
export const EyedropperIcon = () => (
  <Icon>
    <path d="m14.5 6.5 3 3M6 18l-1.5 1.5M5.5 15.5l8-8 3 3-8 8H5.5z" />
    <path d="m14 5 1.6-1.6a1.8 1.8 0 0 1 2.6 0l1.4 1.4a1.8 1.8 0 0 1 0 2.6L18 9" />
  </Icon>
);

/** A brush with a copy mark: copy or paste a style. */
export const StyleIcon = () => (
  <Icon>
    <path d="M14 4.5h5.5V9" />
    <path d="M19.5 4.5 13 11" />
    <path d="M10.5 13.5c-2.2-.6-4.2.8-4.6 3-.2 1.2-.9 2-2 2.5 3.3 1.5 7.4.6 8.1-2.6.3-1.3-.1-2.4-1.5-2.9Z" />
  </Icon>
);

/** Things lined up against a line: left, middle or right; top, middle or bottom. */
export function AlignIcon({ how }: { how: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' }) {
  const across = how === 'left' || how === 'centerX' || how === 'right';
  const start = how === 'left' || how === 'top';
  const end = how === 'right' || how === 'bottom';
  const line = start ? 4.5 : end ? 19.5 : 12;
  // The long and short bars start at the line, end at it, or sit across its middle.
  const a = start ? 6.5 : end ? 5.5 : 6;
  const b = start ? 6.5 : end ? 9.5 : 8;
  if (across) {
    return (
      <Icon>
        <path d={`M${line} 3.5v17`} />
        <rect x={a} y="6" width="12" height="4.5" rx="1.2" />
        <rect x={b} y="13.5" width="8" height="4.5" rx="1.2" />
      </Icon>
    );
  }
  return (
    <Icon>
      <path d={`M3.5 ${line}h17`} />
      <rect y={a} x="6" height="12" width="4.5" rx="1.2" />
      <rect y={b} x="13.5" height="8" width="4.5" rx="1.2" />
    </Icon>
  );
}

/** Even gaps across or down. */
export function DistributeIcon({ axis }: { axis: 'x' | 'y' }) {
  return axis === 'x' ? (
    <Icon>
      <path d="M3.5 4v16M20.5 4v16" />
      <rect x="9.5" y="7" width="5" height="10" rx="1.2" />
    </Icon>
  ) : (
    <Icon>
      <path d="M4 3.5h16M4 20.5h16" />
      <rect x="7" y="9.5" width="10" height="5" rx="1.2" />
    </Icon>
  );
}

/** Four boxes in an even grid: tidy up. */
export const TidyIcon = () => (
  <Icon>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
  </Icon>
);

/** A shape and its mirror image, across or down. */
export function FlipIcon({ axis }: { axis: 'x' | 'y' }) {
  return axis === 'x' ? (
    <Icon>
      <path d="M12 3.5v17" strokeDasharray="2 2" />
      <path d="M9 7 3.5 17H9zM15 7l5.5 10H15z" />
    </Icon>
  ) : (
    <Icon>
      <path d="M3.5 12h17" strokeDasharray="2 2" />
      <path d="M7 9 17 3.5V9zM7 15l10 5.5V15z" />
    </Icon>
  );
}

/** Two shapes inside a dashed box: group. */
export const GroupIcon = () => (
  <Icon>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" strokeDasharray="2.6 2.2" />
    <rect x="7" y="7" width="5" height="5" rx="1" />
    <circle cx="14.5" cy="14.5" r="2.6" />
  </Icon>
);

/** Two shapes coming apart: ungroup. */
export const UngroupIcon = () => (
  <Icon>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <circle cx="16.5" cy="16.5" r="3.5" />
    <path d="M13 6.5h4.5V11M11 17.5H6.5V13" strokeDasharray="2 1.8" />
  </Icon>
);

/** A frame: corners marked off, and a name tab. */
export const FrameIcon = () => (
  <Icon>
    <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
    <path d="M8 9h8M8 12.5h5" />
  </Icon>
);

/** A magnet: snapping. */
export const MagnetIcon = () => (
  <Icon>
    <path d="M6 4.5v7a6 6 0 0 0 12 0v-7h-4v7a2 2 0 0 1-4 0v-7z" />
    <path d="M6 8h4M14 8h4" />
  </Icon>
);

/** A line straight from end to end. */
export const RouteStraightIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <circle cx="5" cy="18" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="19" cy="6" r="1.6" fill="currentColor" stroke="none" />
    <path d="M6.2 16.8 17.8 7.2" />
  </svg>
);

/** A line that turns at right angles. */
export const RouteElbowIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="5" cy="18" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="19" cy="6" r="1.6" fill="currentColor" stroke="none" />
    <path d="M6.6 18H10a2 2 0 0 0 2-2V8a2 2 0 0 1 2-2h3.4" />
  </svg>
);

/** Two boxes joined by a line: ends that attach to things. */
export const ConnectIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="2.5" y="4" width="7" height="6" rx="1.6" />
    <rect x="14.5" y="14" width="7" height="6" rx="1.6" />
    <path d="M9.5 7h3a2 2 0 0 1 2 2v5" />
    <circle cx="9.5" cy="7" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="14.5" cy="14" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);
