const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {readWorkspaceFile} = require('./workspace-files.cjs');
const {resolveInferenceTarget} = require('./vllm-client.cjs');

const skillPath = 'skills/openspec-apply-change/SKILL.md';
const provider = 'spec-previewer-vllm';

async function readApplySkill(root) {
  for (const directory of ['.opencode','.codex','.agents']) {
    try { return (await readWorkspaceFile(root,directory+'/'+skillPath)).text; }
    catch (error) { if (error.code!=='ENOENT') throw error; }
  }
  throw new Error('OpenSpec apply skill is missing. Install the openspec-apply-change skill in the selected workspace.');
}

async function findOpenCode() {
  const executable = process.platform==='win32' ? 'opencode.exe' : 'opencode';
  const dirs = [...(process.env.PATH ?? '').split(path.delimiter),path.join(os.homedir(),'.opencode','bin')];
  for (const dir of dirs.filter(path.isAbsolute)) {
    const candidate = path.join(dir,executable);
    try {
      await fs.access(candidate,constants.X_OK);
      if ((await fs.stat(candidate)).isFile()) return candidate;
    } catch (error) {
      if (!['ENOENT','ENOTDIR','EACCES','EPERM'].includes(error.code)) throw error;
    }
  }
  throw new Error('OpenCode was not found. Install OpenCode or add it to the editor PATH.');
}

function buildApplyPrompt(change,instructions,skill,architectureRules) {
  return [
    'Use the installed openspec-apply-change skill to implement change '+change+'.',
    'Read the native context files, architecture.md if present, and the workspace development instructions. Keep implementation changes scoped to the task. Preserve requirement architecture fences and stable IDs. Do not archive the change or create a Git commit.',
    '# OpenSpec apply skill\n\n'+skill,
    '# Native OpenSpec apply instructions\n\n'+JSON.stringify({
      instruction:instructions.instruction,
      contextFiles:instructions.contextFiles,
      progress:instructions.progress,
      context:instructions.context,
      operationGuidance:instructions.operationGuidance,
    },null,2),
    '# Spec Previewer architecture rules\n\n'+architectureRules,
  ].join('\n\n');
}

function openCodeConfig(target) {
  return {
    model:provider+'/'+target.model,
    enabled_providers:[provider],
    autoupdate:false,
    share:'disabled',
    provider:{
      [provider]:{
        npm:'@ai-sdk/openai-compatible',
        name:'Spec Previewer vLLM',
        options:{
          baseURL:target.base.href.replace(/\/$/,''),
          ...(target.apiKey ? {apiKey:'{env:SPEC_PREVIEWER_VLLM_TOKEN}'} : {}),
        },
        models:{[target.model]:{name:target.model}},
      },
    },
    permission:{bash:'ask',external_directory:'deny',webfetch:'deny',websearch:'deny',task:'deny'},
  };
}

async function prepareApplySession(root,{change,instructions,rules,settings,openSpecPath}) {
  const [skill,program,target] = await Promise.all([
    readApplySkill(root),findOpenCode(),resolveInferenceTarget(settings),
  ]);
  const configuration = await fs.mkdtemp(path.join(os.tmpdir(),'spec-previewer-opencode-'));
  const searchPath = [path.dirname(program),openSpecPath ? path.dirname(openSpecPath) : '',process.env.PATH].filter(Boolean).join(path.delimiter);
  return {
    program,
    configuration,
    args:['--standalone','--prompt',buildApplyPrompt(change,instructions,skill,rules)],
    env:{
      PATH:searchPath,
      XDG_CONFIG_HOME:configuration,
      OPENCODE_CONFIG_DIR:configuration,
      OPENCODE_CONFIG_CONTENT:JSON.stringify(openCodeConfig(target)),
      OPENCODE_DISABLE_PROJECT_CONFIG:'1',
      OPENCODE_DISABLE_MODELS_FETCH:'1',
      OPENCODE_DISABLE_AUTOUPDATE:'1',
      OPENSPEC_TELEMETRY:'0',
      DO_NOT_TRACK:'1',
      SPEC_PREVIEWER_VLLM_TOKEN:target.apiKey ?? null,
    },
  };
}

module.exports = {buildApplyPrompt,openCodeConfig,prepareApplySession};
