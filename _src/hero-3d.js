// Entry for the 3D hero: use WebGL when available, otherwise fall back to the 2D canvas hero.
function fallback() { const s = document.createElement('script'); s.src = new URL('./hero.js', import.meta.url); document.head.append(s); }
function hasWebGL() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }
if (hasWebGL()) import('./hero-scene.js').catch(fallback); else fallback();
