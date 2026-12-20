import fs from 'fs/promises';
import { existsSync, realpathSync } from 'fs';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';

// A root launchd job that unblocks when the session ends. Unlike a timer in
// the terminal, it keeps working if the terminal is closed or the Mac reboots.
const LABEL = 'dev.focus-blocker.unblock';
const PLIST_PATH = `/Library/LaunchDaemons/${LABEL}.plist`;
const CHECK_INTERVAL_SECONDS = 30;

const INDEX_JS = realpathSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js')
);

export function supportsScheduledUnblock() {
  return process.platform === 'darwin';
}

function escapeXml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildPlist(stateFile) {
  const args = [process.execPath, INDEX_JS, 'auto-unblock']
    .map(arg => `    <string>${escapeXml(arg)}</string>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>FOCUS_BLOCKER_STATE</key>
    <string>${escapeXml(stateFile)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>StartInterval</key>
  <integer>${CHECK_INTERVAL_SECONDS}</integer>
</dict>
</plist>
`;
}

function bootout() {
  try {
    execFileSync('launchctl', ['bootout', `system/${LABEL}`], { stdio: 'ignore' });
  } catch {
    // Not loaded, that's fine
  }
}

export async function scheduleUnblock(stateFile) {
  bootout();
  await fs.writeFile(PLIST_PATH, buildPlist(stateFile), { mode: 0o644 });
  execFileSync('launchctl', ['bootstrap', 'system', PLIST_PATH], { stdio: 'ignore' });
}

// Removes the job. Call this last when running from inside the job itself,
// since bootout stops the calling process.
export async function cancelScheduledUnblock() {
  if (!supportsScheduledUnblock()) return;
  if (existsSync(PLIST_PATH)) {
    await fs.unlink(PLIST_PATH);
  }
  bootout();
}
