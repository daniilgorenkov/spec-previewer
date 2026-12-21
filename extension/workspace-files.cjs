const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');

const MAX_FILE = 2 * 1024 * 1024;
const MAX_TOTAL = 20 * 1024 * 1024;
const MAX_FILES = 2000;

function relativePath(value) {
  if (typeof value !== 'string' || /[\\:\x00-\x1f\x7f]/.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Expected a workspace-relative POSIX path.');
  }
  return value;
}

async function resolveWorkspacePath(root, relative, kind = 'file') {
  const segments = relativePath(relative).split('/');
  let location = root;
  for (const [index, segment] of segments.entries()) {
    location = path.join(location,segment);
    const stat = await fs.lstat(location);
    if (stat.isSymbolicLink()) throw new Error('Symbolic links are not supported: ' + relative);
    const expected = index === segments.length - 1 ? kind : 'directory';
    if (!(expected === 'directory' ? stat.isDirectory() : stat.isFile())) {
      throw new Error('Expected ' + expected + ': ' + relative);
    }
  }
  const real = await fs.realpath(location);
  const fromRoot = path.relative(root,real);
  if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('..' + path.sep) || path.isAbsolute(fromRoot)) {
    throw new Error('Path is outside the workspace: ' + relative);
  }
  return real;
}

async function readWorkspaceFile(root, relative, budget) {
  const location = await resolveWorkspacePath(root,relative);
  if (budget && budget.count >= MAX_FILES) throw new Error('Workspace snapshot exceeds 2000 documents.');
  const handle = await fs.open(location, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    const verified = await resolveWorkspacePath(root,relative);
    const current = await fs.stat(verified);
    if (verified !== location || stat.dev !== current.dev || stat.ino !== current.ino) {
      throw new Error('Document changed while being opened: ' + relative);
    }
    const limit = Math.min(MAX_FILE, budget ? MAX_TOTAL - budget.bytes : MAX_FILE);
    if (!stat.isFile() || stat.size > limit) throw new Error('Document exceeds workspace size limit: ' + relative);
    const buffer = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const {bytesRead} = await handle.read(buffer,offset,buffer.length-offset,offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > stat.size) throw new Error('Document changed while being read: ' + relative);
    if (budget) { budget.bytes += offset; budget.count++; }
    return {location,text:buffer.toString('utf8',0,offset)};
  } finally { await handle.close(); }
}

async function writeNewWorkspaceFile(root, relative, text) {
  const parts = relativePath(relative).split('/');
  const filename = parts.pop();
  const directory = parts.length ? await resolveWorkspacePath(root,parts.join('/'),'directory') : root;
  const location = path.join(directory,filename);
  const flags = constants.O_NOFOLLOW | constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
  const handle = await fs.open(location,flags);
  try { await handle.writeFile(text,'utf8'); }
  catch (error) {
    const written = await handle.stat();
    const current = await fs.lstat(location).catch(()=>null);
    if (current?.ino===written.ino && current.dev===written.dev) await fs.unlink(location);
    throw error;
  } finally { await handle.close(); }
  return location;
}

function evidenceRange(text, startLine, endLine) {
  if (startLine === undefined && endLine === undefined) return {start:0,end:text.length};
  const starts = [0];
  for (const match of text.matchAll(/\r\n|\n|\r/g)) starts.push(match.index + match[0].length);
  if (starts.at(-1) === text.length && starts.length > 1) starts.pop();
  if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) ||
      startLine < 1 || endLine < startLine || endLine > starts.length) {
    throw new Error('Evidence range is outside the document.');
  }
  return {start:starts[startLine-1],end:starts[endLine] ?? text.length};
}

module.exports = { relativePath, resolveWorkspacePath, readWorkspaceFile, writeNewWorkspaceFile, evidenceRange };
