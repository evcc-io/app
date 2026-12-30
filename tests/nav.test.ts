import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNav } from "../utils/nav";

const item = (id: string) => ({ id, label: id, icon: "data:," });
const nav = {
  visible: true,
  blocked: false,
  dark: true,
  active: "charge",
  items: [
    { ...item("charge"), badge: "error" as const },
    { ...item("more"), action: true },
  ],
};

test("accepts the navigation of the web UI", () => {
  const parsed = parseNav(nav);
  assert.equal(parsed?.active, "charge");
  assert.equal(parsed?.dark, true);
  assert.deepEqual(
    parsed?.items.map(({ id, badge, action }) => [id, badge, action]),
    [
      ["charge", "error", false],
      ["more", undefined, true],
    ],
  );
});

test("ignores what it doesn't know", () => {
  const future = {
    ...nav,
    style: "new",
    items: [{ ...item("charge"), badge: "sparkles", children: [] }],
  } as unknown as typeof nav;
  assert.equal(parseNav(future)?.items[0].badge, undefined);
});

test("rejects what the app can't draw", () => {
  const broken = {
    "no items": { ...nav, items: [] },
    "too many items": { ...nav, items: [..."abcdef"].map(item), active: "a" },
    "duplicate id": { ...nav, items: [item("charge"), item("charge")] },
    "unknown active item": { ...nav, active: "battery" },
    "item without icon": { ...nav, items: [{ id: "charge", label: "a" }] },
    "no data": {},
  };
  for (const [name, data] of Object.entries(broken)) {
    assert.equal(parseNav(data as typeof nav), undefined, name);
  }
});
