/** Handing notes between devices by code. Its pairing (codes, sealing, connecting) is also what live boards build on. */
export { CopyButton, HandoffPanel, ReceivePanel, ShowCode } from './components/Handoff';
export { loadPeer, problem } from './link';
export {
  agreedTimes,
  changeMarks,
  clearMarks,
  deviceName,
  marksFor,
  mergeChoice,
  rememberAgreed,
  type ChangeMarks,
} from './payload';
export {
  appAddress,
  codeOf,
  handoffLink,
  keyOf,
  meetingIdOf,
  newSecret,
  open,
  qrTextOf,
  seal,
  secretFromCode,
  type OpenedLink,
} from './seal';
