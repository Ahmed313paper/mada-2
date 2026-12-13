export const APP_CURRENT_VERSION = '2.5.0';
export const MADA_PUBLIC_URL = 'https://mada-six.vercel.app/';
export const MADA_RELEASES_API_URL =
  'https://api.github.com/repos/Ahmed313paper/project/releases?per_page=100';
export const MADA_UPDATE_CACHE_KEY = 'mada_update_check_cache_v1';

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

export interface GitHubReleaseRecord {
  id?: number;
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export interface MadaUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  tagName: string;
  releaseName: string;
  releaseNotes: string;
  apkDownloadUrl: string | null;
  releaseHtmlUrl: string;
  checkedAt: number;
  error?: string;
}

/**
 * Extracts a normalized 3-part semantic version ("major.minor.patch") from a release tag,
 * release name, or APK filename. Normalizes 2-part versions like "2.6" -> "2.6.0".
 * Returns null if no numeric version is present.
 */
export function extractSemverFromText(raw?: string | null): string | null {
  if (!raw) return null;
  const match = raw.match(/(?:^|[^0-9])v?(\d+)\.(\d+)(?:\.(\d+))?(?=$|[^0-9])/i);
  if (!match) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  const patch = match[3] !== undefined ? Number.parseInt(match[3], 10) : 0;
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }
  return `${major}.${minor}.${patch}`;
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (v: string): [number, number, number] => {
    const normalized = extractSemverFromText(v) || '0.0.0';
    const [maj, min, pat] = normalized.split('.').map((n) => Number.parseInt(n, 10) || 0);
    return [maj, min, pat];
  };
  const [aMaj, aMin, aPat] = parse(a);
  const [bMaj, bMin, bPat] = parse(b);
  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPat !== bPat) return aPat > bPat ? 1 : -1;
  return 0;
}

export function isMadaRelease(release: GitHubReleaseRecord): boolean {
  if (!release || release.draft || release.prerelease) {
    return false;
  }
  const tagLower = (release.tag_name || '').trim().toLowerCase();
  if (tagLower === 'mada' || tagLower.startsWith('mada-') || tagLower.startsWith('mada_')) {
    return true;
  }

  const nameLower = (release.name || '').trim().toLowerCase();
  if (nameLower.includes('mada') || nameLower.includes('مدى') || nameLower.includes('مَدى')) {
    return true;
  }

  const assets = Array.isArray(release.assets) ? release.assets : [];
  for (const asset of assets) {
    const fileLower = (asset.name || '').trim().toLowerCase();
    if (fileLower.endsWith('.apk') && fileLower.startsWith('mada')) {
      return true;
    }
  }

  return false;
}

function findApkAsset(release: GitHubReleaseRecord): GitHubReleaseAsset | null {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const madaApk = assets.find((a) => {
    const n = (a.name || '').trim().toLowerCase();
    return n.endsWith('.apk') && n.startsWith('mada') && Boolean(a.browser_download_url);
  });
  if (madaApk) return madaApk;
  const anyApk = assets.find((a) => {
    const n = (a.name || '').trim().toLowerCase();
    return n.endsWith('.apk') && Boolean(a.browser_download_url);
  });
  return anyApk || null;
}

