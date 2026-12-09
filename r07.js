"use strict";
(() => {
  const root=document.getElementById("r07");
  const img=document.getElementById("r07-motion-img"),play=document.getElementById("r07-play"),error=document.getElementById("r07-motion-error");
  const open=document.getElementById("r07-open-motion"),name=document.getElementById("r07-motion-name");
  const titles={gravity:"Вес и реакции опор",vibration:"Горизонтальные колебания",deck:"Прогиб настила",supports:"Сравнение пят A и B"};
  const poster="media/r07-physics-poster.png?v=lab1";
  const sections={model:document.getElementById("r07-model"),overview:document.getElementById("r07-overview"),joint:document.getElementById("r07-joint"),dynamics:document.getElementById("r07-dynamics")};
  let current="gravity",playing=false,active=null;
  function updatePlay(){
    play.innerHTML=playing?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>Остановить':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 12 8-12 8z"/></svg>Запустить';
    const url=playing?`media/r07-${current}.gif?v=lab1`:current==="supports"?"media/r07-supports-poster.png?v=lab1":poster;
    error.hidden=true;img.hidden=false;img.dataset.playing=String(playing);img.style.setProperty("--r07-poster-position",({gravity:"0%",vibration:"50%",deck:"100%",supports:"50%"})[current]);
    if(img.getAttribute("src")!==url)img.src=url;
    img.alt=playing?titles[current]+": расчётная анимация":"Статичный обзор расчётных результатов R07";
  }
  img.addEventListener("error",()=>{img.hidden=true;error.hidden=false;});
  function selectMotion(key){
    if(!Object.hasOwn(titles,key))return;
    current=key;
    name.textContent=titles[key];document.getElementById("r07-motion-summary").textContent=({gravity:"480 кг оборудования + собственный вес; реакции опор в Н, смещение ×35.",vibration:"3,28 Гц, 1 Н на принтер, демпфирование 4%, смещение ×306. Цикл замедлен.",deck:"МДФ 25 мм, локальный прогиб до 0,971 мм. Осадка пола и стоек исключена.",supports:"Сравнение альтернатив A и B при 8 × 60 кг, 1 Н/принтер и 4% демпфирования."})[key];open.href=`media/r07-${key}.gif?v=lab1`;
    root.querySelectorAll("[data-r07-motion]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.r07Motion===key)));
    updatePlay();
  }
  play.addEventListener("click",()=>{playing=!playing;updatePlay();});
  root.querySelectorAll("[data-r07-motion]").forEach(b=>b.addEventListener("click",()=>selectMotion(b.dataset.r07Motion)));
  document.getElementById("r07-sheet-image").addEventListener("error",e=>{e.currentTarget.hidden=true;});
  function route(){
    const h=location.hash;
    if(h!=="#printers-r07"&&!h.startsWith("#printers/")){if(active==="dynamics"){playing=false;img.removeAttribute("src");}active=null;return;}
    const next=h==="#printers/model"?"model":h==="#printers/joint"?"joint":h==="#printers/dynamics"?"dynamics":"overview";
    Object.entries(sections).forEach(([id,el])=>{el.hidden=id!==next;});
    root.querySelectorAll("[data-r07-tab]").forEach(a=>{if(a.dataset.r07Tab===(next==="model"?"overview":next))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
    if(next==="dynamics"&&active!==next){playing=false;selectMotion(current);}
    if(next!=="dynamics"&&active==="dynamics"){playing=false;img.removeAttribute("src");}
    if(active!==next){window.scrollTo(0,0);active=next;}
    document.title="Лён Лаб / Стеллаж R07 / "+({model:"3D",overview:"Компоновка",joint:"Узел",dynamics:"Динамика"}[next]);
  }
  window.addEventListener("hashchange",route);route();
})();
