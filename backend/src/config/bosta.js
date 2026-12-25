import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fail } from '../utils/http-error.js';

export function validateBostaKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._~+/:=-]{12,4096}$/.test(value.trim()))
    fail(400, 'Paste a valid Bosta API key without spaces or line breaks.');
  return value.trim();
}

export function createBostaSettingsStore({ envPath = fileURLToPath(new URL('../../.env', import.meta.url)), env = process.env } = {}) {
  let writing = false;
  return {
    async saveApiKey(value) {
      const key = validateBostaKey(value);
      if (env.NODE_ENV === 'production') fail(409, 'Save BOSTA_API_KEY in your hosting provider secret settings, then restart the app.');
      if (writing) fail(409, 'Another integration setting is being saved. Try again.');
      writing = true;
      const temporary = `${envPath}.${randomUUID()}.tmp`;
      try {
        let contents = '';
        try { contents = await readFile(envPath, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        // Preserve every other private setting verbatim. The validated key is a
        // single dotenv-safe token; it cannot inject additional environment vars.
        const line = `BOSTA_API_KEY=${key}`;
        const pattern = /^\s*(?:export\s+)?BOSTA_API_KEY\s*=.*$/gm;
        const updated = pattern.test(contents) ? contents.replace(pattern, line)
          : `${contents}${contents.endsWith('\n') || !contents ? '' : '\n'}${line}\n`;
        await writeFile(temporary, updated, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
        await rename(temporary, envPath);
        env.BOSTA_API_KEY = key;
      } finally { writing = false; await unlink(temporary).catch(() => {}); }
    },
  };
}
