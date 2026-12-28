// Sets the colour theme before the first paint. A file, not inline, because the security policy blocks inline scripts.
try {
  var m = localStorage.getItem('abvigor.theme');
  var dark = m === 'dark' || ((!m || m === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.classList.add('dark');
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
} catch (e) {}
