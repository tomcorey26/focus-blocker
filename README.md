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

## Usage

### Block websites for a duration

```bash
# Block default sites for 30 minutes
sudo focus block 30m

# Block specific sites for 2 hours
sudo focus block 2h -s reddit.com twitter.com youtube.com

# Block sites using a profile for 1 hour 30 minutes
sudo focus block 1h30m -p work

# Block the default profile, but leave Discord and LinkedIn open this time
sudo focus block 2h -x discord.com linkedin.com
```

`-x` / `--except` works with any profile or `-s` list. A main domain like `discord.com` also allows its aliases (`discord.gg`), while a subdomain like `old.reddit.com` allows just that one host.

Time formats supported:
- `30m` - 30 minutes
- `2h` - 2 hours
- `1h30m` - 1 hour and 30 minutes
- `90s` - 90 seconds

### Stop blocking (unblock early)

```bash
sudo focus stop
```

### Permanent blocks

Block sites until you remove them. Timed blocks, `focus stop` and `--except` never affect these.

```bash
sudo focus perma add tiktok.com instagram.com   # block permanently
focus perma list                                # see what's permanently blocked
sudo focus perma remove tiktok.com              # unblock one (or several)
sudo focus perma clear                          # unblock all of them
```

Like timed blocks, `twitter.com` also covers `x.com`, and removing either one frees both.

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

1. **Requires sudo**: This tool modifies your system's hosts file (`/etc/hosts` on Unix-like systems), which requires administrator privileges.

2. **Auto-unblock**: If you set a duration, the tool will automatically unblock the sites when the time expires. However, you need to keep the terminal open for auto-unblock to work. Alternatively, you can manually unblock with `sudo focus stop`.

3. **DNS Cache**: The tool automatically flushes your DNS cache after blocking/unblocking to ensure changes take effect immediately.

4. **Browser Cache**: You may need to close and reopen your browser or clear its cache for the blocks to take full effect.

## How It Works

The tool works by adding entries to your system's hosts file that redirect blocked domains to `127.0.0.1` (localhost). This prevents your computer from accessing these websites. When the blocking period ends or you run the stop command, these entries are removed.

## Troubleshooting

- **Permission Denied**: Make sure to run blocking commands with `sudo`
- **Sites Still Accessible**: Clear your browser cache or restart your browser
- **Auto-unblock Not Working**: Make sure to keep the terminal open, or manually unblock with `sudo focus stop`

## License

MIT