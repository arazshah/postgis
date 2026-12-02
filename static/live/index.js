(() => {
  'use strict';
  document.querySelectorAll('[data-icon]').forEach(element => {
    element.innerHTML = StudioUI.icon(element.dataset.icon);
  });
  const search = document.getElementById('workspaceSearch');
  const projects = [...document.querySelectorAll('#workspaceItems .project')];
  search.addEventListener('input', () => {
    const query = search.value.trim().toLocaleLowerCase();
    for (const project of projects) {
      project.hidden = !project.textContent.toLocaleLowerCase().includes(query);
    }
    document.getElementById('workspaceEmpty').hidden = !query || projects.some(project => !project.hidden);
  });
})();
