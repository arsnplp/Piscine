/* ── VISUALISEUR IA ── */
(function () {

  // Cache : clé = "nom_taille_date::modèle" → b64 string
  const resultCache = new Map();
  function cacheKey(file, modelName) {
    return `${file.name}::${file.size}::${file.lastModified}::${modelName}`;
  }

  const uploadZone        = document.getElementById('uploadZone');
  const fileInput         = document.getElementById('fileInput');
  const uploadPlaceholder = document.getElementById('uploadPlaceholder');
  const uploadPreview     = document.getElementById('uploadPreview');
  const uploadChange      = document.getElementById('uploadChange');
  const btnGenerate       = document.getElementById('btnGenerate');
  const vizNotice         = document.getElementById('vizNotice');
  const vizResult         = document.getElementById('vizResult');
  const vizLoader         = document.getElementById('vizLoader');
  const vizOutput         = document.getElementById('vizOutput');
  const vizCanvas         = document.getElementById('vizCanvas');
  const outputModelName   = document.getElementById('outputModelName');
  const btnDownload       = document.getElementById('btnDownload');
  const btnRestart        = document.getElementById('btnRestart');

  let gardenFile  = null;  // File original (pour l'API)
  let gardenImage = null;  // Image object (pour canvas fallback)
  let selectedModel = null;

  // ── Upload ──
  uploadZone.addEventListener('click', () => {
    if (uploadPreview.style.display === 'none' || !uploadPreview.src) fileInput.click();
  });
  uploadChange.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });

  uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('dragover'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) loadFile(file);
  });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) loadFile(fileInput.files[0]); });

  function loadFile(file) {
    gardenFile = file;
    const reader = new FileReader();
    reader.onload = (ev) => {
      uploadPreview.src = ev.target.result;
      uploadPreview.style.display = 'block';
      uploadPlaceholder.style.display = 'none';
      uploadChange.style.display = 'block';
      uploadZone.style.minHeight = '260px';
      gardenImage = new Image();
      gardenImage.src = ev.target.result;
      gardenImage.onload = checkReady;
    };
    reader.readAsDataURL(file);
  }

  // ── Sélection modèle ──
  document.querySelectorAll('.model-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('.model-opt').forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
      selectedModel = { name: opt.dataset.model, img: opt.dataset.img };
      checkReady();
    });
  });

  function checkReady() {
    const ready = gardenFile && selectedModel;
    btnGenerate.disabled = !ready;
    if (ready) {
      vizNotice.textContent = '✓ Tout est prêt — lancez la génération !';
      vizNotice.style.color = '#16a34a';
    } else {
      vizNotice.textContent = !gardenFile
        ? 'Déposez une photo de votre jardin pour commencer'
        : 'Choisissez un modèle de piscine';
      vizNotice.style.color = '';
    }
  }

  // ── Génération ──
  btnGenerate.addEventListener('click', async () => {
    if (!gardenFile || !selectedModel) return;

    const key = cacheKey(gardenFile, selectedModel.name);

    // Résultat déjà en cache → on l'affiche directement sans appel API
    if (resultCache.has(key)) {
      vizResult.style.display = 'block';
      vizLoader.style.display = 'none';
      vizOutput.style.display = 'none';
      setTimeout(() => vizResult.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
      showResult(resultCache.get(key));
      return;
    }

    vizResult.style.display = 'block';
    vizLoader.style.display  = 'flex';
    vizOutput.style.display  = 'none';
    setTimeout(() => vizResult.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);

    // Animation des étapes
    const stepIds = ['ls1','ls2','ls3','ls4'];
    const stepDelays = [0, 8000, 16000, 22000];
    stepIds.forEach(id => document.getElementById(id).classList.remove('active'));
    const stepTimers = stepDelays.map((delay, i) => setTimeout(() => {
      stepIds.forEach(id => document.getElementById(id).classList.remove('active'));
      document.getElementById(stepIds[i]).classList.add('active');
    }, delay));

    try {
      const b64 = await callBackend(gardenFile, selectedModel.name, selectedModel.img);
      stepTimers.forEach(clearTimeout);
      resultCache.set(key, b64);  // on met en cache
      showResult(b64);
    } catch (err) {
      stepTimers.forEach(clearTimeout);
      console.error('Erreur génération :', err);
      showError(err.message);
    }
  });

  // ── Appel backend proxy (clé API sécurisée côté serveur) ──
  async function callBackend(file, modelName, poolImgSrc) {
    const gardenBlob = await resizeAndConvertToPng(file, 2048);

    let poolBlob = null;
    try {
      poolBlob = await loadLocalImageAsBlob(poolImgSrc);
    } catch (e) {
      console.warn('Référence piscine non chargeable, mode texte seul.', e);
    }

    const formData = new FormData();
    formData.append('garden', gardenBlob, 'garden.png');
    if (poolBlob) formData.append('pool_reference', poolBlob, 'pool_reference.png');
    formData.append('model_name', modelName);

    const res = await fetch('/api/generate', {
      method: 'POST',
      body: formData
    });

    const json = await res.json();
    if (!res.ok) throw new Error(json.error || `Erreur ${res.status}`);
    return json.b64;
  }

  // ── Charger une image locale en Blob via canvas ──
  function loadLocalImageAsBlob(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width  = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        try {
          c.toBlob(blob => blob ? resolve(blob) : reject(new Error('toBlob échoué')), 'image/png');
        } catch (e) { reject(e); }
      };
      img.onerror = () => reject(new Error('Image introuvable : ' + src));
      img.src = src;
    });
  }

  // ── Redimensionner + convertir en PNG via canvas ──
  function resizeAndConvertToPng(file, maxPx) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.width, h = img.height;
        if (w > maxPx || h > maxPx) {
          if (w > h) { h = Math.round(h * maxPx / w); w = maxPx; }
          else       { w = Math.round(w * maxPx / h); h = maxPx; }
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        c.toBlob(blob => blob ? resolve(blob) : reject(new Error('Conversion PNG échouée')), 'image/png', 0.95);
      };
      img.onerror = () => reject(new Error('Impossible de lire l\'image'));
      img.src = url;
    });
  }

  // ── Afficher le résultat ──
  function showResult(b64) {
    const img = new Image();
    img.onload = () => {
      vizCanvas.width  = img.width;
      vizCanvas.height = img.height;
      const ctx = vizCanvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      // Filigrane subtil
      ctx.font = 'bold 14px Inter, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.textAlign = 'right';
      ctx.fillText('Aqua Prestige · Visualisation IA', img.width - 16, img.height - 14);

      vizLoader.style.display = 'none';
      vizOutput.style.display = 'flex';
      outputModelName.textContent = 'Modèle : ' + selectedModel.name;
    };
    img.src = 'data:image/png;base64,' + b64;
  }

  // ── Téléchargement ──
  btnDownload.addEventListener('click', () => {
    const slug = selectedModel
      ? selectedModel.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
      : 'piscine';
    const link = document.createElement('a');
    link.download = `aqua-prestige-${slug}.png`;
    link.href = vizCanvas.toDataURL('image/png');
    link.click();
  });

  // ── Afficher une erreur ──
  function showError(msg) {
    vizLoader.style.display = 'none';
    vizResult.innerHTML = `
      <div style="background:#fff;border-radius:20px;padding:40px;text-align:center;color:#c0392b;">
        <p style="font-size:2rem;margin-bottom:12px">⚠️</p>
        <p style="font-weight:700;margin-bottom:8px">Erreur lors de la génération</p>
        <p style="color:#666;font-size:0.9rem;margin-bottom:24px">${msg}</p>
        <button onclick="location.reload()" style="padding:12px 28px;background:#0d1f35;color:#fff;border:none;border-radius:8px;cursor:pointer;font-family:Inter,sans-serif;font-size:0.9rem">Réessayer</button>
      </div>`;
  }

  // ── Restart ──
  btnRestart.addEventListener('click', () => {
    gardenFile = null; gardenImage = null; selectedModel = null;
    uploadPreview.style.display = 'none';
    uploadPreview.src = '';
    uploadPlaceholder.style.display = 'flex';
    uploadChange.style.display = 'none';
    uploadZone.style.minHeight = '';
    document.querySelectorAll('.model-opt').forEach(o => o.classList.remove('selected'));
    fileInput.value = '';
    vizResult.style.display = 'none';
    btnGenerate.disabled = true;
    vizNotice.style.color = '';
    checkReady();
    document.getElementById('visualiseur').scrollIntoView({ behavior: 'smooth' });
  });

})();

