// Refresh the public fallback with GitHub CLI. No credentials are copied
// into the site's data or its client-side JavaScript.
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {fetchProjects} from '../studio/src/repositories.js';

const projects = await fetchProjects(url => JSON.parse(execFileSync('gh', ['api',url], {
  encoding:'utf8',maxBuffer:5*1024*1024,timeout:20000
})));
if (!projects.length) throw new Error('No public projects. Keeping the previous copy.');
writeFileSync(new URL('../studio/projects.json',import.meta.url), JSON.stringify(projects,null,2)+'\n');
console.log('Updated',projects.length,'public GitHub projects.');
