export async function startRearCamera(video: HTMLVideoElement, signal?: AbortSignal): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Dieser Browser stellt die Kamera nicht über eine sichere Verbindung bereit.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });
  const release = () => {
    stopCamera(stream);
    if (video.srcObject === stream) video.srcObject = null;
  };
  try {
    signal?.throwIfAborted();
    video.srcObject = stream;
    signal?.addEventListener('abort', release, { once: true });
    await video.play();
    signal?.throwIfAborted();
    return stream;
  } catch (error) {
    release();
    throw error;
  } finally {
    signal?.removeEventListener('abort', release);
  }
}

export function stopCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}
