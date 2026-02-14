/**
 * Interactive Setup Wizard
 *
 * Walks users through configuring Coach Claude Sync
 */

import chalk from 'chalk';
import ora from 'ora';
import Enquirer from 'enquirer';
import { exec } from 'child_process';

const { prompt } = Enquirer;
import { promisify } from 'util';
import { setConfig, getConfig } from './config.js';
import { checkConnection } from './api/coachclaude.js';

const execAsync = promisify(exec);

interface SetupAnswers {
  apiKey: string;
  granolaFolder?: string;
  fathomKey?: string;
  enableWatch?: boolean;
}

/**
 * Check if a command exists
 */
async function commandExists(cmd: string): Promise<boolean> {
  try {
    await execAsync(`command -v ${cmd}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if granola-cli is installed and authenticated
 */
async function checkGranola(): Promise<{ installed: boolean; authenticated: boolean }> {
  const installed = await commandExists('granola');
  if (!installed) {
    return { installed: false, authenticated: false };
  }

  try {
    await execAsync('granola meetings list --limit 1 --format json');
    return { installed: true, authenticated: true };
  } catch {
    return { installed: true, authenticated: false };
  }
}

/**
 * Get Granola folders
 */
async function getGranolaFolders(): Promise<string[]> {
  try {
    const { stdout } = await execAsync('granola meetings list --format json --limit 100');
    const meetings = JSON.parse(stdout);
    const folders = new Set<string>();
    for (const meeting of meetings) {
      if (meeting.folder) {
        folders.add(meeting.folder);
      }
    }
    return Array.from(folders).sort();
  } catch {
    return [];
  }
}

/**
 * Main setup wizard
 */
export async function runSetup(): Promise<void> {
  console.log();
  console.log(chalk.bold.blue('🔄 Coach Claude Sync Setup'));
  console.log(chalk.gray('─'.repeat(40)));
  console.log();

  // Step 1: Check environment
  const spinner = ora('Checking your environment...').start();

  const granola = await checkGranola();
  const hasNode = await commandExists('node');

  spinner.succeed('Environment checked');
  console.log();

  // Show what's available
  console.log(chalk.bold('Available integrations:'));
  console.log(`  ${granola.installed ? chalk.green('✓') : chalk.red('✗')} Granola CLI ${
    granola.installed
      ? (granola.authenticated ? chalk.green('(authenticated)') : chalk.yellow('(needs auth)'))
      : chalk.gray('(not installed)')
  }`);
  console.log(`  ${chalk.green('✓')} Fathom ${chalk.gray('(API key needed)')}`);
  console.log(`  ${chalk.green('✓')} Google Drive ${chalk.gray('(via Coach Claude)')}`);
  console.log(`  ${chalk.green('✓')} Claude Projects ${chalk.gray('(zip import)')}`);
  console.log();

  // Step 2: Get API key
  console.log(chalk.bold('Step 1: Connect to Coach Claude'));
  console.log(chalk.gray('Get your API key from: Settings → API Keys → Create Key'));
  console.log();

  const { apiKey } = await prompt<{ apiKey: string }>({
    type: 'password',
    name: 'apiKey',
    message: 'Paste your Coach Claude API key:',
    validate: (value) => {
      if (!value.startsWith('cc_')) {
        return 'API key should start with "cc_"';
      }
      if (value.length < 20) {
        return 'API key seems too short';
      }
      return true;
    }
  });

  // Verify API key
  spinner.start('Verifying API key...');
  setConfig('apiKey', apiKey);

  const connected = await checkConnection();
  if (!connected) {
    spinner.fail('Could not connect to Coach Claude. Check your API key.');
    setConfig('apiKey', undefined);
    process.exit(1);
  }
  spinner.succeed('Connected to Coach Claude!');
  console.log();

  // Step 3: Configure Granola (if available)
  if (granola.installed && granola.authenticated) {
    console.log(chalk.bold('Step 2: Configure Granola'));

    const folders = await getGranolaFolders();

    if (folders.length > 0) {
      const { useFolder } = await prompt<{ useFolder: boolean }>({
        type: 'confirm',
        name: 'useFolder',
        message: 'Filter Granola by folder? (recommended for coaching-only sync)',
        initial: true
      });

      if (useFolder) {
        const { folder } = await prompt<{ folder: string }>({
          type: 'select',
          name: 'folder',
          message: 'Which folder contains your coaching sessions?',
          choices: [...folders, { name: '(All folders)', value: '' }]
        });

        if (folder) {
          setConfig('granolaFolder', folder);
          console.log(chalk.green(`  ✓ Will sync from "${folder}" folder`));
        }
      }
    }
    console.log();
  } else if (granola.installed && !granola.authenticated) {
    console.log(chalk.yellow('⚠ Granola CLI needs authentication'));
    console.log(chalk.gray('  Run: granola auth login'));
    console.log();
  }

  // Step 4: Fathom (optional)
  console.log(chalk.bold('Step 3: Fathom (optional)'));
  const { setupFathom } = await prompt<{ setupFathom: boolean }>({
    type: 'confirm',
    name: 'setupFathom',
    message: 'Do you use Fathom for meeting recordings?',
    initial: false
  });

  if (setupFathom) {
    console.log(chalk.gray('Get your API key from: fathom.video → Settings → API'));
    const { fathomKey } = await prompt<{ fathomKey: string }>({
      type: 'password',
      name: 'fathomKey',
      message: 'Paste your Fathom API key (or press Enter to skip):',
    });

    if (fathomKey) {
      setConfig('fathomKey', fathomKey);
      console.log(chalk.green('  ✓ Fathom configured'));
    }
  }
  console.log();

  // Step 5: Summary
  console.log(chalk.bold.green('✓ Setup Complete!'));
  console.log();
  console.log(chalk.gray('─'.repeat(40)));
  console.log();
  console.log('Next steps:');
  console.log();
  console.log(`  ${chalk.cyan('cc-sync status')}        Check connection status`);
  console.log(`  ${chalk.cyan('cc-sync sync --dry-run')} Preview what will sync`);
  console.log(`  ${chalk.cyan('cc-sync sync')}          Sync your data`);
  console.log(`  ${chalk.cyan('cc-sync watch')}         Auto-sync every hour`);
  console.log();

  if (!granola.installed) {
    console.log(chalk.yellow('To enable Granola sync:'));
    console.log(`  ${chalk.cyan('npm install -g granola-cli')}`);
    console.log(`  ${chalk.cyan('granola auth login')}`);
    console.log();
  }
}

/**
 * Quick reconfigure (non-interactive)
 */
export async function quickSetup(options: {
  apiKey?: string;
  granolaFolder?: string;
  fathomKey?: string;
}): Promise<void> {
  if (options.apiKey) {
    setConfig('apiKey', options.apiKey);

    const connected = await checkConnection();
    if (connected) {
      console.log(chalk.green('✓ API key configured and verified'));
    } else {
      console.log(chalk.red('✗ Could not verify API key'));
    }
  }

  if (options.granolaFolder) {
    setConfig('granolaFolder', options.granolaFolder);
    console.log(chalk.green(`✓ Granola folder set to "${options.granolaFolder}"`));
  }

  if (options.fathomKey) {
    setConfig('fathomKey', options.fathomKey);
    console.log(chalk.green('✓ Fathom API key configured'));
  }
}
