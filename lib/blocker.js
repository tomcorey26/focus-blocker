import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import os from 'os';

const HOSTS_FILE = process.platform === 'win32' 
  ? 'C:\\Windows\\System32\\drivers\\etc\\hosts'
  : '/etc/hosts';

const BLOCK_START = '# === FOCUS BLOCKER START ===';
const BLOCK_END = '# === FOCUS BLOCKER END ===';
// Permanent blocks live in their own section, so timed blocks never touch them.
const PERMA_START = '# === FOCUS BLOCKER PERMANENT START ===';
const PERMA_END = '# === FOCUS BLOCKER PERMANENT END ===';
const PERMA_SITES_PREFIX = '# sites: ';
const REDIRECT_IP = '127.0.0.1';

// Domains that belong to the same service. Blocking any one of them blocks
// the whole group, so "twitter.com" also covers "x.com" and vice versa.
const DOMAIN_ALIASES = [
  ['twitter.com', 'x.com', 't.co', 'twimg.com'],
  ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'],
  ['instagram.com', 'instagr.am'],
  ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
  ['reddit.com', 'redd.it', 'redditmedia.com'],
  ['tiktok.com', 'tiktokv.com'],
  ['discord.com', 'discord.gg', 'discordapp.com'],
  ['twitch.tv', 'twitchcdn.net'],
  ['netflix.com', 'nflxvideo.net'],
];

// Common subdomains (beyond www.) that the hosts file needs listed explicitly,
// since it has no wildcard support.
const EXTRA_SUBDOMAINS = {
  'twitter.com': ['mobile', 'api'],
  'x.com': ['mobile', 'api'],
  'facebook.com': ['m', 'web', 'mobile'],
  'instagram.com': ['i'],
  'youtube.com': ['m', 'music'],
  'reddit.com': ['old', 'new', 'np', 'i', 'm'],
  'tiktok.com': ['m', 'vm'],
  'twitch.tv': ['m', 'clips'],
};

// Turn a list of sites into every hostname that should be blocked.
// Anything in `except` is left unblocked: a domain like "discord.com" frees its
// whole alias group, while a subdomain like "old.reddit.com" frees just that host.
export function expandHostnames(websites, except = []) {
  const allowed = new Set(except.length ? expandHostnames(except) : []);
  return expandAll(websites).filter(host => !allowed.has(host));
}

export function normalizeSite(raw) {
  return raw.trim().toLowerCase().replace(/^www\./, '');
}

// Every domain in the same alias group as `site` (just `site` if it has none).
export function aliasGroup(site) {
  const normalized = normalizeSite(site);
  return DOMAIN_ALIASES.find(g => g.includes(normalized)) || [normalized];
}

// Removes a marked section (and its markers) from hosts file text.
// Leaves the text alone unless both markers are present.
function removeSection(content, start, end) {
  const startIndex = content.indexOf(start);
  const endIndex = content.indexOf(end);
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return content;
  const before = content.substring(0, startIndex).trimEnd();
  const after = content.substring(endIndex + end.length).trim();
  return [before, after].filter(Boolean).join('\n') + '\n';
}

// The permanently blocked sites recorded in hosts file text.
export function parsePermanentSites(content) {
  const startIndex = content.indexOf(PERMA_START);
  const endIndex = content.indexOf(PERMA_END);
  if (startIndex === -1 || endIndex === -1) return [];
  const line = content.substring(startIndex, endIndex)
    .split('\n')
    .find(l => l.startsWith(PERMA_SITES_PREFIX));
  return line ? line.slice(PERMA_SITES_PREFIX.length).split(' ').filter(Boolean) : [];
}

// Hosts file text with the permanent section replaced to block `sites`
// (or removed when `sites` is empty).
export function withPermanentSites(content, sites) {
  const cleaned = removeSection(content, PERMA_START, PERMA_END).trimEnd();
  if (sites.length === 0) return cleaned + '\n';
  const entries = expandHostnames(sites).map(host => `${REDIRECT_IP} ${host}`);
  return [
    cleaned,
    PERMA_START,
    PERMA_SITES_PREFIX + sites.join(' '),
    ...entries,
    PERMA_END,
  ].join('\n') + '\n';
}

