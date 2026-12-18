import { Directory, File, Paths } from 'expo-file-system';

function scanPhotosDirectory(): Directory {
  return new Directory(Paths.document, 'scan-photos');
}

/** Copies a captured photo into permanent app storage so it survives restarts and offline periods. */
export async function persistScanPhoto(scanId: string, sourceUri: string): Promise<string> {
  const directory = scanPhotosDirectory();
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  const clean = sourceUri.split('?')[0]?.toLowerCase() ?? '';
  const extension = clean.endsWith('.png') ? 'png' : clean.endsWith('.webp') ? 'webp' : 'jpg';
  const destination = new File(directory, `${scanId}.${extension}`);
  if (destination.exists) {
    destination.delete();
  }
  const source = new File(sourceUri);
  await source.copy(destination);
  return destination.uri;
}

export function photoExists(uri: string | null | undefined): boolean {
  if (!uri) return false;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export function deletePhoto(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Best effort only.
  }
}
