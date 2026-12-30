import { requireNativeView, requireOptionalNativeModule } from "expo";
import { ComponentType } from "react";
import { ColorValue, NativeSyntheticEvent, ViewProps } from "react-native";
import { EdgeInsets } from "react-native-safe-area-context";
import type { NavEdge } from "utils/nav";

export interface NativeNavItem {
  id: string;
  label: string;
  icon: string; // png data url, alpha mask at 3x
  badge?: string;
  badgeColor?: ColorValue; // of the text
  action?: boolean; // press doesn't move the selection
}

export interface NavLayout {
  // safe area including the bar
  insets: EdgeInsets;
  // side the system chose for the bar, null while it is hidden
  edge: NavEdge | null;
}

interface Props extends ViewProps {
  items: NativeNavItem[];
  active: string;
  // equal props don't get through, but an unchanged answer has to undo the
  // selection the system has made on a press
  revision: number;
  barHidden: boolean;
  dark: boolean;
  activeColor: ColorValue;
  onNavPress: (event: NativeSyntheticEvent<{ id: string }>) => void;
  onNavLayout: (event: NativeSyntheticEvent<NavLayout>) => void;
}

// iOS only, null elsewhere
const NativeNav: ComponentType<Props> | null = requireOptionalNativeModule(
  "NativeNav",
)
  ? requireNativeView("NativeNav")
  : null;

export default NativeNav;
