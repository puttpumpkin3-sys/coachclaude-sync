/**
 * Coach Claude API Client
 *
 * Pushes synced content to Coach Claude's import API.
 */

import { getConfig } from '../config.js';

interface SyncPayload {
  type: string;
  source: string;
  sourceId: string;
  title: string;
  date: string;
  content: string;
  attendees?: string[];
  metadata?: Record<string, unknown>;
}

interface ImportResponse {
  success: boolean;
  clientId?: string;
  clientName?: string;
  sessionId?: string;
  error?: string;
}

/**
 * Push content to Coach Claude
 *
 * The API will:
 * 1. Match content to existing clients (by attendees, keywords, etc.)
 * 2. Create sessions or notes as appropriate
 * 3. Return what was created/updated
 */
export async function pushToCoachClaude(payload: SyncPayload): Promise<ImportResponse> {
  const config = getConfig();

  if (!config.apiKey) {
    throw new Error('Coach Claude API key not configured');
  }

  const response = await fetch(`${config.apiUrl}/api/sync/import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
      'X-Sync-Source': payload.source
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Coach Claude API error: ${response.status} - ${error}`);
  }

  return response.json();
}

/**
 * Batch import multiple items
 */
export async function batchImport(items: SyncPayload[]): Promise<{
  imported: number;
  failed: number;
  errors: string[];
}> {
  const config = getConfig();

  if (!config.apiKey) {
    throw new Error('Coach Claude API key not configured');
  }

  const response = await fetch(`${config.apiUrl}/api/sync/batch-import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({ items })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Coach Claude API error: ${response.status} - ${error}`);
  }

  return response.json();
}

/**
 * Get list of clients for matching
 */
export async function getClients(): Promise<Array<{
  id: string;
  name: string;
  email?: string;
  company?: string;
}>> {
  const config = getConfig();

  if (!config.apiKey) {
    throw new Error('Coach Claude API key not configured');
  }

  const response = await fetch(`${config.apiUrl}/api/sync/clients`, {
    headers: {
      'Authorization': `Bearer ${config.apiKey}`
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch clients: ${response.status}`);
  }

  const data = await response.json();
  return data.clients;
}

/**
 * Check API connection
 */
export async function checkConnection(): Promise<boolean> {
  const config = getConfig();

  if (!config.apiKey) {
    return false;
  }

  try {
    const response = await fetch(`${config.apiUrl}/api/sync/health`, {
      headers: {
        'Authorization': `Bearer ${config.apiKey}`
      }
    });
    return response.ok;
  } catch {
    return false;
  }
}