// Navbar scroll effect
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  navbar.classList.toggle('scrolled', window.scrollY > 60);
});

// Burger menu
const burger = document.getElementById('burger');
const navLinks = document.querySelector('.nav-links');
burger.addEventListener('click', () => {
  navLinks.classList.toggle('open');
});

// Close menu on link click
document.querySelectorAll('.nav-links a').forEach(link => {
  link.addEventListener('click', () => navLinks.classList.remove('open'));
});

// Smooth appear on scroll
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.1 });

document.querySelectorAll(
  '.service-card, .pool-card, .real-item, .temoignage, .stat'
).forEach(el => {
  el.classList.add('fade-in');
  observer.observe(el);
});

// Form submit
function handleSubmit(e) {
  e.preventDefault();
  document.getElementById('form-success').style.display = 'block';
  e.target.reset();
  setTimeout(() => {
    document.getElementById('form-success').style.display = 'none';
  }, 6000);
}

// Animate stat numbers
function animateNumber(el, target, suffix) {
  const duration = 1800;
  const start = performance.now();
  const isPlus = suffix.startsWith('+');
  const cleanSuffix = isPlus ? suffix.slice(1) : suffix;

  const update = (now) => {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(eased * target);
    el.textContent = (isPlus ? '+' : '') + current.toLocaleString('fr-FR') + cleanSuffix;
    if (progress < 1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

const statObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const el = entry.target;
    const text = el.textContent.trim();
    const match = text.match(/([+]?)(\d[\d\s]*)\s*(.*)/);
    if (!match) return;
    const prefix = match[1];
    const num = parseInt(match[2].replace(/\s/g, ''), 10);
    const suffix = match[3];
    animateNumber(el, num, prefix + suffix);
    statObserver.unobserve(el);
  });
}, { threshold: 0.5 });

document.querySelectorAll('.stat-num').forEach(el => statObserver.observe(el));
