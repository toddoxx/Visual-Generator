/** What the Windows app adds to the page. Missing when the page is opened in a browser during development. */
export interface DesktopBridge {
  getFolder(): Promise<string>;
  /** Shows the folder dialog. Resolves with the folder in use afterwards. */
  chooseFolder(): Promise<string>;
  openFile(name: string): Promise<number>;
  writeFile(id: number, data: Uint8Array, position: number): Promise<void>;
  /** Gives the finished file its real name. */
  commitFile(id: number): Promise<{ path: string; name: string; bytes: number }>;
  discardFile(id: number): Promise<void>;
  showFile(path: string): Promise<void>;
}

export const bridge = (globalThis as { desktop?: DesktopBridge }).desktop;
export const DESKTOP = !!bridge;
