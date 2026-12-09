"use strict";
(() => {
  const el=id=>document.getElementById(id),cv=el("canvas"),status=el("status");
  const controls=[...document.querySelectorAll(".modebar [data-view]")],cameraButtons=[...document.querySelectorAll("[data-camera]")];
  const modeCopy={
    all:["Сборка","Прямой край рам","Наружный край верхних рам совпадает с краем стоек. Рамы опираются на общую поперечину. Полоса EPDM толщиной 2 мм занимает верхние 6 мм среднего стыка. Под ней остаётся свободная щель.","Каркас стеллажа"],
    edge:["Верхний наружный узел","Верхняя рама и стойка","На срезе видны настил из МДФ толщиной 25 мм и стальная рама под ним. Край рамы совпадает с наружной гранью стойки.","Вылет рамы 0 мм"],
    middle:["Средний верхний узел","Разъёмный стык двух рам","Обе рамы опираются на общую стальную поперечину. Полоса EPDM занимает верхние 6 мм стыка. Её толщина 2,5 мм до сборки и 2 мм после установки. Ниже остаётся щель 2 мм. Подсветка показывает полосу в масштабе модели.","EPDM 2 × 6 мм · общая опора"],
    explode:["Разнесено","Переносимые модули","Здесь четыре полки раздвинуты, чтобы показать их крепления. Полоса EPDM остаётся с левой верхней рамой. При подъёме пустых верхних рам до 120 мм в проверенных положениях детали не пересекались при обоих порядках снятия. Склеивание, сжатие и безопасную разборку предстоит проверить на образце.","Разнос CAD-модулей"]
  };
  const assemblyPreview=["../../assets/racks/rack-r10-studio.webp","Студийный вид сборки R10 в чёрной отделке с дубовыми настилами"];
  const layoutPreview=["r10-rack-layout.svg?v=R10","Компоновка R10 с разрезом среднего стыка"];
  const previewByMode={
    all:assemblyPreview,
    edge:["r10-shelf-section.svg?v=R10","Разрез наружного края верхней полки через стойку"],
    middle:layoutPreview,
    explode:assemblyPreview,
  };
  let gl,program,sourceBuffer,groundBuffer,shadow,shadowUniforms,groups=[],allLo=[Infinity,Infinity,Infinity],allHi=[-Infinity,-Infinity,-Infinity],mid=[0,0,0],ext=[1,1,1],radius=1,yaw=.55,pitch=.32,zoom=1,ready=false,printerData=null,mode="all";
  const pm=new Map(),u={},attributes=[],cutBuffers={};
  let pendingFrame=0;
  let interactiveUnavailable=false;
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=v=>{let l=Math.hypot(...v)||1;return v.map(x=>x/l)},sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const materials=window.RackMaterial;
  const vertex=`
    attribute vec3 p,n,c;
    uniform vec3 right,up,eye,mid,off;
    uniform vec2 s;
    uniform float radius,depthHalf,materialBaseZ;
    varying vec3 color,normal;
    varying highp vec3 materialPoint,world;
    void main(){
      materialPoint=vec3(p.xy,p.z-materialBaseZ);
      world=p+off;
      vec3 delta=world-mid;
      gl_Position=vec4(dot(delta,right)*s.x/radius,dot(delta,up)*s.y/radius,-dot(delta,eye)/depthHalf,1.);
      color=c;
      normal=n;
    }`;
  const fragment=`
    precision highp float;
    varying vec3 color,normal;
    varying highp vec3 materialPoint,world;
    uniform vec3 eye;
    uniform float alpha,seamGlow,materialId,mmPerPixel,studio,ground;
    ${materials?.surfaceGLSL || "vec3 rackSurface(vec3 base,vec3 pointMM,vec3 geometricNormal,float materialId,float mmPerPixel){return base;}"}
    ${materials?.studioGLSL || "vec4 rackGroundShadow(vec3 p,float strength){return vec4(0.0);} vec3 rackStudioLight(vec3 c,vec3 n,vec3 eye,vec3 p,bool powder){return c;}"}
    void main(){
      if(ground>.5){
        gl_FragColor=rackGroundShadow(world,.16);
        return;
      }
      vec3 geometricNormal=normalize(normal);
      float surfaceMMPerPixel=mmPerPixel/max(.10,abs(dot(eye,geometricNormal)));
      vec3 base=rackSurface(color,materialPoint,geometricNormal,materialId,surfaceMMPerPixel);
      vec3 n=gl_FrontFacing?geometricNormal:-geometricNormal;
      if(studio>.5){
        vec3 lit=rackStudioLight(base,n,eye,world,abs(materialId-5.0)<.1);
        gl_FragColor=vec4(mix(lit,vec3(.12,.77,.43),seamGlow),alpha);
        return;
      }
      float d=.53+.48*max(0.,dot(n,normalize(vec3(-.45,-.65,1.2))))+.12*max(0.,dot(n,normalize(vec3(.6,.3,.5))));
      gl_FragColor=vec4(mix(clamp(base*d,0.,1.),vec3(.12,.77,.43),seamGlow),alpha);
    }`;
  const isSeam=g=>g.role==="center-vertical-EPDM"||g.id==="SEAM10-001";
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
  const showPrinters=()=>!interactiveUnavailable&&mode==="all"&&printerData&&el("printers").checked;
  const showLoads=()=>!interactiveUnavailable&&mode==="all"&&printerData&&el("loads").checked;
  function updateLayerControls(){
    const enabled=mode==="all"&&!!printerData;
    el("model").dataset.printerMode=String(enabled);
    for (const id of ["printers", "loads"]) {
      const input = el(id);
      input.disabled = !enabled||interactiveUnavailable;
      input.closest("label").hidden = !enabled;
    }
    el("load-summary").hidden=!showLoads();
    if(mode==="all")el("stage-label").textContent=showLoads()?"8 мест · по 60 кг":showPrinters()?"8 мест · с резервом":"Каркас стеллажа";
    if(mode==="edge")el("stage-label").textContent=el("decks").checked?"МДФ 25 мм · вылет рамы 0 мм":"Вылет рамы 0 мм";
  }
  function populatePlacement(){
    const parent=el("placement-groups"),number=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2});
    parent.replaceChildren();
    for(const [tier,name] of [[1,"Верхний ярус"],[0,"Нижний ярус"]]){
      const group=document.createElement("section");group.className="placement-tier";
      const title=document.createElement("h3");title.textContent=name;group.append(title);
      const list=document.createElement("ul");
      for(const slot of printerData.slots.filter(x=>Number(x.tier)===tier).sort((a,b)=>a.center[0]-b.center[0])){
        const item=document.createElement("li");item.className="placement-slot";
        const code=document.createElement("span");code.className="slot-code";code.textContent=slot.id;
        const desc=document.createElement("div"),model=document.createElement("b"),mass=document.createElement("small");
        model.textContent=slot.model;
        mass.textContent=number.format(slot.mass_kg)+" кг"+(String(slot.status).startsWith("reserved")?" · резерв":"");
        desc.append(model,mass);item.append(code,desc);list.append(item);
      }
      group.append(list);parent.append(group);
    }
    el("placement").hidden=false;
    const target=placementAnchor();
    if(target)requestAnimationFrame(()=>{
      if(target===placementAnchor()&&target.getClientRects().length)target.scrollIntoView({block:"start"});
    });
  }
  function sectionBounds(view){
    const center=(allLo[0]+allHi[0])/2,vertical=allHi[2]-allLo[2],edge=view==="edge";
    return [
      [edge?allLo[0]-14:center-130,allLo[1]-16,allHi[2]-Math.min(edge?228:185,vertical*.22)],
      [edge?allLo[0]+210:center+130,allLo[1]+(edge?215:200),allHi[2]+16],
    ];
  }
  function bounds(){
    const cut=cutBuffers[mode];
    if(cut){
      mid=cut.lo.map((x,i)=>(x+cut.hi[i])/2);ext=cut.lo.map((x,i)=>(cut.hi[i]-x)/2);radius=Math.max(...ext);
      return;
    }
    let lo=allLo.slice(),hi=allHi.slice();
    if(mode==="explode"||showPrinters())for(const g of groups){if(g.printer&&!showPrinters())continue;let o=offset(g);g.lo.forEach((v,i)=>{lo[i]=Math.min(lo[i],v+o[i]);hi[i]=Math.max(hi[i],g.hi[i]+o[i]);});}
    mid=lo.map((x,i)=>(x+hi[i])/2);ext=lo.map((x,i)=>(hi[i]-x)/2);radius=Math.max(...ext);
  }
  function upload(array){
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,array,gl.STATIC_DRAW);
    return buffer;
  }
  function bindVertices(buffer){
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    attributes.forEach((location,i)=>gl.vertexAttribPointer(location,3,gl.FLOAT,false,36,i*12));
  }
  function triangleAt(mesh,at){
    return [0,1,2].map(j=>{const index=mesh.f[at+j]*3;return mesh.v.slice(index,index+3)});
  }
  function triangleNormal([a,b,c]){return norm(cross(sub(b,a),sub(c,a)));}
  function buildCuts(rack){
    const {clipTriangle,sections}=window.RackSections;
    for(const view of ["edge","middle"]){
      const [lo,hi]=sectionBounds(view),verts=[],parts=[];
      rack.forEach((mesh,i)=>{
        const group=groups[i];
        if(group.lo.some((min,k)=>min>hi[k]||group.hi[k]<lo[k]))return;
        const inside=group.lo.every((min,k)=>min>=lo[k]&&group.hi[k]<=hi[k]);
        const vertexOffset=verts.length/9;
        // The clipped faces retain the original CAD normals and winding. This
        // buffer replaces the full meshes for the two detail views.
        for(let j=0;j<mesh.f.length;j+=3){
          const triangle=triangleAt(mesh,j),poly=inside?triangle:clipTriangle(triangle,lo,hi);
          if(poly.length<3)continue;
          const normal=triangleNormal(triangle);
          for(let k=1;k+1<poly.length;k++){
            for(const p of [poly[0],poly[k],poly[k+1]])verts.push(...p,...normal,...group.colorRGB);
          }
        }
        const capStart=verts.length/9;
        const caps=sections(mesh,group,lo,hi);
        const coreColor=group.powder?[.50,.52,.52]:group.colorRGB;
        for(const {positions,normal} of caps){
          for(let j=0;j<positions.length;j+=3){
            verts.push(positions[j],positions[j+1],positions[j+2],...normal,...coreColor);
          }
        }
        const count=verts.length/9-vertexOffset;
        if(count)parts.push({...group,vertexOffset,count,capStart,hasCap:caps.length>0});
      });
      cutBuffers[view]={buffer:upload(new Float32Array(verts)),parts,lo,hi};
    }
  }
  function paintLoads(r,up,scale,W,H,aspect,renderMid){
    const overlay=el("load-overlay");overlay.replaceChildren();overlay.setAttribute("viewBox",`0 0 ${W} ${H}`);
    cv.dataset.loadsDrawn="0";cv.dataset.loadPatches="0";cv.dataset.loadVisuals="0";
    if(!showLoads())return;
    const project=p=>{
      const q=p.map((x,i)=>(x-renderMid[i])/radius);
      return [(dot(q,r)*scale/aspect+1)*W/2,(1-dot(q,up)*scale)*H/2];
    };
    const ns="http://www.w3.org/2000/svg",make=(name,attrs,cls)=>{
      const e=document.createElementNS(ns,name);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(cls)e.setAttribute("class",cls);return e;
    };
    const slots=printerData.slots,compact=W<500,side=Math.abs(Math.cos(yaw))<.04;
    let indicators=slots.map(slot=>({slot:slot.id,members:[slot],target:project(slot.center),start:project([slot.center[0],slot.center[1],slot.center[2]+160])}));
    if(side){
      indicators=[0,1].map(tier=>{
        const members=slots.filter(s=>Number(s.tier)===tier),center=[0,1,2].map(i=>members.reduce((n,s)=>n+s.center[i],0)/members.length);
        return {slot:tier?"В1–В4":"Н1–Н4",members,target:project(center),start:project([center[0],center[1],center[2]+160])};
      });
    }
    let patches=0;
    for(const slot of slots)for(const patch of slot.foot_patches_mm||[]){
      patches++;const [x,y]=project(patch.slice(0,3));
      if(0<=x&&x<=W&&0<=y&&y<=H)overlay.append(make("circle",{cx:x,cy:y,r:2.6},"load-point"));
    }
    const occupied=[];let visuals=0;
    for(const item of indicators){
      const [tx,ty]=item.target;if(tx<-6||tx>W+6||ty<-6||ty>H+6)continue;
      const label=item.slot,amount=item.members.length===1?"60 кг":"4 × 60 кг";
      const width=item.members.length>1?(compact?73:85):(compact?37:43),height=compact?30:33;
      let x=Math.max(width/2+3,Math.min(W-width/2-3,item.start[0]));
      let y=Math.max(height/2+3,Math.min(H-height/2-3,item.start[1],ty-20));
      for(let tries=0;tries<4&&occupied.some(q=>Math.abs(q.x-x)<(q.w+width)/2+2&&Math.abs(q.y-y)<height+3);tries++){
        const next=y-height-4;
        y=next>=height/2+3?next:Math.min(H-height/2-3,y+height+4);
      }
      occupied.push({x,y,w:width});
      const g=make("g",{"data-slots":item.members.map(s=>s.id).join(",")});
      const title=make("title",{});title.textContent=item.members.map(s=>s.id+": 60 кг").join("; ");g.append(title);
      const stemFrom=[x,y+height/2],d=[tx-stemFrom[0],ty-stemFrom[1]],len=Math.hypot(...d);
      if(len>4){
        const ux=d[0]/len,uy=d[1]/len,bx=tx-7*ux,by=ty-7*uy;
        g.append(make("line",{x1:stemFrom[0],y1:stemFrom[1],x2:bx,y2:by},"load-stem"));
        g.append(make("polygon",{points:`${tx},${ty} ${bx-3.5*uy},${by+3.5*ux} ${bx+3.5*uy},${by-3.5*ux}`},"load-point"));
      }else g.append(make("circle",{cx:tx,cy:ty,r:4},"load-point"));
      g.append(make("rect",{x:x-width/2,y:y-height/2,width,height,rx:5},"load-tag"));
      const slotText=make("text",{x,y:y-height/4},"load-text");slotText.textContent=label;g.append(slotText);
      const amountText=make("text",{x,y:y+height/4},"load-text");amountText.textContent=amount;g.append(amountText);
      overlay.append(g);visuals++;
    }
    cv.dataset.loadsDrawn=String(slots.length);
    cv.dataset.loadPatches=String(patches);
    cv.dataset.loadVisuals=String(visuals);
  }
  function paintJoint(r,up,scale,W,H,aspect,renderMid){
    const cut=cutBuffers.middle,seam=mode==="middle"&&cut.parts.find(isSeam),active=!!seam;
    cv.dataset.seamDrawn=active?"1":"0";
    if(!active)return;
    const project=p=>{
      const q=p.map((x,i)=>(x-renderMid[i])/radius);
      return [(dot(q,r)*scale/aspect+1)*W/2,(1-dot(q,up)*scale)*H/2];
    };
    const pos=[(seam.lo[0]+seam.hi[0])/2,Math.min(seam.hi[1],cut.hi[1]-35),seam.hi[2]];
    const [tx,ty]=project(pos);if(tx<0||tx>W||ty<0||ty>H)return;
    const overlay=el("load-overlay"),ns="http://www.w3.org/2000/svg";
    const make=(name,attrs,cls)=>{const e=document.createElementNS(ns,name);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(cls)e.setAttribute("class",cls);return e};
    const width=126,height=28,anchorX=tx<W*.52?W-10-width/2:10+width/2,anchorY=18;
    const tag=make("g",{"data-joint":"epdm-2mm"});
    tag.append(make("line",{x1:anchorX,y1:anchorY+height/2,x2:tx,y2:ty},"joint-stem"));
    tag.append(make("circle",{cx:tx,cy:ty,r:3.1},"joint-target"));
    tag.append(make("rect",{x:anchorX-width/2,y:anchorY-height/2,width,height,rx:6},"joint-tag"));
    const label=make("text",{x:anchorX,y:anchorY},"joint-text");label.textContent="EPDM · 2 × 6 мм";tag.append(label);overlay.append(tag);
  }
  function redraw(){
    if(pendingFrame){cancelAnimationFrame(pendingFrame);pendingFrame=0}
    if(!ready)return;const W=cv.clientWidth,H=cv.clientHeight;if(!W||!H)return;
    const dpr=Math.min(devicePixelRatio||1,2),w=Math.round(W*dpr),h=Math.round(H*dpr);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
    const [r,up,eye]=camera(),aspect=w/h,projected=v=>ext.reduce((s,x,i)=>s+x*Math.abs(v[i]),0)/radius;
    const cut=cutBuffers[mode];
    const fit=cut
      ? Math.hypot(...ext)/radius*Math.max(1,1/aspect)
      : Math.max(projected(r)/aspect,projected(up));
    let renderMid=mid,scale=.87*zoom/fit;
    if(showPrinters()){
      // Fit the projected union of the visible source groups, not the oversized combined 3D box.
      const range=v=>{
        let lo=Infinity,hi=-Infinity;
        for(const g of groups){
          if(g.deck&&!el("decks").checked)continue;
          const center=g.lo.map((x,i)=>(x+g.hi[i])/2-mid[i]),half=g.lo.map((x,i)=>(g.hi[i]-x)/2);
          const c=dot(center,v),a=dot(half,v.map(Math.abs));lo=Math.min(lo,c-a);hi=Math.max(hi,c+a);
        }
        return [(lo+hi)/2,(hi-lo)/2/radius];
      };
      const [rx,rhalf]=range(r),[uy,uhalf]=range(up);
      renderMid=mid.map((x,i)=>x+rx*r[i]+uy*up[i]);
      scale=.94*zoom/Math.max(rhalf/aspect,uhalf);
    }
    const showDecks=el("decks").checked,printersVisible=showPrinters();
    const visible=(cut?cut.parts:groups).filter(g=>(!g.printer||printersVisible)&&(!g.deck||showDecks));
    const studio=Boolean(shadow);
    const meshBuffer=cut?cut.buffer:sourceBuffer;
    const lo=mid.map((x,i)=>x-ext[i]),hi=mid.map((x,i)=>x+ext[i]);
    const hasShadows=studio&&shadow.render([mode,showDecks,Boolean(printersVisible)].join("/"),lo,hi,(position,place)=>{
      gl.bindBuffer(gl.ARRAY_BUFFER,meshBuffer);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position,3,gl.FLOAT,false,36,0);
      place([0,0,0]);
      for(const part of visible){
        if(part.alpha<.999)continue;
        if(mode==="explode")place(offset(part));
        gl.drawArrays(gl.TRIANGLES,part.vertexOffset,part.count);
      }
    });
    gl.useProgram(program);
    gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(u.studio,studio?1:0);
    shadow?.bind(shadowUniforms,hasShadows);
    gl.uniform3fv(u.right,r);gl.uniform3fv(u.up,up);gl.uniform3fv(u.eye,eye);gl.uniform2f(u.s,scale/aspect,scale);
    // Fit the orthographic depth range to the visible volume at this angle.
    const drawFloor=mode==="all"&&hasShadows&&eye[2]>.025;
    gl.uniform1f(u.depthHalf,Math.max(1,projected(eye)*radius*1.01)+(drawFloor?1700:0));
    gl.uniform3fv(u.mid,renderMid);gl.uniform1f(u.radius,radius);
    gl.uniform1f(u.mmPerPixel,2*radius/(h*scale));
    let shown=0,parts=0,cutParts=0,printers=new Set(),printerBodies=[],transparent=[];
    const draw=g=>{
      gl.uniform3fv(u.off,offset(g));gl.uniform1f(u.alpha,g.alpha);gl.uniform1f(u.seamGlow,mode==="middle"&&isSeam(g)?1:0);
      gl.uniform1f(u.materialBaseZ,g.deck?g.lo[2]:0);
      gl.uniform1f(u.materialId,g.deck?(studio?7:1):studio&&g.powder?5:0);
      if(studio&&g.powder&&g.hasCap){
        gl.drawArrays(gl.TRIANGLES,g.vertexOffset,g.capStart-g.vertexOffset);
        gl.uniform1f(u.materialId,0);
        gl.drawArrays(gl.TRIANGLES,g.capStart,g.count-(g.capStart-g.vertexOffset));
      }else gl.drawArrays(gl.TRIANGLES,g.vertexOffset,g.count);
    };
    if(drawFloor){
      gl.disable(gl.CULL_FACE);
      bindVertices(groundBuffer);
      gl.uniform3f(u.off,0,0,0);gl.uniform1f(u.ground,1);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,6);gl.depthMask(true);
    }
    gl.uniform1f(u.ground,0);
    gl.disable(gl.BLEND);gl.depthMask(true);
    gl.enable(gl.CULL_FACE);bindVertices(meshBuffer);
    for(const g of visible){
      if(g.printer){printers.add(g.slot);parts++}else shown++;
      if(g.hasCap)cutParts++;
      if(g.alpha<.999)transparent.push(g);else if(g.printer)printerBodies.push(g);else draw(g);
    }
    gl.disable(gl.CULL_FACE);printerBodies.forEach(draw);
    if(transparent.length){
      const depth=g=>dot(g.lo.map((v,i)=>(v+g.hi[i])/2),eye);
      transparent.sort((a,b)=>depth(a)-depth(b));
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      transparent.forEach(draw);gl.depthMask(true);gl.disable(gl.BLEND);
    }
    cv.dataset.drawn=String(shown);cv.dataset.cutParts=String(cutParts);cv.dataset.printersDrawn=String(printers.size);cv.dataset.printerPartsDrawn=String(parts);
    paintLoads(r,up,scale,W,H,aspect,renderMid);paintJoint(r,up,scale,W,H,aspect,renderMid);
  }
  function requestRedraw(){
    if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;redraw()});
  }
  function camButtons(v){for(const b of cameraButtons)b.setAttribute("aria-pressed",String(b.dataset.camera===v))}
  function pose(v){yaw=v==="front"?0:v==="side"?Math.PI/2:mode==="edge"?1.9:.55;pitch=v==="iso"?.32:0;zoom=1;camButtons(v);redraw()}
  function move(dx,dy,z=1){
    yaw+=dx;
    pitch=Math.max(-1.49,Math.min(1.49,pitch+dy));
    zoom=Math.max(.4,Math.min(6,zoom*z));
    if(dx||dy)camButtons(null);
    requestRedraw();
  }
  function updateStaticPreview(){
    const preview=el("r10-stage-preview");
    preview.hidden=ready;
    if(ready)return;
    const [source,alt]=previewByMode[mode];
    if(preview.getAttribute("src")!==source)preview.src=source;
    preview.alt=alt;
  }
  function showStaticModel(){
    interactiveUnavailable=true;
    ready=false;
    delete cv.dataset.ready;
    cv.tabIndex=-1;
    cv.setAttribute("aria-hidden","true");
    el("r10-orbit-hint").hidden=true;
    status.hidden=false;
    status.textContent="Интерактивный просмотр недоступен. Показан статичный вид.";
    for(const control of [...cameraButtons,el("out"),el("home"),el("in"),el("decks")])control.disabled=true;
    el("load-overlay").replaceChildren();
    if(document.activeElement===cv)controls.find(button=>button.dataset.view===mode)?.focus({preventScroll:true});
    updateLayerControls();
    updateStaticPreview();
  }
  function select(v,{writeHash=true}={}){
    if(!Object.hasOwn(modeCopy,v))return;
    mode=v;cv.dataset.mode=v;controls.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===v)));
    const [,title,copy,label]=modeCopy[v];
    el("mode-title").textContent=title;el("mode-copy").textContent=copy;el("stage-label").textContent=label;
    const sheet=el("edge-sheet");if(sheet)sheet.hidden=v!=="edge";el("joint-note").hidden=v!=="middle";updateLayerControls();
    updateStaticPreview();
    if(ready){bounds();pose("iso")}
    if(writeHash)history.replaceState(history.state,"",v==="all"?"#model":"#"+v);
  }
  function setupMotion(){
    const image=el("motion-image"),button=el("motion-toggle"),label=el("motion-label"),symbol=el("motion-symbol");
    if(!image||!button||!label||!symbol)return;
    const stage=el("motion-stage"),reduce=matchMedia("(prefers-reduced-motion: reduce)"),key="len-r10-motion";
    let preference;try{preference=sessionStorage.getItem(key)}catch(_){}
    let explicitPlay=false,visible=false,playing=false;
    const wantsMotion=()=>preference!=="pause"&&(!reduce.matches||explicitPlay);
    function sync(){
      const want=wantsMotion(),run=want&&visible&&!document.hidden;
      if(run!==playing){
        playing=run;
        image.src=playing?"r10-motion.gif":"r10-motion-poster.png";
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
      const res=await fetch("r10-geometry.json?v=R10");if(!res.ok)throw Error("Файл R10 недоступен");
      const rack=await res.json();if(!Array.isArray(rack)||!rack.length)throw Error("Нет CAD-тел R10");
      const seam=rack.find(isSeam);
      if(!seam||!Array.isArray(seam.v)||!seam.v.length)throw Error("Не найдена прокладка EPDM R10");
      const axisRange=i=>{const vals=seam.v.filter((_,j)=>j%3===i);return [Math.min(...vals),Math.max(...vals)]};
      const seamX=axisRange(0),seamY=axisRange(1),seamZ=axisRange(2);
      const thickness=seamX[1]-seamX[0],length=seamY[1]-seamY[0],height=seamZ[1]-seamZ[0];
      if(Math.abs(thickness-2)>0.001||Math.abs(length-764)>0.001||Math.abs(height-6)>0.001||Math.abs(seamZ[0]-1325)>0.001||Math.abs(seamZ[1]-1331)>0.001)throw Error("Неверная геометрия верхней полосы EPDM R10");
      cv.dataset.seamThickness=String(thickness);cv.dataset.seamHeight=String(height);cv.dataset.seamLength=String(length);
      let data=rack;
      try{
        const printerResponse=await fetch("r10-printers.json?v=R10");if(!printerResponse.ok)throw Error("Файл принтеров R10 недоступен");
        const payload=await printerResponse.json();
        const expectedIds=["В1","В2","В3","В4","Н1","Н2","Н3","Н4"];
        if(!Array.isArray(payload.slots)||payload.slots.length!==8||!Array.isArray(payload.groups)||!payload.groups.length)throw Error("Нет восьми мест R10");
        const validSlots=new Set(payload.slots.map(x=>x.id));
        if(!expectedIds.every(id=>validSlots.has(id))||payload.slots.some(x=>!Array.isArray(x.center)||x.center.length!==3||!x.center.every(Number.isFinite)||!Array.isArray(x.foot_patches_mm)||x.foot_patches_mm.length!==4))throw Error("Неполная карта мест R10");
        const visibleGroups=payload.groups.filter(g=>g.state!=="closed"),meshIds=new Set(visibleGroups.map(g=>g.slot));
        if(meshIds.size!==8||!expectedIds.every(id=>meshIds.has(id))||visibleGroups.some(g=>g.g!=="printer"||!Array.isArray(g.v)||g.v.length%3||!g.v.length||!Array.isArray(g.f)||g.f.length%3||!g.f.length))throw Error("Неполный комплект моделей");
        printerData=payload;data=rack.concat(visibleGroups);populatePlacement();
      }catch(e){printerData=null;el("printers").checked=false;el("loads").checked=false;el("printer-error").hidden=false;console.warn(e)}
      cv.dataset.printerInstances=String(printerData?.slots.length||0);updateLayerControls();
      const count=data.reduce((n,g)=>n+g.f.length,0),array=new Float32Array(count*9);let at=0;
      for(const g of data){
        const vertexOffset=at/9,v=g.v,f=g.f,hex=String(g.color||"#4f5f57").replace("#",""),clr=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
        for(let j=0;j<v.length;j+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],v[j+k]);hi[k]=Math.max(hi[k],v[j+k]);if(g.g!=="printer"){allLo[k]=Math.min(allLo[k],v[j+k]);allHi[k]=Math.max(allHi[k],v[j+k]);}}
        for(let j=0;j<f.length;j+=3){const p=triangleAt(g,j),n=triangleNormal(p);for(const a of p){array.set(a,at);array.set(n,at+3);array.set(clr,at+6);at+=9}}
        groups.push({...g,v:undefined,f:undefined,lo,hi,vertexOffset,count:f.length,colorRGB:clr,deck:g.g==="mdf"||g.g==="deck",printer:g.g==="printer",powder:g.g==="steel"&&!/(?:washer|bolt|nut|sleeve)/.test(g.role||""),alpha:Number.isFinite(g.alpha)?Math.max(.01,Math.min(1,g.alpha)):1});
      }
      gl=cv.getContext("webgl",{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:true});if(!gl)throw Error("WebGL недоступен");
      program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
      sourceBuffer=upload(array);buildCuts(rack);
      for(const name of ["p","n","c"]){const location=gl.getAttribLocation(program,name);attributes.push(location);gl.enableVertexAttribArray(location)}
      for(const k of ["right","up","eye","mid","off","s","radius","depthHalf","alpha","seamGlow","materialId","mmPerPixel","materialBaseZ","studio","ground"])u[k]=gl.getUniformLocation(program,k);
      if(materials?.createShadowStage){
        shadow=materials.createShadowStage(gl,1);
        shadowUniforms=materials.shadowUniforms(gl,program);
        groundBuffer=upload(new Float32Array(materials.groundCorners(allLo,allHi).flatMap(p=>[...p,0,0,1,0,0,0])));
      }
      gl.enable(gl.DEPTH_TEST);ready=true;cv.dataset.ready="true";cv.dataset.bodies=String(rack.length);cv.dataset.modules=String(new Set(groups.filter(g=>!g.printer).map(g=>g.module).filter(Boolean)).size);status.hidden=true;bounds();pose("iso");updateStaticPreview();
    }catch(e){
      showStaticModel();
      console.error(e);
    }
  }
  el("r10-stage-preview").addEventListener("error",event=>{
    const preview=event.currentTarget;
    if(preview.getAttribute("src")!==assemblyPreview[0])return;
    [preview.src,preview.alt]=layoutPreview;
  });
  controls.forEach(b=>b.addEventListener("click",()=>select(b.dataset.view)));
  cameraButtons.forEach(b=>b.onclick=()=>pose(b.dataset.camera));
  el("out").onclick=()=>move(0,0,.8);
  el("in").onclick=()=>move(0,0,1.25);
  el("home").onclick=()=>{zoom=1;redraw()};
  for(const key of ["decks","printers","loads"])el(key).onchange=()=>{
    updateLayerControls();
    if(ready){bounds();redraw()}
  };
  cv.addEventListener("pointerdown",e=>{pm.set(e.pointerId,[e.clientX,e.clientY]);cv.setPointerCapture(e.pointerId)});
  cv.addEventListener("pointermove",e=>{if(!pm.has(e.pointerId))return;const a=pm.get(e.pointerId),b=[e.clientX,e.clientY];let other=[...pm].find(([id])=>id!==e.pointerId);if(other){let p=other[1],d=Math.hypot(a[0]-p[0],a[1]-p[1]),next=Math.hypot(b[0]-p[0],b[1]-p[1]);if(d>5)move(0,0,next/d)}else move((a[0]-b[0])*.009,(b[1]-a[1])*.009);pm.set(e.pointerId,b)});
  ["pointerup","pointercancel","lostpointercapture"].forEach(k=>cv.addEventListener(k,e=>pm.delete(e.pointerId)));
  cv.addEventListener("wheel",e=>{e.preventDefault();move(0,0,Math.exp(-e.deltaY*.0015))},{passive:false});
  cv.addEventListener("keydown",e=>{let k=e.key;if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","+","-","="].includes(k))return;e.preventDefault();move(k==="ArrowLeft"?-.15:k==="ArrowRight"?.15:0,k==="ArrowUp"?.12:k==="ArrowDown"?-.12:0,k==="-"?.8:k==="+"||k==="="?1.25:1)});
  cv.addEventListener("webglcontextlost",showStaticModel);
  new ResizeObserver(redraw).observe(cv);
  function placementAnchor(){
    const target=el(location.hash.slice(1));
    return target&&el("placement").contains(target)?target:null;
  }
  function route(initial=false){
    const hash=location.hash.slice(1);
    const layer=["printers","loads","decks"].includes(hash)?hash:null;
    const assemblyAlias=layer||hash==="assembly"||hash==="model/default";
    const explicitMode=assemblyAlias?"all":Object.hasOwn(modeCopy,hash)?hash:null;
    if(layer)el(layer).checked=true;
    if(initial||(explicitMode&&explicitMode!==mode))select(explicitMode||"all",{writeHash:false});
    else if(layer){
      updateLayerControls();
      if(ready){bounds();redraw()}
    }
    if(placementAnchor())el("placement").open=true;
  }
  window.addEventListener("hashchange",()=>route());route(true);setupMotion();start();
})();




