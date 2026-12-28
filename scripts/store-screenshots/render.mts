// Frames the captures and writes the store images: npm run screenshots:render
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { Envs } from "utils/envs";
import {
  LANGUAGES,
  METADATA,
  NOW,
  PUBLISHER,
  RAW,
  SCREENS,
  SLIDES,
  type Language,
  type Screen,
} from "./slides.mjs";

const TARGETS: {
  screen: Screen;
  size: [width: number, height: number];
  folders: string[];
}[] = [
  {
    screen: "phone",
    size: [1290, 2796],
    folders: ["ios/*/images/phoneScreenshots"],
  },
  {
    screen: "phone",
    size: [1206, 2622],
    folders: ["ios/*/images/phoneMediumScreenshots"],
  },
  {
    screen: "phone",
    size: [1080, 1920],
    folders: ["android/*/images/phoneScreenshots"],
  },
  {
    screen: "tablet",
    size: [2752, 2064],
    folders: [
      "ios/*/images/tenInchScreenshots",
      "android/*/images/sevenInchScreenshots",
      "android/*/images/tenInchScreenshots",
    ],
  },
];

const publisherProfile: {
  build?: { production?: { env?: Record<string, string> } };
} = PUBLISHER
  ? JSON.parse(readFileSync(join(PUBLISHER, "eas.json"), "utf8"))
  : {};

