/** Handing notes between devices by code. Its pairing (codes, sealing, connecting) is also what live boards build on. */
export { HandoffPanel } from './components/HandoffPanel';
export { ReceivePanel } from './components/ReceivePanel';
export { CopyButton, ShowCode } from './components/ShowCode';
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
