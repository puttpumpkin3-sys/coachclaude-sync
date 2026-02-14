/**
 * Google Calendar Integration
 *
 * Syncs calendar events to help with client meeting detection.
 * Uses OAuth via Coach Claude's existing Google connection.
 */

import { google } from 'googleapis';
import { getConfig, markSynced, isSynced, updateLastSync } from '../config.js';
import { pushToCoachClaude } from '../api/coachclaude.js';

interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: Array<{ email: string; displayName?: string }>;
  location?: string;
}

interface SyncOptions {
  since?: Date;
  dryRun?: boolean;
}

/**
 * Get authenticated Google Calendar client
 */
async function getCalendarClient() {
  const config = getConfig();

  if (!config.googleRefreshToken) {
    throw new Error(
      'Google Calendar not connected. Connect via Coach Claude settings first.'
    );
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );

  oauth2Client.setCredentials({
    refresh_token: config.googleRefreshToken
  });

  return google.calendar({ version: 'v3', auth: oauth2Client });
}

/**
 * List calendar events
 */
async function listEvents(since?: Date): Promise<CalendarEvent[]> {
  const calendar = await getCalendarClient();

  const timeMin = since || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // Default: last 30 days
  const timeMax = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // Next 7 days

  const response = await calendar.events.list({
    calendarId: 'primary',
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 100
  });

  return (response.data.items || []) as CalendarEvent[];
}

/**
 * Sync Google Calendar events to Coach Claude
 *
 * This helps Coach Claude:
 * 1. Detect upcoming client meetings for pre-session prep
 * 2. Match transcripts to calendar events
 * 3. Track coaching frequency
 */
export async function syncGoogleCalendar(options: SyncOptions = {}): Promise<number> {
  const config = getConfig();

  if (!config.googleRefreshToken) {
    // Silently skip if not connected
    return 0;
  }

  const events = await listEvents(options.since);
  let syncedCount = 0;

  for (const event of events) {
    // Skip if already synced
    const eventDate = event.start.dateTime || event.start.date || '';
    const syncId = `calendar:${event.id}:${eventDate}`;
    if (isSynced(syncId)) {
      continue;
    }

    if (options.dryRun) {
      console.log(`  Would sync: ${event.summary} (${eventDate})`);
      syncedCount++;
      continue;
    }

    try {
      await pushToCoachClaude({
        type: 'calendar-event',
        source: 'google-calendar',
        sourceId: event.id,
        title: event.summary,
        date: eventDate,
        content: event.description || '',
        attendees: event.attendees?.map(a => a.displayName || a.email),
        metadata: {
          location: event.location,
          endTime: event.end.dateTime || event.end.date
        }
      });

      markSynced(syncId);
      syncedCount++;
    } catch (error) {
      console.error(`  Failed to sync ${event.summary}: ${error}`);
    }
  }

  if (!options.dryRun) {
    updateLastSync('calendar');
  }

  return syncedCount;
}
