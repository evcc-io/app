import { Text, View } from "react-native";
import type { SharedFile } from "utils/shareFile";

export default function SharedFileMarker({ file }: { file?: SharedFile }) {
  if (!file) return null;

  return (
    <View pointerEvents="none" style={{ position: "absolute", opacity: 0 }}>
      <Text testID="sharedFileName">{file.name}</Text>
      <Text testID="sharedFileContents">{file.text}</Text>
    </View>
  );
}
