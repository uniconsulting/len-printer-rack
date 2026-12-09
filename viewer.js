"use strict";
const modeNames={assembly:"Компоновка",end:"Порталы и крепёж",x:"Полка и несущий Х",explode:"Разнесённый вид",printer:"Модель принтера",sframe:"Каркас",shardware:"Соединения"};
const desc={assembly:"Выберите метку на торце или дважды нажмите на принтер для осмотра крупно.",
  end:"А и Б показывают узлы одного портала. Метка С открывает стык обеих кассет на средней поперечине.",
  x:"Прямоугольная сварная кассета несёт плиту по периметру и по диагоналям.",
  explode:"Кассеты, вкладыши и опоры разведены, чтобы показать порядок сборки.",
  printer:"Внешняя компоновочная модель в миллиметрах."};
const labels={H2D:"Bambu Lab H2D Combo",K2Plus:"Creality K2 Plus Combo",K1C:"Creality K1C",Max4:"QIDI Max4",Max4Combo:"QIDI Max4 Combo",U1:"Snapmaker U1"};
const lids=new Set(["H2D","K2Plus","Max4Combo"]),cameras={iso:[.41,.27],front:[0,0],rear:[Math.PI,0],left:[-Math.PI/2,0],right:[Math.PI/2,0],top:[0,Math.PI/2],bottom:[0,-Math.PI/2]};
const S={product:"printers",mode:"assembly",lid:"open",side:"middle",end:"front",node:"normal",tier:1,bay:0,palette:"real",printer:"Bambu Lab H2D №1",pick:null,bearing:true,storageDeck:true,storageBoxes:false,storageRoof:false,
         sheets:false,spread:.86,clip:.55,showPins:true,machines:true,boards:true,xboard:false,nodeBoard:false,zoom:1,yaw:cameras.iso[0],pitch:cameras.iso[1]};
