import { requireNativeView, requireOptionalNativeModule } from "expo";
import { ComponentType, useCallback, useMemo, useState } from "react";
import { NativeSyntheticEvent, StyleSheet, ViewProps } from "react-native";

// where the fold crosses the view, in the view's coordinates
export interface Fold {
  x: number;
  y: number;
  width: number;
  height: number;
  // false while the device is fully open and the display flat
  active: boolean;
}

type FoldChangeEvent = NativeSyntheticEvent<{
  fold: Fold | null;
  verticalBar: boolean;
}>;

const NativeFoldRegion: ComponentType<
  ViewProps & { onFoldChange: (event: FoldChangeEvent) => void }
> | null = requireOptionalNativeModule("FoldRegion")
  ? requireNativeView("FoldRegion")
  : null;

// Render `foldRegion` inside the view whose content has to avoid the fold.
export function useFold() {
  const [fold, setFold] = useState<Fold | null>(null);
  // stays true: the closed device has no fold, the open one in portrait no vertical bar
  const [foldable, setFoldable] = useState(false);
  const onFoldChange = useCallback(({ nativeEvent }: FoldChangeEvent) => {
    setFold(nativeEvent.fold);
    if (nativeEvent.fold || nativeEvent.verticalBar) setFoldable(true);
  }, []);
  const foldRegion = useMemo(
    () =>
      NativeFoldRegion && (
        <NativeFoldRegion
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          onFoldChange={onFoldChange}
        />
      ),
    [onFoldChange],
  );
  return { fold, foldable, foldRegion };
}
