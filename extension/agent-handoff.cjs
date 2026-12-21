const {access,stat} = require('node:fs/promises');
const {constants} = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const agents = new Map([
  ['codex',{name:'Codex',command:'codex',setting:'codexPath'}],
  ['claude',{name:'Claude Code',command:'claude',setting:'claudeCodePath',bin:['.local','bin']}],
  ['opencode',{name:'OpenCode',command:'opencode',setting:'openCodePath',bin:['.opencode','bin']}],
]);

async function findAgent(provider,readSetting) {
  const agent = agents.get(provider);
  if (!agent) throw new Error('Choose a supported coding CLI.');
  const configuredPath = readSetting(agent.setting);
  const setting = 'specPreviewer.'+agent.setting;
  const windows = process.platform==='win32';
  if (configuredPath && (!path.isAbsolute(configuredPath) ||
      (windows && path.extname(configuredPath).toLowerCase()!=='.exe'))) {
    throw new Error('Set '+setting+' to an absolute executable path'+(windows?' ending in .exe.':'.'));
  }
  const directories = (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute);
  if (agent.bin) directories.push(path.join(os.homedir(),...agent.bin));
  const executable = agent.command+(windows?'.exe':'');
  const candidates = configuredPath ? [configuredPath] : directories.map(dir=>path.join(dir,executable));
  for (const candidate of candidates) {
    try {
      await access(candidate,constants.X_OK);
      if ((await stat(candidate)).isFile()) return {program:candidate,name:agent.name};
    } catch (error) {
      if (!['ENOENT','ENOTDIR','EACCES','EPERM'].includes(error.code)) throw error;
    }
  }
  throw new Error(configuredPath ? agent.name+' is unavailable at the path in '+setting+'.'
    : agent.name+' was not found. Install it or set '+setting+'.');
}

function buildTask({change,stage,request,rules,regenerate}) {
  const directory = 'openspec/changes/'+change;
  const sections = stage==='apply' ? [
    `Implement the reviewed OpenSpec change \`${change}\` in \`${directory}\`.`,
    `Read the workspace instructions and run \`openspec instructions apply --change ${change} --json\`. Use the installed openspec-apply-change skill if available. Read the indicated artifacts and architecture.md if present, implement the remaining tasks, verify the changes, and update the task checklist as work is completed.`,
    'Leave archiving and Git commits to the user.',
  ] : regenerate ? [
    `Regenerate the existing OpenSpec plan for \`${change}\` in \`${directory}\`.`,
    `Read the workspace instructions, the original change README.md if present, and the existing plan. Run \`openspec status --change ${change} --json\` and use native OpenSpec instructions to revise the plan artifacts in dependency order. Rework existing drafts even if OpenSpec marks them as done. Use them as context and incorporate any updated user request.`,
    'Keep changes within the selected change’s proposal, design, delta specifications, tasks, and architecture plan. Preserve the original brief and any completed task records. Stop when the revised plan is ready for review. Do not apply, archive, or commit the change.',
  ] : [
    `Draft the OpenSpec plan for \`${change}\` in \`${directory}\`.`,
    `Read the workspace instructions and the change README.md if present. Run \`openspec status --change ${change} --json\` and use native OpenSpec instructions to write the missing artifacts in dependency order. Preserve existing artifacts and stop once the plan is ready for review. Keep edits inside the selected change directory.`,
  ];
  if (request?.trim()) sections.push('## User request\n\n'+request);
  if (rules?.trim()) {
    if (stage==='plan') sections.push('If the plan changes the architecture, describe the proposed changes in architecture.md and place declarations in the relevant delta requirements.');
    sections.push('## Architecture rules\n\n'+rules);
  }
  return sections.join('\n\n');
}

async function prepareAgentHandoff({provider,readSetting,openSpecPath,...task}) {
  const {program,name} = await findAgent(provider,readSetting);
  const searchPath = [path.dirname(program),openSpecPath ? path.dirname(openSpecPath) : '',process.env.PATH]
    .filter(Boolean).join(path.delimiter);
  const prompt = buildTask(task);
  // Leave room for Windows command-line quoting and the Unix per-argument limit.
  const fitsArgument = !prompt.includes('\0') &&
    (process.platform==='win32' ? prompt.length<=15000 : Buffer.byteLength(prompt)<=120*1024);
  const args = provider==='codex' && fitsArgument ? ['--',prompt] : [];
  return {
    program,
    name,
    task:prompt,
    args,
    env:{PATH:searchPath,OPENSPEC_TELEMETRY:'0',DO_NOT_TRACK:'1'},
  };
}

module.exports = {findAgent,prepareAgentHandoff};