const canvas=$("canvas"),dlg=$("dialog"),stage=$("stage");let redraw=()=>{},refreshStill=()=>{},viewState=null,ready=false,pan=[0,0],cameraFrame=null;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x)),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,v)=>a.map(n=>n*v);
const mid=(g)=>g.lo.map((v,i)=>(v+g.hi[i])/2);
const buttons=(s,a,value)=>document.querySelectorAll(s).forEach(b=>b.setAttribute("aria-pressed",b.dataset[a]===value));
const bboxCorners=(l,h)=>[0,1,2,3,4,5,6,7].map(n=>l.map((v,i)=>(n&(1<<i))?h[i]:v));
const hitsBox=(g,l,h)=>g.lo.every((v,i)=>v<=h[i]&&g.hi[i]>=l[i]);
const machineNames=[...new Set(groups.filter(g=>g.g==="machine").map(g=>g.printer))];
const selectedKey=()=>groups.find(g=>g.printer===S.printer)?.key||"H2D";
const partNames={portal:"Поперечина",post:"Стойка",retainer:"Приварной борт",bolt:"Болт",washer:"Шайбы",nut:"Гайка",sleeve:"Втулка",seat:"Опора кассеты",weld:"Соединение",rail:"Рама",planx:"Несущий Х"};
function kindOf(g){
  if(g.g==="machine")return "machine";
  if(g.role==="captive-block")return "nut";
  if(["bolt","washer","nut","sleeve","weld"].includes(g.kind))return g.kind;
  const label=(g.label+" "+(g.role||"")).toLowerCase();
  if(g.role==="portal-crossbeam"||g.code?.startsWith("YTOP"))return "portal";
  if(/закладн|невыпадающ|двухрезьбов/.test(label))return "nut";
  if(g.role==="corner-gusset"||g.role==="seat"||g.role==="welded-spacer")return "seat";
  if(g.g==="rim"||label.includes("удерживающ")||label.includes("борт"))return "retainer";
  if(g.g==="portal"||label.includes("поперечин")&&(/портал|стойк|торцев/.test(label))||g.code?.startsWith("PT-"))return "portal";
  if(g.g==="posts"||label.includes("стойка "))return "post";
  if(g.g==="joint"||g.g==="bracket"||g.kind==="gusset")return "seat";
  return g.g;
}
allGroups.forEach(g=>{
  g.type=kindOf(g);g.c=mid(g);g.corners=bboxCorners(g.lo,g.hi);
  g.deckMaterial=g.g==="mdf"?1:g.g==="deck"&&g.mat?.startsWith("Фанера")?2:0;
});
const firstPrinter=new Map();groups.forEach(g=>{if(g.g==="machine"&&!firstPrinter.has(g.key))firstPrinter.set(g.key,g.printer)});
const nodeX=()=>({left:40,middle:1240,right:2440})[S.side];
const nodeZ=()=>S.tier===1?1263:40;
const nodePos=back=>[nodeX(),back?670:130,nodeZ()];
function nodeBox(){
  const x=nodeX(),z=nodeZ(),left=S.side==="left";
  const outside=S.node==="apart"?129:55;
  const x0=S.side==="middle"?x-145:left?x-outside:x-178,x1=S.side==="middle"?x+145:left?x+178:x+outside;
  return [[x0,S.end==="rear"?565:-30,z-(S.node==="apart"?145:110)],[x1,S.end==="front"?238:830,z+(S.tier&&S.node==="apart"?140:76)]];
}
function exteriorYaw(){return S.side==="left"?-.87:.87}
function home(orient="iso"){
  let pair=cameras[orient]||cameras.iso;
  if(orient==="iso"){
    if(S.product==="storage"&&S.mode==="assembly")pair=[.41,.46];
    else if(S.mode==="end"){
      const side=S.side==="left"?-1:1;
      pair=S.end==="rear"?[side*2.35,.27]:[exteriorYaw(),S.end==="full"?.40:.29];
    }else if(S.mode==="x")pair=[.43,.67];else if(S.mode==="explode")pair=[.42,.37];else if(S.mode==="printer")pair=[selectedKey()==="U1"?-.42:.40,.19];
  }
  [S.yaw,S.pitch]=pair;pan=[0,0];S.zoom=1;cameraFrame=null;$("projection").value=orient;redraw();
}
function setSheet(open){
  S.sheets=open;$("workspace").classList.toggle("sheets-on",open);$("inspector").hidden=open;$("sheetPanel").hidden=!open;
  const isMotion=$("sheetSelect").value.startsWith("motion-");
  $("loadsToggle").setAttribute("aria-pressed",open&&isMotion);
  if(!open&&motionPlaying)drawMotion(false);
}
function checkLid(g){return !g.state||g.state==="both"||g.state===S.lid}
function visible(g){
 if(S.product==="storage"){
   if(g.g==="roof")return S.storageRoof&&S.mode==="assembly";
   if(S.mode==="sframe")return !["deck","box","topclip"].includes(g.g);
   if(S.mode==="shardware")return !["deck","box"].includes(g.g);
   return !((g.g==="deck"||g.g==="topclip")&&!S.storageDeck||g.g==="box"&&!S.storageBoxes);
 }
 if(S.mode==="printer")return g.g==="machine"&&g.printer===S.printer&&checkLid(g);
 if(g.g==="machine")return S.mode==="assembly"&&S.machines&&checkLid(g);
 if(S.mode==="assembly")return (g.g!=="mdf"||S.boards);
 if(S.mode==="end"){const [lo,hi]=nodeBox();return g.g!=="rubber"&&(g.g!=="mdf"||S.nodeBoard)&&hitsBox(g,lo,hi);}
 if(S.mode==="x")return g.t===S.tier&&g.b===S.bay&&(g.g!=="mdf"||S.xboard)&&!["posts","backend","base"].includes(g.g);
 return true;
}
function shaftDirection(g){
  let ax=g.axis;
  if(!Array.isArray(ax)||ax.length!==3||!ax.every(Number.isFinite)){
    const d=sub(g.hi,g.lo);const max=(g.type==="bolt"||g.type==="sleeve");
    const target=max?Math.max(...d):Math.min(...d);const i=d.indexOf(target);
    ax=[0,0,0];ax[i]=1;
  }
  const length=Math.hypot(...ax);return length?ax.map(v=>v/length):[0,1,0];
}
function nodeShift(g){
  if(S.node!=="apart")return [0,0,0];
  if(S.tier===1&&g.t===1&&g.b>=0&&(g.attached==="cassette"||["rail","planx","rim","mdf"].includes(g.g)))return [0,0,64];
  if(Array.isArray(g.exploded)&&g.exploded.length===3)return g.exploded;
  if(Array.isArray(g.explode)&&g.explode.length===3)return g.explode;
  if(!["bolt","nut","washer","sleeve"].includes(g.type))return [0,0,0];
  if(g.attached!=="removable")return [0,0,0];
  if(S.tier&&g.type==="washer"&&g.axis?.[2])return [0,0,-29];
  if(g.type==="bolt")return mul(shaftDirection(g),-60);
  if(g.type==="nut")return mul(shaftDirection(g),55);
  // Distances are illustrative; axes follow the hardware. Separate the two washers
  // toward their own ends of the joint, leaving all welded members together.
  const axis=shaftDirection(g),same=groups.filter(v=>v!==g&&["bolt","sleeve"].includes(v.type)&&v.c.every((a,k)=>Math.abs(a-g.c[k])<75));
  const perp=(h)=>{const d=sub(h.c,g.c),along=dot(d,axis);return Math.hypot(...sub(d,mul(axis,along)))};
  same.sort((a,b)=>perp(a)-perp(b)||Math.hypot(...sub(a.c,g.c))-Math.hypot(...sub(b.c,g.c)));
  const center=same.find(v=>v.type==="sleeve")||same[0],sign=center?Math.sign(dot(sub(g.c,center.c),axis))||1:1;
  const distance=({bolt:54,nut:45,washer:26,sleeve:0})[g.type];return mul(axis,sign*distance);
}
function globalShift(g){
  if(S.mode==="end")return nodeShift(g);
  if(S.mode!=="explode"||g.g==="machine")return [0,0,0];
  const dx=g.c[0]<650?-1:g.c[0]>1830?1:0,dy=g.c[1]<400?-1:1,b=g.b===0?-1:g.b===1?1:0;
  let d=[0,0,0];
  if(g.attached==="foot")d=[(g.portal-1)*65,dy*25,-160];
  else if(g.attached==="portal")d=[(g.portal-1)*65,0,0];
  else if(g.attached==="rear-panel")d=[g.bay===0?-38:38,235,65];
  else if(g.attached==="removable"){
    const rear=g.role?.startsWith("rear");
    d=rear?[0,165,25]:[(g.portal-1)*65,0,g.t===1?90:35];
    if(g.axis){const k=g.type==="bolt"?-65:g.type==="nut"?75:8;d=add(d,mul(g.axis,k));}
  }else if(g.t>=0){
    d=[b*170,0,g.t===1?350:95];
    if(g.g==="mdf")d[2]+=310;else if(g.g==="rubber")d[2]+=95;
  }else d=[dx*65,0,0];
  return mul(d,S.spread);
}
const structuralColors={post:[64,77,79],portal:[72,126,118],retainer:[178,111,52],bolt:[224,167,73],washer:[90,158,181],nut:[176,110,147],sleeve:[111,168,139],seat:[94,127,150],rail:[85,100,106],planx:[69,139,112],rubber:[52,70,62],mdf:[182,154,112],base:[72,84,78],backend:[96,106,108],weld:[135,111,82]};
const storageParts={post:["Стойки",[66,92,102]],rail:["Ригели",[84,126,107]],brace:["Распорки",[121,147,153]],deck:["Настилы",[184,151,108]],hardware:["Накладки",[134,162,112]],topclip:["Зацепы R1",[141,154,159]],box:["Упаковка",[190,165,136]]};
function materialLabel(g){
  const m=(g.mat||"").toLowerCase();
  if(m.includes("фанер"))return "Фанера";if(g.product==="storage"&&g.g==="box")return "Упаковка";
  if(g.g==="mdf")return "МДФ";if(g.g==="rubber"||/epdm|резин|эластомер|^nr$/.test(m))return "Эластомер";
  if(g.type==="bolt"||g.type==="nut"||g.type==="washer")return "Крепёж";
  if(m.includes("355"))return "S355";if(m.includes("235"))return "S235";return "Сталь";
}
const materialColors={"МДФ":[191,159,115],"Фанера":[193,160,103],"Упаковка":[187,155,122],"Эластомер":[62,83,70],"Крепёж":[181,144,82],"S355":[105,150,169],"S235":[130,159,140],"Сталь":[129,138,143]};
function showPartButtons(){
  const area=$("fasteners");area.replaceChildren();if(S.mode!=="end")return;
  const [lo,hi]=nodeBox();
  const ts=new Set(groups.filter(g=>g.g!=="machine"&&hitsBox(g,lo,hi)).map(g=>g.type));
  if(S.pick&&!ts.has(S.pick))S.pick=null;
  for(const key of ["portal","rail","post","retainer","bolt","washer","nut","sleeve","seat"]){
    if(!ts.has(key))continue;
    const b=document.createElement("button");b.type="button";b.dataset.part=key;b.textContent=key==="nut"&&S.tier?"Закладной брусок":partNames[key];b.setAttribute("aria-pressed",S.pick===key);
    b.onclick=()=>{S.pick=S.pick===key?null:key;showPartButtons();redraw()};area.append(b);
  }
  const items=groups.filter(g=>ts.has(g.type)&&g.type===S.pick&&hitsBox(g,lo,hi));
  $("jointNote").textContent=items.length?Array.from(new Set(items.map(g=>g.label))).slice(0,3).join(" · "):S.tier?
      (S.side==="middle"?"Обе кассеты стоят боковыми трубами 40 × 20 × 3 на общей поперечине 120 × 40 × 4. ":"Боковая труба кассеты 40 × 20 × 3 опирается сверху на поперечину 120 × 40 × 4. ")+
      "Вертикальные болты М8 × 55 входят снизу через шайбы и втулки в закладные бруски. Болты удерживают кассету от сдвига и подъёма."+(S.node==="apart"&&S.bearing?" Зелёным показаны поверхности опирания.":""):
      "Нижняя кассета соединена с порталом через подошву и горизонтальные болты М8 × 70.";
}
function paletteKey(){
 const e=$("paletteKey");e.replaceChildren();e.hidden=S.palette==="real";
 const names=S.palette==="material"?[...new Set(groups.filter(g=>g.g!=="machine"&&visible(g)).map(materialLabel))].map(k=>[k,materialColors[k]]):S.product==="storage"?Object.values(storageParts):["portal","planx","bolt","washer","nut","retainer"].map(k=>[partNames[k],structuralColors[k]]);
 for(const [name,rgb] of names){const span=document.createElement("span");span.className="pill";const sw=document.createElement("i");sw.className="swatch";sw.style.background="rgb("+rgb.join(",")+")";span.append(sw,document.createTextNode(name));e.append(span);}
}
const productSheets={printers:["Общий вид и размеры","Узлы и соединения","Расчёт нагрузок"],storage:["Сборочный вид","Проекции","Разрезы","Узлы","Детали","Деталировка","Спецификация"]};
const book=()=>documentSets[S.product];
function selectedPDF(){const p=book()?.index[Number($("sheetSelect").value)];return p?book().docs[p.doc]:null;}
function fillDocuments(){
$("sheetSelect").replaceChildren();
$("motionTabs").replaceChildren();
motion.forEach((v,i)=>{
 const b=document.createElement("button");b.type="button";b.dataset.motion=String(i);b.textContent=["Опоры","Прогиб","Колебания"][i]||v.title;
 b.onclick=()=>{$("sheetSelect").value="motion-"+i;chooseSheet();imageDialog($("thumb").src,v.title)};
 $("motionTabs").append(b);
});
const sheetTitles=productSheets[S.product];
const groupsByTitle=book()?book().docs.map((d,k)=>[d.title,book().index.map((p,i)=>p.doc===k?[p.title,i]:null).filter(Boolean)]):[["Чертежи",sheets.map((v,i)=>[sheetTitles[i]||"Лист "+(i+1),i])]];
groupsByTitle.push(["Анимации нагрузок",motion.map((r,i)=>[r.title,"motion-"+i])]);
for(const [title,entries] of groupsByTitle){
 if(!entries.length)continue;
 const group=document.createElement("optgroup");group.label=title;
 entries.forEach(([text,value])=>group.append(new Option(text,value)));$("sheetSelect").append(group);
}
$("loadsToggle").hidden=!motion.length;
$("sheetsToggle").hidden=S.product==="storage";
$("storageDrawings").hidden=S.product!=="storage";
}
fillDocuments();
const selectedMotion=()=>$("sheetSelect").value.startsWith("motion-")?motion[Number($("sheetSelect").value.slice(7))]:null;
let motionPlaying=false;
function drawMotion(playing){
 const m=selectedMotion();if(!m)return;
 motionPlaying=playing;const src=playing?m.src:m.poster;
 $("thumb").src=src;if(dlg.open)$("bigPic").src=src;
 [$("motionPlay"),$("modalPlay")].forEach(b=>{b.textContent=playing?"Остановить":"Запустить анимацию";b.setAttribute("aria-pressed",playing)});
}
function chooseSheet(){
 const selected=$("sheetSelect"),m=selectedMotion(),i=Number(selected.value);
 const pdf=selectedPDF();$("openPdf").hidden=$("downloadPdf").hidden=!pdf;
 if(pdf){$("openPdf").dataset.pdfTitle=pdf.title;$("openPdf").href=pdf.src+"#page="+book().index[i].page;$("downloadPdf").href=pdf.src;$("downloadPdf").download=pdf.file;}
 $("documentsHeading").textContent=m?"Расчётные нагрузки":pdf?.kind==="calculation"?"Инженерный расчёт":"Чертежи";
 $("thumb").alt=selected.selectedOptions[0].textContent;$("motionPlay").hidden=$("modalPlay").hidden=!m;
 $("sheetHint").textContent=m?"Расчётное поле · "+m.quantity.toLowerCase()+" "+m.range+" "+m.unit+". "+[m.note,m.scale].filter(Boolean).join(" "):"Размеры на листах указаны в миллиметрах.";
 $("modalHint").textContent=m?$("sheetHint").textContent:"";$("modalHint").hidden=!m;
 $("motionTabs").hidden=!m;
 buttons("[data-motion]","motion",m?String(motion.indexOf(m)):"");
 $("download").textContent=m?"Скачать GIF ↓":"Скачать PNG ↓";
 $("loadsToggle").setAttribute("aria-pressed",S.sheets&&!!m);
 if(m){drawMotion(false);$("download").href=m.src;$("download").download=m.file;}
 else{motionPlaying=false;$("thumb").src=sheets[i];$("download").href=sheets[i];$("download").download=(S.product==="storage"?"LEN_ST_R1_":"LEN_R06_")+(i+1)+".png";}
}
function imageDialog(src,title){
 $("bigPic").src=src;$("bigPic").alt=title;$("dialogTitle").textContent=title;if(!dlg.open)dlg.showModal();imageScale(false);
}
function imageScale(zoom){const fitMotion=!!selectedMotion()&&!zoom;document.querySelector(".scroll").classList.toggle("motionFit",fitMotion);$("bigPic").style.width=zoom?Math.max(document.querySelector(".scroll").clientWidth*1.6,$("bigPic").naturalWidth*.8)+"px":"100%";$("magnify").setAttribute("aria-pressed",zoom);$("fitImage").setAttribute("aria-pressed",!zoom)}
function showSources(){
 const key=selectedKey(),info=models[key];if(!info)return;
 $("dimensions").textContent=info.size.map(Math.round).join(" × ")+" мм";
 const selected=groups.filter(g=>g.printer===S.printer&&checkLid(g));
 const size=[0,1,2].map(k=>Math.round(Math.max(...selected.map(g=>g.hi[k]))-Math.min(...selected.map(g=>g.lo[k]))));
 $("installedSize").textContent=size.join(" × ")+" мм";
 size.forEach((v,i)=>$("metric"+i).textContent=v);$("metricHeading").textContent="Габариты в сборе";
 $("installedLabel").textContent=lids.has(key)?(S.lid==="open"?"С открытой крышкой":"С закрытой крышкой"):"С катушками";
 $("printerBasis").textContent=typeof info.basis==="string"&&info.basis.length<260&&/[А-Яа-я]/.test(info.basis)?info.basis:"Габариты взяты из документации. Форма отдельных наружных деталей восстановлена по фотографиям и схемам.";
 if(key==="Max4Combo")$("printerBasis").textContent+=" Высота открытого QIDI Box принята по компоновке и требует обмера.";
 if(key==="K1C")$("printerBasis").textContent+=" Вылет заднего держателя с катушкой принят по компоновке.";
 const sources=$("sources");sources.replaceChildren();
 for(const src of info.sources){
   const u=typeof src==="string"?src:src.url;if(!u||!/^https?:\/\//i.test(u))continue;
   const text=src.note||src.label||src.title||new URL(u).hostname;
   if(/^(Фирменные (изображения|фотографии)|Официальные (фотографии|изображения))/.test(text))continue;
   const div=document.createElement("p"),a=document.createElement("a");a.href=u;a.target="_blank";a.rel="noopener noreferrer";a.textContent=text.replace(/, официальные фотографии\./i,".");div.append(a);sources.append(div);
 }
}
function panel(){
  const s=S,m=s.mode,pk=selectedKey();buttons("[data-mode]","mode",m);buttons("[data-lid]","lid",s.lid);buttons("[data-node]","node",s.node);
  $("heading").textContent=modeNames[m];$("description").textContent=desc[m];
  $("assemblyControls").hidden=m!=="assembly";$("nodeControls").hidden=m!=="end";$("tierControls").hidden=!["end","x"].includes(m);
  $("bayRow").hidden=$("xBoardRow").hidden=m!=="x";$("explodeControls").hidden=m!=="explode";$("printerControls").hidden=$("sourceCard").hidden=m!=="printer";
  $("bearingRow").hidden=$("jointSpec").hidden=!s.tier;$("materialControls").hidden=m==="printer";$("clipRow").hidden=s.node!=="cut";
  $("lidControls").hidden=!(m==="assembly"&&s.machines||m==="printer"&&lids.has(pk));
  const titleEnd=({left:"Левый портал",middle:"Средний портал",right:"Правый портал"})[S.side];
  $("caption").textContent=({assembly:S.machines?"7 принтеров · 4 блока подачи":"Каркас R06",end:titleEnd+(S.end==="front"?" · А, переднее крепление":S.end==="rear"?" · Б, заднее крепление":" · передняя и задняя стойки"),
   x:(S.tier?"Верхняя":"Нижняя")+" "+(S.bay?"правая":"левая")+" кассета",explode:"Разнесённая сборка · Сварные узлы сохранены",printer:S.printer})[m];
  $("printerSelect").value=s.printer;$("tier").value=s.tier;$("bay").value=s.bay;$("endChoice").value=s.end;$("sideChoice").value=s.side;
  if(m==="printer")showSources();else{
    $("metricHeading").textContent="Габариты стеллажа";[2480,800,1331].forEach((v,i)=>$("metric"+i).textContent=v);
  }
  const storage=S.product==="storage";$("storageControls").hidden=!storage||m!=="assembly";$("storageR1Info").hidden=!storage;
  $("storageBoxLabel").hidden=!storage||!groups.some(g=>g.g==="box");
  if(storage){
    $("storageDeck").checked=S.storageDeck;$("storageBoxes").checked=S.storageBoxes;
    for(const id of ["assemblyControls","lidControls","nodeControls","tierControls","explodeControls","printerControls","sourceCard"])$(id).hidden=true;
    $("caption").textContent=m==="sframe"?"Трубы и накладки":m==="shardware"?"Разъёмные соединения":"Три секции · 13 настилов, включая 3 верхних";
    $("description").textContent=m==="sframe"?"Несущие трубы и связи трёх секций.":m==="shardware"?"Зелёным выделены соединительные накладки и съёмные зацепы верхних настилов. Болты М6 и распорные втулки приведены в чертежах.":"В левой секции четыре полки для коробок. Три съёмных верхних настила повторяют ступени каркаса.";
    [2500,500,1780].forEach((v,i)=>$("metric"+i).textContent=v);
  }
  showPartButtons();paletteKey();refreshStill();
}
function sceneFade(){
 if(!matchMedia("(prefers-reduced-motion: reduce)").matches)canvas.animate([{opacity:.67},{opacity:1}],{duration:155,easing:"ease-out"});
}
function changeMode(m){S.mode=m;S.pick=null;setSheet(false);panel();home();sceneFade();}
machineNames.forEach(n=>$("printerSelect").add(new Option(n,n)));
document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>changeMode(b.dataset.mode));
document.querySelectorAll("[data-node]").forEach(b=>b.onclick=()=>{S.node=b.dataset.node;if(S.end==="full"&&S.node!=="normal")S.end="front";panel();home()});
document.querySelectorAll("[data-lid]").forEach(b=>b.onclick=()=>{S.lid=b.dataset.lid;panel();redraw()});
for(const [id,k] of [["machines","machines"],["boards","boards"],["pins","showPins"],["xBoard","xboard"],["nodeBoard","nodeBoard"],["bearing","bearing"],["storageDeck","storageDeck"],["storageBoxes","storageBoxes"]])$(id).onchange=e=>{S[k]=e.target.checked;panel();redraw()};
for(const [id,k] of [["printerSelect","printer"],["sideChoice","side"],["endChoice","end"],["tier","tier"],["bay","bay"]])$(id).onchange=e=>{
  S[k]=["tier","bay"].includes(k)?Number(e.target.value):e.target.value;if(k==="end"&&S.end==="full")S.node="normal";panel();home();
};
$("clip").oninput=e=>{S.clip=Number(e.target.value)/100;redraw()};$("explodeRange").oninput=e=>{S.spread=Number(e.target.value)/100;redraw()};
$("palette").onchange=e=>{S.palette=e.target.value;paletteKey();redraw()};$("projection").onchange=e=>home(e.target.value);
function showDocuments(wantMotion){
 const current=!!selectedMotion(),open=!(S.sheets&&current===wantMotion);
 if(open&&current!==wantMotion){$("sheetSelect").value=wantMotion?"motion-0":"0";chooseSheet();}
 setSheet(open);
 if(open&&wantMotion){imageDialog($("thumb").src,$("thumb").alt);}
 else if(open&&matchMedia("(max-width:850px)").matches)$("side").scrollIntoView({block:"start",behavior:"smooth"});
}
$("loadsToggle").onclick=()=>showDocuments(true);
$("sheetSelect").onchange=chooseSheet;chooseSheet();
$("motionPlay").onclick=$("modalPlay").onclick=()=>drawMotion(!motionPlaying);
dlg.onclose=()=>{if(motionPlaying)drawMotion(false);};
$("openSheet").onclick=$("enlarge").onclick=()=>imageDialog($("thumb").src,$("thumb").alt);
$("fitImage").onclick=()=>imageScale(false);$("magnify").onclick=()=>imageScale($("magnify").getAttribute("aria-pressed")!=="true");$("closeDialog").onclick=()=>dlg.close();
for(const [id,e] of [["pinFront","front"],["pinRear","rear"],["pinMiddle","front"]])$(id).onclick=()=>{if(S.mode==="assembly")S.side=id==="pinMiddle"?"middle":"left";S.end=e;S.tier=1;S.node=id==="pinMiddle"?"apart":"normal";changeMode("end")};
function move(dx,dy,fac=1){S.yaw+=dx;S.pitch=clamp(S.pitch+dy,-Math.PI/2,Math.PI/2);S.zoom=clamp(S.zoom*fac,.35,7);if(dx||dy)$("projection").value="free";redraw();}
function expandStage(on){stage.classList.toggle("maximized",on);document.body.classList.toggle("inspect-full",on);$("expandView").setAttribute("aria-pressed",on);$("expandView").title=$("expandView").ariaLabel=on?"Свернуть модель":"Развернуть модель";redraw();}
$("expandView").onclick=()=>expandStage(!stage.classList.contains("maximized"));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&stage.classList.contains("maximized"))expandStage(false);});
$("home").onclick=()=>{pan=[0,0];S.zoom=1;cameraFrame=null;redraw()};$("isoQuick").onclick=()=>home();$("frontQuick").onclick=()=>home("front");$("in").onclick=()=>move(0,0,1.22);$("out").onclick=()=>move(0,0,1/1.22);
panel();
let meshStarted=false;
const storageLoading=window.lenLoadIndicator?.(stage);
let finishStorageLoading;
const storageAssemblyStill="assets/racks/storage-r1-studio.webp";
const storageStillFor=mode=>mode==="assembly"?storageAssemblyStill:stills[mode]||storageAssemblyStill;
function prepareModel(){
 if(ready||document.body.dataset.error)return;
 const poster=S.product==="storage"?storageStillFor(S.mode):stills.assembly;
 if(poster){$("still").src=poster;$("still").hidden=false;}
 if(S.product==="storage"&&!finishStorageLoading)finishStorageLoading=storageLoading?.start("Загружаем 3D-модель…");
 if(meshStarted)return;
 meshStarted=true;
 start().then(()=>{
   $("still").hidden=true;
   finishStorageLoading?.(canvas);
   finishStorageLoading=undefined;
 }).catch(fallback);
}
function route(){
 expandStage(false);
 const slug=location.hash.slice(1);
 const storageRoute=/^storage(?:\/([^/]+)(?:\/.*)?)?$/.exec(slug);
 const storage=!!storageRoute;
 if(!storage&&finishStorageLoading){storageLoading?.cancel();finishStorageLoading=undefined;}
 const product=slug==="printers-r06"?"printers":storage?"storage":null;
 const app=$("app");
 const modelRequested=storage&&!["description","drawings","spec","checks","calculations","placement","setup"].includes(storageRoute[1]);
 if(slug==="printers"){location.replace("review/r09/");return;}
 const r07=slug==="printers-r07"||slug.startsWith("printers/");
 $("r07").hidden=!r07;
 $("r07-return").hidden=product!=="printers";
 if(r07){if(motionPlaying)drawMotion(false);if(dlg.open)dlg.close();$("catalog").hidden=true;app.hidden=true;app.classList.remove("rack-passport");document.title="Лён Лаб / Стеллаж R07";return;}
 if(!product){
   if(motionPlaying)drawMotion(false);if(dlg.open)dlg.close();
   $("catalog").hidden=false;app.hidden=true;app.classList.remove("rack-passport");document.title="Библиотека моделей · Лён Лаб";window.scrollTo(0,0);return;
 }
 // The passport owns its tabs. Keep the existing CAD scene and camera alive inside R1-E1.
 if(storage&&S.product==="storage"&&!app.hidden){
   if(modelRequested)prepareModel();
   return;
 }
 S.product=product;
 app.classList.toggle("rack-passport",storage);
 app.querySelector(".passport-return").href=storage?"#rack-r1":"#catalog";
 $("storagePassportNav").hidden=!storage;
 $("storageRevisionBadge").hidden=!storage;
 $("storageFinishNote").hidden=!storage;
 const modelViews=app.querySelector(".tabs");
 if(storage)stage.before(modelViews);else $("workspace").before(modelViews);
 const modelPanel=$("storageModelPanel");
 modelPanel.hidden=storage&&!modelRequested;
 for(const id of ["rackAppShell","storageModelPanel"]){
   const style=$(id).style;
   if(storage)style.removeProperty("display");else style.display="contents";
 }
 if(!storage){
   modelPanel.removeAttribute("role");
   modelPanel.removeAttribute("aria-labelledby");
   delete app.dataset.rackSection;
   for(const panel of app.querySelectorAll('[data-rack-panel]:not([data-rack-panel="model"])'))panel.hidden=true;
 }
 groups=allGroups.filter(g=>storage?g.product==="storage":g.product!=="storage");sheets=storage?storageSheets:printerSheets;motion=storage?[]:printerMotions;
 S.pick=null;S.mode="assembly";S.palette="real";$("palette").value="real";motionPlaying=false;
 $("catalog").hidden=true;app.hidden=false;
 $("productTitle").textContent=storage?"Стеллаж для деталей и катушек":"Для принтеров";
 $("productRevision").textContent=storage?"2500 × 500 × 1780 мм · три секции":"Архив R06 · 7 принтеров";
 document.title="Лён Лаб / Стеллажи / "+$("productTitle").textContent;
 document.querySelectorAll("[data-mode]").forEach(b=>b.hidden=!(storage?["assembly","sframe","shardware"]:["assembly","end","x","explode","printer"]).includes(b.dataset.mode));
 fillDocuments();chooseSheet();setSheet(false);panel();home();window.scrollTo(0,0);
 if(!storage||modelRequested)prepareModel();
}
window.addEventListener("hashchange",route);route();
async function start(){
 const gl=canvas.getContext("webgl",{antialias:true,alpha:true,premultipliedAlpha:true});
 if(!gl)throw Error("WebGL недоступен");
 const vs=`
 attribute vec3 p,n;
 uniform vec3 ex,ey,eye,center,offset,materialOrigin;
 uniform vec2 scale,pan;
 varying highp vec3 world,materialPoint;
 varying vec3 norm;
 void main(){
   vec3 position=p*.1;
   world=position+offset;
   materialPoint=position+materialOrigin;
   vec3 q=world-center;
   gl_Position=vec4(vec2(dot(q,ex),dot(q,ey))*scale+pan,-dot(q,eye)/10000.,1.);
   norm=n;
 }`;
 const fs=`
 precision highp float;
 varying vec3 norm;
 varying highp vec3 world,materialPoint;
 uniform vec4 pigment;
 uniform vec3 eye,cmin,cmax;
 uniform float gloss,cut,side,cz,cutY,floorMode,markBearing,bearingZ,materialId,mmPerPixel,studio;
 uniform vec4 bearingX;
 uniform vec2 bearingY;
 ${window.RackMaterial.surfaceGLSL}
 ${window.RackMaterial.studioGLSL}
 void main(){
   if(any(lessThan(world,cmin))||any(greaterThan(world,cmax)))discard;
   if(cut>.5&&side*world.x>cz&&abs(world.y-cutY)<53.)discard;
   if(floorMode>1.5){
     gl_FragColor=rackGroundShadow(world,.20);
     return;
   }
   if(floorMode>.5){
     vec2 s=vec2((world.x-1240.)/1500.,(world.y-400.)/600.);
     float canopy=.13*exp(-dot(s,s)*2.1),foot=0.;
     for(int i=0;i<3;i++){for(int j=0;j<2;j++){
       vec2 d=(world.xy-vec2(40.+float(i)*1200.,40.+float(j)*720.))/vec2(90.,65.);
       foot+=.19*exp(-dot(d,d)*.85);
     }}
     gl_FragColor=vec4(.19,.28,.22,canopy+foot);
     return;
   }
   vec3 nn=normalize(norm);
   if(!gl_FrontFacing)nn=-nn;
   vec3 base=pigment.rgb;
   if(materialId>.5){
     float surfacePixel=mmPerPixel/max(.10,abs(dot(eye,nn)));
     base=rackSurface(base,materialPoint,nn,materialId,surfacePixel);
   }
   if(studio>.5){
     gl_FragColor=vec4(rackStudioLight(base,nn,eye,world,abs(materialId-5.0)<.1),pigment.a);
     return;
   }
   vec3 key=normalize(vec3(-.5,-.7,1.2)),fill=normalize(vec3(.82,.36,.67)),halfv=normalize(key+eye),rim=normalize(fill+eye);
   float h=.21*(nn.z*.5+.5)+.46+.36*max(dot(nn,key),0.)+.12*max(dot(nn,fill),0.);
   float sp=pow(max(0.,dot(nn,halfv)),mix(20.,70.,gloss))*.38*gloss+pow(max(0.,dot(nn,rim)),18.)*.12*gloss;
   float fres=pow(1.-abs(dot(nn,eye)),4.)*.07*gloss;
   if(markBearing>.5&&abs(norm.z)>.94&&abs(world.z-bearingZ)<.16&&world.y>=bearingY.x&&world.y<=bearingY.y&&((world.x>=bearingX.x&&world.x<=bearingX.y)||(world.x>=bearingX.z&&world.x<=bearingX.w)))base=vec3(.11,.76,.44);
   vec3 rgb=base*h+vec3(sp+fres);
   gl_FragColor=vec4(clamp(rgb,0.,1.),pigment.a);
 }`;
 const program=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(program,sh);
 }
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
 const chunkUrls=["geometry/mesh-01-16e8434b.bin", "geometry/mesh-02-0a0f4525.bin", "geometry/mesh-03-98818055.bin", "geometry/mesh-04-73406783.bin"];
 const bytes=await Promise.all(chunkUrls.map(async url=>{
   const response=await fetch(url);if(!response.ok)throw Error("Не удалось загрузить модель: "+response.status);
   return response.arrayBuffer();
 }));
 const stream=new Blob(bytes).stream().pipeThrough(new DecompressionStream("gzip")),baseBuffer=await new Response(stream).arrayBuffer();
 const r1Response=await fetch("geometry/storage-r1-mesh.bin");if(!r1Response.ok)throw Error("Не удалось загрузить верхние настилы R1: "+r1Response.status);
 const r1Buffer=await r1Response.arrayBuffer(),combined=new Uint8Array(baseBuffer.byteLength+r1Buffer.byteLength);
 combined.set(new Uint8Array(baseBuffer));combined.set(new Uint8Array(r1Buffer),baseBuffer.byteLength);
 const buffer=combined.buffer,cpu=new Int16Array(buffer);
 const mainBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,mainBuffer);gl.bufferData(gl.ARRAY_BUFFER,buffer,gl.STATIC_DRAW);
 const attr=[gl.getAttribLocation(program,"p"),gl.getAttribLocation(program,"n")];
 function bind(src){gl.bindBuffer(gl.ARRAY_BUFFER,src);gl.enableVertexAttribArray(attr[0]);gl.enableVertexAttribArray(attr[1]);gl.vertexAttribPointer(attr[0],3,gl.SHORT,false,10,0);gl.vertexAttribPointer(attr[1],3,gl.BYTE,true,10,6)}
 const sectionBuffer=gl.createBuffer();
 const sectionFaces=[
   [[0,4,6,2],[-127,0,0]],[[1,3,7,5],[127,0,0]],
   [[0,1,5,4],[0,-127,0]],[[2,6,7,3],[0,127,0]],
   [[0,2,3,1],[0,0,-127]],[[4,5,7,6],[0,0,127]],
 ];
 function drawDeckSection(lo,hi){
   // Each R06 insert is a rectangular solid. Its box intersection adds complete
   // cut faces with outward normals and keeps the original packed vertex layout.
   const corners=bboxCorners(lo,hi);
   const bytes=new ArrayBuffer(36*10),positions=new Int16Array(bytes),normals=new Int8Array(bytes);
   let vertex=0;
   for(const [quad,normal] of sectionFaces){
     for(const i of [0,1,2,0,2,3]){
       const point=corners[quad[i]];
       for(let axis=0;axis<3;axis++){
         positions[vertex*5+axis]=Math.round(point[axis]*10);
         normals[vertex*10+6+axis]=normal[axis];
       }
       vertex++;
     }
   }
   bind(sectionBuffer);
   gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.DYNAMIC_DRAW);
   gl.drawArrays(gl.TRIANGLES,0,vertex);
   bind(mainBuffer);
 }
 const floor=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,floor);
 const fv=new ArrayBuffer(60),fi=new Int16Array(fv),fb=new Int8Array(fv);
 [[-700,-650],[3190,-650],[3190,1450],[-700,-650],[3190,1450],[-700,1450]].forEach(([x,y],i)=>{fi[5*i]=x*10;fi[5*i+1]=y*10;fi[5*i+2]=-12;fb[i*10+8]=127});
 gl.bufferData(gl.ARRAY_BUFFER,fv,gl.STATIC_DRAW);
 const un=Object.fromEntries(["ex","ey","eye","center","offset","scale","pan","pigment","gloss","cmin","cmax","cut","side","cz","cutY","floorMode","markBearing","bearingZ","bearingX","bearingY","materialId","materialOrigin","mmPerPixel","studio"].map(s=>[s,gl.getUniformLocation(program,s)]));
 const studioMaterials=window.RackMaterial;
 const shadow=studioMaterials.createShadowStage(gl,.1),shadowUniforms=studioMaterials.shadowUniforms(gl,program);
 const furnished=allGroups.filter(g=>g.product==="storage"&&g.a>=.99);
 const storageLo=[0,1,2].map(axis=>Math.min(...furnished.map(g=>g.lo[axis])));
 const storageHi=[0,1,2].map(axis=>Math.max(...furnished.map(g=>g.hi[axis])));
 const ground=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,ground);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(studioMaterials.groundCorners(storageLo,storageHi).flat().map(x=>x*10)),gl.STATIC_DRAW);
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 const ns="http://www.w3.org/2000/svg";
 const axes=[["X","#946353"],["Y","#417359"],["Z","#567a91"]].map(([label,color])=>{
   const line=document.createElementNS(ns,"line"),txt=document.createElementNS(ns,"text");
   line.setAttribute("stroke",color);line.setAttribute("stroke-width","1.5");line.setAttribute("x1",30);line.setAttribute("y1",30);txt.textContent=label;txt.setAttribute("fill",color);txt.setAttribute("font-size","9");txt.setAttribute("font-weight","650");txt.setAttribute("text-anchor","middle");
   $("axes").append(line,txt);return {line,txt};
 });
 let pending=0;
 function draw(){
   pending=0;
   const dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   const ca=Math.cos(S.yaw),sa=Math.sin(S.yaw),cp=Math.cos(S.pitch),sp=Math.sin(S.pitch);
   const ex=[ca,sa,0],ey=[-sa*sp,ca*sp,cp],eye=[sa*cp,-ca*cp,sp];
   const bb=[Infinity,Infinity,-Infinity,-Infinity];let zmin=Infinity,zmax=-Infinity;
   const [lo,hi]=S.mode==="end"?nodeBox():[[-9000,-9000,-9000],[9000,9000,9000]];
   const items=[];
   for(const g of groups){
     if(!visible(g))continue;
     const shift=globalShift(g),offset=add(g.o||[0,0,0],shift);
     const clipNode=S.mode==="end";
     let corners,section;const movedLo=add(g.lo,shift),movedHi=add(g.hi,shift);
     if(clipNode){
       const clippedLo=movedLo.map((v,k)=>Math.max(v,lo[k])),clippedHi=movedHi.map((v,k)=>Math.min(v,hi[k]));
       if(clippedLo.some((v,k)=>v>clippedHi[k]))continue;
       if(g.g==="mdf"){
         if(clippedLo.some((v,k)=>v===clippedHi[k]))continue;
         section=[sub(clippedLo,offset),sub(clippedHi,offset)];
       }
       corners=bboxCorners(clippedLo,clippedHi);
     }else corners=g.corners;
     let ox=clipNode?0:dot(shift,ex),oy=clipNode?0:dot(shift,ey);
     for(const pt of corners){
       if(cameraFrame)break;
       const x=dot(pt,ex)+ox,y=dot(pt,ey)+oy,z=dot(pt,eye)+(clipNode?0:dot(shift,eye));bb[0]=Math.min(bb[0],x);bb[1]=Math.min(bb[1],y);bb[2]=Math.max(bb[2],x);bb[3]=Math.max(bb[3],y);zmin=Math.min(zmin,z);zmax=Math.max(zmax,z);
     }
     const selected=S.pick===g.type&&S.mode==="end";
     let rgb=g.rgb,alpha=g.a;
     if(g.g!=="machine"){
       if(S.palette==="material")rgb=materialColors[materialLabel(g)]||g.rgb;
       if(S.palette==="groups")rgb=S.product==="storage"?(storageParts[g.g]?.[1]||g.rgb):(structuralColors[g.type]||g.rgb);
       if(selected)rgb=structuralColors[g.type]||[235,164,50];
     }
     if(S.product==="storage"&&S.mode==="shardware"){
       if(["hardware","plate","joint","fastener","topclip"].includes(g.g))rgb=[82,151,121];
       else alpha=Math.min(alpha,.18);
     }
     const steel=["portal","post","seat","rail","retainer"].includes(g.type);
     if(S.mode==="end"&&S.node==="cut"&&steel)rgb=rgb.map(v=>Math.round(v*.9+32));
     const hardware=["bolt","washer","nut","sleeve"].includes(g.type);
     if(S.mode==="end"&&S.node==="apart"&&!S.pick){if(hardware)rgb=structuralColors[g.type];else if(!S.tier&&g.g!=="mdf")alpha=Math.min(alpha,.20);}
     if(S.mode==="end"&&S.pick&&!selected&&g.g!=="mdf"){alpha=Math.min(alpha,steel?.16:.34);}
     const variableCut=S.mode==="end"&&S.node==="cut"&&steel&&(!S.pick||!selected);
     const gloss=g.g==="machine"?(alpha<.99?.69:.27):["bolt","nut","washer","sleeve"].includes(g.type)?.74:g.g==="mdf"?.05:.30;
     items.push([g,offset,rgb,alpha,gloss,variableCut,dot(g.c,eye)+dot(shift,eye),section]);
   }
   if(!items.length)return;
   if(!cameraFrame){
     const mx=(bb[0]+bb[2])/2,my=(bb[1]+bb[3])/2,mz=(zmin+zmax)/2;
     cameraFrame={center:ex.map((v,i)=>v*mx+ey[i]*my+eye[i]*mz),spanX:Math.max(1,bb[2]-bb[0]),spanY:Math.max(1,bb[3]-bb[1])};
   }
   const {center,spanX,spanY}=cameraFrame;
   const fit=2*S.zoom*Math.min(w/spanX,h/spanY)*(S.mode==="end"?.73:.82);
   const studio=S.product==="storage"&&S.mode!=="shardware"&&S.palette==="real";
   const hasShadows=studio&&shadow.render([S.mode,S.storageDeck,S.storageBoxes].join("/"),storageLo,storageHi,(position,place)=>{
     gl.bindBuffer(gl.ARRAY_BUFFER,mainBuffer);
     gl.enableVertexAttribArray(position);
     gl.vertexAttribPointer(position,3,gl.SHORT,false,10,0);
     for(const [g,offset,,alpha] of items){
       if(alpha<.99)continue;
       place(offset);
       gl.drawArrays(gl.TRIANGLES,g.start,g.count);
     }
   });
   gl.useProgram(program);
   gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform1f(un.studio,studio?1:0);
   shadow.bind(shadowUniforms,hasShadows);
   gl.uniform3fv(un.center,center);gl.uniform3fv(un.ex,ex);gl.uniform3fv(un.ey,ey);gl.uniform3fv(un.eye,eye);gl.uniform2f(un.scale,fit/w,fit/h);gl.uniform2fv(un.pan,pan);
   gl.uniform1f(un.mmPerPixel,2/fit);
   gl.uniform3fv(un.cmin,lo);gl.uniform3fv(un.cmax,hi);
   const sign=S.side==="left"?-1:1,depth=hi[0]-lo[0];gl.uniform1f(un.cutY,S.end==="rear"?670:130);gl.uniform1f(un.side,sign);gl.uniform1f(un.cz,sign*(sign<0?lo[0]+depth*S.clip:hi[0]-depth*S.clip));
   if(S.product==="printers"&&S.mode==="assembly"&&S.pitch>-.025){
     bind(floor);gl.uniform1f(un.materialId,0);gl.uniform3fv(un.offset,[0,0,0]);gl.uniform1f(un.cut,0);gl.uniform1f(un.floorMode,1);gl.enable(gl.BLEND);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,6);gl.depthMask(true);gl.disable(gl.BLEND);
   }
   if(hasShadows&&eye[2]>.025){
     gl.bindBuffer(gl.ARRAY_BUFFER,ground);
     gl.enableVertexAttribArray(attr[0]);
     gl.vertexAttribPointer(attr[0],3,gl.FLOAT,false,12,0);
     gl.disableVertexAttribArray(attr[1]);
     gl.vertexAttrib3f(attr[1],0,0,1);
     gl.uniform3f(un.offset,0,0,0);gl.uniform1f(un.cut,0);gl.uniform1f(un.floorMode,2);gl.uniform1f(un.materialId,0);
     gl.enable(gl.BLEND);gl.depthMask(false);
     gl.drawArrays(gl.TRIANGLES,0,6);
     gl.depthMask(true);gl.disable(gl.BLEND);
   }
   gl.uniform1f(un.floorMode,0);bind(mainBuffer);
   const tracks=S.mode==="end"&&S.tier&&S.bearing?groups.filter(g=>g.g==="rail"&&g.t===1&&g.hi[0]-g.lo[0]<50&&g.hi[1]-g.lo[1]>500&&Math.abs(g.c[0]-nodeX())<85):[];
   if(tracks.length){
     const x=tracks.slice(0,2).flatMap(g=>[g.lo[0],g.hi[0]]);while(x.length<4)x.push(9999);
     gl.uniform4fv(un.bearingX,x);gl.uniform2fv(un.bearingY,[tracks[0].lo[1],tracks[0].hi[1]]);
   }
   function render([g,off,rgb,alpha,gloss,cut,,section]){
     gl.uniform1f(un.markBearing,tracks.length&&(tracks.includes(g)||g.type==="portal")?1:0);
     gl.uniform1f(un.bearingZ,1263+off[2]);
     const powder=studio&&["post","rail","brace","hardware","topclip"].includes(g.g);
     const material=powder?5:studio&&g.deckMaterial===2?6:S.palette==="real"?g.deckMaterial:0;
     gl.uniform1f(un.materialId,material);
     if(material){
       const [x,y,z]=g.o||[0,0,0];
       gl.uniform3f(un.materialOrigin,x,y,g.deckMaterial===2?z-g.lo[2]:z);
     }
     gl.uniform4f(un.pigment,rgb[0]/255,rgb[1]/255,rgb[2]/255,alpha);gl.uniform1f(un.gloss,gloss);gl.uniform1f(un.cut,cut?1:0);gl.uniform3fv(un.offset,off);
     if(section)drawDeckSection(...section);
     else gl.drawArrays(gl.TRIANGLES,g.start,g.count);
   }
   for(const item of items)if(item[3]>=.99)render(item);
   gl.enable(gl.BLEND);gl.depthMask(false);
   for(const item of items.filter(it=>it[3]<.99).sort((a,b)=>a[6]-b[6]))render(item);
   gl.depthMask(true);gl.disable(gl.BLEND);
   axes.forEach(({line,txt},i)=>{line.setAttribute("x2",30+ex[i]*18);line.setAttribute("y2",30-ey[i]*18);txt.setAttribute("x",30+ex[i]*24);txt.setAttribute("y",33-ey[i]*24)});
   const project=p=>[(dot(sub(p,center),ex)*fit/w+pan[0]+1)*canvas.clientWidth/2,(1-dot(sub(p,center),ey)*fit/h-pan[1])*canvas.clientHeight/2];
   for(const [id,back] of [["pinFront",false],["pinRear",true],["pinMiddle",false]]){
     const b=$(id),show=S.product==="printers"&&(S.mode==="assembly"&&S.showPins||S.mode==="end"&&S.end==="full"&&id!=="pinMiddle");
     const p=S.mode==="assembly"?[id==="pinMiddle"?1240:40,back?670:130,1263]:nodePos(back),xy=project(p);
     b.hidden=!show||xy[0]<14||xy[0]>canvas.clientWidth-14||xy[1]<14||xy[1]>canvas.clientHeight-14;b.style.left=xy[0]+"px";b.style.top=xy[1]+"px";
   }
   viewState={ex,ey,eye,center,fit,w,h,items,project};
   document.body.dataset.rendered=S.mode;document.body.dataset.draws=String(items.length);
 }
 redraw=()=>{if(!pending)pending=requestAnimationFrame(draw)};
 function rayBox(origin,dir,lo,hi){
   let t0=-Infinity,t1=Infinity;
   for(let i=0;i<3;i++){
     if(Math.abs(dir[i])<1e-8){if(origin[i]<lo[i]||origin[i]>hi[i])return Infinity;continue}
     const a=(lo[i]-origin[i])/dir[i],b=(hi[i]-origin[i])/dir[i];t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));if(t1<t0)return Infinity;
   }
   return t1>=0?Math.max(t0,0):Infinity;
 }
 let lastDrag=0;
 canvas.ondblclick=e=>{
   if(performance.now()-lastDrag<300)return;
   if(S.mode!=="assembly"||!S.machines||!viewState)return;
   const v=viewState,b=canvas.getBoundingClientRect(),nx=2*(e.clientX-b.left)/b.width-1,ny=1-2*(e.clientY-b.top)/b.height;
   const origin=add(add(add(v.center,mul(v.ex,(nx-pan[0])*v.w/v.fit)),mul(v.ey,(ny-pan[1])*v.h/v.fit)),mul(v.eye,7500)),direction=mul(v.eye,-1);
   let pick=null,dist=Infinity;
   for(const [g] of v.items){if(g.g!=="machine")continue;let d=rayBox(origin,direction,g.lo,g.hi);if(d<dist){dist=d;pick=g.printer}}
   if(pick){S.printer=pick;changeMode("printer")}
 };
 const pointers=new Map(),origins=new Map();
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);origins.set(e.pointerId,[e.clientX,e.clientY]);};
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{pointers.delete(e.pointerId);origins.delete(e.pointerId)};
 canvas.onpointermove=e=>{
   if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId),now=[e.clientX,e.clientY],first=origins.get(e.pointerId);pointers.set(e.pointerId,now);
   if(first&&Math.hypot(now[0]-first[0],now[1]-first[1])>4)lastDrag=performance.now();
   if(pointers.size===1){
     if(e.shiftKey||e.buttons===2){pan[0]+=2*(now[0]-old[0])/canvas.clientWidth;pan[1]-=2*(now[1]-old[1])/canvas.clientHeight;redraw();return}
     move((old[0]-now[0])*.008,(now[1]-old[1])*.008);return;
   }
   const other=[...pointers].find(([id])=>id!==e.pointerId)[1];
   const dist=p=>Math.max(1,Math.hypot(p[0]-other[0],p[1]-other[1])),rect=canvas.getBoundingClientRect();
   const anchor=p=>[(p[0]+other[0]-2*rect.left)/rect.width-1,1-(p[1]+other[1]-2*rect.top)/rect.height];
   const oldAnchor=anchor(old),newAnchor=anchor(now),zoom=clamp(S.zoom*dist(now)/dist(old),.35,7),ratio=zoom/S.zoom;
   pan=pan.map((v,i)=>newAnchor[i]+(v-oldAnchor[i])*ratio);S.zoom=zoom;redraw();
 };
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.addEventListener("wheel",e=>{e.preventDefault();move(0,0,Math.exp(-e.deltaY*.0012))},{passive:false});
 canvas.onkeydown=e=>{
   const step={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.12],ArrowDown:[0,-.12],"+":[0,0,1.15],"=":[0,0,1.15],"-":[0,0,1/1.15]}[e.key];if(step){e.preventDefault();move(...step)}
   if(e.key==="Home"){e.preventDefault();home()}
 };
 new ResizeObserver(redraw).observe(canvas);draw();ready=true;document.body.dataset.ready="true";
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fallback("Потерян контекст WebGL")});canvas.addEventListener("webglcontextrestored",()=>location.reload());
}
function fallback(reason){
 storageLoading?.cancel();finishStorageLoading=undefined;
 document.body.dataset.error=String(reason);ready=false;$("canvas").hidden=true;document.querySelector(".camera").hidden=true;document.querySelector(".zoom").hidden=true;document.querySelector(".axis").hidden=true;
 $("pinFront").hidden=$("pinRear").hidden=$("pinMiddle").hidden=true;
 const gesture=$("gesture");
 gesture.setAttribute("role","status");gesture.textContent="Статичный вид · Вращение требует WebGL.";
 refreshStill=()=>{
   const key=selectedKey(),soloKey=key+(S.lid==="closed"&&lids.has(key)?"-closed":"");
   const src=S.product==="storage"?storageStillFor(S.mode):S.mode==="printer"?(stills[soloKey]||stills.printer):(stills[S.mode]||stills.assembly);
   $("still").hidden=!src;if(src)$("still").src=src;
   for(const id of ["assemblyControls","nodeControls","tierControls","materialControls","explodeControls","storageControls"])$(id).hidden=true;
   if(S.mode!=="printer")$("lidControls").hidden=true;
 };
 refreshStill();if(!stills.assembly)setSheet(true);
}
document.body.dataset.catalogReady='true';

