import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** Whether the SDK will find a sign-in: a key or token, or a profile saved by `ant auth login`. Nothing is read from it. */
export function hasClaudeSignIn(): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true;
  const configs = path.join(process.env.ANTHROPIC_CONFIG_DIR || path.join(homedir(), '.config', 'anthropic'), 'configs');
  try {
    return existsSync(configs) && readdirSync(configs).some((name) => name.endsWith('.json'));
  } catch {
    return false;
  }
}
