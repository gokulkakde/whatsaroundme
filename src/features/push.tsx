import { useEffect, useState } from "react";
export function PushButton({ publicKey }: { publicKey: string }) {
  const [active, set] = useState(false),
    [busy, wait] = useState(true),
    [status, show] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      if (!("serviceWorker" in navigator)) return;
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager?.getSubscription();
      if (!subscription) return;
      const response = await fetch("/api/v1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "pushStatus",
          endpoint: subscription.endpoint,
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!controller.signal.aborted) set(result.data.active);
    }
    check()
      .catch(() => {
        if (!controller.signal.aborted)
          show("Could not check this browser’s push settings.");
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false);
      });
    return () => controller.abort();
  }, []);
  async function toggle() {
    wait(true);
    show("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window))
        throw Error("This browser does not support push alerts.");
      if (!active && (await Notification.requestPermission()) !== "granted")
        throw Error("Enable notifications in browser settings to continue.");
      await navigator.serviceWorker.register("/localo-sw.js");
      const sw = await navigator.serviceWorker.ready;
      const bytes = Uint8Array.from(
        atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")),
        (c) => c.charCodeAt(0),
      );
      let subscription = await sw.pushManager.getSubscription();
      if (!subscription && active) {
        set(false);
        return;
      }
      subscription ??= await sw.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes,
      });
      const r = await fetch("/api/v1", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "push",
          subscription: subscription.toJSON(),
          disable: active,
        }),
      });
      if (!r.ok) throw Error("Could not update notifications.");
      set(!active);
      if (active) await subscription.unsubscribe();
    } catch (e) {
      show(e instanceof Error ? e.message : "Please retry.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button type="button" className="link" onClick={toggle} disabled={busy}>
        {active ? "Disable" : "Enable"} push notifications
      </button>
      <div role="status">{status}</div>
    </>
  );
}
