import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildProjectNavigation,matchesProjectEntry,projectLabelKey} from '../src/projectNavigation.ts';

const category=(id,name,projectId)=>({id,name,projectId,kind:projectId?'development_project':'builtin',revision:1,sortOrder:0});
const note=(id,extra={})=>({id,project:'',...extra});

test('sidebar combines default categories, projects and old labels without duplicating records',()=>{
 const categories=[category('diary','日记'),category('dev','PersonalAgent','project-1')];
 const projects=[{id:'project-1',name:'PersonalAgent',revision:1},{id:'empty',name:'空项目',revision:1}];
 const notes=[note('a',{categoryId:'diary'}),note('b',{project:'PersonalAgent',projectId:'project-1',categoryId:'dev'}),note('c',{project:'旅行'})];
 const before=structuredClone({notes,projects,categories});
 const entries=buildProjectNavigation(notes,projects,categories);
 assert.deepEqual(entries.map(entry=>[entry.name,entry.count]),[['日记',1],['PersonalAgent',1],['空项目',0],['旅行',1]]);
 assert.deepEqual(entries.find(entry=>entry.name==='PersonalAgent').legacyNames,['PersonalAgent']);
 assert.deepEqual({notes,projects,categories},before);
});

test('project filtering respects explicit membership over a category project',()=>{
 const categories=[category('dev','开发标签','p1')];
 const projects=[{id:'p1',name:'项目一',revision:1},{id:'p2',name:'项目二',revision:1}];
 const explicit=note('explicit',{categoryId:'dev',projectId:'p2'});
 const inherited=note('inherited',{categoryId:'dev'});
 const entries=buildProjectNavigation([explicit,inherited],projects,categories);
 const first=entries.find(entry=>entry.name==='项目一'),second=entries.find(entry=>entry.name==='项目二');
 assert.equal(matchesProjectEntry(explicit,first,categories),false);
 assert.equal(matchesProjectEntry(inherited,first,categories),true);
 assert.equal(matchesProjectEntry(explicit,second,categories),true);
 assert.equal(entries.find(entry=>entry.name==='开发标签').count,2);
});

test('same-name sidebar entries include every stable ID and preserve old names exactly',()=>{
 const projects=[{id:'p1',name:'Shared',revision:1},{id:'p2',name:'shared',revision:1}];
 const notes=[note('a',{projectId:'p1'}),note('b',{projectId:'p2'}),note('c',{project:'Ｓｈａｒｅｄ'}),note('d',{project:'shared '})];
 const entries=buildProjectNavigation(notes,projects,[]);
 assert.equal(entries.length,1);
 assert.deepEqual(entries[0].projectIds,['p1','p2']);
 assert.deepEqual(entries[0].legacyNames,['Ｓｈａｒｅｄ','shared ']);
 assert.equal(entries[0].count,4);
 assert.equal(projectLabelKey(' SHARED '),entries[0].key);
});

test('old project labels remain usable when project and category requests are unavailable',()=>{
 const notes=[note('a',{project:'旧项目'}),note('b',{project:'旧项目'}),note('c')];
 const entries=buildProjectNavigation(notes,[],[]);
 assert.deepEqual(entries.map(entry=>[entry.name,entry.count]),[['旧项目',2]]);
 assert.equal(matchesProjectEntry(notes[2],entries[0],[]),false);
});
