(() => {
  const year = new Date().getFullYear();
  if (year > 2026) document.querySelector("[data-copyright-end]").textContent = `–${year}`;
})();
