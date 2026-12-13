import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_CURRENT_VERSION,
  GitHubReleaseRecord,
  compareSemver,
  extractSemverFromText,
  isMadaRelease,
  resolveLatestMadaRelease,
} from './appUpdater';

test('extractSemverFromText normalizes 2-part and 3-part versions and rejects unversioned tags', () => {
  assert.equal(extractSemverFromText('mada-v2.6.0'), '2.6.0');
  assert.equal(extractSemverFromText('mada-v2.6'), '2.6.0');
  assert.equal(extractSemverFromText('MADA_2.7.3'), '2.7.3');
  assert.equal(extractSemverFromText('mada'), null);
  assert.equal(extractSemverFromText('MADA Release'), null);
});

test('resolveLatestMadaRelease filters Ahmed313paper/project releases strictly for MADA and picks highest semver', () => {
  assert.equal(APP_CURRENT_VERSION, '2.5.0');

  const releases: GitHubReleaseRecord[] = [
    {
      tag_name: 'zimam-v9.9.9',
      name: 'Zimam App v9.9.9',
      body: 'Other app release',
      html_url: 'https://github.com/Ahmed313paper/project/releases/tag/zimam-v9.9.9',
      assets: [
        {
          name: 'zimam-v9.9.9.apk',
          browser_download_url: 'https://example.com/zimam-v9.9.9.apk',
        },
      ],
    },
    {
      tag_name: 'mada-v3.0.0-draft',
      name: 'MADA v3.0.0 Draft',
      draft: true,
      assets: [
        { name: 'mada-v3.0.0.apk', browser_download_url: 'https://example.com/draft.apk' },
      ],
    },
    {
      tag_name: 'mada-v2.9.0-beta',
      name: 'MADA v2.9.0 Beta',
      prerelease: true,
      assets: [
        { name: 'mada-v2.9.0.apk', browser_download_url: 'https://example.com/beta.apk' },
      ],
    },
    {
      tag_name: 'mada',
      name: 'Legacy unversioned MADA',
      assets: [
        { name: 'mada.apk', browser_download_url: 'https://example.com/legacy-mada.apk' },
      ],
    },
    {
      tag_name: 'mada-v2.6',
      name: 'مدى v2.6',
      body: 'Minor update 2.6',
      html_url: 'https://github.com/Ahmed313paper/project/releases/tag/mada-v2.6',
      assets: [
        { name: 'mada-v2.6.apk', browser_download_url: 'https://example.com/mada-v2.6.apk' },
      ],
    },
    {
      tag_name: 'mada-v2.6.2',
      name: 'MADA v2.6.2',
      body: 'Patch improvements',
      html_url: 'https://github.com/Ahmed313paper/project/releases/tag/mada-v2.6.2',
      assets: [
        { name: 'mada-v2.6.2.apk', browser_download_url: 'https://example.com/mada-v2.6.2.apk' },
      ],
    },
  ];

  assert.equal(isMadaRelease(releases[0]), false);
  assert.equal(isMadaRelease(releases[1]), false);
  assert.equal(isMadaRelease(releases[2]), false);
  assert.equal(isMadaRelease(releases[3]), true);
  assert.equal(isMadaRelease(releases[4]), true);

  const result = resolveLatestMadaRelease(releases, '2.5.0', 12345);
  assert.equal(result.hasUpdate, true);
  assert.equal(result.latestVersion, '2.6.2');
  assert.equal(result.tagName, 'mada-v2.6.2');
  assert.equal(result.apkDownloadUrl, 'https://example.com/mada-v2.6.2.apk');
  assert.equal(result.releaseNotes, 'Patch improvements');
});

test('resolveLatestMadaRelease ignores unversioned legacy mada tag and does not trigger false update over 2.5.0', () => {
  const releases: GitHubReleaseRecord[] = [
    {
      tag_name: 'mada',
      name: 'MADA',
      assets: [
        { name: 'mada.apk', browser_download_url: 'https://example.com/mada.apk' },
      ],
    },
    {
      tag_name: 'zimam-v1.0.0',
      name: 'Zimam 1.0.0',
      assets: [
        { name: 'zimam.apk', browser_download_url: 'https://example.com/zimam.apk' },
      ],
    },
  ];

  const result = resolveLatestMadaRelease(releases, '2.5.0', 999);
  assert.equal(result.latestVersion, '0.0.0');
  assert.equal(result.hasUpdate, false);
  assert.equal(compareSemver('2.6.0', '2.5.0'), 1);
  assert.equal(compareSemver('2.5.0', '2.5.0'), 0);
  assert.equal(compareSemver('0.0.0', '2.5.0'), -1);
});

test('resolveLatestMadaRelease matches release by APK filename starting with mada even when tag is custom', () => {
  const releases: GitHubReleaseRecord[] = [
    {
      tag_name: 'v12222',
      name: 'Release Bundle',
      assets: [
        {
          name: 'mada-v2.7.apk',
          browser_download_url: 'https://example.com/mada-v2.7.apk',
        },
      ],
    },
  ];

  const result = resolveLatestMadaRelease(releases, '2.5.0', 100);
  assert.equal(result.hasUpdate, true);
  assert.equal(result.latestVersion, '2.7.0');
  assert.equal(result.apkDownloadUrl, 'https://example.com/mada-v2.7.apk');
});
