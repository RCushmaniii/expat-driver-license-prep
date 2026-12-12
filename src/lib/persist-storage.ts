/**
 * Asks the browser to keep ExpatDrive's local data instead of clearing it under
 * storage pressure. Chrome, Edge and Safari decide silently; Firefox shows a
 * permission prompt, so there it is only requested from an explicit button press.
 */
let requested = false;

export function isFirefox(): boolean {
  return typeof navigator !== "undefined" && /Firefox\//.test(navigator.userAgent);
}

export async function isPersisted(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    return false;
  }
}

/** Fire-and-forget; safe to call on every save. */
export function requestPersistentStorageQuietly(): void {
  if (requested || typeof navigator === "undefined" || isFirefox()) return;
  requested = true;
  void requestPersistentStorage();
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
