const names=['Critical success','Success','Failure','Critical failure'];
function degree(total,dc,die){
 const m=total-dc;
 return Math.min(3,Math.max(0,(m>=10?0:m>=0?1:m<=-10?3:2)+(die===1?1:die===20?-1:0)))
}
function parse(raw){
 return raw.trim().split('\n').map(line=>{
 let [skill,action,source,...o]=line.split('|');
 if(o[0]==='K')o=['Answer the question and give an extra fact or follow-up.','Give an accurate answer.','No reliable answer.','Give a plausible wrong answer privately.'];
 if(o[0]==='=')o[0]=o[1];
 if(o[3]==='=')o[3]=o[2];
 return {skill,action,source,o}
 })
}
function card(a,d){
 return '<h3>'+a.skill+' · '+a.action+'</h3>'+(a.source==='hack'?'<p><strong>Choose one task</strong> · Gain system access, obtain root access, manipulate a module, detect a fake module, or destroy or repair a system module.</p><p>Apply the access result to the chosen task only. Use its own DC and prerequisites.</p>':'')+a.o.map((s,i)=>'<p '+(i===d?'style="border-left:4px solid #259e97;padding:8px;background:#259e9720"':'')+'><b>'+(i===d?'→ ':'')+names[i]+'</b> '+s+'</p>').join('')
}
const rows=parse(await (await fetch(new URL('actions.txt',import.meta.url))).text());
const skills=[...new Set(rows.map(a=>a.skill))];
const keys='acr ath blu com cul dip dis eng int lsc med mys per phs pil pro sen sle ste sur'.split(' ');
function identify(msg,r,html){
 const flags=msg.flags?.sfrpg??{};
 const type=flags.rollType??r.options?.rollType;
 if(type && type!=='skillCheck')return null;
 const id=flags.skillId??flags.rollOptions?.skillId??r.options?.skillId??r.formula?.match(/@skills\.(\w+)\./)?.[1];
 const key=String(id??'').toLowerCase().replace(/^pro\d+$/,'pro');
 if(keys.includes(key))return skills[keys.indexOf(key)];
 const tmp=document.createElement('template');
 tmp.innerHTML=String(msg.flavor||r.options?.title||html.querySelector('.flavor-text,.card-header h3,.roll-title')?.textContent||'').split(/<br\b/i)[0];
 const clean=s=>' '+s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
 const title=clean(tmp.content.textContent);
 let best=Infinity,match=null;
 skills.forEach((skill,i)=>{
   const label=CONFIG.SFRPG?.skills?.[keys[i]];
   for(const name of [skill,label&&game.i18n.localize(label)]){
     if(!name)continue;
     const pos=title.indexOf(clean(name));
     if(pos>=0&&pos<best){best=pos;match=skill}
   }
 });
 return match??(type==='skillCheck'?'unknown':null);
}
Hooks.on('renderChatMessageHTML',(msg,html)=>{
 if(!game.user.isGM||!msg.isContentVisible||msg.rolls?.length!==1||html.querySelector('.sfrpg-resolve'))return;
 const r=msg.rolls[0],dice=r.dice.filter(x=>x.faces===20);
 if(dice.length!==1)return;
 const kept=dice[0].results.filter(x=>x.active!==false&&!x.discarded);
 if(kept.length!==1)return;
 const detected=identify(msg,r,html);
 if(!detected)return;
 const b=document.createElement('button');
 b.type='button';b.className='sfrpg-resolve';b.textContent='Resolve skill · GM';
 b.onclick=async()=>{
 const D=foundry.applications.api.DialogV2;
 let skill=detected;
 if(skill==='unknown'){
   skill=await D.prompt({window:{title:'Select the rolled skill'},content:'<label>Skill<select name="skill" required><option value="">Choose skill</option>'+skills.map(s=>'<option>'+s+'</option>').join('')+'</select></label>',ok:{label:'Continue',callback:(_,btn)=>btn.form.elements.skill.value},rejectClose:false});
   if(!skill)return;
 }
 const choices=rows.filter(a=>a.skill===skill);
 let index=0,dc='',fixed=false;
 function edit(){
   const options=choices.map((a,i)=>'<option value="'+i+'"'+(i===index?' selected':'')+'>'+a.action+'</option>').join('');
   new D({window:{title:skill+' · '+r.total},content:'<label>Action<select name="action">'+options+'</select></label><label>DC <input type="number" required name="dc" value="'+dc+'"></label><label><input type="checkbox" name="fixed"'+(fixed?' checked':'')+'> Ignore natural die adjustment</label><p>Only you can see the preview.</p>',buttons:[
     {action:'preview',label:'Preview result',default:true,callback:preview}
   ]}).render({force:true});
 }
 function preview(_,btn){
   const data=new FormData(btn.form);
   if(!btn.form.reportValidity()||!data.get('dc')||!Number.isFinite(Number(data.get('dc'))))return;
   index=Number(data.get('action'));dc=Number(data.get('dc'));fixed=data.has('fixed');
   const a=choices[index],d=degree(r.total,dc,fixed?0:kept[0].result);
   const content='<h3>'+a.skill+' · '+a.action+'</h3><p><strong>'+names[d]+'</strong></p><p>'+a.o[d]+'</p>';
   const speaker={alias:msg.speaker?.alias||game.user.name};
   const alias=String(speaker.alias).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
   const warning=msg.blind||msg.whisper?.length?'<p><strong>The original roll was private. Posting reveals the result to everyone.</strong></p>':'';
   let sent=false;
   new D({window:{title:'GM preview · '+r.total+' vs DC '+dc},content:warning+'<p>Public chat preview · '+alias+'</p><div style="border:1px solid currentColor;padding:10px;border-radius:5px">'+content+'</div><p>Nothing posted yet. Close to cancel.</p>',buttons:[
     {action:'back',label:'Back',default:true,callback:edit},
     {action:'private',label:'Resolve privately',callback:()=>{
       new D({window:{title:'GM only · '+r.total+' vs DC '+dc},content:card(a,d),buttons:[{action:'done',label:'Close'}]}).render({force:true});
     }},
     {action:'public',label:'Post publicly',callback:async()=>{
       if(sent)return;
       sent=true;
       try{return await ChatMessage.create({speaker,whisper:[],blind:false,content});}
       catch(error){sent=false;throw error;}
     }}
   ]}).render({force:true});
 }
 edit();
 };
 (html.querySelector('.message-content')??html).append(b);
});
