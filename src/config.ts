/**
 * Configuration management for Coach Claude Sync
 * Uses Conf to store settings in ~/.config/coachclaude-sync
 */

import Conf from 'conf';

interface SyncConfig {
  apiKey?: string;
  apiUrl: string;
  granolaFolder?: string;
  fathomKey?: string;
  googleDriveConnected?: boolean;
  googleRefreshToken?: string;
  lastSync?: {
    granola?: string;
    fathom?: string;
    drive?: string;
    calendar?: string;
  };
  syncedItems?: string[]; // IDs of already-synced items (for dedup)
}

const config = new Conf<SyncConfig>({
  projectName: 'coachclaude-sync',
  defaults: {
    apiUrl: 'https://coachclaude2.vercel.app',
    syncedItems: []
  }
});

export function getConfig(): SyncConfig {
  return {
    apiKey: config.get('apiKey'),
    apiUrl: config.get('apiUrl'),
    granolaFolder: config.get('granolaFolder'),
    fathomKey: config.get('fathomKey'),
    googleDriveConnected: config.get('googleDriveConnected'),
    googleRefreshToken: config.get('googleRefreshToken'),
    lastSync: config.get('lastSync'),
    syncedItems: config.get('syncedItems')
  };
}

export function setConfig<K extends keyof SyncConfig>(key: K, value: SyncConfig[K]): void {
  config.set(key, value);
}

export function clearConfig(): void {
  config.clear();
}

export function markSynced(itemId: string): void {
  const synced = config.get('syncedItems') || [];
  if (!synced.includes(itemId)) {
    synced.push(itemId);
    config.set('syncedItems', synced);
  }
}

export function isSynced(itemId: string): boolean {
  const synced = config.get('syncedItems') || [];
  return synced.includes(itemId);
}

export function updateLastSync(source: keyof NonNullable<SyncConfig['lastSync']>): void {
  const lastSync = config.get('lastSync') || {};
  lastSync[source] = new Date().toISOString();
  config.set('lastSync', lastSync);
}
