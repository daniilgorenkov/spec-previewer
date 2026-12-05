import { parseSpec, type Section, type Spec } from './parser';

export type Location = { path: string; anchor: string | null };
const eol = (source:string) => source.includes('\r\n') ? '\r\n' : '\n';
const lineEnding = (source:string, value:string) => value.replace(/\r\n|\r|\n/g,eol(source));
const blank = (source:string) => eol(source).repeat(2);
function locate(source:string, anchor:string|null) {
  const spec = parseSpec(source);
  const section = anchor === null ? spec.sections[0] : spec.sections.find(s=>s.depth>0 && s.anchor===anchor);
  if (!section) throw new Error('Section no longer exists. Select it again.');
  return {spec,section};
}

/** Modify only the selected heading's direct body, never its descendant sections. */
export function replaceBody(source:string, anchor:string, body:string) {
  const {section}=locate(source,anchor);
  if (parseSpec(body).sections.length>1) throw new Error('Use Add child section to create headings, or edit the complete Markdown file.');
  const value=lineEnding(source,body).replace(/^(?:\r?\n)+|(?:\r?\n)+$/g,'');
  const next=source.slice(0,section.start)+blank(source)+(value?value+blank(source):'')+source.slice(section.end);
  const before=parseSpec(source).sections.map(s=>s.anchor);
  const after=parseSpec(next).sections.map(s=>s.anchor);
  if(JSON.stringify(before)!==JSON.stringify(after)) throw new Error('This edit would alter other headings (for example an unclosed code fence). Use the full source editor instead.');
  return next;
}

/** Insert after the parent's subtree, before its next sibling. */
export function addChild(source:string,parentAnchor:string|null,title:string):{source:string;anchor:string} {
  const {spec,section}=locate(source,parentAnchor);
  const name=title.trim();
  if(!name||/[\r\n]/.test(name)||section.depth>=6) throw new Error('Enter a single-line heading; Markdown supports at most six levels.');
  const heading='#'.repeat(section.depth+1)+' '+name;
  const parsed=parseSpec(heading).sections[1];
  if(!parsed||parsed.title!==name) throw new Error('Use a plain heading title, without Markdown formatting.');
  if(spec.sections.some(s=>s.depth>0&&s.anchor===parsed.anchor)) throw new Error('A heading with that anchor already exists. Choose a unique title.');
  const index=spec.sections.indexOf(section);
  let stop=source.length;
  if(section.depth>0){
    const following=spec.sections.slice(index+1);
    const sibling=following.find(s=>s.depth<=section.depth);
    if(sibling)stop=spec.sections[spec.sections.indexOf(sibling)-1].end;
  }
  const next=source.slice(0,stop)+blank(source)+heading+blank(source)+source.slice(stop);
  const result=parseSpec(next);
  const created=result.sections.find(s=>s.depth>0&&s.anchor===parsed.anchor);
  if(!created||created.parentId!==section.id||result.sections.length!==spec.sections.length+1) throw new Error('Could not insert a child without changing the existing document structure.');
  return {source:next,anchor:created.anchor};
}

function encodeComponent(value:string) {return encodeURIComponent(value).replace(/[!'()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase());}
function encodePath(path:string) {return path.split('/').map(encodeComponent).join('/');}
export function linkUrl(from:Location,to:Location) {
  if(from.path===to.path){
    if(to.anchor===null) throw new Error('A document root is not an anchor. Select a heading.');
    return '#'+encodeComponent(to.anchor);
  }
  const base=from.path.split('/').slice(0,-1), target=to.path.split('/');
  while(base.length&&target.length&&base[0]===target[0]){base.shift();target.shift();}
  const path='../'.repeat(base.length)+encodePath(target.join('/'));
  return path+(to.anchor===null?'':'#'+encodeComponent(to.anchor));
}
export function addReference(source:string,from:Location,to:Location,label:string) {
  if(from.path===to.path&&from.anchor===to.anchor)throw new Error('Select a different target node.');
  const {section,spec}=locate(source,from.anchor);
  const url=linkUrl(from,to);
  const safeLabel=label.replace(/[\r\n]+/g,' ').replace(/[\\[\]<>]/g,'\\$&');
  const reference='- Related: ['+safeLabel+']('+url+')';
  const normalizedUrl=url;
  const existing=from.path===to.path
    ? spec.relations.some(r=>r.kind==='reference'&&r.source===section.id&&r.target==='heading:'+to.anchor)
    : spec.crossReferences?.some(r=>r.source===section.id&&r.url===normalizedUrl);
  if(existing) throw new Error('This reference already exists.');
  const body=section.body.replace(/(?:\r?\n)+$/g,'')+blank(source)+reference;
  const next=from.anchor===null
    ? body+blank(source)+source.slice(section.end)
    : replaceBody(source,from.anchor,body);
  const result=parseSpec(next);
  const visible=from.path===to.path
    ? result.relations.some(r=>r.kind==='reference'&&r.source===section.id&&r.target==='heading:'+to.anchor)
    : result.crossReferences?.some(r=>r.source===section.id&&r.url===normalizedUrl);
  if(!visible)throw new Error('The reference could not be inserted as a Markdown link. Check the source for an unclosed block.');
  return next;
}

export function collapseGraph(spec:Spec, collapsed:ReadonlySet<string>):Spec {
  const byId=new Map(spec.sections.map(s=>[s.id,s]));
  const hidden=new Map<string,number>();
  const visible=spec.sections.filter(s=>{
    let parent=s.parentId;
    let owner:string|undefined;
    while(parent){
      if(collapsed.has(parent))owner=parent;
      parent=byId.get(parent)?.parentId??null;
    }
    if(owner){hidden.set(owner,(hidden.get(owner)??0)+1);return false;}
    return true;
  });
  const ids=new Set(visible.map(s=>s.id));
  return {...spec,sections:visible.map(s=>({...s,hiddenCount:hidden.get(s.id)})),relations:spec.relations.filter(r=>ids.has(r.source)&&ids.has(r.target))};
}

export function createCapability(files:Record<string,string>,name:string):{path:string;source:string} {
  const id=name.trim();
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))throw new Error('Use a lowercase kebab-case capability name.');
  const path='specs/'+id+'/spec.md';
  if(Object.hasOwn(files,path))throw new Error('That capability already exists.');
  return {path,source:'# '+id+'\n\n## Purpose\n\nDescribe the purpose of this capability.\n\n## Requirements\n\n'};
}
