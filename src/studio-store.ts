import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {RuleError} from './economy.ts';
export const kinds=['titulo','texto','divisoria','imagem','link','resposta','formulario'] as const;
export type BlockKind=typeof kinds[number];
export type Block={kind:BlockKind;label:string;value:string};
export type Draft={name:string;slug:string;blocks:Block[]};
export type Project={id:string;guild:string;owner:string;revision:number;draft:Draft};
const fail=(s:string):never=>{throw new RuleError(s);};
const str=(x:unknown,max:number,required=true)=>{
 if(typeof x!=='string'||x.length>max||(required&&!x.trim()))return fail('Texto ausente ou acima do limite de '+max+' caracteres.');
 return x.trim();
};
export function validateDraft(raw:unknown):Draft{
 if(!raw||typeof raw!=='object')return fail('Projeto inválido.');
 const d=raw as Record<string,unknown>,name=str(d.name,80),slug=str(d.slug,24,false);
 if(slug&&!/^[a-z0-9-]{1,24}$/.test(slug))return fail('Comando: use letras minúsculas, números e hífens.');
 if(!Array.isArray(d.blocks)||d.blocks.length<1||d.blocks.length>12)return fail('Use de 1 a 12 componentes.');
 const blocks=d.blocks.map((item:unknown):Block=>{
  if(!item||typeof item!=='object')return fail('Componente inválido.');
  const b=item as Record<string,unknown>,kind=b.kind as BlockKind;
  if(!kinds.includes(kind))return fail('Componente desconhecido.');
  const label=str(b.label,80,kind!=='divisoria'),value=str(b.value,kind==='texto'?1800:kind==='resposta'?1000:kind==='formulario'?240:500,['texto','imagem','link','resposta','formulario'].includes(kind));
  if(kind==='link'||kind==='imagem'){
   let u:URL;try{u=new URL(value);}catch{return fail('Use uma URL HTTPS válida.');}
   if(u.protocol!=='https:'||u.username||u.password||u.port)return fail('Use HTTPS sem credenciais ou porta personalizada.');
   if(kind==='imagem'&&!['cdn.discordapp.com','media.discordapp.net','images.discordapp.net'].includes(u.hostname))return fail('Use imagem ou GIF hospedado no CDN do Discord.');
  }
  if(kind==='formulario'){const q=value.split('\n').map(x=>x.trim()).filter(Boolean);if(q.length<1||q.length>3||q.some(x=>x.length>45))return fail('Use de 1 a 3 perguntas, até 45 caracteres por linha.');}
  return {kind,label,value};
 });
 if(blocks.filter(b=>['link','resposta','formulario'].includes(b.kind)).length>5)return fail('Até cinco componentes interativos por painel.');
 if(blocks.filter(b=>b.kind==='imagem').length>3)return fail('Até três imagens por painel.');
 if(JSON.stringify({name,slug,blocks}).length>4000)return fail('Projeto muito grande para importar/exportar (4000 caracteres em JSON).');
 if(blocks.reduce((n,b)=>n+(b.kind==='texto'?b.value.length:b.kind==='titulo'?b.label.length+3:0),0)>3000)return fail('Até 3000 caracteres de texto visível por painel.');
 return {name,slug,blocks};
}
export function template(mode:string):Draft{
 const head=(label:string):Block=>({kind:'titulo',label,value:''});
 const txt=(value:string):Block=>({kind:'texto',label:'Descrição',value});
 const sep:Block={kind:'divisoria',label:'',value:''};
 const base=mode==='form'?{name:'Formulário',slug:'',blocks:[head('CENTRAL DE INSCRIÇÕES'),txt('Preencha o formulário para enviar sua inscrição.'),sep,{kind:'formulario',label:'Inscrever-se',value:'Qual seu objetivo?\nPor que quer participar?'} as Block]}:
 mode==='command'?{name:'Comando personalizado',slug:'exemplo',blocks:[head('INFORMAÇÕES'),txt('Edite esta resposta para seu comando.')]}:
 mode==='action'?{name:'Fluxo interativo',slug:'',blocks:[head('CENTRAL DE AÇÕES'),txt('Selecione uma ação.'),sep,{kind:'resposta',label:'Ver detalhes',value:'Edite esta resposta privada.'} as Block]}:
 {name:'Novo painel',slug:'',blocks:[head('MEU PAINEL'),txt('Personalize este painel com seus componentes.'),sep]};
 return validateDraft(base);
}
type Row={id:string;guild:string;owner:string;revision:number;body:string};
type Pub={id:string;guild:string;owner:string;channel:string;message:string;slug:string;body:string};
export class StudioStore{
 private db:DatabaseSync;
 constructor(path:string){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  this.db=new DatabaseSync(path);
  this.db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS studio_projects(id TEXT PRIMARY KEY,guild TEXT NOT NULL,owner TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL); CREATE INDEX IF NOT EXISTS studio_owner ON studio_projects(guild,owner); CREATE TABLE IF NOT EXISTS studio_versions(id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(id,revision)); CREATE TABLE IF NOT EXISTS studio_publications(id TEXT PRIMARY KEY,guild TEXT NOT NULL,owner TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,slug TEXT NOT NULL,body TEXT NOT NULL); CREATE UNIQUE INDEX IF NOT EXISTS studio_command ON studio_publications(guild,slug) WHERE slug<>''; CREATE TABLE IF NOT EXISTS studio_forms(id TEXT PRIMARY KEY,publication TEXT NOT NULL,guild TEXT NOT NULL,owner TEXT NOT NULL,actor TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);");
 }
 close(){this.db.close();}
 private parse(row:Row):Project{return {id:row.id,guild:row.guild,owner:row.owner,revision:row.revision,draft:validateDraft(JSON.parse(row.body))};}
 private tx<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const v=fn();this.db.exec('COMMIT');return v;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 list(g:string,u:string){return (this.db.prepare('SELECT * FROM studio_projects WHERE guild=? AND owner=? ORDER BY rowid DESC LIMIT 10').all(g,u) as unknown as Row[]).map(r=>this.parse(r));}
 get(g:string,u:string,id:string){const row=this.db.prepare('SELECT * FROM studio_projects WHERE guild=? AND owner=? AND id=?').get(g,u,id) as Row|undefined;if(!row)return fail('Projeto não encontrado.');return this.parse(row);}
 create(g:string,u:string,draft:Draft){
  const d=validateDraft(draft),id=randomBytes(8).toString('hex'),body=JSON.stringify(d);
  return this.tx(()=>{if(this.list(g,u).length>=10)return fail('Limite de 10 projetos por membro neste servidor.');this.db.prepare('INSERT INTO studio_projects VALUES(?,?,?,1,?)').run(id,g,u,body);this.db.prepare('INSERT INTO studio_versions VALUES(?,1,?)').run(id,body);return this.get(g,u,id);});
 }
 save(g:string,u:string,id:string,revision:number,draft:Draft){
  const d=validateDraft(draft),body=JSON.stringify(d);
  return this.tx(()=>{this.get(g,u,id);if(this.db.prepare('UPDATE studio_projects SET revision=revision+1,body=? WHERE guild=? AND owner=? AND id=? AND revision=?').run(body,g,u,id,revision).changes!==1)return fail('Versão alterada. Abra o projeto novamente.');this.db.prepare('INSERT INTO studio_versions VALUES(?,?,?)').run(id,revision+1,body);this.db.prepare('DELETE FROM studio_versions WHERE id=? AND revision<=?').run(id,revision-9);return this.get(g,u,id);});
 }
 versions(p:Project){return this.db.prepare('SELECT revision FROM studio_versions WHERE id=? ORDER BY revision DESC LIMIT 10').all(p.id).map(r=>Number(r.revision));}
 restore(g:string,u:string,id:string,revision:number,old:number){const p=this.get(g,u,id);if(p.revision!==revision)return fail('Versão alterada.');const row=this.db.prepare('SELECT body FROM studio_versions WHERE id=? AND revision=?').get(id,old);if(!row)return fail('Versão indisponível.');return this.save(g,u,id,revision,validateDraft(JSON.parse(String(row.body))));}
 remove(g:string,u:string,id:string,revision:number){return this.tx(()=>{this.get(g,u,id);if(this.db.prepare('DELETE FROM studio_projects WHERE guild=? AND owner=? AND id=? AND revision=?').run(g,u,id,revision).changes!==1)return fail('Versão alterada.');this.db.prepare('DELETE FROM studio_versions WHERE id=?').run(id);});}
 allPublications(g:string){return (this.db.prepare('SELECT * FROM studio_publications WHERE guild=? ORDER BY rowid').all(g) as Pub[]).map(row=>({...row,draft:validateDraft(JSON.parse(row.body))}));}
 updatePublicationMessage(g:string,id:string,channel:string,message:string){this.db.prepare('UPDATE studio_publications SET channel=?,message=? WHERE guild=? AND id=?').run(channel,message,g,id);}
 published(g:string,id:string){const row=this.db.prepare('SELECT * FROM studio_publications WHERE guild=? AND id=?').get(g,id) as Pub|undefined;return row?{...row,draft:validateDraft(JSON.parse(row.body))}:undefined;}
 command(g:string,slug:string){const row=this.db.prepare("SELECT id FROM studio_publications WHERE guild=? AND slug=? AND slug<>''").get(g,slug);return row?this.published(g,String(row.id)):undefined;}
 publish(p:Project,id:string,channel:string,message:string){
  const current=this.get(p.guild,p.owner,p.id);if(current.revision!==p.revision)return fail('Versão alterada durante a publicação.');
  if(p.draft.slug&&this.command(p.guild,p.draft.slug))return fail('Comando já publicado. Use outro nome.');
  this.db.prepare('INSERT INTO studio_publications VALUES(?,?,?,?,?,?,?)').run(id,p.guild,p.owner,channel,message,p.draft.slug,JSON.stringify(p.draft));
 }
 revoke(g:string,u:string,id:string){return this.db.prepare('DELETE FROM studio_publications WHERE guild=? AND owner=? AND id=?').run(g,u,id).changes===1;}
 publications(g:string,u:string){return this.db.prepare('SELECT id,channel,message,slug FROM studio_publications WHERE guild=? AND owner=? ORDER BY rowid DESC LIMIT 25').all(g,u) as {id:string;channel:string;message:string;slug:string}[];}
 form(id:string,pub:string,g:string,owner:string,actor:string,body:string,now=Date.now()){
  return this.tx(()=>{this.db.prepare('DELETE FROM studio_forms WHERE created<?').run(now-30*86400000);if(this.db.prepare('SELECT 1 FROM studio_forms WHERE publication=? AND actor=? AND created>?').get(pub,actor,now-60000))return fail('Aguarde um minuto entre envios.');
  if(Number(this.db.prepare('SELECT COUNT(*) AS n FROM studio_forms WHERE guild=? AND owner=?').get(g,owner)?.n??0)>=250)return fail('Caixa de respostas cheia.');this.db.prepare('INSERT INTO studio_forms VALUES(?,?,?,?,?,?,?)').run(id,pub,g,owner,actor,body,now);});
 }
 responses(g:string,u:string,now=Date.now()){this.db.prepare('DELETE FROM studio_forms WHERE created<?').run(now-30*86400000);return this.db.prepare('SELECT publication,actor,body,created FROM studio_forms WHERE guild=? AND owner=? ORDER BY created DESC LIMIT 50').all(g,u);}
 clearResponses(g:string,u:string){this.db.prepare('DELETE FROM studio_forms WHERE guild=? AND owner=?').run(g,u);}
}
