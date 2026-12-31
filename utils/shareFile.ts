import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { testingEnvironment } from "helper/launchArguments";

export type SharedFile = { name: string; text: string };

export async function shareFile(
  file: File,
  options?: Sharing.SharingOptions,
): Promise<SharedFile | undefined> {
  // Detox reads the file that would be handed to the native share sheet
  if (testingEnvironment()) return { name: file.name, text: await file.text() };

  await Sharing.shareAsync(file.uri, options);
  return undefined;
}

// Expo derives the cached filename from Content-Disposition or the URL.
export async function downloadFileFromUrl(
  url: string,
  headers: Record<string, string>,
) {
  const d = new Directory(Paths.cache, "file_downloads");

  // prevent "Destination already exists" error
  if (d.exists) d.delete();
  d.create();

  return File.downloadFileAsync(url, d, { headers });
}
