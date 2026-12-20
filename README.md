# Focus Blocker

A CLI tool to temporarily block distracting websites by modifying your system's hosts file. Perfect for when you need to focus on work or study.

## Features

- Block websites for a specified duration (auto-unblocks when time expires)
- Configuration file support with multiple blocking profiles
- Simple command-line interface
- Works on macOS, Linux, and Windows
- Automatic DNS cache flushing

## Installation

```bash
cd focus-blocker
npm install
npm link
```

This will install the `focus` command globally on your system.

### macOS: install the helper (once)

```bash
focus install
```

This copies [`helper/focus-helper.sh`](helper/focus-helper.sh) to `/Library/PrivilegedHelperTools/dev.focus-blocker.helper`, owned by root. It's a short shell script, so read it before you install it. Run `focus install` again whenever you update focus-blocker, and `focus uninstall` to remove it.

On macOS, run every `focus` command **without** `sudo`. It asks for your password when it needs root.

## Usage

### Block websites for a duration

```bash
# Block default sites for 30 minutes
focus block 30m

# Block specific sites for 2 hours
focus block 2h -s reddit.com twitter.com youtube.com

# Block sites using a profile for 1 hour 30 minutes
focus block 1h30m -p work
```

On Linux and Windows, put `sudo` in front of `block` and `stop`.

Blocking a site also blocks its alias domains and common subdomains, so `twitter.com` covers `x.com` and `mobile.twitter.com`, and `reddit.com` covers `old.reddit.com`.

Time formats supported:
- `30m` - 30 minutes
- `2h` - 2 hours
- `1h30m` - 1 hour and 30 minutes
- `90s` - 90 seconds

### Stop blocking (unblock early)

```bash
focus stop
```

### Check status

```bash
focus status
```

### Configuration

Create a configuration file with default profiles:

```bash
focus config
```

Edit the configuration file:

```bash
focus config -e
```

List all configured profiles:

```bash
focus list
```

The configuration file is stored at `~/.focus-blocker.json` and looks like:

```json
{
  "profiles": {
    "default": {
      "sites": [
        "facebook.com",
        "twitter.com",
        "instagram.com",
        "youtube.com",
        "reddit.com",
        "tiktok.com"
      ],
      "description": "Common social media sites"
    },
    "work": {
      "sites": [
        "facebook.com",
        "twitter.com",
        "instagram.com",
        "youtube.com",
        "reddit.com",
        "tiktok.com",
        "netflix.com",
        "twitch.tv",
        "discord.com"
      ],
      "description": "Extended list for deep work sessions"
    }
  }
}
```

## Important Notes

1. **Requires admin rights**: This tool modifies your system's hosts file (`/etc/hosts` on Unix-like systems), which needs root.

2. **Auto-unblock**: When the time expires, the sites unblock automatically. On macOS a launchd job (`/Library/LaunchDaemons/dev.focus-blocker.unblock.plist`) runs the helper every 30 seconds and at startup, so you can close the terminal or reboot. It removes itself once the session ends, up to 30 seconds late. On Linux and Windows you still need to keep the terminal open. You can always unblock early with `focus stop`.

3. **DNS Cache**: The tool automatically flushes your DNS cache after blocking/unblocking to ensure changes take effect immediately.

4. **Browser Cache**: You may need to close and reopen your browser or clear its cache for the blocks to take full effect.

## How It Works

The tool works by adding entries to your system's hosts file that redirect blocked domains to `127.0.0.1` (localhost). This prevents your computer from accessing these websites. When the blocking period ends or you run the stop command, these entries are removed.

## Security (macOS)

Only the root-owned helper script runs as root. Node, this repo and `node_modules` never do, so nothing your user account can change is ever run with root rights:

- `focus` refuses to run under `sudo`, and calls `sudo <helper>` only for the step that edits `/etc/hosts`.
- The helper and its folder must be owned by root and not writable by anyone else. `focus` checks this before every call.
- The helper takes no paths or settings from the caller or the environment. It accepts only `block`, `unblock` and `auto-unblock`, checks every hostname against a strict pattern, and refuses end times in the past or more than 7 days away.
- The launchd job runs `/bin/sh` with the helper and a fixed end time, nothing else.

On Linux and Windows, `sudo focus` still runs Node as root.

## Troubleshooting

- **Helper not installed**: On macOS, run `focus install`
- **Permission Denied**: On Linux and Windows, run blocking commands with `sudo`
- **Sites Still Accessible**: Clear your browser cache or restart your browser
- **Auto-unblock Not Working**: On macOS, check the job with `sudo launchctl print system/dev.focus-blocker.unblock`. On Linux and Windows, keep the terminal open. Either way, `focus stop` unblocks manually.

## License

MIT