import React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFold } from "modules/fold-region";
import { useThemeColors } from "utils/theme";

const PADDING = 24;
const MAX_WIDTH = 480;

interface FoldLayoutProps {
  hero: React.ReactNode;
  heroTestID?: string;
  actions: React.ReactNode;
}

// Full-screen hero with actions below. On a foldable display they take one
// half each, so nothing sits on the fold. This also applies while the device is
// flat, otherwise the content would jump whenever it is folded.
export default function FoldLayout({
  hero,
  heroTestID,
  actions,
}: FoldLayoutProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { fold, foldRegion } = useFold();

  const padding = {
    paddingTop: insets.top,
    paddingBottom: insets.bottom,
    paddingLeft: insets.left + PADDING,
    paddingRight: insets.right + PADDING,
  };
  const column = {
    flexGrow: 1,
    width: "100%",
    maxWidth: MAX_WIDTH,
    alignSelf: "center",
  } as const;

  const heroView = (
    <View
      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
      testID={heroTestID}
    >
      {hero}
    </View>
  );

  if (!fold) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, ...padding }}>
        {foldRegion}
        <ScrollView
          contentContainerStyle={column}
          showsVerticalScrollIndicator={false}
        >
          {heroView}
          {actions}
        </ScrollView>
      </View>
    );
  }

  const sideBySide = fold.height > fold.width;
  return (
    <View
      style={{
        flex: 1,
        flexDirection: sideBySide ? "row" : "column",
        backgroundColor: colors.background,
      }}
    >
      {foldRegion}
      <View
        style={[
          padding,
          sideBySide
            ? { width: fold.x, paddingRight: PADDING }
            : { height: fold.y, paddingBottom: 0 },
        ]}
      >
        <ScrollView
          contentContainerStyle={column}
          showsVerticalScrollIndicator={false}
        >
          {heroView}
        </ScrollView>
      </View>
      <View
        style={[
          { flex: 1 },
          padding,
          sideBySide
            ? { marginLeft: fold.width, paddingLeft: PADDING }
            : { marginTop: fold.height, paddingTop: 0 },
        ]}
      >
        <ScrollView
          contentContainerStyle={[column, { justifyContent: "center" }]}
          showsVerticalScrollIndicator={false}
        >
          {actions}
        </ScrollView>
      </View>
    </View>
  );
}
