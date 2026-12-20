import { statSync } from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';

// On macOS every root action goes through a small shell script owned by root.
// Node itself never runs as root, so nothing your user account can edit
// (this repo, node_modules, your Node install) is ever run with root rights.
export const HELPER_PATH = '/Library/PrivilegedHelperTools/dev.focus-blocker.helper';
const HELPER_SOURCE = path.join(
  path.dirname(fileURLToPath(import.meta.url)), '..', 'helper', 'focus-helper.sh'
);

export function usesHelper() {
  return process.platform === 'darwin';
}

// Root owned and not writable by group or others, in folders that are too.
export function helperProblem() {
  const paths = [HELPER_PATH, path.dirname(HELPER_PATH), '/Library'];
  for (const p of paths) {
    let stats;
    try {
      stats = statSync(p);
    } catch {
      return p === HELPER_PATH ? 'not installed' : `${p} is missing`;
    }
    if (stats.uid !== 0) return `${p} is not owned by root`;
    if (stats.mode & 0o022) return `${p} is writable by non-root users`;
  }
  return null;
}

function sudo(args) {
  const result = spawnSync('sudo', args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('privileged helper failed');
}

function runHelper(args) {
  const problem = helperProblem();
  if (problem) {
    throw new Error(`Helper ${problem}. Run "focus install" first.`);
  }
  sudo([HELPER_PATH, ...args]);
}

export function helperBlock(endTime, hostnames) {
  const endEpoch = Math.ceil(endTime.getTime() / 1000);
  runHelper(['block', String(endEpoch), ...hostnames]);
}

export function helperUnblock() {
  runHelper(['unblock']);
}

export function installHelper() {
  sudo(['mkdir', '-p', path.dirname(HELPER_PATH)]);
  sudo(['install', '-o', 'root', '-g', 'wheel', '-m', '755', HELPER_SOURCE, HELPER_PATH]);
}

export function uninstallHelper() {
  if (!helperProblem()) {
    sudo([HELPER_PATH, 'unblock']);
  }
  sudo(['rm', '-f', HELPER_PATH]);
}
