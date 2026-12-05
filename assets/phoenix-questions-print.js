/* Keep the tracker’s public label distinct from its legacy HTML bookmark in print. */
(() => {
  'use strict';
  window.addEventListener('beforeprint', () => {
    for (const card of document.querySelectorAll('#search-print-output .tracker-card[data-public-id]')) {
      const label = card.querySelector(':scope > p');
      const bookmark = card.dataset.printRecordId;
      if (label && bookmark && label.textContent.startsWith('Record ID:')) {
        label.textContent = `Page bookmark · HTML Record ID: ${bookmark}`;
      }
    }
  });
})();
