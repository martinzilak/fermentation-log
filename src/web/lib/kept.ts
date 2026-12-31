// The version of the answers kept on the device (lib/query.ts). Raise it when
// a response changes shape in a way a screen can't cope with: answers kept by
// an older version of the app are then dropped instead of shown. An ordinary
// update leaves it alone, so the screens still have their data in a kitchen
// without a connection.
const VERSION: number = 1;

// The version is in the key, so an older build, after a rollback, passes over
// what it can't read. The first version has none: it was kept before there was one.
export const keptKey = (url: string, version = VERSION) => (version === 1 ? url : `${url}#${version}`);

/** The URL of a kept answer, or null when another version of the app kept it. */
export function keptUrl(key: string, version = VERSION): string | null {
  const [url, kept = '1'] = key.split('#') as [string, string?];
  return Number(kept) === version ? url : null;
}
