import { useMemo } from "react";
import { StyleSheet } from "react-native";
import NativeNav, { type NavLayout } from "modules/native-nav";
import type { Nav, NavBadge, NavEdge } from "utils/nav";
import { themeColors } from "utils/theme";

// a dot is the text itself, the system's own badges are a lot bigger; bars at
// the top (iPad) ignore the color and draw all badges in red
function badgeText(badge: NavBadge, edge?: NavEdge | null) {
  if (edge !== "top") return "●";
  return badge === "info" ? undefined : "!";
}

/** System tab bar with the navigation of the web UI, fills the space above it. */
export default function NavBar({
  nav,
  hidden,
  edge,
  onPress,
  onLayout,
}: {
  nav: Nav & { revision: number };
  hidden: boolean;
  edge?: NavEdge | null;
  onPress: (id: string) => void;
  onLayout: (layout: NavLayout) => void;
}) {
  // the web UI has its own theme setting, it can differ from the system's
  const colors = themeColors(nav.dark ? "dark" : "light");
  const items = useMemo(() => {
    const badgeColors = {
      info: colors.primary,
      warning: colors.warning,
      error: colors.danger,
    };
    return nav.items.map(({ badge, ...item }) => ({
      ...item,
      badge: badge && badgeText(badge, edge),
      badgeColor: badge && badgeColors[badge],
    }));
  }, [nav.items, colors, edge]);

  if (!NativeNav) return null;
  return (
    <NativeNav
      style={StyleSheet.absoluteFill}
      items={items}
      active={nav.active}
      revision={nav.revision}
      barHidden={hidden}
      dark={nav.dark}
      activeColor={colors.primary}
      onNavPress={({ nativeEvent }) => onPress(nativeEvent.id)}
      onNavLayout={({ nativeEvent }) => onLayout(nativeEvent)}
    />
  );
}