function publisherColor(key: Envs) {
  const value = publisherProfile.build?.production?.env?.[key];
  if (!value) return undefined;
  assert(/^#[0-9a-f]{6}$/i.test(value), `${key} must be a #RRGGBB color`);
  return value;
}

const lightPrimary = publisherColor(Envs.EVCC_APP_CUSTOM_THEME_PRIMARY_LIGHT);
const darkPrimary = publisherColor(Envs.EVCC_APP_CUSTOM_THEME_PRIMARY_DARK);
const darkBackground = publisherColor(
  Envs.EVCC_APP_CUSTOM_SPLASH_BACKGROUND_COLOR_DARK,
);

const STYLES = {
  light: {
    background: lightPrimary ?? "#0FDD42",
    sun: lightPrimary
      ? `color-mix(in srgb, ${lightPrimary}, white 30%)`
      : "#FAF000",
    title: lightPrimary ? `contrast-color(${lightPrimary})` : "#010322",
    subtitle: lightPrimary ? `contrast-color(${lightPrimary})` : "#010322",
    bezel: "#1B1D33",
    status: "#010322",
  },
  dark: {
    background: darkBackground ?? "#00002D",
    sun: darkBackground
      ? `color-mix(in srgb, ${darkBackground}, white 10%)`
      : "#17174A",
    title: darkPrimary ?? "#FFFFFF",
    subtitle: "#C9CBE0",
    bezel: "#34364F",
    status: "#FFFFFF",
  },
};

/** The sun rises over the first slides and sets over the last: center as [share of width, u]. */
const SUN_PATH = [
  [0.3, 560],
  [0.39, 430],
  [0.51, 350],
  [0.53, 350],
  [0.55, 430],
  [0.6, 560],
] as const;

/** Neutral device in fractions of the screen width: Apple forbids details of its products in generic frames. */
const FRAMES = {
  phone: { bezel: 0.036, radius: 0.125, status: { x: 34, font: 17 } },
  tablet: { bezel: 0.028, radius: 0.022, status: { x: 26, font: 14 } },
};

const dataUrl = (type: string, path: string) =>
  `data:${type};base64,${readFileSync(path, "base64")}`;

const fontsDir =
  PUBLISHER && join(PUBLISHER, "custom-assets", "screenshots", "fonts");
const publisherFonts =
  fontsDir && existsSync(fontsDir) ? readdirSync(fontsDir) : [];
const FONTS = Object.entries({ Bold: 700, Medium: 500 })
  .map(([name, weight]) => {
    const files = publisherFonts.filter((file) =>
      new RegExp(`-${name}\\.(ttf|otf)$`, "i").test(file),
    );
    assert(
      files.length <= 1,
      `expected one ${name} screenshot font in ${fontsDir}`,
    );
    const file = files[0];
    const path =
      fontsDir && file
        ? join(fontsDir, file)
        : `assets/fonts/Montserrat-${name}.ttf`;
    return `@font-face { font-family: Screenshot; font-weight: ${weight}; src: url(${dataUrl(`font/${extname(path).slice(1).toLowerCase()}`, path)}); }`;
  })
  .join("\n");

function slideHtml(
  { screen, size: [width, height] }: (typeof TARGETS)[number],
  index: number,
  language: Language,
) {
  const slide = SLIDES[index]!;
  const [sunX, sunY] = SUN_PATH[index]!;
  const style = STYLES[slide.theme];
  const { bezel, radius, status } = FRAMES[screen];
  const { size: app, top } = SCREENS[screen];
  const [title, subtitle] = slide[language];
  // designed on 402 x 874, 1u is one pixel there
  const u = Math.min(width / 402, height / 874);
  // the lower edge cuts the device just above the tab bar
  const w = screen === "phone" ? 338 * u : 0.81 * width;
  const sun = (screen === "phone" ? 300 : 430) * u; // radius
  const px = w / app[0]; // one CSS pixel of the app

  return `<!doctype html>
<meta charset="utf-8">
<style>
${FONTS}
* { box-sizing: border-box; }
body {
  margin: 0; height: 100vh; overflow: hidden; text-align: center;
  display: flex; flex-direction: column; align-items: center;
  background: ${style.background}; font-family: Screenshot;
}
.sun {
  position: absolute; z-index: -1; border-radius: 50%; background: ${style.sun};
  width: ${2 * sun}px; height: ${2 * sun}px; left: ${sunX * width - sun}px; top: ${sunY * u - sun}px;
}
h1 {
  margin: ${60 * u}px 0 ${12 * u}px; color: ${style.title};
  font-size: ${40 * u}px; line-height: 1.06; letter-spacing: -0.02em; white-space: nowrap;
}
p { margin: 0 0 ${56 * u}px; color: ${style.subtitle}; font-size: ${19 * u}px; font-weight: 500; line-height: 1.3; }
.device {
  flex: none; position: relative; box-sizing: content-box; width: ${w}px;
  border: ${w * bezel}px solid ${style.bezel}; border-radius: ${w * (bezel + radius)}px;
  background: ${style.bezel};
}
img { display: block; width: 100%; border-radius: ${w * radius}px; }
.status {
  position: absolute; top: 0; left: ${status.x * px}px; right: ${status.x * px}px; height: ${top * px}px;
  display: flex; justify-content: space-between; align-items: center;
  color: ${style.status}; font-size: ${status.font * px}px; font-weight: 700;
}
svg { height: 0.85em; }
</style>
<div class="sun"></div>
<h1>${title}</h1>
<p>${subtitle}</p>
<div class="device">
  <img src="${dataUrl("image/png", `${RAW}/${language}/${slide.scene}-${screen}.png`)}">
  <div class="status">
    ${NOW.slice(11, 16)}
    <svg viewBox="0 0 48 14" fill="none" stroke="currentColor">
      <path d="M2 5.2a10 10 0 0 1 14 0M4.6 8a6.3 6.3 0 0 1 8.8 0" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="9" cy="11.4" r="1.6" fill="currentColor" stroke="none"/>
      <rect x="24.5" y="1.5" width="19" height="11" rx="3"/>
      <rect x="26.5" y="3.5" width="15" height="7" rx="1.5" fill="currentColor" stroke="none"/>
      <path d="M45.5 5v4" stroke-width="1.6" stroke-linecap="round"/>
    </svg>
  </div>
</div>`;
}

const browser = await chromium.launch({ channel: "chrome" });
await Promise.all(
  TARGETS.map(async (target) => {
    const [width, height] = target.size;
    const page = await browser.newPage({ viewport: { width, height } });
    for (const language of Object.keys(LANGUAGES) as Language[]) {
      for (const [index, slide] of SLIDES.entries()) {
        await page.setContent(slideHtml(target, index, language));
        const titleWidth = await page.evaluate(async () => {
          await document.fonts.ready;
          return document.querySelector("h1")!.offsetWidth;
        });
        assert(titleWidth < width * 0.95, `title too long: ${slide[language]}`);
        for (const folder of target.folders) {
          const path = join(
            METADATA,
            folder.replaceAll("*", LANGUAGES[language]),
            `${index + 1}.jpg`,
          );
          await page.screenshot({ path, quality: 90 });
          console.log(path);
        }
      }
    }
  }),
);
await browser.close();
