// Panel sayfasının içinde çalışır. Ölçümü içerik çizildikten sonra, ilk boyamadan önce yap.
export const PARTICLE_PAGES = String.raw`
  var surfaceJobs = new WeakMap();
  var lessMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  function revealPanel(node, quick) {
    if (!node || !window.requestAnimationFrame || (lessMotion && lessMotion.matches)) return;
    // Aynı karede yükleme ve sonuç geldiyse yalnızca son yerleşimi kur.
    var pending = surfaceJobs.get(node);
    if (pending) { pending.quick = pending.quick && quick; return; }
    var job = { quick: !!quick };
    surfaceJobs.set(node,job);
    window.requestAnimationFrame(function(){
      surfaceJobs.delete(node);
      if (!node.isConnected || node.open === false || document.hidden) return;
      var rect = node.getBoundingClientRect();
      // Uzun iletilerde yalnızca ekrandaki bölüm için parçacık üret.
      if (rect.height > window.innerHeight) {
        var y = Math.max(0,rect.top), end = Math.min(window.innerHeight,rect.bottom);
        rect = {left:rect.left,right:rect.right,width:rect.width,top:y,bottom:end,height:end-y};
      }
      if (!(rect.width > 0 && rect.height > 0)) return;
      var top = node.firstElementChild;
      var bar = top ? top.getBoundingClientRect().bottom - rect.top : 0;
      core.make(rect, bar > 0 && bar < rect.height ? bar : 0, job.quick, true);
      if (node.tagName !== "DIALOG" || !node.animate) return;
      // Çizim tuvali sabit kalır. Kart zemini ve satırlar, parçacıkların arkasında sırayla belirir.
      var duration = job.quick ? 265 : 510;
      var timing = {duration:duration, easing:"cubic-bezier(.22,.64,.28,1)", fill:"backwards"};
      node.animate([{backgroundColor:"transparent",borderColor:"transparent"},{}],timing);
      Array.from(node.children).forEach(function(child,i){
        if (child.id === "beamCv") return;
        child.animate([
          {opacity:0,clipPath:"inset(0 0 100% 0)"},
          {opacity:1,clipPath:"inset(0 0 0 0)"}
        ],Object.assign({},timing,{delay:duration*(0.1+Math.min(i,8)*0.045)}));
      });
    });
  }
  // Pencere içindeki düğmeler #app dışında kalır. Eleman yeniden çizilmeden önce konumunu al.
  document.querySelectorAll("dialog").forEach(function(dialog){
    dialog.addEventListener("click",function(e){
      if (lessMotion && lessMotion.matches) return;
      var hit = e.target.closest("button, summary, a");
      if (hit && !hit.disabled) core.spark(hit.getBoundingClientRect());
    },true);
  });
  $("sys").addEventListener("toggle",function(){
    if (this.open) revealPanel(this.querySelector(".syspanel"),true);
  });
`;
