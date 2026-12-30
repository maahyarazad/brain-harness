// A canvas and a MediaRecorder for tests of the ShareMenu: jsdom has neither. Every recording gives `bytes`.
export function installRecorder(bytes) {
  globalThis.MediaRecorder = class {
    static isTypeSupported = (type) => type.startsWith("video/mp4");
    state = "inactive";
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable({ data: new Blob([bytes]) });
      this.onstop();
    }
  };
  const canvas = document.createElement("canvas");
  canvas.captureStream = () => ({ getTracks: () => [] });
  return { current: canvas };
}

export function removeRecorder() {
  delete globalThis.MediaRecorder;
}
