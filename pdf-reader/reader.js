/* LEN shared PDF reader — PDF.js is loaded only when a marked PDF link is activated. */
const vendor = new URL("./vendor/", import.meta.url);
let libraryPromise;
function library() {
  if (!libraryPromise) {
    libraryPromise = import(new URL("pdf.min.mjs", vendor).href).then(pdfjs => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", vendor).href;
      return pdfjs;
    }).catch(error => { libraryPromise = null; throw error; });
  }
  return libraryPromise;
}
const icons = {
  close:"<path d='m6 6 12 12M18 6 6 18'/>",
  download:"<path d='M12 3v12m-5-5 5 5 5-5M5 18v3h14v-3'/>",
  previous:"<path d='m15 5-7 7 7 7'/>",
  next:"<path d='m9 5 7 7-7 7'/>",
  "zoom-out":"<path d='M5 12h14'/>",
  "zoom-in":"<path d='M5 12h14m-7-7v14'/>",
  fit:"<path d='M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5M9 9h6v6H9z'/>",
  retry:"<path d='M20 12a8 8 0 1 1-3-6m3-3v6h-6'/>"
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`;
const action = (key, label, text = "") => `<button type="button" data-pdf-action="${key}" aria-label="${label}" title="${label}">${icon(key)}${text ? `<span>${text}</span>`:""}</button>`;
const dialog = document.createElement("dialog");
dialog.id = "len-pdf-reader";
dialog.className = "pdf-reader";
dialog.setAttribute("aria-labelledby","len-pdf-title");
dialog.innerHTML = `<div class="pdf-reader__head">
  <h2 id="len-pdf-title">Документ PDF</h2>
  <div class="pdf-reader__head-actions">
    <a data-pdf-action="download" download aria-label="Скачать PDF" title="Скачать PDF">${icon("download")}<span>Скачать</span></a>
    ${action("close","Закрыть PDF")}
  </div>
</div>
<div class="pdf-reader__toolbar" role="group" aria-label="Управление документом">
  <div class="pdf-reader__group pdf-reader__pages" role="group" aria-label="Страницы">
    ${action("previous","Предыдущая страница")}
    <div class="pdf-reader__counter-wrap"><output id="len-pdf-counter" aria-live="polite" aria-atomic="true">— / —</output><select id="len-pdf-page-select" aria-label="Выбрать страницу PDF" title="Выбрать страницу PDF" disabled></select></div>
    ${action("next","Следующая страница")}
  </div>
  <div class="pdf-reader__group pdf-reader__scales" role="group" aria-label="Масштаб">
    ${action("zoom-out","Уменьшить")}
    <output id="len-pdf-zoom" aria-live="polite">—</output>
    ${action("zoom-in","Увеличить")}
    ${action("fit","Вписать страницу","Вписать")}
  </div>
</div>
<div class="pdf-reader__screen">
  <div class="pdf-reader__viewport" tabindex="0" role="region" aria-label="Страница PDF. Прокручивайте, чтобы перемещаться по увеличенному чертежу.">
    <div class="pdf-reader__paper"></div>
    <div class="pdf-reader__state" hidden>
      <span class="pdf-reader__state-title"></span>
      <p class="pdf-reader__state-copy"></p>
      ${action("retry","Повторить загрузку","Повторить")}
    </div>
  </div>
</div>
<footer class="pdf-reader__footer"><small>© 2026 Лён Лаб</small></footer>
<div id="len-pdf-status" class="pdf-reader__sr" role="status" aria-live="polite"></div>`;
document.body.append(dialog);
const $ = sel => dialog.querySelector(sel);
const btn = key => $(`[data-pdf-action="${key}"]`);
const title = $("#len-pdf-title"), counter = $("#len-pdf-counter"), pageSelect = $("#len-pdf-page-select"), zoomOut = $("#len-pdf-zoom"),
 viewport = $(".pdf-reader__viewport"), paper = $(".pdf-reader__paper"),
 state = $(".pdf-reader__state"), status = $("#len-pdf-status"), stateTitle = $(".pdf-reader__state-title"), stateCopy = $(".pdf-reader__state-copy");
const loading = window.lenLoadIndicator?.($(".pdf-reader__screen"));
let opener = null, request = null, documentPDF = null, loadTask = null, renderTask = null;
let generation = 0, renderGeneration = 0, pageNum = 1, zoomFactor = 1, fit = true, currentScale = 0;
let resizeTimer = null, oldOverflow = "", pending = false;
let finishLoading;
function updateControls() {
  const priorFocus=document.activeElement;
  const total = documentPDF?.numPages || 0;
  counter.value = total ? `${pageNum} / ${total}` : "— / —";
  if (pageSelect.options.length !== total) pageSelect.replaceChildren(...Array.from({length:total},(_,i)=>new Option(`Страница ${i+1} из ${total}`,String(i+1))));
  pageSelect.value=String(pageNum); pageSelect.disabled=pending||!total;
  zoomOut.value = currentScale ? `${Math.round(currentScale * 100)}%` : "—";
  btn("previous").disabled = pending || !total || pageNum <= 1;
  btn("next").disabled = pending || !total || pageNum >= total;
  btn("zoom-out").disabled = pending || !total || zoomFactor <= .5;
  btn("zoom-in").disabled = pending || !total || zoomFactor >= 6;
  btn("fit").disabled = pending || !total;
  btn("fit").setAttribute("aria-pressed",String(fit));
  dialog.dataset.page = total ? String(pageNum) : "";
  dialog.dataset.total = String(total);
  dialog.dataset.scale = currentScale ? String(currentScale) : "";
  if(dialog.open && (!dialog.contains(document.activeElement) || (priorFocus?.disabled&&dialog.contains(priorFocus)))) viewport.focus({preventScroll:true});
}
function showError(heading, copy) {
  endLoading();
  dialog.dataset.state = "error";
  state.hidden = false;
  stateTitle.textContent = heading;
  stateCopy.textContent = copy;
  status.textContent = heading + (copy ? ". " + copy : "");
}
function clearState() {
  state.hidden = true; dialog.dataset.state = "ready";
}
function cancelRender() { if (renderTask) { try { renderTask.cancel(); } catch {} renderTask = null; } }
function beginLoading(message) {
  // The download and its first rasterization are one visible operation.
  finishLoading ??= loading?.start(message);
}
function endLoading(surface) {
  finishLoading?.(surface);
  finishLoading = undefined;
}
function releaseDocument() {
  generation++; renderGeneration++;
  cancelRender();
  loading?.cancel(); finishLoading = undefined;
  if (loadTask) { void loadTask.destroy().catch(()=>{}); }
  loadTask = null; documentPDF = null; currentScale = 0; pending = false;
}
function pageFrom(url) { const m = url.hash.match(/(?:^#|[&;])page=(\d+)/i); return m ? Math.max(1,Number(m[1])) : 1; }
function fallbackTitle(anchor,url) {
  return (anchor.dataset.pdfTitle || anchor.textContent.trim() || decodeURIComponent(url.pathname.split("/").pop()) || "Документ PDF").trim();
}
async function startLoad() {
  if (!request || !dialog.open) return;
  releaseDocument();
  const ticket = generation;
  paper.replaceChildren();
  pageNum = request.page; fit = true; zoomFactor = 1; pending = true;
  state.hidden = true;
  status.textContent = "";
  dialog.dataset.state = "loading";
  beginLoading("Открываем PDF…");
  updateControls();
  try {
    const pdfjs = await library();
    if (ticket !== generation || !dialog.open) return;
    loadTask = pdfjs.getDocument({
      url: request.href,
      standardFontDataUrl: new URL("standard_fonts/", vendor).href,
      useSystemFonts:false, useWasm:false, isEvalSupported:false
    });
    const loaded = await loadTask.promise;
    if (ticket !== generation || !dialog.open) return;
    documentPDF = loaded; pageNum = Math.max(1,Math.min(documentPDF.numPages,request.page));
    await draw({preserve:false,ticket});
  } catch (error) {
    if (ticket !== generation || !dialog.open) return;
    pending = false; updateControls();
    showError("Не удалось открыть PDF","Проверьте подключение и повторите загрузку или скачайте документ.");
    console.warn("LEN PDF load failed",error);
  }
}
function fitScale(v) {
  const padding = 2*parseFloat(getComputedStyle(paper).paddingLeft);
  return Math.min(Math.max(40,viewport.clientWidth-padding)/v.width,Math.max(40,viewport.clientHeight-padding)/v.height);
}
function scrollState() {
  return {
    x:(viewport.scrollLeft+viewport.clientWidth/2)/Math.max(1,viewport.scrollWidth),
    y:(viewport.scrollTop+viewport.clientHeight/2)/Math.max(1,viewport.scrollHeight)
  };
}
async function draw({preserve=true,ticket=generation}={}) {
  if (!documentPDF || !dialog.open || ticket !== generation) return;
  const stamp = ++renderGeneration;
  cancelRender(); pending = true; updateControls();
  beginLoading("Готовим страницу…");
  if (paper.querySelector("canvas")) dialog.dataset.state="rendering";
  const previousScroll = preserve ? scrollState() : {x:.5,y:0};
  const old = paper.querySelector("canvas");
  try {
    const page = await documentPDF.getPage(pageNum);
    if (ticket !== generation || stamp !== renderGeneration || !dialog.open) return;
    const raw = page.getViewport({scale:1}), base = fitScale(raw);
    const scale = Math.max(.05,Math.min(8,base * zoomFactor));
    const view = page.getViewport({scale});
    const canvas = document.createElement("canvas");
    canvas.className = "pdf-reader__canvas"; canvas.setAttribute("role","img");
    canvas.setAttribute("aria-label",`Растровое представление PDF, страница ${pageNum} из ${documentPDF.numPages}`);
    // Render at physical pixel density, with an upper bound to keep touch devices responsive.
    const dpr = Math.min(Math.max(1,devicePixelRatio || 1),2.5,
       Math.sqrt(16000000 / Math.max(1,view.width*view.height)),
       4096 / Math.max(view.width,view.height));
    const pixelScale = Math.max(.2,dpr);
    canvas.width = Math.max(1,Math.round(view.width*pixelScale)); canvas.height = Math.max(1,Math.round(view.height*pixelScale));
    canvas.style.width = `${Math.round(view.width)}px`; canvas.style.height = `${Math.round(view.height)}px`;
    const context = canvas.getContext("2d",{alpha:false});
    renderTask = page.render({canvasContext:context,viewport:view,transform:[pixelScale,0,0,pixelScale,0,0],background:"#ffffff"});
    await renderTask.promise;
    if (ticket !== generation || stamp !== renderGeneration || !dialog.open) return;
    renderTask = null; currentScale = scale;
    paper.replaceChildren(canvas);
    endLoading(canvas);
    clearState(); pending = false; updateControls();
    if (preserve && old) {
      viewport.scrollLeft = Math.max(0,previousScroll.x*viewport.scrollWidth-viewport.clientWidth/2);
      viewport.scrollTop = Math.max(0,previousScroll.y*viewport.scrollHeight-viewport.clientHeight/2);
    } else { viewport.scrollLeft = Math.max(0,(viewport.scrollWidth-viewport.clientWidth)/2);viewport.scrollTop=0; }
    status.textContent = `Страница ${pageNum} из ${documentPDF.numPages}, масштаб ${Math.round(scale*100)} процентов.`;
  } catch (error) {
    if (ticket !== generation || stamp !== renderGeneration || error?.name === "RenderingCancelledException" || !dialog.open) return;
    pending=false; updateControls();
    showError("Не удалось отобразить страницу","Повторите загрузку или скачайте документ.");
    console.warn("LEN PDF render failed",error);
  }
}
function changePage(n) {
  if (!documentPDF || pending || n<1 || n>documentPDF.numPages || n===pageNum) return;
  pageNum=n; void draw({preserve:false});
}
function scaleBy(factor) {
  if (!documentPDF || pending) return;
  fit=false; zoomFactor=Math.max(.5,Math.min(6,zoomFactor*factor)); void draw();
}
function fitPage() {
  if (!documentPDF || pending) return;
  fit=true; zoomFactor=1; void draw({preserve:false});
}
function open(anchor) {
  let u;
  try { u=new URL(anchor.href,document.baseURI); } catch { return; }
  opener=anchor; const initialPage=pageFrom(u); u.hash="";
  request={href:u.href,page:initialPage};
  title.textContent=fallbackTitle(anchor,u);
  btn("download").href=u.href;
  btn("download").setAttribute("download",decodeURIComponent(u.pathname.split("/").pop())||"document.pdf");
  if (!dialog.open) {
    oldOverflow=document.documentElement.style.overflow;
    document.documentElement.style.overflow="hidden";
    dialog.showModal();
  }
  btn("close").focus({preventScroll:true});
  void startLoad();
}
pageSelect.addEventListener("change",()=>changePage(Number(pageSelect.value)));
dialog.addEventListener("click",event=>{
  const el=event.target.closest("[data-pdf-action]");
  if (!el) return;
  switch(el.dataset.pdfAction) {
    case "close":dialog.close();break;
    case "previous":changePage(pageNum-1);break;
    case "next":changePage(pageNum+1);break;
    case "zoom-out":scaleBy(1/1.25);break;
    case "zoom-in":scaleBy(1.25);break;
    case "fit":fitPage();break;
    case "retry":void startLoad();break;
  }
});
dialog.addEventListener("close",()=>{
  clearTimeout(resizeTimer); releaseDocument(); paper.replaceChildren();
  request=null; state.hidden=true; dialog.dataset.state="closed";
  document.documentElement.style.overflow=oldOverflow;
  if (opener && opener.isConnected) opener.focus({preventScroll:true});
  opener=null;
});
dialog.addEventListener("keydown",event=>{
  if(event.key==="Tab"){
    const items=[...dialog.querySelectorAll('button:not(:disabled),a[href],select:not(:disabled),[tabindex="0"]')].filter(x=>x.getClientRects().length);
    if(!items.length)return;
    const i=items.indexOf(document.activeElement);
    if(i<0 || (!event.shiftKey && i===items.length-1) || (event.shiftKey&&i===0)){
      event.preventDefault();items[event.shiftKey?items.length-1:0].focus();
    }
    return;
  }
  if (event.target===pageSelect || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key==="+" || event.key==="=") {event.preventDefault();scaleBy(1.25);}
  else if(event.key==="-"){event.preventDefault();scaleBy(1/1.25);}
  else if(event.key==="0"){event.preventDefault();fitPage();}
  else if(event.key==="PageDown" || event.key==="ArrowRight" && event.target!==viewport){event.preventDefault();changePage(pageNum+1);}
  else if(event.key==="PageUp" || event.key==="ArrowLeft" && event.target!==viewport){event.preventDefault();changePage(pageNum-1);}
  else if(event.key==="Home" && event.target!==viewport){event.preventDefault();changePage(1);}
  else if(event.key==="End" && event.target!==viewport){event.preventDefault();changePage(documentPDF?.numPages||1);}
});
new ResizeObserver(()=>{
  if (!dialog.open || !documentPDF || pinch) return;
  clearTimeout(resizeTimer); resizeTimer=setTimeout(()=>{if(dialog.open&&documentPDF)void draw();},120);
}).observe(viewport);
// Direct manipulation: pointer pan and two-finger pinch around the midpoint of the fingers.
// Only the CSS dimensions preview during a pinch; the committed sheet is re-rendered at pixel density.
let pan=null, pinch=null;
const touches=new Map();
const point=event=>({x:event.clientX,y:event.clientY});
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function beginPan(event){
  pan={pointer:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  viewport.classList.add("pdf-reader__viewport--dragging");
}
function beginPinch(){
  if(pending||!documentPDF||touches.size<2)return;
  const canvas=paper.querySelector("canvas"),points=[...touches.values()].slice(0,2);
  if(!canvas)return;
  const dims=canvas.getBoundingClientRect(),center=midpoint(...points);
  pinch={canvas,dist:Math.max(2,distance(...points)),factor:zoomFactor,
    w:dims.width,h:dims.height,fx:(center.x-dims.left)/dims.width,fy:(center.y-dims.top)/dims.height,
    left:viewport.scrollLeft,top:viewport.scrollTop,previewFactor:zoomFactor};
  pan=null;viewport.classList.remove("pdf-reader__viewport--dragging");
}
function previewPinch(){
  const q=pinch,points=[...touches.values()].slice(0,2);if(!q||points.length<2)return;
  const center=midpoint(...points),factor=Math.max(.5,Math.min(6,q.factor*distance(...points)/q.dist));
  q.previewFactor=factor;
  const ratio=factor/q.factor;
  q.canvas.style.width=`${Math.round(q.w*ratio)}px`;q.canvas.style.height=`${Math.round(q.h*ratio)}px`;
  const fresh=q.canvas.getBoundingClientRect();
  viewport.scrollLeft+=fresh.left+q.fx*fresh.width-center.x;
  viewport.scrollTop+=fresh.top+q.fy*fresh.height-center.y;
}
function finishPinch(cancelled){
  const q=pinch;if(!q)return;pinch=null;
  if(cancelled){q.canvas.style.width=`${Math.round(q.w)}px`;q.canvas.style.height=`${Math.round(q.h)}px`;viewport.scrollLeft=q.left;viewport.scrollTop=q.top;}
  else {zoomFactor=q.previewFactor;fit=false;void draw();}
}
viewport.addEventListener("pointerdown",event=>{
  if(event.pointerType==="touch"){
    if(!event.target.closest("canvas")&&touches.size===0)return;
    touches.set(event.pointerId,point(event));viewport.setPointerCapture(event.pointerId);event.preventDefault();
    if(touches.size===1)beginPan(event);
    if(touches.size===2)beginPinch();
  }else if(event.pointerType==="mouse"&&event.button===0&&event.target.closest("canvas")){
    if(viewport.scrollWidth<=viewport.clientWidth&&viewport.scrollHeight<=viewport.clientHeight)return;
    beginPan(event);viewport.setPointerCapture(event.pointerId);event.preventDefault();
  }
});
viewport.addEventListener("pointermove",event=>{
  if(touches.has(event.pointerId)){touches.set(event.pointerId,point(event));if(pinch){previewPinch();event.preventDefault();return;}}
  if(!pan||pan.pointer!==event.pointerId)return;
  viewport.scrollLeft=pan.left+pan.x-event.clientX;viewport.scrollTop=pan.top+pan.y-event.clientY;event.preventDefault();
});
function endPointer(event){
  const tracked=touches.delete(event.pointerId),cancelled=event.type==="pointercancel";
  if(pinch&&tracked&&(touches.size<2||cancelled))finishPinch(cancelled);
  if(cancelled){
    const ids=[...touches.keys()];touches.clear();pan=null;
    for(const id of ids)if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
  }else if(tracked&&touches.size===1){const [id,p]=touches.entries().next().value;beginPan({pointerId:id,clientX:p.x,clientY:p.y});}
  else if(pan?.pointer===event.pointerId)pan=null;
  if(!pan)viewport.classList.remove("pdf-reader__viewport--dragging");
}
for(const event of ["pointerup","pointercancel","lostpointercapture"])viewport.addEventListener(event,endPointer);
dialog.addEventListener("close",()=>{touches.clear();pan=null;pinch=null;viewport.classList.remove("pdf-reader__viewport--dragging");});
// Capture prevents old target=_blank listeners and browser navigation, including touch-generated clicks.
function intercept(event) {
  const anchor=event.target.closest?.("a[data-pdf-reader][href]");
  if(!anchor || (event.type==="click" && event.button!==0) || (event.type==="auxclick" && event.button!==1)) return;
  event.preventDefault(); event.stopImmediatePropagation(); open(anchor);
}
document.addEventListener("click",intercept,true);
document.addEventListener("auxclick",intercept,true);

