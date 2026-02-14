/**
 * Granola Integration
 *
 * Uses the granola-cli (https://github.com/magarcia/granola-cli)
 * to fetch meeting transcripts from Granola.
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import { getConfig, markSynced, isSynced, updateLastSync } from '../config.js';
import { pushToCoachClaude } from '../api/coachclaude.js';

const execAsync = promisify(exec);

interface GranolaFolder {
  name: string;
  id: string;
  count: number;
}

interface GranolaMeeting {
  id: string;
  title: string;
  date: string;
  folder?: string;
  attendees?: string[];
  transcript?: string;
  notes?: string;
}

interface SyncOptions {
  folder?: string;
  since?: Date;
  dryRun?: boolean;
}

/**
 * Check if granola-cli is installed
 */
async function checkGranolaCli(): Promise<boolean> {
  try {
    await execAsync('granola --version');
    return true;
  } catch {
    return false;
  }
}

/**
 * List available Granola folders
 */
export async function listGranolaFolders(): Promise<GranolaFolder[]> {
  const hasGranola = await checkGranolaCli();
  if (!hasGranola) {
    throw new Error('granola-cli not installed. Run: npm install -g granola-cli');
  }

  try {
    // Get workspaces/folders from granola
    const { stdout } = await execAsync('granola meetings list --format json --limit 100');
    const meetings = JSON.parse(stdout);

    // Extract unique folders with counts
    const folderCounts = new Map<string, number>();
    for (const meeting of meetings) {
      const folder = meeting.folder || 'Uncategorized';
      folderCounts.set(folder, (folderCounts.get(folder) || 0) + 1);
    }

    return Array.from(folderCounts.entries()).map(([name, count]) => ({
      name,
      id: name.toLowerCase().replace(/\s+/g, '-'),
      count
    }));
  } catch (error) {
    // If granola-cli isn't authenticated, provide helpful message
    if (error instanceof Error && error.message.includes('auth')) {
      throw new Error('Granola not authenticated. Run: granola auth login');
    }
    throw error;
  }
}

/**
 * Fetch meetings from Granola
 */
async function fetchGranolaMeetings(options: SyncOptions): Promise<GranolaMeeting[]> {
  const hasGranola = await checkGranolaCli();
  if (!hasGranola) {
    throw new Error('granola-cli not installed. Run: npm install -g granola-cli');
  }

  const config = getConfig();
  const folder = options.folder || config.granolaFolder;

  let cmd = 'granola meetings list --format json --limit 200';
  if (folder) {
    cmd += ` --folder "${folder}"`;
  }
  if (options.since) {
    cmd += ` --after "${options.since.toISOString().split('T')[0]}"`;
  }

  try {
    const { stdout } = await execAsync(cmd);
    return JSON.parse(stdout);
  } catch (error) {
    if (error instanceof Error && error.message.includes('auth')) {
      throw new Error('Granola not authenticated. Run: granola auth login');
    }
    throw error;
  }
}

/**
 * Get full meeting details including transcript
 */
async function getMeetingDetails(meetingId: string): Promise<GranolaMeeting> {
  const { stdout } = await execAsync(`granola meetings show ${meetingId} --format json`);
  return JSON.parse(stdout);
}

/**
 * Sync Granola transcripts to Coach Claude
 */
export async function syncGranola(options: SyncOptions = {}): Promise<number> {
  const meetings = await fetchGranolaMeetings(options);
  let syncedCount = 0;

  for (const meeting of meetings) {
    // Skip if already synced
    const syncId = `granola:${meeting.id}`;
    if (isSynced(syncId)) {
      continue;
    }

    if (options.dryRun) {
      console.log(`  Would sync: ${meeting.title} (${meeting.date})`);
      syncedCount++;
      continue;
    }

    try {
      // Get full meeting details with transcript
      const details = await getMeetingDetails(meeting.id);

      // Push to Coach Claude
      await pushToCoachClaude({
        type: 'transcript',
        source: 'granola',
        sourceId: meeting.id,
        title: details.title,
        date: details.date,
        content: details.transcript || details.notes || '',
        attendees: details.attendees,
        metadata: {
          folder: details.folder
        }
      });

      markSynced(syncId);
      syncedCount++;
    } catch (error) {
      console.error(`  Failed to sync ${meeting.title}: ${error}`);
    }
  }

  if (!options.dryRun) {
    updateLastSync('granola');
  }

  return syncedCount;
}
