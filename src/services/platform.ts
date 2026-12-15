/**
 * Returns true when running inside a Capacitor native WebView shell.
 */
export function isCapacitorNativeWebView(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): boolean {
  return (
    (
      win as
        | (Window & { Capacitor?: { isNativePlatform?: () => boolean } })
        | undefined
    )?.Capacitor?.isNativePlatform?.() === true
  );
}
