import type { NativeTab } from "modules/native-tab-bar";

export interface WebTab {
  key: string; // link target like "#/forecast", or "more"
  title: string;
  active: boolean;
  badge: "attention" | "info" | null;
}

export interface WebTabBarState {
  tabs: WebTab[]; // empty while the web UI hides its bar
  modalOpen: boolean;
}

const ICONS: Record<string, string> = {
  "#/": "bolt",
  "#/battery": "battery.75percent",
  "#/forecast": "chart.line.uptrend.xyaxis",
  "#/energy": "chart.bar.xaxis",
  "#/sessions": "list.bullet.rectangle",
  more: "ellipsis",
};

export function tabIcon(key: string): NativeTab["icon"] {
  return ICONS[key] ?? "circle";
}

// Hides the web UI's tab bar and reports its content, so a native bar can take
// over. The bar stays in the DOM: it handles the taps and holds the more menu.
// Sessions always sits in that menu if there are more than five tabs, as on
// other phones, so the bar doesn't change when the device is folded.
export const webTabBarJs = `
  (function () {
    if (window.evccPressTab) return;
    const items = () => [...document.querySelectorAll(".bottom-tab-bar .tab-item")];
    const keyOf = (el) => el.getAttribute("href") || "more";
    window.evccPressTab = (key) => items().find((el) => keyOf(el) === key)?.click();

    const style = document.createElement("style");
    style.textContent = \`
      :root { --tab-bar-height: 0px !important; }
      .bottom-tab-bar { visibility: hidden; }
      .safe-area-side .bottom-tab-bar .container { max-width: none; }
      .safe-area-side .more-menu { right: 0.5rem; }
      .sessions-in-menu .more-menu .dropdown-item.d-sm-none { display: block !important; }
    \`;
    document.head.appendChild(style);

    let last;
    const report = () => {
      const bar = document.querySelector(".bottom-tab-bar");
      let tabs = bar.classList.contains("bottom-tab-bar--hidden") ? [] : items();
      const sessionsInMenu = tabs.length > 5;
      document.documentElement.classList.toggle("sessions-in-menu", sessionsInMenu);
      if (sessionsInMenu) tabs = tabs.filter((el) => keyOf(el) !== "#/sessions");
      const badge = (el) => {
        const c = el.querySelector(".tab-badge")?.classList;
        if (!c) return null;
        return c.contains("bg-danger") || c.contains("bg-warning") ? "attention" : "info";
      };
      const state = {
        tabs: tabs.map((el) => ({
          key: keyOf(el),
          title: el.querySelector(".tab-label")?.textContent.trim() || "",
          active: el.classList.contains("active"),
          badge: badge(el),
        })),
        modalOpen: document.body.classList.contains("modal-open"),
      };
      if (sessionsInMenu && !state.tabs.some((tab) => tab.active)) {
        state.tabs.find((tab) => tab.key === "more").active = true;
      }
      const json = JSON.stringify({ type: "tabBar", ...state });
      if (json !== last) window.ReactNativeWebView.postMessage(json);
      last = json;
    };

    const start = () => {
      const bar = document.querySelector(".bottom-tab-bar");
      if (!bar) return setTimeout(start, 250);
      // buttons hide their content from VoiceOver, here that is the more menu
      bar.querySelector("[role=button]")?.removeAttribute("role");
      const observer = new MutationObserver(report);
      observer.observe(bar, {
        subtree: true,
        childList: true,
        characterData: true,
        attributeFilter: ["class"],
      });
      observer.observe(document.body, { attributeFilter: ["class"] });
      report();
    };
    start();
  })();
`;

export const pressWebTabJs = (key: string) =>
  `window.evccPressTab?.(${JSON.stringify(key)}); true;`;
