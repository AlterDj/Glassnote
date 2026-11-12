import { createContext } from 'react';

/**
 * True when the paper under the controls is dark; previews and "ink" colour follow it.
 *
 * Kept in a module with no other imports so hot reloads elsewhere never recreate the
 * context, which would remount the editor's canvas out from under the engine.
 */
export const SurfaceDark = createContext(false);
