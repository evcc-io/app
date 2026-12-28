import { requireNativeView, requireOptionalNativeModule } from "expo";
import { ComponentType } from "react";
import { ColorValue, NativeSyntheticEvent, ViewProps } from "react-native";
import { EdgeInsets } from "react-native-safe-area-context";

export interface NativeTab {
  key: string; // "more" opens a menu instead of a page
  title: string;
  icon: string; // SF Symbol
  badgeColor?: ColorValue;
}

interface Props extends ViewProps {
  tabs: NativeTab[];
  selected?: string;
  disabled?: boolean;
  activeColor?: ColorValue;
  onTabPress: (event: NativeSyntheticEvent<{ key: string }>) => void;
  // safe area including the bar, wherever the system puts it
  onInsetsChange: (event: NativeSyntheticEvent<EdgeInsets>) => void;
}

const NativeTabBar: ComponentType<Props> | null = requireOptionalNativeModule(
  "NativeTabBar",
)
  ? requireNativeView("NativeTabBar")
  : null;

export default NativeTabBar;
