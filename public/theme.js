// Style se pehle chalta hai, taake dark theme walon ko safed jhalak na mile.
{
  const t = localStorage.getItem('baithak.theme');
  if (t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.setAttribute('data-dark', '');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
}
