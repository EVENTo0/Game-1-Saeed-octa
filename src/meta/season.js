// The season is independent of the version 2 profile, match XP and time records.
export const tasks=[
 ['signal','درب الإشارات','Signal trail','فعّل ثلاث بلورات قرب البئر','Light the three crystals by the well'],
 ['coffee','أمانة منصور','A promise','سلّم الدلّة لعم منصور','Return the coffee pot to Mansour'],
 ['liwa','درب الرمال','Sand runner','تأهّل في كثبان ليوا','Qualify at Liwa Dunes'],
 ['mirfa','عند الغروب','Sundown','تأهّل في غروب المرفأ','Qualify at Mirfa Sunset'],
 ['fort','نداء البرج','Tower call','تأهّل في ليل الحصن','Qualify at Midnight Fort'],
 ['survivor','صامد','Last stand','أنهِ جولة بقاء ضمن أول ثلاثة','Place in the top three in survival']
];
export const dyes=[
 [0,0x8e55ff,'بنفسجي','Violet'],[2,0x12dac2,'فيروز الواحة','Oasis teal'],
 [4,0xff9930,'ذهب ليوا','Liwa gold'],[6,0xff507d,'ياقوت الحصن','Fort ruby']
];
const key='octafall.season.1', valid=new Set(tasks.map(t=>t[0]));
export class Season{
 constructor(storage){
  this.storage=storage;this.completed=new Set();this.dye=0;this.epilogue=false;
  this.saved=!!storage;
  try{
   const data=JSON.parse(storage?.getItem(key)??'null');
   if(!data)return;
   if(data.v!==1){this.storage=null;this.saved=false;return}
   if(Array.isArray(data.ids))for(const id of data.ids)if(valid.has(id))this.completed.add(id);
   if(Number.isInteger(data.dye)&&dyes[data.dye]?.[0]<=this.count)this.dye=data.dye;
  }catch{this.saved=false}
 }
 get count(){return this.completed.size}
 save(){
  try{
   if(!this.storage)return;
   this.storage.setItem(key,JSON.stringify({v:1,ids:[...this.completed],dye:this.dye}));
   this.saved=true;
  }catch{this.saved=false}
 }
 award(id){
  if(!valid.has(id)||this.completed.has(id))return false;
  this.completed.add(id);this.epilogue=this.count===tasks.length;
  this.save();return true;
 }
 wear(i){
  if(!Number.isInteger(i)||!dyes[i]||dyes[i][0]>this.count)return false;
  this.dye=i;this.save();return true;
 }
}
export const pads=[-150,-142,-134].map(x=>({x,z:-166}));
export function checkpoint(index,pos){
 const pad=pads[index];
 return pad && Math.abs(pos.y)<2.2 && Math.hypot(pad.x-pos.x,pad.z-pos.z)<2.25?index+1:index;
}