function expandAll(websites) {
  const domains = new Set();
  for (const raw of websites) {
    const site = normalizeSite(raw);
    if (!site) continue;
    const group = DOMAIN_ALIASES.find(g => g.includes(site));
    for (const domain of group || [site]) domains.add(domain);
  }

  const hostnames = new Set();
  for (const domain of domains) {
    hostnames.add(domain);
    hostnames.add(`www.${domain}`);
    for (const sub of EXTRA_SUBDOMAINS[domain] || []) {
      hostnames.add(`${sub}.${domain}`);
    }
  }
  return [...hostnames];
}

export class WebsiteBlocker {
  constructor() {
    this.stateFile = path.join(os.homedir(), '.focus-blocker-state.json');
  }

  async blockWebsites(websites, except = []) {
    const hostsContent = await this.readHostsFile();
    
    const cleanedContent = this.removeExistingBlocks(hostsContent);
    
    const blockEntries = expandHostnames(websites, except)
      .map(host => `${REDIRECT_IP} ${host}`)
      .join('\n');
    
    const newContent = `${cleanedContent}\n${BLOCK_START}\n${blockEntries}\n${BLOCK_END}\n`;
    
    await this.writeHostsFile(newContent);
    await this.flushDNS();
    
    return websites;
  }

  async unblockWebsites() {
    const hostsContent = await this.readHostsFile();
    const cleanedContent = this.removeExistingBlocks(hostsContent);
    await this.writeHostsFile(cleanedContent + '\n');
    await this.flushDNS();
  }

  removeExistingBlocks(content) {
    return removeSection(content, BLOCK_START, BLOCK_END).trimEnd();
  }

  async getPermanentSites() {
    return parsePermanentSites(await this.readHostsFile());
  }

  async setPermanentSites(sites) {
    const content = await this.readHostsFile();
    await this.writeHostsFile(withPermanentSites(content, sites));
    await this.flushDNS();
  }

  async readHostsFile() {
    try {
      return await fs.readFile(HOSTS_FILE, 'utf-8');
    } catch (error) {
      if (error.code === 'EACCES') {
        throw new Error('Permission denied. Please run with sudo.');
      }
      throw error;
    }
  }

  async writeHostsFile(content) {
    try {
      await fs.writeFile(HOSTS_FILE, content);
    } catch (error) {
      if (error.code === 'EACCES') {
        throw new Error('Permission denied. Please run with sudo.');
      }
      throw error;
    }
  }

  async flushDNS() {
    const platform = process.platform;
    
    try {
      if (platform === 'darwin') {
        execSync('sudo dscacheutil -flushcache');
        execSync('sudo killall -HUP mDNSResponder');
      } else if (platform === 'linux') {
        if (existsSync('/etc/init.d/nscd')) {
          execSync('sudo /etc/init.d/nscd restart');
        } else if (existsSync('/usr/bin/systemd-resolve')) {
          execSync('sudo systemd-resolve --flush-caches');
        }
      } else if (platform === 'win32') {
        execSync('ipconfig /flushdns');
      }
    } catch (error) {
      console.warn('Could not flush DNS cache:', error.message);
    }
  }

  async saveState(websites, endTime) {
    const state = {
      websites,
      endTime: endTime.toISOString(),
      startTime: new Date().toISOString()
    };
    await fs.writeFile(this.stateFile, JSON.stringify(state, null, 2));
  }

  async loadState() {
    try {
      const content = await fs.readFile(this.stateFile, 'utf-8');
      return JSON.parse(content);
    } catch {
      return null;
    }
  }

  async clearState() {
    try {
      await fs.unlink(this.stateFile);
    } catch {
      // File doesn't exist, that's fine
    }
  }

  async isBlocking() {
    const state = await this.loadState();
    if (!state) return false;
    
    const endTime = new Date(state.endTime);
    return endTime > new Date();
  }
}