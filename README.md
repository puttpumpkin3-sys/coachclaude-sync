# Coach Claude Sync

Sync your coaching data from Granola, Fathom, and other sources into [Coach Claude](https://coachclaude2.vercel.app).

## Installation

```bash
npm install -g coachclaude-sync
```

## Quick Start

```bash
# Run the interactive setup wizard
cc-sync setup

# Check your connection status
cc-sync status

# Sync all your data
cc-sync sync

# Auto-sync every hour
cc-sync watch
```

## Supported Sources

| Source | Description |
|--------|-------------|
| **Granola** | Meeting transcripts from [Granola](https://granola.ai) |
| **Fathom** | Meeting transcripts from [Fathom](https://fathom.video) |
| **Claude Projects** | Export your Claude project conversations |
| **Google Drive** | Documents and spreadsheets (via Coach Claude) |

## Setup

### 1. Get Your API Key

1. Log in to [Coach Claude](https://coachclaude2.vercel.app)
2. Go to **Settings** → **API Keys**
3. Click **Create Key** and copy it

### 2. Run Setup

```bash
cc-sync setup
```

The wizard will:
- Verify your API key
- Detect installed integrations (Granola, etc.)
- Configure your sync preferences

### 3. Install Granola CLI (if using Granola)

```bash
npm install -g granola-cli
granola auth login
```

## Commands

### `cc-sync setup`
Interactive setup wizard. Run this first.

### `cc-sync status`
Check connection status and last sync times.

### `cc-sync sync`
Sync data from all configured sources.

Options:
- `-s, --source <name>` - Sync specific source only (granola, fathom)
- `-n, --dry-run` - Preview what will be synced
- `--since <date>` - Only sync items after date (YYYY-MM-DD)

### `cc-sync watch`
Continuously watch for new content and auto-sync.

Options:
- `-i, --interval <min>` - Check interval in minutes (default: 60)

### `cc-sync granola`
Granola-specific commands.

Options:
- `-l, --list` - List your Granola folders
- `-s, --sync` - Sync transcripts
- `-f, --folder <name>` - Filter by folder

### `cc-sync import <file>`
Import a Claude project export (zip file).

### `cc-sync config`
View or update configuration.

Options:
- `--show` - Show current config
- `--reset` - Reset all configuration
- `--api-key <key>` - Set API key
- `--granola-folder <name>` - Set folder filter

## How It Works

1. **Fetch**: Pulls transcripts and documents from your sources
2. **Match**: Automatically matches content to your existing clients
3. **Dedupe**: Tracks what's been synced to avoid duplicates
4. **Import**: Creates sessions and notes in Coach Claude

### Client Matching

The tool automatically matches synced content to your clients by:
- Meeting attendee names/emails
- Granola folder names
- Keywords in meeting titles

Unmatched content is stored for manual review.

## Configuration

Config is stored in `~/.config/coachclaude-sync/config.json`

## Requirements

- Node.js 18+
- [Granola CLI](https://github.com/magarcia/granola-cli) (for Granola sync)

## Support

- [Coach Claude](https://coachclaude2.vercel.app)
- [Report Issues](https://github.com/dputty123/coachclaude-sync/issues)
