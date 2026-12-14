import { account, type State, type Article, type Booking } from '../src/domain.js';
export function seed(): State {
  const names = [['Thomas','Weber'],['Sabine','Fischer'],['Michael','Becker'],['Petra','Schmidt'],['Christian','Hoffmann'],['Andrea','Wagner'],['Frank','Müller'],['Julia','Braun'],['Martin','Koch'],['Claudia','Neumann'],['Stefan','Richter'],['Karin','Wolf'],['Andreas','Schulz'],['Monika','Keller'],['Jürgen','Hartmann'],['Birgit','Lange'],['Peter','Schäfer'],['Susanne','König'],['Matthias','Krüger'],['Heike','Schwarz'],['Uwe','Zimmermann'],['Anja','Schmitt'],['Dirk','Werner'],['Nicole','Ludwig'],['Ralf','Böhm'],['Lena','Bergmann'],['Jonas','Vogel'],['Marie','Sommer'],['Felix','Winter'],['Laura','Franke'],['Ben','Wolff']];
  const articles: Article[] = [
    ['Kaffee','Tasse','Heißgetränke',100,'coffee'],['Tee','Tasse','Heißgetränke',100,'tea'],['Cola','0,33 l','Alkoholfrei',150,'cola'],['Fanta','0,33 l','Alkoholfrei',150,'orange'],['Sprite','0,33 l','Alkoholfrei',150,'lemon'],['Mineralwasser','0,5 l','Alkoholfrei',100,'water'],['Apfelschorle','0,5 l','Alkoholfrei',180,'apple'],['Flaschenbier','0,33 l','Bier',150,'beer'],['Radler','0,33 l','Bier',150,'radler'],['Alkoholfreies Bier','0,33 l','Bier',150,'zero'],['Hefeweizen','0,5 l','Bier',250,'wheat'],['Glühwein','Becher','Sonstiges',200,'wine'],['Kuchen','Stück','Speisen',120,'cake'],['Belegtes Brötchen','Ganz','Speisen',180,'sandwich'],['Belegtes Brötchen','Halb','Speisen',120,'half'],['Brezel','Stück','Speisen',150,'pretzel'],['Schokoriegel','Stück','Speisen',100,'chocolate']
  ].map((a,i)=>({id:`a${i+1}`,name:a[0] as string,size:a[1] as string,category:a[2] as string,price:a[3] as number,art:a[4] as string,active:true}));
  const s: State = {people:names.map(([first,last],i)=>({id:`p${i+1}`,first,last,kind:i<25?'member':'guest',...(i<25?{memberNumber:String(41001000+i)}:{})})),articles,bookings:[],payments:[]};
  const now = new Date(); const year=now.getFullYear(), month=now.getMonth();
  for(let m=5;m>=0;m--) for(let i=0;i<names.length;i++) for(let visit=0;visit<3;visit++) {
    const day=m===0?Math.min(now.getDate(),1+visit*4):4+visit*8;
    let a=articles[(i*3+visit*2+m)%articles.length];
    if(a.art==='zero' && i%5!==0) a=articles[2];
    const b: Booking={id:`b${m}-${i}-${visit}`,personId:`p${i+1}`,date:new Date(year,month-m,day,14,visit*12).toISOString(),lines:[{articleId:a.id,name:a.name,size:a.size,price:a.price,quantity:1+(i+visit)%3,category:a.category}],status:'posted',note:''};
    s.bookings.push(b);
  }
  // An auditable historical correction: original is retained, replacement uses original price.
  const original=s.bookings[5]; original.status='cancelled';original.note='Menge von 3 auf 1 berichtigt';original.cancelledAt=original.date;
  s.bookings.push({...original,id:'b-correction',status:'posted',replaces:original.id,lines:original.lines.map(l=>({...l,quantity:1}))});
  for(let i=0;i<names.length;i++) {
    const personId=`p${i+1}`,spent=account(s,personId).spent;
    const amount=i%4===0?0:i%4===1?spent:Math.floor(spent*(i%4===2?0.65:0.85));
    if(amount)s.payments.push({id:`pay${i}`,personId,amount,date:new Date(year,month,Math.min(now.getDate(),8),18).toISOString(),actor:'Demo-Kassiererin',method:i%5===1?'bank':'cash'});
  }
  return s;
}
