// Native (Android app) glue. Everything here is a no-op in a normal browser, so the
// web game on GitHub Pages behaves exactly as before.
//
// The Android app is a Capacitor shell (see app/ and docs/ANDROID.md). Its build copies
// Capacitor's runtime (capacitor.js) into the page, which gives us window.Capacitor.

const cap = typeof window !== 'undefined' ? window.Capacitor : undefined;

/** True inside the installed Android app. */
export const isNative = !!cap?.isNativePlatform?.();

/** 'android', 'ios' or 'web'. Handy for stats. */
export const platform = isNative ? cap.getPlatform() : 'web';

// Live tuning in the app: the bundled tuning.json, then the stats Worker's GET /config
// (game/stats.js), same as on the web. GitHub Pages can't be fetched cross-origin from
// the app (no CORS header), so the app never reads tuning.json from Pages.

const App = isNative && cap.registerPlugin ? cap.registerPlugin('App') : null;

/** Hardware back button. `handler` returns true if it handled the press;
 *  false means "we're on the home screen": the app then goes to the background
 *  (like any Android app), keeping the saved game. */
export function onBackButton(handler) {
  if (!App) return;
  App.addListener('backButton', () => {
    if (!handler()) App.minimizeApp().catch(() => App.exitApp());
  });
}

/** Called when the app goes to the background / comes back. */
export function onAppState(fn) {
  if (!App) return;
  App.addListener('appStateChange', ({ isActive }) => fn(isActive));
}
