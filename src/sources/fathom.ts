/**
 * Fathom Integration
 *
 * Uses Fathom's Public API to fetch meeting transcripts.
 * API docs: https://developers.fathom.ai
 */

import { getConfig, markSynced, isSynced, updateLastSync } from '../config.js';
import { pushToCoachClaude } from '../api/coachclaude.js';

const FATHOM_API_BASE = 'https://api.fathom.video/v1';

interface FathomRecording {
  id: string;
  title: string;
  created_at: string;
  duration: number;
  participants: Array<{ name: string; email?: string }>;
  summary?: string;
  action_items?: string[];
}

interface FathomTranscript {
  segments: Array<{
    speaker: string;
    text: string;
    start: number;
    end: number;
  }>;
}

interface SyncOptions {
  since?: Date;
  dryRun?: boolean;
}

/**
 * Make authenticated request to Fathom API
 */
async function fathomRequest<T>(endpoint: string): Promise<T> {
  const config = getConfig();
  if (!config.fathomKey) {
    throw new Error('Fathom API key not configured. Run: cc-sync config --fathom-key <key>');
  }

  const response = await fetch(`${FATHOM_API_BASE}${endpoint}`, {
    headers: {
      'X-Api-Key': config.fathomKey,
      'Content-Type': 'application/json'
    }
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Invalid Fathom API key');
    }
    throw new Error(`Fathom API error: ${response.status}`);
  }

  return response.json();
}

/**
 * List recordings from Fathom
 */
async function listRecordings(since?: Date): Promise<FathomRecording[]> {
  // Fathom API returns paginated results
  const recordings: FathomRecording[] = [];
  let cursor: string | undefined;

  do {
    const params = new URLSearchParams();
    if (cursor) params.set('cursor', cursor);
    if (since) params.set('created_after', since.toISOString());
    params.set('limit', '50');

    const response = await fathomRequest<{
      data: FathomRecording[];
      next_cursor?: string;
    }>(`/recordings?${params}`);

    recordings.push(...response.data);
    cursor = response.next_cursor;
  } while (cursor);

  return recordings;
}

/**
 * Get transcript for a recording
 */
async function getTranscript(recordingId: string): Promise<string> {
  const transcript = await fathomRequest<FathomTranscript>(
    `/recordings/${recordingId}/transcript`
  );

  // Format transcript with speaker labels
  return transcript.segments
    .map(seg => `${seg.speaker}: ${seg.text}`)
    .join('\n');
}

/**
 * Sync Fathom transcripts to Coach Claude
 */
export async function syncFathom(options: SyncOptions = {}): Promise<number> {
  const config = getConfig();
  if (!config.fathomKey) {
    // Silently skip if not configured
    return 0;
  }

  const recordings = await listRecordings(options.since);
  let syncedCount = 0;

  for (const recording of recordings) {
    // Skip if already synced
    const syncId = `fathom:${recording.id}`;
    if (isSynced(syncId)) {
      continue;
    }

    if (options.dryRun) {
      console.log(`  Would sync: ${recording.title} (${recording.created_at})`);
      syncedCount++;
      continue;
    }

    try {
      // Get full transcript
      const transcript = await getTranscript(recording.id);

      // Push to Coach Claude
      await pushToCoachClaude({
        type: 'transcript',
        source: 'fathom',
        sourceId: recording.id,
        title: recording.title,
        date: recording.created_at,
        content: transcript,
        attendees: recording.participants.map(p => p.name),
        metadata: {
          duration: recording.duration,
          summary: recording.summary,
          actionItems: recording.action_items
        }
      });

      markSynced(syncId);
      syncedCount++;

      // Rate limiting: Fathom allows 60 requests/minute
      await new Promise(resolve => setTimeout(resolve, 1100));
    } catch (error) {
      console.error(`  Failed to sync ${recording.title}: ${error}`);
    }
  }

  if (!options.dryRun) {
    updateLastSync('fathom');
  }

  return syncedCount;
}
