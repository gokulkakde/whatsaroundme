import { useEffect, useRef, useState } from "react";
export function Scanner({ match }: { match: (code: string) => boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, start] = useState(false),
    [status, tell] = useState("");
  const received = useRef(match);
  useEffect(() => {
    received.current = match;
  }, [match]);
  useEffect(() => {
    if (!camera) return;
    let disposed = false,
      stream: MediaStream | undefined,
      timer: ReturnType<typeof setTimeout>;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const el = video.current!;
        el.srcObject = stream;
        await el.play();
        const { default: decode } = await import("jsqr");
        function read() {
          if (disposed || !ctx) return;
          if (el.videoWidth) {
            canvas.width = Math.min(720, el.videoWidth);
            canvas.height = (canvas.width * el.videoHeight) / el.videoWidth;
            ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
            const code = decode(
              ctx.getImageData(0, 0, canvas.width, canvas.height).data,
              canvas.width,
              canvas.height,
            );
            if (code) {
              const ok = received.current(code.data);
              tell(
                ok
                  ? "Match found. Verify the holder and check in below."
                  : "Unknown or already used pass.",
              );
              start(false);
              return;
            }
          }
          timer = setTimeout(read, 240);
        }
        read();
      } catch {
        if (!disposed) {
          tell("Camera unavailable. Enter the pass ID below.");
          start(false);
        }
      }
    }
    open();
    return () => {
      disposed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);
  return (
    <>
      <button
        className="outlineBtn"
        onClick={() => {
          tell("");
          start(!camera);
        }}
      >
        {camera ? "Stop camera" : "Scan entry QR"}
      </button>
      {camera && (
        <video
          ref={video}
          muted
          playsInline
          aria-label="Point camera at the guest’s QR code"
        />
      )}
      <p role="status">{status}</p>
    </>
  );
}
