// Panel sayfasının içinde çalışır. Ölçümü içerik çizildikten sonra, ilk boyamadan önce yap.
export const PARTICLE_PAGES = String.raw`
  var surfaceJobs = new WeakMap();
  var lessMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  // Tüm pencere (zemin, çerçeve, yazılar) tek maske altında. İlk boyamada hiçbir piksel açık değil.
  function formDialog(node, quick) {
    var age=0, duration=quick ? 540 : 1220, dots=[];
    var count=quick ? 430 : (window.innerWidth<600 ? 940 : 1500);
    for (var i=0;i<count;i++) {
      // Hedefler pencereye göre bağıl. Veri geldikçe boyut değişse bile aynı dalga devam eder.
      var x=Math.random()*2-1, y=Math.random()*2-1;
      if (i%5===0) {
        if (i%2) x=Math.sign(x); else y=Math.sign(y);
      }
      var radius=Math.hypot(x,y)/Math.SQRT2;
      var angle=Math.random()*Math.PI*2, reach=55+Math.random()*185;
      dots.push({x:x,y:y,dx:Math.cos(angle)*reach,dy:Math.sin(angle)*reach,
        arrival:0.255+radius*0.60+Math.random()*0.045, flight:0.19+Math.random()*0.1,
        bright:i%6===0, size:1+Math.random()*1.55});
    }
    function clear() {
      node.classList.remove("assembling");
      node.style.removeProperty("--formed");
    }
    function draw(ctx,dt) {
      age+=dt;
      var t=age/duration;
      if (t>=1 || !node.open || !node.isConnected || (lessMotion && lessMotion.matches)) return false;
      var r=node.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      var cx=r.left+r.width/2, cy=r.top+r.height/2;
      // Parçacıklar önce yerleşir. Yumuşak maskenin önü aynı yarıçapa hemen ardından gelir.
      if (t>0.30) {
        var edge=(t-0.30)/0.60*100;
        node.style.setProperty("--formed","radial-gradient(ellipse farthest-corner, #000 "+(edge-15)+"%, transparent "+edge+"%)");
      }
      for (var j=0;j<dots.length;j++) {
        var p=dots[j], u=(p.arrival-t)/p.flight;
        if (u>=1 || u< -0.65) continue;
        var k=Math.max(0,u), bend=k*(1-k)*0.72;
        var px=cx+p.x*r.width/2+p.dx*k*k-p.dy*bend;
        var py=cy+p.y*r.height/2+p.dy*k*k+p.dx*bend;
        ctx.globalAlpha=Math.min(1,(1-u)*3,1+u/0.65)*(p.bright?1:0.78);
        ctx.fillStyle=p.bright?"#FFE2DE":"#FF3040";
        ctx.fillRect(px-p.size/2,py-p.size/2,p.size,p.size);
      }
      return true;
    }
    core.assemble({node:node,quick:quick,draw:draw,clear:clear});
  }
  function revealPanel(node, quick) {
    if (!node || !window.requestAnimationFrame || (lessMotion && lessMotion.matches)) return;
    if (node.tagName==="DIALOG") {
      formDialog(node,quick);
      return;
    }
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
