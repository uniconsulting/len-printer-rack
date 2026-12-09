"use strict";
(() => {
  const el=id=>document.getElementById(id),cv=el("canvas"),status=el("status");
  const controls=[...document.querySelectorAll(".modebar [data-view]")],cameraButtons=[...document.querySelectorAll("[data-camera]")];
  const modeCopy={
    all:["Сборка","Прямой край рам","Верхние рамы идут заподлицо с наружными плоскостями боковых стоек. Средний стык сборный.","CAD-каркас без принтеров"],
    edge:["Верхний наружный узел","Верхняя рама и стойка","Рассмотрите край в 3D, на фасаде или по профилю. Наружный контур верхней рамы совпадает с плоскостью боковой стойки.","0 мм вылет · верхний край"],
    middle:["Средний верхний узел","Разъёмный стык двух рам","Две верхние съёмные рамы соединяются в середине. Здесь показана настоящая геометрия стыка, крепежа и опоры.","Средний верхний стык"],
    explode:["Разнесено","Переносимые модули","Четыре полки снимаются отдельно. Боковые и средний порталы остаются сварными модулями; задние связи и крепёж снимаются. Показан условный разнос, не инструкция по монтажу.","Разнос CAD-модулей"]
  };
  let gl,program,groups=[],allLo=[Infinity,Infinity,Infinity],allHi=[-Infinity,-Infinity,-Infinity],mid=[0,0,0],ext=[1,1,1],radius=1,yaw=.55,pitch=.32,zoom=1,ready=false,mode="all",clipLo=[-1e7,-1e7,-1e7],clipHi=[1e7,1e7,1e7];
  const pm=new Map(),u={},dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=v=>{let l=Math.hypot(...v)||1;return v.map(x=>x/l)},sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const vertex='attribute vec3 p,n,c;uniform vec3 right,up,eye,mid,off;uniform vec2 s;uniform float radius;varying vec3 color,normal;varying highp vec3 world;void main(){world=p+off;vec3 q=(world-mid)/radius;gl_Position=vec4(dot(q,right)*s.x,dot(q,up)*s.y,-dot(q,eye)/4.,1.);color=c;normal=n;}';
  const fragment='precision highp float;varying vec3 color,normal;varying highp vec3 world;uniform vec3 clipLo,clipHi;void main(){if(any(lessThan(world,clipLo))||any(greaterThan(world,clipHi)))discard;vec3 n=normalize(normal);if(!gl_FrontFacing)n=-n;float d=.53+.48*max(0.,dot(n,normalize(vec3(-.45,-.65,1.2))))+.12*max(0.,dot(n,normalize(vec3(.6,.3,.5))));gl_FragColor=vec4(clamp(color*d,0.,1.),1.);}';
  function shader(type,source){let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  function camera(){let r=[Math.cos(yaw),Math.sin(yaw),0],up=[-Math.sin(yaw)*Math.sin(pitch),Math.cos(yaw)*Math.sin(pitch),Math.cos(pitch)];return [r,up,cross(r,up)];}
  function offset(g){
    if(mode!=="explode")return [0,0,0];
    const m=String(g.module||"").toLowerCase();
    if(m.includes("cassette"))return [(g.bay===0||/left|[-_]l[-_]/.test(m)?-1:1)*230,-105,g.tier===0||m.includes("lower")?-150:210];
    if(m.startsWith("portal")){const n=Number.isFinite(g.portal)?g.portal:Number(m.match(/\d+/)?.[0]||1);return [(n-1)*215,55,0];}
    if(m.startsWith("rear"))return [0,290,0];
    if(m.startsWith("foot"))return [0,65,-100];
    if(m.includes("fixer")||m.includes("bolt"))return [0,-210,105];
    return [0,0,0];
  }
  function bounds(){
    if(mode==="edge"||mode==="middle"){
      const span=allHi[0]-allLo[0],center=(allLo[0]+allHi[0])/2,
        vertical=allHi[2]-allLo[2],border=allLo[0];
      // An honest clipped region of CAD; geometry itself never changes.
      clipLo=[mode==="edge"?border-14:center-190,allLo[1]-16,allHi[2]-Math.min(mode==="edge"?228:250,vertical*.22)];
      clipHi=[mode==="edge"?border+210:center+190,allLo[1]+(mode==="edge"?215:260),allHi[2]+16];
      mid=clipLo.map((x,i)=>(x+clipHi[i])/2);ext=clipLo.map((x,i)=>(clipHi[i]-x)/2);radius=Math.max(...ext);
      return;
    }
    clipLo=[-1e7,-1e7,-1e7];clipHi=[1e7,1e7,1e7];
    let lo=allLo.slice(),hi=allHi.slice();
    if(mode==="explode")for(const g of groups){let o=offset(g);g.lo.forEach((v,i)=>{lo[i]=Math.min(lo[i],v+o[i]);hi[i]=Math.max(hi[i],g.hi[i]+o[i]);});}
    mid=lo.map((x,i)=>(x+hi[i])/2);ext=lo.map((x,i)=>(hi[i]-x)/2);radius=Math.max(...ext);
  }
  function intersect(g){return g.lo.every((v,i)=>v<=clipHi[i]&&g.hi[i]>=clipLo[i]);}
  function redraw(){
    if(!ready)return;const W=cv.clientWidth,H=cv.clientHeight;if(!W||!H)return;
    const dpr=Math.min(devicePixelRatio||1,2),w=Math.round(W*dpr),h=Math.round(H*dpr);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
    gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const [r,up,eye]=camera(),aspect=w/h,projected=v=>ext.reduce((s,x,i)=>s+x*Math.abs(v[i]),0)/radius;
    const scale=.87*zoom/Math.max(projected(r)/aspect,projected(up));
    gl.uniform3fv(u.right,r);gl.uniform3fv(u.up,up);gl.uniform3fv(u.eye,eye);gl.uniform2f(u.s,scale/aspect,scale);
    gl.uniform3fv(u.mid,mid);gl.uniform1f(u.radius,radius);gl.uniform3fv(u.clipLo,clipLo);gl.uniform3fv(u.clipHi,clipHi);
    let shown=0;for(const g of groups){if((!el("decks").checked&&g.deck)||!intersect(g))continue;gl.uniform3fv(u.off,offset(g));gl.drawArrays(gl.TRIANGLES,g.vertexOffset,g.count);shown++}
    cv.dataset.drawn=String(shown);
  }
  function camButtons(v){for(const b of cameraButtons)b.setAttribute("aria-pressed",String(b.dataset.camera===v))}
  function pose(v){yaw=v==="front"?0:v==="side"?Math.PI/2:.55;pitch=v==="iso"?.32:0;zoom=1;camButtons(v);redraw()}
  function move(dx,dy,z=1){yaw+=dx;pitch=Math.max(-1.49,Math.min(1.49,pitch+dy));zoom=Math.max(.4,Math.min(6,zoom*z));camButtons(null);redraw()}
  function select(v,{writeHash=true,scroll=false}={}){
    if(!Object.hasOwn(modeCopy,v))return;
    mode=v;cv.dataset.mode=v;controls.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===v)));
    const [,title,copy,label]=modeCopy[v];
    el("mode-title").textContent=title;el("mode-copy").textContent=copy;el("stage-label").textContent=label;
    const sheet=el("edge-sheet");if(sheet)sheet.hidden=v!=="edge";
    if(ready){bounds();pose("iso")}
    if(writeHash)history.replaceState(null,"",v==="all"?"#model":"#"+v);
    if(scroll)el("model").scrollIntoView({block:"start"});
  }
  function setupMotion(){
    const image=el("motion-image"),button=el("motion-toggle"),label=el("motion-label"),symbol=el("motion-symbol");
    const stage=el("motion-stage"),reduce=matchMedia("(prefers-reduced-motion: reduce)"),key="len-r09-motion";
    let preference;try{preference=sessionStorage.getItem(key)}catch(_){}
    let explicitPlay=false,visible=false,playing=false;
    const wantsMotion=()=>preference!=="pause"&&(!reduce.matches||explicitPlay);
    function sync(){
      const want=wantsMotion(),run=want&&visible&&!document.hidden;
      if(run!==playing){
        playing=run;
        image.src=playing?"r09-motion.gif":"r09-motion-poster.png";
      }
      stage.dataset.playing=String(playing);
      label.textContent=want?"Пауза":"Воспроизвести";
      symbol.setAttribute("d",want?"M8 5v14M16 5v14":"M9 5v14l11-7-11-7z");
    }
    button.addEventListener("click",()=>{
      if(wantsMotion()){preference="pause";explicitPlay=false}
      else {preference="play";explicitPlay=true}
      try{sessionStorage.setItem(key,preference)}catch(_){}
      sync();
    });
    if("IntersectionObserver" in window){
      new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting&&e.intersectionRatio>=0.15);sync()},{threshold:[0,.15]}).observe(stage);
    }else{
      const check=()=>{const b=stage.getBoundingClientRect();visible=b.bottom>0&&b.top<innerHeight;sync()};
      window.addEventListener("scroll",check,{passive:true});window.addEventListener("resize",check,{passive:true});check();
    }
    document.addEventListener("visibilitychange",sync);
    reduce.addEventListener("change",()=>{explicitPlay=false;sync()});
    sync();
  }
  async function start(){
    try{
      const res=await fetch("geometry.json");if(!res.ok)throw Error("Файл R09 недоступен");
      const data=await res.json();if(!Array.isArray(data)||!data.length)throw Error("Нет CAD-тел R09");
      const count=data.reduce((n,g)=>n+g.f.length,0),array=new Float32Array(count*9);let at=0;
      for(const g of data){
        const vertexOffset=at/9,v=g.v,f=g.f,hex=String(g.color||"#4f5f57").replace("#",""),clr=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
        for(let j=0;j<v.length;j+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[j+k]);hi[k]=Math.max(hi[k],v[j+k]);allLo[k]=Math.min(allLo[k],v[j+k]);allHi[k]=Math.max(allHi[k],v[j+k]);}
        for(let j=0;j<f.length;j+=3){const p=[0,1,2].map(k=>v.slice(f[j+k]*3,f[j+k]*3+3)),n=norm(cross(sub(p[1],p[0]),sub(p[2],p[0])));for(const a of p){array.set(a,at);array.set(n,at+3);array.set(clr,at+6);at+=9}}
        groups.push({...g,v:undefined,f:undefined,lo,hi,vertexOffset,count:f.length,deck:g.g==="mdf"||g.g==="deck"});
      }
      gl=cv.getContext("webgl",{alpha:true,antialias:true,preserveDrawingBuffer:true});if(!gl)throw Error("WebGL недоступен");
      program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
      const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,array,gl.STATIC_DRAW);
      for(const [i,k] of ["p","n","c"].entries()){let p=gl.getAttribLocation(program,k);gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,3,gl.FLOAT,false,36,i*12)}
      for(const k of ["right","up","eye","mid","off","s","radius","clipLo","clipHi"])u[k]=gl.getUniformLocation(program,k);
      gl.enable(gl.DEPTH_TEST);ready=true;cv.dataset.ready="true";cv.dataset.bodies=String(data.length);cv.dataset.modules=String(new Set(groups.map(g=>g.module).filter(Boolean)).size);status.hidden=true;bounds();pose("iso");
    }catch(e){status.hidden=false;status.textContent="Не удалось открыть 3D R09. Обновите страницу.";console.error(e)}
  }
  controls.forEach(b=>b.addEventListener("click",()=>select(b.dataset.view)));
  cameraButtons.forEach(b=>b.onclick=()=>pose(b.dataset.camera));el("out").onclick=()=>move(0,0,.8);el("in").onclick=()=>move(0,0,1.25);el("home").onclick=()=>{zoom=1;redraw()};el("decks").onchange=redraw;
  cv.addEventListener("pointerdown",e=>{pm.set(e.pointerId,[e.clientX,e.clientY]);cv.setPointerCapture(e.pointerId)});
  cv.addEventListener("pointermove",e=>{if(!pm.has(e.pointerId))return;const a=pm.get(e.pointerId),b=[e.clientX,e.clientY];let other=[...pm].find(([id])=>id!==e.pointerId);if(other){let p=other[1],d=Math.hypot(a[0]-p[0],a[1]-p[1]),next=Math.hypot(b[0]-p[0],b[1]-p[1]);if(d>5)move(0,0,next/d)}else move((a[0]-b[0])*.009,(b[1]-a[1])*.009);pm.set(e.pointerId,b)});
  ["pointerup","pointercancel","lostpointercapture"].forEach(k=>cv.addEventListener(k,e=>pm.delete(e.pointerId)));
  cv.addEventListener("wheel",e=>{e.preventDefault();move(0,0,Math.exp(-e.deltaY*.0015))},{passive:false});
  cv.addEventListener("keydown",e=>{let k=e.key;if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","+","-","="].includes(k))return;e.preventDefault();move(k==="ArrowLeft"?-.15:k==="ArrowRight"?.15:0,k==="ArrowUp"?.12:k==="ArrowDown"?-.12:0,k==="-"?.8:k==="+"||k==="="?1.25:1)});
  new ResizeObserver(redraw).observe(cv);
  function route(){let h=location.hash.slice(1);if(Object.hasOwn(modeCopy,h))select(h,{writeHash:false,scroll:true});else if(h==="model"||!h)select("all",{writeHash:false})}
  window.addEventListener("hashchange",route);route();setupMotion();start();
})();




