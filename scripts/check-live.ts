import {providers} from '../src/offer-sources.ts';
import {loadXbox} from '../src/alerts.ts';
import {publicProfile} from '../src/biox.ts';
const checks=[...providers.map(p=>({name:p.name,run:async()=>{await p.load();}})),{name:'Xbox',run:async()=>{await loadXbox();}},{name:'BioX (consulta pública de teste)',run:async()=>{await publicProfile({user_id:'00000000-0000-0000-0000-000000000000'});}}];
let errors=0;
await Promise.all(checks.map(async c=>{try{await c.run();console.log('LIVE_OK '+c.name);}catch{errors++;console.log('LIVE_FAIL '+c.name);}}));
if(errors)process.exitCode=1;
