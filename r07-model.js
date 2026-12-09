"use strict";
(() => {
  const el=id=>document.getElementById(id),cv=el("r07canvas"),status=el("r07-model-status");
  let gl,program,groups=[],mid=[0,0,0],ext=[1,1,1],radius=1,yaw=.55,pitch=.32,zoom=1,started=false,ready=false;
  const pm=new Map();
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=(v)=>{let l=Math.hypot(...v)||1;return v.map(x=>x/l)};
  const sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const vertex=`
    attribute vec3 p,n,c;
    uniform vec3 right,up,eye,mid;
    uniform vec2 s;
    uniform float radius;
    varying vec3 color,normal,pointMM;
    void main(){
      vec3 q=(p-mid)/radius;
      gl_Position=vec4(dot(q,right)*s.x,dot(q,up)*s.y,-dot(q,eye)/4.,1.);
      color=c;normal=n;pointMM=p;
    }`;
  const fragment=`
    precision highp float;
    varying vec3 color,normal,pointMM;
    uniform vec3 eye;
    uniform float materialId,mmPerPixel;
    ${window.RackMaterial.surfaceGLSL}
    void main(){
      vec3 n=normalize(normal);
      if(!gl_FrontFacing)n=-n;
      float d=.54+.44*max(0.,dot(n,normalize(vec3(-.45,-.65,1.2))))+.1*max(0.,dot(n,normalize(vec3(.6,.3,.5))));
      vec3 base=color;
      if(materialId>.5){
        float surfacePixel=mmPerPixel/max(.10,abs(dot(eye,n)));
        base=rackSurface(base,pointMM,n,materialId,surfacePixel);
      }
      gl_FragColor=vec4(base*d,1.);
    }`;
  function shader(type,source){let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
  function camera(){
    let right=[Math.cos(yaw),Math.sin(yaw),0],up=[-Math.sin(yaw)*Math.sin(pitch),Math.cos(yaw)*Math.sin(pitch),Math.cos(pitch)],eye=cross(right,up);
    return [right,up,eye];
  }
  let u={},buffer;
  function redraw(){
    if(!ready||el("r07-model").hidden)return;
    let width=cv.clientWidth,height=cv.clientHeight;if(!width||!height)return;
    let dpr=Math.min(devicePixelRatio||1,2),w=Math.round(width*dpr),h=Math.round(height*dpr);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
    gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const [r,up,eye]=camera(),aspect=w/h;
    const projected=v=>ext.reduce((s,x,i)=>s+x*Math.abs(v[i]),0)/radius;
    const scale=.88*zoom/Math.max(projected(r)/aspect,projected(up));
    gl.uniform3fv(u.right,r);gl.uniform3fv(u.up,up);gl.uniform3fv(u.eye,eye);gl.uniform2f(u.s,scale/aspect,scale);
    gl.uniform1f(u.mmPerPixel,2*radius/(scale*h));
    const showDecks=el("r07-decks").checked;
    for(const g of groups){
      if(!showDecks&&g.deck)continue;
      gl.uniform1f(u.materialId,g.material);
      gl.drawArrays(gl.TRIANGLES,g.offset,g.count);
    }
  }
  function buttons(v){el("r07-iso").setAttribute("aria-pressed",String(v==="iso"));el("r07-front").setAttribute("aria-pressed",String(v==="front"))}
  function pose(v){yaw=v==="front"?0:.55;pitch=v==="front"?0:.32;zoom=1;buttons(v);redraw()}
  function move(dx,dy,z=1){yaw+=dx;pitch=Math.max(-1.45,Math.min(1.45,pitch+dy));zoom=Math.max(.35,Math.min(5,zoom*z));buttons(null);redraw()}
  async function start(){
    if(started)return;started=true;
    try{
      const res=await fetch("geometry/r07-model.json");if(!res.ok)throw Error("Файл R07 недоступен");
      const data=await res.json(),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],count=data.reduce((n,g)=>n+g.f.length,0);
      const array=new Float32Array(count*9);let at=0;
      for(const g of data){
        const offset=at/9,v=g.v,f=g.f,hex=g.color.replace("#",""),clr=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
        for(let j=0;j<v.length;j+=3)for(let k=0;k<3;k++){min[k]=Math.min(min[k],v[j+k]);max[k]=Math.max(max[k],v[j+k]);}
        for(let j=0;j<f.length;j+=3){const p=[0,1,2].map(k=>v.slice(f[j+k]*3,f[j+k]*3+3)),n=norm(cross(sub(p[1],p[0]),sub(p[2],p[0])));
          for(const a of p){array.set(a,at);array.set(n,at+3);array.set(clr,at+6);at+=9;}}
        groups.push({offset,count:f.length,deck:g.g==="mdf"||g.g==="deck",material:g.g==="mdf"?1:0});
      }
      mid=min.map((x,i)=>(x+max[i])/2);ext=min.map((x,i)=>(max[i]-x)/2);radius=Math.max(...ext);
      gl=cv.getContext("webgl",{alpha:true,antialias:true});if(!gl)throw Error("WebGL недоступен");
      program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
      buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,array,gl.STATIC_DRAW);
      for(const [i,k] of ["p","n","c"].entries()){let pos=gl.getAttribLocation(program,k);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,36,i*12);}
      for(const k of ["right","up","eye","mid","s","radius","mmPerPixel","materialId"])u[k]=gl.getUniformLocation(program,k);
      gl.uniform3fv(u.mid,mid);gl.uniform1f(u.radius,radius);
      gl.enable(gl.DEPTH_TEST);ready=true;cv.dataset.ready="true";cv.dataset.bodies=String(data.length);status.hidden=true;redraw();
    }catch(e){status.hidden=false;status.textContent="Не удалось открыть 3D R07. Посмотрите схему или чертёж.";console.error(e);}
  }
  el("r07-iso").onclick=()=>pose("iso");el("r07-front").onclick=()=>pose("front");el("r07-model-home").onclick=()=>{zoom=1;redraw()};
  el("r07-zoom-in").onclick=()=>move(0,0,1.25);el("r07-zoom-out").onclick=()=>move(0,0,.8);el("r07-decks").onchange=redraw;
  cv.addEventListener("pointerdown",e=>{pm.set(e.pointerId,[e.clientX,e.clientY]);cv.setPointerCapture(e.pointerId)});
  cv.addEventListener("pointermove",e=>{if(!pm.has(e.pointerId))return;const a=pm.get(e.pointerId),b=[e.clientX,e.clientY];let other=[...pm].find(([id])=>id!==e.pointerId);if(other){let p=other[1],d=Math.hypot(a[0]-p[0],a[1]-p[1]),next=Math.hypot(b[0]-p[0],b[1]-p[1]);if(d>5)move(0,0,next/d)}else move((a[0]-b[0])*.009,(b[1]-a[1])*.009);pm.set(e.pointerId,b)});
  ["pointerup","pointercancel","lostpointercapture"].forEach(k=>cv.addEventListener(k,e=>pm.delete(e.pointerId)));
  cv.addEventListener("wheel",e=>{e.preventDefault();move(0,0,Math.exp(-e.deltaY*.0015))},{passive:false});
  cv.addEventListener("keydown",e=>{let k=e.key;if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","+","-","="].includes(k))return;e.preventDefault();move(k==="ArrowLeft"?-.15:k==="ArrowRight"?.15:0,k==="ArrowUp"?.12:k==="ArrowDown"?-.12:0,k==="-"?.8:k==="+"||k==="="?1.25:1)});
  new ResizeObserver(redraw).observe(cv);
  function route(){if(location.hash==="#printers/model"){start();redraw()}}
  window.addEventListener("hashchange",route);route();
})();
