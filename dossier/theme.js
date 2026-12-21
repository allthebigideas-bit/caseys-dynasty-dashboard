// Applies the saved colour theme before the page paints (no flash).
// 'auto' follows the computer's light/dark setting; 'stadium' is the night-game look (theme/stadium).
try {
  const t = localStorage.getItem('cdd-theme') || 'auto';
  if (t === 'dark' || t === 'light' || t === 'stadium') document.documentElement.dataset.theme = t;
} catch { /* storage blocked: follow the system */ }
