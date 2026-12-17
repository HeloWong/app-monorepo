const palmMedia = (() => {
  const source = {
    model: 'https://palm-vein-accessory.sedateibex32.chatgpt.site/?embed=1&v=2',
    pulse: 'https://palm-vein-accessory.sedateibex32.chatgpt.site/palm.webp?v=2',
    still: 'https://palm-vein-accessory.sedateibex32.chatgpt.site/palm.png?v=2',
  };
  const local = {
    model: './palm-ui-assets/index.html?embed=1',
    pulse: './palm-ui-assets/palm.webp',
    still: './palm-ui-assets/palm.png',
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cache = {};
  let canRotate;
  function supportsModel() {
    if (canRotate === undefined) {
      const gl = document.createElement('canvas').getContext('webgl2');
      canRotate = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return canRotate;
  }
  function preload(kind) {
    if (!navigator.onLine) return Promise.resolve(local[kind]);
    if (!cache[kind]) cache[kind] = new Promise(resolve => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(source[kind]);
      img.onerror = () => resolve(local[kind]);
      img.src = source[kind];
      setTimeout(() => resolve(local[kind]), 3000);
    });
    return cache[kind];
  }
  function picture(host, kind) {
    const img = document.createElement('img');
    img.alt = 'YMVEIN Palm Pro (GK1211) 掌静脉配件';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      img.onerror = null;
      img.src = local.still;
    };
    img.src = local[kind];
    host.replaceChildren(img);
    preload(kind).then(url => {
      if (img.isConnected && url !== local[kind]) img.src = url;
    });
  }
  let online;
  function modelUrl() {
    if (!navigator.onLine) return Promise.resolve(local.model);
    if (!online) {
      const controller = new AbortController();
      const limit = setTimeout(() => controller.abort(), 1700);
      online = fetch(source.model, { method:'HEAD', mode:'no-cors', credentials:'omit',
        referrerPolicy:'no-referrer', signal:controller.signal })
        .then(() => source.model, () => local.model)
        .finally(() => clearTimeout(limit));
    }
    return online;
  }
  function viewer(host, url) {
    if (!host.isConnected) return;
    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts';
    frame.title = '掌静脉配件 3D 展示，拖动旋转，双击复位';
    frame.referrerPolicy = 'no-referrer';
    frame.style.visibility = 'hidden';
    const fallback = () => {
      if (!frame.isConnected) return;
      frame.remove();
      if (url === source.model) viewer(host, local.model);
      else host.dataset.mode = 'still';
    };
    const timeout = setTimeout(fallback, 3200);
    frame.onerror = fallback;
    frame.onload = () => {
      clearTimeout(timeout);
      if (!frame.isConnected) return;
      host.querySelector('img')?.remove();
      frame.style.visibility = 'visible';
      host.dataset.mode = 'model';
    };
    frame.src = url;
    host.append(frame);
  }
  function mount(root = document) {
    root.querySelectorAll('[data-palm]').forEach(host => {
      let kind = host.dataset.palm;
      if (reduced.matches && !host.hasAttribute('data-manual')) kind = 'still';
      if (kind === 'model' && !supportsModel()) {
        kind = 'still';
        host.dataset.unavailable = 'true';
      }
      host.dataset.mode = kind === 'model' ? 'loading' : kind;
      picture(host, kind === 'model' ? 'still' : kind);
      const poster = host.firstChild;
      if (kind === 'model') modelUrl().then(url => {
        if (poster.isConnected) viewer(host, url);
      });
    });
  }
  reduced.addEventListener('change', () => {
    document.querySelectorAll('[data-manual]').forEach(host => host.removeAttribute('data-manual'));
    mount();
  });
  return { mount };
})();
