/** True in the Windows app, false when the same page is opened in a browser during development. */
export const DESKTOP = globalThis.location?.protocol === 'app:';
