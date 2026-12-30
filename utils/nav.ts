export type NavEdge = "top" | "bottom" | "left" | "right";

const BADGES = ["info", "warning", "error"] as const;

export type NavBadge = (typeof BADGES)[number];

export interface NavItem {
  id: string;
  label: string;
  icon: string; // png data url, used as alpha mask
  badge?: NavBadge;
  action?: boolean; // press doesn't move the selection
}

/** Navigation of the web UI, drawn by the app. */
export interface Nav {
  visible: boolean;
  blocked: boolean; // the web UI shows a modal
  dark: boolean;
  active: string; // item id
  items: NavItem[];
}

// iPhones turn a sixth tab into the system's own "more" list
const MAX_ITEMS = 5;

/** Undefined for anything the app can't draw, the web UI then keeps its own bar. */
export function parseNav(data: Partial<Nav>): Nav | undefined {
  const { items, active } = data;
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) {
    return undefined;
  }
  const valid = items.every(
    (item) =>
      typeof item?.id === "string" &&
      typeof item.label === "string" &&
      typeof item.icon === "string",
  );
  if (!valid) return undefined;
  const ids = items.map(({ id }) => id);
  if (new Set(ids).size !== ids.length) return undefined;
  if (typeof active !== "string" || !ids.includes(active)) return undefined;
  return {
    visible: data.visible === true,
    blocked: data.blocked === true,
    dark: data.dark === true,
    active,
    items: items.map(({ id, label, icon, badge, action }) => ({
      id,
      label,
      icon,
      badge: BADGES.find((b) => b === badge),
      action: action === true,
    })),
  };
}
