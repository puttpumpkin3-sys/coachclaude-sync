/**
 * Claude Project Import
 *
 * Imports conversation history and context from Claude project exports.
 * Claude allows exporting project data as a ZIP file.
 */

import { createReadStream } from 'fs';
import { readFile, readdir, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import extract from 'extract-zip';
import { pushToCoachClaude } from '../api/coachclaude.js';
import { markSynced, isSynced } from '../config.js';

interface ClaudeConversation {
  id: string;
  title: string;
  created_at: string;
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    timestamp?: string;
  }>;
}

interface ImportOptions {
  dryRun?: boolean;
}

/**
 * Extract and parse Claude project export
 */
async function parseClaudeExport(zipPath: string): Promise<ClaudeConversation[]> {
  const extractDir = join(tmpdir(), `claude-export-${Date.now()}`);

  try {
    // Extract ZIP
    await extract(zipPath, { dir: extractDir });

    // Find conversation files
    const files = await readdir(extractDir, { recursive: true });
    const conversations: ClaudeConversation[] = [];

    for (const file of files) {
      if (typeof file === 'string' && file.endsWith('.json')) {
        try {
          const content = await readFile(join(extractDir, file), 'utf-8');
          const data = JSON.parse(content);

          // Handle different export formats
          if (Array.isArray(data)) {
            // Multiple conversations in one file
            conversations.push(...data);
          } else if (data.messages) {
            // Single conversation
            conversations.push(data);
          }
        } catch {
          // Skip invalid JSON files
        }
      }
    }

    return conversations;
  } finally {
    // Cleanup
    await rm(extractDir, { recursive: true, force: true });
  }
}

/**
 * Convert Claude conversation to a readable format
 */
function formatConversation(conv: ClaudeConversation): string {
  const lines: string[] = [];

  lines.push(`# ${conv.title || 'Untitled Conversation'}`);
  lines.push(`Date: ${conv.created_at}`);
  lines.push('');

  for (const msg of conv.messages) {
    const speaker = msg.role === 'user' ? 'User' : 'Claude';
    lines.push(`**${speaker}:**`);
    lines.push(msg.content);
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Import Claude project export to Coach Claude
 */
export async function importClaudeProject(
  zipPath: string,
  options: ImportOptions = {}
): Promise<number> {
  const conversations = await parseClaudeExport(zipPath);
  let importedCount = 0;

  console.log(`  Found ${conversations.length} conversations in export`);

  for (const conv of conversations) {
    // Skip if already imported
    const syncId = `claude:${conv.id}`;
    if (isSynced(syncId)) {
      continue;
    }

    if (options.dryRun) {
      console.log(`  Would import: ${conv.title || 'Untitled'} (${conv.created_at})`);
      importedCount++;
      continue;
    }

    try {
      const content = formatConversation(conv);

      await pushToCoachClaude({
        type: 'conversation',
        source: 'claude-project',
        sourceId: conv.id,
        title: conv.title || 'Claude Conversation',
        date: conv.created_at,
        content,
        metadata: {
          messageCount: conv.messages.length
        }
      });

      markSynced(syncId);
      importedCount++;
    } catch (error) {
      console.error(`  Failed to import ${conv.title}: ${error}`);
    }
  }

  return importedCount;
}
