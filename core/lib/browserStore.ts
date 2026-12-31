/** What a reader keeps in this browser besides the settings, such as bookmarks. Never what the server has. */
export interface BrowserStore {
  /** Null when there is nothing, or when the browser keeps nothing. */
  load: () => string | null;
  /** Throws when the browser does not take it: tell the reader. */
  save: (text: string) => void;
}

/** A text of the reader's under one `localStorage` key, which starts with the app's name. */
export const createBrowserStore = (key: string): BrowserStore => ({
  load: () => {
    try {
      return window.localStorage.getItem(key);
    } catch (error: unknown) {
      console.error(`Unable to load ${key}`, error);
      return null;
    }
  },
  save: (text) => window.localStorage.setItem(key, text),
});
