import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('campaign percentages use messaged clients rather than total clients and handle zero',async()=>{
 const source=readFileSync('campanhas/app.js','utf8').split('\n').find(line=>line.startsWith('async function summary()'));
 for(const sent of [100,0]){const nodes={'#registration-year':{value:'',options:[],replaceChildren(...options){this.options=options}},'#dashboard':{},'#summary-note':{},'#birthday-count':{}};const context={Intl,Option:class{constructor(label,value){this.value=value}},$:s=>nodes[s],tab:'principal',api:async()=>({total:200,principal:100,pendentes:80,reservas:20,messaged_total:sent})};vm.runInNewContext(source,context);await context.summary();const html=nodes['#dashboard'].innerHTML;assert.ok(html.includes('stage-rate'));assert.ok(!html.match(/data-state="principal"[\s\S]*?<\/button>/)[0].includes('stage-rate'));assert.match(html,sent?/title="Em relação aos clientes com mensagem enviada">80%/:/title="Em relação aos clientes com mensagem enviada">0%/);assert.ok(!html.includes('NaN'));}
});
test('return percentages exclude Principal, update in place and handle empty totals',async()=>{
 const source=readFileSync('retorno/app.js','utf8').split('\n').find(line=>line.startsWith('async function contacts()'));
 const labels={principal:'',pendentes:'',interessados:'',sem_interesse:'',sem_resposta:'',reservas:''};const nodes={'#search':{value:''},'#contact-count':{},'#page-label':{},'#prev':{},'#next':{}};for(const key of Object.keys(labels)){let rate;nodes['#count-'+key]={parentElement:{querySelector:()=>rate,append:element=>rate=element}};}
 let summary={principal:14,pendentes:89,reservas:1};const context={Intl,URLSearchParams,Event,sequence:0,status:'principal',page:1,labels,$:s=>nodes[s],document:{dispatchEvent(){},createElement:()=>({})},api:async()=>({summary,rows:[],total:14,page:1,pages:2}),renderRows(){}};
 vm.runInNewContext(source,context);await context.contacts();assert.equal(nodes['#count-principal'].parentElement.querySelector(),undefined);assert.equal(nodes['#count-pendentes'].parentElement.querySelector().textContent,'98,9%');assert.equal(nodes['#count-reservas'].parentElement.querySelector().textContent,'1,1%');const previous=nodes['#count-pendentes'].parentElement.querySelector();summary={};await context.contacts();assert.equal(nodes['#count-pendentes'].parentElement.querySelector(),previous);assert.equal(previous.textContent,'0%');
});
