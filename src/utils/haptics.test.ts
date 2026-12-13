import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HAPTIC_COOLDOWN_MS,
  resetHapticCooldownForTest,
  triggerSingleHaptic,
} from './haptics';
import { MADA_OFFICIAL_URL, isRemoteVersionNewer } from './settingsBackup';

test('triggerSingleHaptic enforces 350ms cooldown so long-press emits strictly one pulse', () => {
  resetHapticCooldownForTest();
  assert.equal(HAPTIC_COOLDOWN_MS, 350);

  assert.equal(triggerSingleHaptic(1000), true);
  assert.equal(triggerSingleHaptic(1050), false);
  assert.equal(triggerSingleHaptic(1349), false);
  assert.equal(triggerSingleHaptic(1350), true);
});

test('canonical MADA_OFFICIAL_URL and semver release comparator behave accurately', () => {
  assert.equal(MADA_OFFICIAL_URL, 'https://mada-six.vercel.app/');
  assert.equal(isRemoteVersionNewer('v2.4.0', '2.4.0'), false);
  assert.equal(isRemoteVersionNewer('v2.4', '2.4.0'), false);
  assert.equal(isRemoteVersionNewer('v2.3.9', '2.4.0'), false);
  assert.equal(isRemoteVersionNewer('v2.4.1', '2.4.0'), true);
  assert.equal(isRemoteVersionNewer('v2.5', '2.4.0'), true);
  assert.equal(isRemoteVersionNewer('v3.0.0', '2.4.0'), true);
});
