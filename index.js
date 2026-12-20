#!/usr/bin/env node

import { program } from 'commander';
import chalk from 'chalk';
import { WebsiteBlocker } from './lib/blocker.js';
import { ConfigManager } from './lib/config.js';
import { parseTimeString, formatTimeRemaining } from './lib/utils.js';
import { supportsScheduledUnblock, scheduleUnblock, cancelScheduledUnblock } from './lib/scheduler.js';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const blocker = new WebsiteBlocker();
const config = new ConfigManager();

async function checkActiveBlock() {
  const state = await blocker.loadState();
  if (state) {
    const endTime = new Date(state.endTime);
    const now = new Date();
    
    if (endTime > now) {
      const remaining = formatTimeRemaining(endTime - now);
      console.log(chalk.yellow(`⏰ Active block session until ${endTime.toLocaleTimeString()}`));
      console.log(chalk.yellow(`   Time remaining: ${remaining}`));
      console.log(chalk.gray(`   Blocked sites: ${state.websites.join(', ')}`));
      return true;
    } else {
      console.log(chalk.gray('Previous block session has expired. Cleaning up...'));
      await blocker.unblockWebsites();
      await blocker.clearState();
      await cancelScheduledUnblock();
    }
  }
  return false;
}

program
  .name('focus')
  .description('Block distracting websites to help you focus')
  .version('1.0.0')
  .addHelpText('after', `
Examples:
  $ sudo focus block 30m            Block default profile for 30 minutes
  $ sudo focus block 2h -p work     Use the "work" profile for 2 hours
  $ sudo focus block 1h -s x.com    Block specific sites for 1 hour
  $ focus list                      Show available profiles
  $ focus config -e                 Edit profiles in ~/.focus-blocker.json
  $ sudo focus stop                 Unblock immediately

Run "focus block --help" for more on profiles and site options.`);

program
  .command('block <duration>')
  .description('Block websites for specified duration (e.g., 30m, 2h, 1h30m)')
  .option('-s, --sites <sites...>', 'Websites to block (overrides config)')
  .option('-p, --profile <name>', 'Use a specific profile from config (run "focus list" to see profiles)')
  .addHelpText('after', `
Examples:
  $ sudo focus block 30m                              Block default profile for 30 minutes
  $ sudo focus block 2h -p work                       Use the "work" profile for 2 hours
  $ sudo focus block 1h30m -s reddit.com twitter.com  Block specific sites for 1h30m

Profiles are defined in ~/.focus-blocker.json. Run "focus list" to see available
profiles, or "focus config -e" to add or edit them.`)
  .action(async (duration, options) => {
    try {
      if (await checkActiveBlock()) {
        console.log(chalk.red('\n❌ A blocking session is already active!'));
        console.log(chalk.gray('Use "focus stop" to end the current session.'));
        return;
      }

      await config.load();
      
      let websites = [];
      if (options.sites) {
        websites = options.sites;
      } else if (options.profile) {
        const profile = config.getProfile(options.profile);
        if (!profile) {
          console.log(chalk.red(`❌ Profile "${options.profile}" not found in config`));
          return;
        }
        websites = profile.sites;
      } else {
        websites = config.getDefaultSites();
      }

      if (websites.length === 0) {
        console.log(chalk.red('❌ No websites specified!'));
        console.log(chalk.gray('Use -s to specify sites or create a config file.'));
        return;
      }

      const durationMs = parseTimeString(duration);
      const endTime = new Date(Date.now() + durationMs);

      console.log(chalk.cyan('🚀 Starting focus session...'));
      console.log(chalk.gray(`Duration: ${duration}`));
      console.log(chalk.gray(`Blocking: ${websites.join(', ')}`));

      await blocker.blockWebsites(websites);
      await blocker.saveState(websites, endTime);

      console.log(chalk.green(`✅ Websites blocked until ${endTime.toLocaleTimeString()}`));
      console.log(chalk.gray('Run "focus stop" to unblock early.'));

      if (supportsScheduledUnblock()) {
        try {
          await scheduleUnblock(blocker.stateFile);
          console.log(chalk.gray('Auto-unblock is scheduled. You can close this terminal.'));
          return;
        } catch (error) {
          console.log(chalk.yellow(`⚠️  Could not schedule auto-unblock (${error.message}).`));
          console.log(chalk.yellow('   Falling back to a timer in this terminal.'));
        }
      }

      setTimeout(async () => {
        await blocker.unblockWebsites();
        await blocker.clearState();
        console.log(chalk.green('\n🎉 Focus session complete! Websites unblocked.'));
      }, durationMs);

      if (durationMs > 60000) {
        console.log(chalk.gray('\nNote: Keep this terminal open or the auto-unblock won\'t work.'));
        console.log(chalk.gray('Alternatively, use "focus stop" to manually unblock.'));
        
        await new Promise(() => {});
      }
    } catch (error) {
      console.log(chalk.red(`❌ Error: ${error.message}`));
      if (error.message.includes('sudo')) {
        console.log(chalk.yellow('Try running: sudo focus block ' + duration));
      }
    }
  });

