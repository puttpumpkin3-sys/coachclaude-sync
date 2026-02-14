#!/usr/bin/env node
/**
 * Coach Claude Sync
 *
 * Sync your coaching data from multiple sources into Coach Claude.
 *
 * Sources supported:
 * - Granola (meeting transcripts)
 * - Fathom (meeting transcripts)
 * - Google Drive (documents)
 * - Claude Projects (conversation exports)
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { getConfig, clearConfig } from './config.js';
import { runSetup, quickSetup } from './setup.js';
import { syncGranola, listGranolaFolders } from './sources/granola.js';
import { syncFathom } from './sources/fathom.js';
import { syncGoogleDrive } from './sources/google-drive.js';
import { syncGoogleCalendar } from './sources/google-calendar.js';
import { importClaudeProject } from './sources/claude-project.js';
import { checkConnection } from './api/coachclaude.js';

const program = new Command();

program
  .name('cc-sync')
  .description('Sync your coaching data to Coach Claude')
  .version('1.0.0');

// ============ SETUP ============

program
  .command('setup')
  .description('Interactive setup wizard')
  .action(async () => {
    await runSetup();
  });

// ============ STATUS ============

program
  .command('status')
  .description('Check connection status')
  .action(async () => {
    const config = getConfig();

    console.log();
    console.log(chalk.bold('Coach Claude Sync Status'));
    console.log(chalk.gray('─'.repeat(35)));
    console.log();

    // Check Coach Claude connection
    const spinner = ora('Checking connections...').start();

    let ccStatus = false;
    if (config.apiKey) {
      ccStatus = await checkConnection();
    }

    spinner.stop();

    // Coach Claude
    if (ccStatus) {
      console.log(`  ${chalk.green('●')} Coach Claude    ${chalk.green('Connected')}`);
    } else if (config.apiKey) {
      console.log(`  ${chalk.red('●')} Coach Claude    ${chalk.red('Connection failed')}`);
    } else {
      console.log(`  ${chalk.gray('○')} Coach Claude    ${chalk.gray('Not configured')}`);
    }

    // Granola
    if (config.granolaFolder) {
      console.log(`  ${chalk.green('●')} Granola         ${chalk.green('Ready')} ${chalk.gray(`(${config.granolaFolder})`)}`);
    } else {
      console.log(`  ${chalk.green('●')} Granola         ${chalk.green('Ready')} ${chalk.gray('(all folders)')}`);
    }

    // Fathom
    if (config.fathomKey) {
      console.log(`  ${chalk.green('●')} Fathom          ${chalk.green('Connected')}`);
    } else {
      console.log(`  ${chalk.gray('○')} Fathom          ${chalk.gray('Not configured')}`);
    }

    // Google
    if (config.googleRefreshToken) {
      console.log(`  ${chalk.green('●')} Google Drive    ${chalk.green('Connected')}`);
    } else {
      console.log(`  ${chalk.gray('○')} Google Drive    ${chalk.gray('Via Coach Claude')}`);
    }

    console.log();

    // Last sync times
    if (config.lastSync) {
      console.log(chalk.bold('Last Sync'));
      console.log(chalk.gray('─'.repeat(35)));
      if (config.lastSync.granola) {
        console.log(`  Granola:  ${new Date(config.lastSync.granola).toLocaleString()}`);
      }
      if (config.lastSync.fathom) {
        console.log(`  Fathom:   ${new Date(config.lastSync.fathom).toLocaleString()}`);
      }
      console.log();
    }

    if (!config.apiKey) {
      console.log(chalk.yellow('Run `cc-sync setup` to get started'));
      console.log();
    }
  });

// ============ SYNC ============

program
  .command('sync')
  .description('Sync data from all configured sources')
  .option('-s, --source <source>', 'Sync specific source only (granola, fathom)')
  .option('-n, --dry-run', 'Preview what will be synced')
  .option('--since <date>', 'Only sync items after this date (YYYY-MM-DD)')
  .action(async (options) => {
    const config = getConfig();

    if (!config.apiKey) {
      console.log(chalk.red('Not configured. Run `cc-sync setup` first.'));
      process.exit(1);
    }

    console.log();
    if (options.dryRun) {
      console.log(chalk.yellow('DRY RUN - No data will be synced'));
    }
    console.log(chalk.bold('Syncing to Coach Claude...'));
    console.log();

    const since = options.since ? new Date(options.since) : undefined;
    const sources = options.source ? [options.source] : ['granola', 'fathom'];
    let totalSynced = 0;

    for (const source of sources) {
      const spinner = ora(`Syncing ${source}...`).start();

      try {
        let count = 0;
        switch (source) {
          case 'granola':
            count = await syncGranola({ dryRun: options.dryRun, since });
            break;
          case 'fathom':
            if (!config.fathomKey) {
              spinner.info(`${source}: Not configured`);
              continue;
            }
            count = await syncFathom({ dryRun: options.dryRun, since });
            break;
        }

        totalSynced += count;

        if (count > 0) {
          spinner.succeed(`${source}: ${count} items ${options.dryRun ? 'found' : 'synced'}`);
        } else {
          spinner.info(`${source}: No new items`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        spinner.fail(`${source}: ${message}`);
      }
    }

    console.log();
    if (totalSynced > 0) {
      console.log(chalk.green(`✓ ${totalSynced} items ${options.dryRun ? 'would be' : ''} synced`));
    } else {
      console.log(chalk.gray('No new items to sync'));
    }
    console.log();
  });

// ============ GRANOLA ============

program
  .command('granola')
  .description('Manage Granola sync')
  .option('-l, --list', 'List Granola folders')
  .option('-s, --sync', 'Sync Granola transcripts')
  .option('-f, --folder <name>', 'Filter by folder')
  .option('-n, --dry-run', 'Preview only')
  .option('--since <date>', 'Only sync after date')
  .action(async (options) => {
    if (options.list) {
      const spinner = ora('Fetching folders...').start();
      try {
        const folders = await listGranolaFolders();
        spinner.stop();

        console.log();
        console.log(chalk.bold('Granola Folders'));
        console.log(chalk.gray('─'.repeat(30)));
        folders.forEach(f => {
          console.log(`  ${f.name} ${chalk.gray(`(${f.count} meetings)`)}`);
        });
        console.log();
      } catch (error) {
        spinner.fail(error instanceof Error ? error.message : 'Failed');
      }
      return;
    }

    if (options.sync) {
      const config = getConfig();
      if (!config.apiKey) {
        console.log(chalk.red('Run `cc-sync setup` first'));
        return;
      }

      const spinner = ora('Syncing Granola...').start();
      try {
        const count = await syncGranola({
          folder: options.folder,
          since: options.since ? new Date(options.since) : undefined,
          dryRun: options.dryRun
        });

        if (count > 0) {
          spinner.succeed(`${count} transcripts ${options.dryRun ? 'found' : 'synced'}`);
        } else {
          spinner.info('No new transcripts');
        }
      } catch (error) {
        spinner.fail(error instanceof Error ? error.message : 'Failed');
      }
    }
  });

// ============ IMPORT ============

program
  .command('import <file>')
  .description('Import a Claude project export (zip file)')
  .option('-n, --dry-run', 'Preview only')
  .action(async (file, options) => {
    const config = getConfig();
    if (!config.apiKey) {
      console.log(chalk.red('Run `cc-sync setup` first'));
      return;
    }

    const spinner = ora('Importing...').start();
    try {
      const count = await importClaudeProject(file, { dryRun: options.dryRun });
      spinner.succeed(`${count} conversations ${options.dryRun ? 'found' : 'imported'}`);
    } catch (error) {
      spinner.fail(error instanceof Error ? error.message : 'Failed');
    }
  });

// ============ WATCH ============

program
  .command('watch')
  .description('Auto-sync on a schedule')
  .option('-i, --interval <minutes>', 'Sync interval in minutes', '60')
  .action(async (options) => {
    const config = getConfig();
    if (!config.apiKey) {
      console.log(chalk.red('Run `cc-sync setup` first'));
      return;
    }

    const interval = parseInt(options.interval) * 60 * 1000;

    console.log();
    console.log(chalk.bold(`Watching for new content (every ${options.interval} min)`));
    console.log(chalk.gray('Press Ctrl+C to stop'));
    console.log();

    const sync = async () => {
      const spinner = ora('Checking for new content...').start();
      try {
        let total = 0;
        total += await syncGranola({ since: new Date(Date.now() - interval) });

        if (config.fathomKey) {
          total += await syncFathom({ since: new Date(Date.now() - interval) });
        }

        if (total > 0) {
          spinner.succeed(`Synced ${total} new items`);
        } else {
          spinner.info('No new content');
        }
      } catch (error) {
        spinner.warn('Sync error');
      }
    };

    await sync();
    setInterval(sync, interval);
  });

// ============ CONFIG ============

program
  .command('config')
  .description('View or update configuration')
  .option('--show', 'Show current config')
  .option('--reset', 'Reset all configuration')
  .option('--api-key <key>', 'Set API key')
  .option('--granola-folder <folder>', 'Set Granola folder filter')
  .option('--fathom-key <key>', 'Set Fathom API key')
  .action(async (options) => {
    if (options.reset) {
      clearConfig();
      console.log(chalk.green('Configuration reset'));
      return;
    }

    if (options.show) {
      const config = getConfig();
      console.log();
      console.log(chalk.bold('Configuration'));
      console.log(chalk.gray('─'.repeat(30)));
      console.log(`  API Key:        ${config.apiKey ? chalk.green('Set') : chalk.gray('Not set')}`);
      console.log(`  Granola Folder: ${config.granolaFolder || chalk.gray('All')}`);
      console.log(`  Fathom Key:     ${config.fathomKey ? chalk.green('Set') : chalk.gray('Not set')}`);
      console.log();
      return;
    }

    if (options.apiKey || options.granolaFolder || options.fathomKey) {
      await quickSetup({
        apiKey: options.apiKey,
        granolaFolder: options.granolaFolder,
        fathomKey: options.fathomKey
      });
      return;
    }

    // No options - show help
    console.log('Use --show to view config, or --api-key/--granola-folder to set values');
  });

// Default action - show help if no command
program.action(() => {
  const config = getConfig();

  console.log();
  console.log(chalk.bold.blue('🔄 Coach Claude Sync'));
  console.log(chalk.gray('Sync your coaching data from Granola, Fathom, and more.'));
  console.log();

  if (!config.apiKey) {
    console.log(chalk.yellow('Get started:'));
    console.log(`  ${chalk.cyan('cc-sync setup')}    Interactive setup wizard`);
  } else {
    console.log('Commands:');
    console.log(`  ${chalk.cyan('cc-sync sync')}     Sync all sources`);
    console.log(`  ${chalk.cyan('cc-sync status')}   Check connection status`);
    console.log(`  ${chalk.cyan('cc-sync watch')}    Auto-sync every hour`);
  }

  console.log();
  console.log(`Run ${chalk.cyan('cc-sync --help')} for all commands`);
  console.log();
});

program.parse();
