/**
 * Google Drive Integration
 *
 * Syncs client sheets, docs, and folder contents from Google Drive.
 * Uses OAuth via Coach Claude's existing Google connection.
 */

import { google } from 'googleapis';
import { getConfig, markSynced, isSynced, updateLastSync } from '../config.js';
import { pushToCoachClaude } from '../api/coachclaude.js';

interface DriveFolder {
  id: string;
  name: string;
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  parents?: string[];
}

interface SyncOptions {
  folderId?: string;
  since?: Date;
  dryRun?: boolean;
}

/**
 * Get authenticated Google Drive client
 */
async function getDriveClient() {
  const config = getConfig();

  if (!config.googleRefreshToken) {
    throw new Error(
      'Google Drive not connected. Connect via Coach Claude settings first.'
    );
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );

  oauth2Client.setCredentials({
    refresh_token: config.googleRefreshToken
  });

  return google.drive({ version: 'v3', auth: oauth2Client });
}

/**
 * List folders in Drive
 */
export async function listDriveFolders(): Promise<DriveFolder[]> {
  const drive = await getDriveClient();

  const response = await drive.files.list({
    q: "mimeType='application/vnd.google-apps.folder' and trashed=false",
    fields: 'files(id, name)',
    orderBy: 'name'
  });

  return (response.data.files || []).map(f => ({
    id: f.id!,
    name: f.name!
  }));
}

/**
 * List files in a folder (or root)
 */
async function listFiles(folderId?: string, since?: Date): Promise<DriveFile[]> {
  const drive = await getDriveClient();

  let query = 'trashed=false';
  if (folderId) {
    query += ` and '${folderId}' in parents`;
  }
  if (since) {
    query += ` and modifiedTime > '${since.toISOString()}'`;
  }

  // Only get supported file types
  const supportedTypes = [
    "mimeType='application/vnd.google-apps.document'",
    "mimeType='application/vnd.google-apps.spreadsheet'",
    "mimeType='text/plain'",
    "mimeType='application/pdf'"
  ];
  query += ` and (${supportedTypes.join(' or ')})`;

  const response = await drive.files.list({
    q: query,
    fields: 'files(id, name, mimeType, modifiedTime, parents)',
    orderBy: 'modifiedTime desc',
    pageSize: 100
  });

  return (response.data.files || []) as DriveFile[];
}

/**
 * Export file content based on type
 */
async function getFileContent(file: DriveFile): Promise<string> {
  const drive = await getDriveClient();

  if (file.mimeType === 'application/vnd.google-apps.document') {
    // Export Google Docs as plain text
    const response = await drive.files.export({
      fileId: file.id,
      mimeType: 'text/plain'
    });
    return response.data as string;
  }

  if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    // Export Google Sheets as CSV
    const response = await drive.files.export({
      fileId: file.id,
      mimeType: 'text/csv'
    });
    return response.data as string;
  }

  // For other files, try to get content directly
  const response = await drive.files.get({
    fileId: file.id,
    alt: 'media'
  });
  return response.data as string;
}

/**
 * Sync Google Drive documents to Coach Claude
 */
export async function syncGoogleDrive(options: SyncOptions = {}): Promise<number> {
  const config = getConfig();

  if (!config.googleRefreshToken) {
    // Silently skip if not connected
    return 0;
  }

  const files = await listFiles(options.folderId, options.since);
  let syncedCount = 0;

  for (const file of files) {
    // Skip if already synced (unless modified)
    const syncId = `drive:${file.id}:${file.modifiedTime}`;
    if (isSynced(syncId)) {
      continue;
    }

    if (options.dryRun) {
      console.log(`  Would sync: ${file.name} (${file.mimeType})`);
      syncedCount++;
      continue;
    }

    try {
      const content = await getFileContent(file);

      // Determine document type
      let docType = 'document';
      if (file.mimeType.includes('spreadsheet')) {
        docType = 'spreadsheet';
      }

      await pushToCoachClaude({
        type: docType,
        source: 'google-drive',
        sourceId: file.id,
        title: file.name,
        date: file.modifiedTime,
        content,
        metadata: {
          mimeType: file.mimeType,
          folderId: file.parents?.[0]
        }
      });

      markSynced(syncId);
      syncedCount++;
    } catch (error) {
      console.error(`  Failed to sync ${file.name}: ${error}`);
    }
  }

  if (!options.dryRun) {
    updateLastSync('drive');
  }

  return syncedCount;
}
