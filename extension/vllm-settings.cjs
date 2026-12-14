const {readWorkspaceFile} = require('./workspace-files.cjs');

const assignments = /(?:^|\n)[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*=[ \t]*(?:"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'|`([^`]*)`|([^#\r\n]*))[ \t]*(?:#[^\r\n]*)?(?=\r?\n|$)/g;

function parseWorkspaceVllmEnv(text) {
  const values = {};
  for (const [,key,double,single,backtick,unquoted] of text.replace(/^\uFEFF/,'').matchAll(assignments)) {
    if (key!=='BASE_URL' && key!=='MODEL_NAME') continue;
    if (unquoted && /^["'`]/.test(unquoted.trim())) {
      throw new Error('Invalid quoting for '+key+' in workspace .env.');
    }
    const value = double?.replace(/\\([\\"])/g,'$1') ?? single ?? backtick ?? unquoted;
    values[key] = value.trim();
  }
  return values;
}

async function resolveVllmSettings(root,defaults,overrides={}) {
  for (const key of ['baseUrl','model']) {
    const value = overrides?.[key];
    if (value!==undefined && (typeof value!=='string' || value.length>2048)) {
      throw new Error('Invalid vLLM connection settings.');
    }
  }
  const rawToken = overrides?.token;
  if (rawToken!==undefined && (typeof rawToken!=='string' || rawToken.length>4096 ||
      !/^[A-Za-z0-9._~+\/=-]*$/.test(rawToken.trim()))) {
    throw new Error('Invalid vLLM bearer token.');
  }
  const token = rawToken?.trim() || undefined;
  const baseUrl = overrides?.baseUrl?.trim();
  const model = overrides?.model?.trim();
  const settings = token ? {...defaults,token} : defaults;
  if (baseUrl && model) return {...settings,baseUrl,model};
  let values;
  try {
    const {text} = await readWorkspaceFile(root,'.env');
    values = parseWorkspaceVllmEnv(text);
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
  }
  return {...settings,
    baseUrl:baseUrl || values?.BASE_URL || defaults.baseUrl,
    model:model || values?.MODEL_NAME || defaults.model,
  };
}

module.exports = {parseWorkspaceVllmEnv,resolveVllmSettings};
