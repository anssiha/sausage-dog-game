export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Shares a score with the system share sheet (phones, some desktops). If
 * that is not available, copies the message to the clipboard instead.
 * Must be called from a user gesture such as a tap.
 */
export async function shareScore(score: number, isBest: boolean): Promise<ShareResult> {
  const text = isBest
    ? `Ennätykseni Makkarakoirassa on ${score} pistettä! Pystytkö parempaan?`
    : `Sain Makkarakoirassa ${score} pistettä! Pystytkö parempaan?`;
  const url = location.origin + location.pathname;

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Makkarakoira', text, url });
      return 'shared';
    } catch (error) {
      // Closing the share sheet is not an error worth reporting.
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }

  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export function describeShareResult(result: ShareResult): string | undefined {
  if (result === 'copied') return 'Kopioitu leikepöydälle!';
  if (result === 'failed') return 'Jakaminen ei onnistunut';
  return undefined;
}
