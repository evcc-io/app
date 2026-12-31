import { join, resolve } from "node:path";

export const LANGUAGES = { en: "en-US", de: "de-DE" } as const;
export type Language = keyof typeof LANGUAGES;

/** Sunny spring day: the car charges on solar only, the battery fills up, more sun tomorrow. */
export const NOW = "2026-05-15T11:40:00+02:00";
const LAST_MONTH = "year=2026&month=4";

type Caption = [title: string, subtitle: string];

interface Slide {
  scene: string;
  /** theme of the app and the slide: light is day, dark is night */
  theme: "light" | "dark";
  route: string;
  /** opened after the route has loaded */
  click?: string;
  /** visible once the scene is complete */
  ready: string;
  /** scrolled into the middle of its horizontal scroll area */
  center?: string;
  en: Caption;
  de: Caption;
}

/** In store order. */
export const SLIDES: Slide[] = [
  {
    scene: "charge",
    theme: "light",
    route: "/",
    ready: "[data-testid=loadpoint]",
    en: ["Solar charging", "with existing hardware"],
    de: ["PV-Laden", "mit vorhandener Hardware"],
  },
  {
    scene: "plan",
    theme: "light",
    route: "/",
    click: "[data-testid=charging-plan-button]",
    ready: "[data-testid=charging-plan-modal].show [data-testid=tariff-slot]",
    center:
      "[data-testid=charging-plan-modal].show [data-testid=tariff-slot].active",
    en: ["Charging plan", "ready by departure, at low prices"],
    de: ["Ladeplan", "bis zur Abfahrt, zu günstigen Zeiten"],
  },
  {
    scene: "forecast",
    theme: "light",
    route: "/forecast",
    ready: "main .chart-edge svg",
    en: ["Forecast", "solar, price and CO₂"],
    de: ["Vorhersage", "PV, Preis und CO₂"],
  },
  {
    scene: "energy",
    theme: "dark",
    route: `/energy?period=month&${LAST_MONTH}`,
    ready: "[data-testid=energy-ring-production]",
    en: ["Energy", "production and consumption"],
    de: ["Energie", "Erzeugung und Verbrauch"],
  },
  {
    scene: "sessions",
    theme: "dark",
    route: `/sessions?${LAST_MONTH}`,
    ready: "[data-testid=sessions-chart]",
    en: ["Charging sessions", "energy, cost and CO₂"],
    de: ["Ladevorgänge", "Energie, Kosten und CO₂"],
  },
  {
    scene: "battery",
    theme: "dark",
    route: "/battery",
    ready: "[data-testid=battery-status-card]",
    en: ["Home battery", "charge level and usage"],
    de: ["Hausbatterie", "Ladestand und Nutzung"],
  },
];

/** Names of the demo installation as shown in the UI. */
export const NAMES: Record<Language, Record<string, string>> = {
  en: { "Demo Mode": "Home" },
  de: {
    "Demo Mode": "Zuhause",
    "South roof": "Süddach",
    "Garage roof": "Garagendach",
    Balcony: "Balkon",
    Basement: "Keller",
    Fridge: "Kühlschrank",
    Dishwasher: "Geschirrspüler",
    "Washing machine": "Waschmaschine",
    Dryer: "Trockner",
    "E-bike": "E-Bike",
    "Heat pump": "Wärmepumpe",
    "blue e-Golf": "blauer e-Golf",
    "white Model 3": "weißes Model 3",
    "green Honda e": "grüner Honda e",
  },
};

/** App screen in CSS pixels, insets as reported by a recent iPhone and iPad. */
export const SCREENS = {
  phone: { size: [430, 932], scale: 3, top: 54, bottom: 30 },
  tablet: { size: [1376, 1032], scale: 2, top: 28, bottom: 20 },
} as const;
export type Screen = keyof typeof SCREENS;

const publisher = process.env["EVCC_SCREENSHOTS_PUBLISHER"];
export const PUBLISHER = publisher ? resolve(publisher) : undefined;
export const RAW = PUBLISHER
  ? join(PUBLISHER, "screenshots", "raw")
  : "e2e/artifacts/store-screenshots";
export const METADATA = PUBLISHER
  ? join(PUBLISHER, "screenshots", "metadata")
  : "fastlane/metadata";
