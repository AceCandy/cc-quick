import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const isMain = url => process.argv[1] && url === pathToFileURL(process.argv[1]).href;

export async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' && path.endsWith('.ai.json')) return {};
    throw error;
  }
}

export function writeJson(path, value) {
  const newline = path.endsWith('.ai.json') ? '\n' : '';
  return writeFile(path, JSON.stringify(value, null, 2) + newline);
}
