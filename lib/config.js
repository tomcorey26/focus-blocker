import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { existsSync } from 'fs';

export class ConfigManager {
  constructor() {
    this.configPath = path.join(os.homedir(), '.focus-blocker.json');
    this.config = null;
  }

  async load() {
    try {
      const content = await fs.readFile(this.configPath, 'utf-8');
      this.config = JSON.parse(content);
      return this.config;
    } catch (error) {
      if (error.code === 'ENOENT') {
        this.config = this.getDefaultConfig();
        return this.config;
      }
      throw error;
    }
  }

  async exists() {
    return existsSync(this.configPath);
  }

  async createDefault() {
    const defaultConfig = this.getDefaultConfig();
    await fs.writeFile(
      this.configPath, 
      JSON.stringify(defaultConfig, null, 2)
    );
    return defaultConfig;
  }

  getDefaultConfig() {
    return {
      profiles: {
        default: {
          sites: [
            'facebook.com',
            'twitter.com',
            'instagram.com',
            'youtube.com',
            'reddit.com',
            'tiktok.com'
          ],
          description: 'Common social media sites'
        },
        work: {
          sites: [
            'facebook.com',
            'twitter.com',
            'instagram.com',
            'youtube.com',
            'reddit.com',
            'tiktok.com',
            'netflix.com',
            'twitch.tv',
            'discord.com'
          ],
          description: 'Extended list for deep work sessions'
        },
        minimal: {
          sites: [
            'facebook.com',
            'twitter.com'
          ],
          description: 'Just the essentials'
        }
      }
    };
  }

  getProfile(name) {
    if (!this.config) {
      throw new Error('Config not loaded. Call load() first.');
    }
    return this.config.profiles?.[name];
  }

  getDefaultSites() {
    if (!this.config) {
      return this.getDefaultConfig().profiles.default.sites;
    }
    
    const defaultProfile = this.config.profiles?.default;
    if (defaultProfile?.sites) {
      return defaultProfile.sites;
    }
    
    const firstProfile = Object.values(this.config.profiles || {})[0];
    return firstProfile?.sites || [];
  }

  getAllProfiles() {
    if (!this.config) {
      return this.getDefaultConfig().profiles;
    }
    return this.config.profiles || {};
  }

  async addProfile(name, sites, description = '') {
    if (!this.config) {
      await this.load();
    }
    
    if (!this.config.profiles) {
      this.config.profiles = {};
    }
    
    this.config.profiles[name] = {
      sites,
      description
    };
    
    await this.save();
  }

  async removeProfile(name) {
    if (!this.config) {
      await this.load();
    }
    
    if (this.config.profiles?.[name]) {
      delete this.config.profiles[name];
      await this.save();
      return true;
    }
    return false;
  }

  async save() {
    await fs.writeFile(
      this.configPath,
      JSON.stringify(this.config, null, 2)
    );
  }
}