export function resolveLatestMadaRelease(
  releases: GitHubReleaseRecord[],
  currentVersion: string = APP_CURRENT_VERSION,
  now: number = Date.now()
): MadaUpdateInfo {
  const candidates = releases
    .filter(isMadaRelease)
    .map((release) => {
      const apkAsset = findApkAsset(release);
      const version =
        extractSemverFromText(release.tag_name) ||
        extractSemverFromText(release.name) ||
        extractSemverFromText(apkAsset?.name) ||
        '0.0.0';

      return {
        release,
        apkAsset,
        version,
      };
    })
    .sort((a, b) => compareSemver(b.version, a.version));

  if (candidates.length === 0) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      tagName: `mada-v${currentVersion}`,
      releaseName: `MADA v${currentVersion}`,
      releaseNotes: '',
      apkDownloadUrl: null,
      releaseHtmlUrl: 'https://github.com/Ahmed313paper/project/releases',
      checkedAt: now,
    };
  }

  const best = candidates[0];
  const hasUpdate = compareSemver(best.version, currentVersion) > 0;

  return {
    currentVersion,
    latestVersion: best.version,
    hasUpdate,
    tagName: (best.release.tag_name || '').trim() || `mada-v${best.version}`,
    releaseName: (best.release.name || '').trim() || `MADA v${best.version}`,
    releaseNotes: (best.release.body || '').trim(),
    apkDownloadUrl: best.apkAsset?.browser_download_url || null,
    releaseHtmlUrl:
      (best.release.html_url || '').trim() ||
      'https://github.com/Ahmed313paper/project/releases',
    checkedAt: now,
  };
}

export function loadCachedMadaUpdate(
  currentVersion: string = APP_CURRENT_VERSION
): MadaUpdateInfo | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(MADA_UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MadaUpdateInfo>;
    if (
      !parsed ||
      typeof parsed.latestVersion !== 'string' ||
      typeof parsed.checkedAt !== 'number'
    ) {
      return null;
    }
    // Re-evaluate hasUpdate against the currently installed version so upgrading clears stale dots
    const hasUpdate = compareSemver(parsed.latestVersion, currentVersion) > 0;
    return {
      currentVersion,
      latestVersion: parsed.latestVersion,
      hasUpdate,
      tagName: parsed.tagName || `mada-v${parsed.latestVersion}`,
      releaseName: parsed.releaseName || `MADA v${parsed.latestVersion}`,
      releaseNotes: parsed.releaseNotes || '',
      apkDownloadUrl: parsed.apkDownloadUrl ?? null,
      releaseHtmlUrl:
        parsed.releaseHtmlUrl || 'https://github.com/Ahmed313paper/project/releases',
      checkedAt: parsed.checkedAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedMadaUpdate(info: MadaUpdateInfo): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MADA_UPDATE_CACHE_KEY, JSON.stringify(info));
  } catch {
    // Ignore storage quota errors
  }
}

export async function checkForMadaUpdate(
  options?: {
    currentVersion?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<MadaUpdateInfo> {
  const currentVersion = options?.currentVersion ?? APP_CURRENT_VERSION;
  const doFetch = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);

  if (!doFetch) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      tagName: `mada-v${currentVersion}`,
      releaseName: `MADA v${currentVersion}`,
      releaseNotes: '',
      apkDownloadUrl: null,
      releaseHtmlUrl: 'https://github.com/Ahmed313paper/project/releases',
      checkedAt: Date.now(),
      error: 'Fetch API unavailable',
    };
  }

  try {
    const response = await doFetch(MADA_RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (!response.ok) {
      const cached = loadCachedMadaUpdate(currentVersion);
      return (
        cached || {
          currentVersion,
          latestVersion: currentVersion,
          hasUpdate: false,
          tagName: `mada-v${currentVersion}`,
          releaseName: `MADA v${currentVersion}`,
          releaseNotes: '',
          apkDownloadUrl: null,
          releaseHtmlUrl: 'https://github.com/Ahmed313paper/project/releases',
          checkedAt: Date.now(),
          error: `HTTP ${response.status}`,
        }
      );
    }

    const payload = (await response.json()) as unknown;
    const releases = Array.isArray(payload) ? (payload as GitHubReleaseRecord[]) : [];
    const info = resolveLatestMadaRelease(releases, currentVersion, Date.now());
    saveCachedMadaUpdate(info);
    return info;
  } catch (err) {
    const cached = loadCachedMadaUpdate(currentVersion);
    return {
      ...(cached || {
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        tagName: `mada-v${currentVersion}`,
        releaseName: `MADA v${currentVersion}`,
        releaseNotes: '',
        apkDownloadUrl: null,
        releaseHtmlUrl: 'https://github.com/Ahmed313paper/project/releases',
        checkedAt: Date.now(),
      }),
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
