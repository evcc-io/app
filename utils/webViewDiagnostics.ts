export const webViewPageInfoJs = `
  window.ReactNativeWebView?.postMessage(JSON.stringify({
    type: "appPageInfo",
    version: window.evcc?.version,
    commit: window.evcc?.commit,
    viewportWidth: document.documentElement?.clientWidth,
    viewportHeight: document.documentElement?.clientHeight
  }));
  true;`;

export const webViewModuleErrorJs = `
  window.addEventListener("vite:preloadError", (event) => {
    window.ReactNativeWebView?.postMessage(JSON.stringify({
      type: "appModuleLoadFailed",
      message: event.payload?.message ?? String(event.payload)
    }));
  }, { capture: true, once: true });`;

export function webViewPageInfo(data: Record<string, unknown>) {
  const { version, commit, viewportWidth, viewportHeight } = data;
  return `evcc ${version} (${commit}), viewport ${viewportWidth}x${viewportHeight}`;
}