program
  .command('stop')
  .description('Stop blocking and restore access to all websites')
  .action(async () => {
    try {
      const wasBlocking = await blocker.isBlocking();
      
      await blocker.unblockWebsites();
      await blocker.clearState();
      await cancelScheduledUnblock();

      if (wasBlocking) {
        console.log(chalk.green('✅ Websites unblocked successfully!'));
      } else {
        console.log(chalk.gray('No active blocking session found.'));
      }
    } catch (error) {
      console.log(chalk.red(`❌ Error: ${error.message}`));
      if (error.message.includes('sudo')) {
        console.log(chalk.yellow('Try running: sudo focus stop'));
      }
    }
  });

// Run by the launchd job, not by people. Unblocks once the session has ended.
program
  .command('auto-unblock', { hidden: true })
  .action(async () => {
    const state = await blocker.loadState();
    if (state && new Date(state.endTime) > new Date()) return;

    await blocker.unblockWebsites();
    await blocker.clearState();
    await cancelScheduledUnblock();
  });

program
  .command('status')
  .description('Check if websites are currently blocked')
  .action(async () => {
    const hasActiveBlock = await checkActiveBlock();
    if (!hasActiveBlock) {
      console.log(chalk.gray('No active blocking session.'));
    }
  });

program
  .command('config')
  .description('Create or edit configuration file')
  .option('-e, --edit', 'Open config file in default editor')
  .action(async (options) => {
    try {
      const configPath = config.configPath;
      
      if (options.edit) {
        const editor = process.env.EDITOR || 'nano';
        const { spawn } = await import('child_process');
        spawn(editor, [configPath], { stdio: 'inherit' });
      } else {
        const exists = await config.exists();
        if (exists) {
          console.log(chalk.cyan(`Config file: ${configPath}`));
          const content = await fs.readFile(configPath, 'utf-8');
          console.log('\n' + content);
        } else {
          await config.createDefault();
          console.log(chalk.green(`✅ Created config file: ${configPath}`));
          console.log(chalk.gray('Edit this file to customize your blocking profiles.'));
        }
      }
    } catch (error) {
      console.log(chalk.red(`❌ Error: ${error.message}`));
    }
  });

program
  .command('list')
  .description('List all configured profiles')
  .action(async () => {
    try {
      await config.load();
      const profiles = config.getAllProfiles();
      
      if (Object.keys(profiles).length === 0) {
        console.log(chalk.gray('No profiles configured.'));
        return;
      }

      console.log(chalk.cyan('Configured profiles:\n'));
      for (const [name, profile] of Object.entries(profiles)) {
        const isDefault = name === 'default' ? chalk.green(' (default)') : '';
        console.log(chalk.bold(`  ${name}${isDefault}`));
        console.log(chalk.gray(`    Sites: ${profile.sites.join(', ')}`));
        if (profile.description) {
          console.log(chalk.gray(`    ${profile.description}`));
        }
        console.log();
      }
    } catch (error) {
      console.log(chalk.gray('No configuration file found.'));
      console.log(chalk.gray('Run "focus config" to create one.'));
    }
  });

program.parse();