import type { ReactNode } from 'react';
import type { Arrowhead } from '../../engine/types';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/** No fill: an empty square with a slash. */
export const FillNoneIcon = () => (
  <Icon>
    <rect x="4.5" y="4.5" width="15" height="15" rx="3" />
    <path d="m6.5 17.5 11-11" />
  </Icon>
);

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
