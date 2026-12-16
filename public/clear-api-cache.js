// Remove API responses stored by the previous NetworkFirst worker.
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.delete("apis"));
});
