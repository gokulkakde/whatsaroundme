self.addEventListener("push", (event) => {
  const { body, id } = event.data.json();
  event.waitUntil(
    self.registration.showNotification("Localo", { body, data: { id } }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.openWindow("/?event=" + Number(event.notification.data.id)),
  );
});
