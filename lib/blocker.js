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

function expandAll(websites) {
  const domains = new Set();
  for (const raw of websites) {
    const site = raw.trim().toLowerCase().replace(/^www\./, '');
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
    await this.writeHostsFile(cleanedContent);
    await this.flushDNS();
  }

  removeExistingBlocks(content) {
    const startIndex = content.indexOf(BLOCK_START);
    const endIndex = content.indexOf(BLOCK_END);
    
    if (startIndex !== -1 && endIndex !== -1) {
      const before = content.substring(0, startIndex);
      const after = content.substring(endIndex + BLOCK_END.length);
      return (before + after).trim();
    }
    
    return content;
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