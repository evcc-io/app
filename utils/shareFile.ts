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

// downloads to cache and opens the share sheet; filename from
// Content-Disposition or URL. Throws on HTTP errors.
export async function shareFileFromUrl(
  url: string,
  headers: Record<string, string>,
) {
  const d = new Directory(Paths.cache, "file_downloads");

  // prevent "Destination already exists" error
  if (d.exists) d.delete();
  d.create();

  const file = await File.downloadFileAsync(url, d, { headers });
  return shareFile(file);
}
