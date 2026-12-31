// A small client for the web view's debugging port (Chrome DevTools Protocol), with nothing but Node.

const ANSWER_WITHIN = 20000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until `check` gives something, and returns it. */
export async function until(check, what, { within = 10000, every = 50 } = {}) {
  const end = Date.now() + within;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) throw new Error(`Not within ${within / 1000} s: ${what}`);
    await sleep(every);
  }
}

/** The app's page behind the debugging port on this computer. `after`: a page that crashed, so a new one is meant. */
export async function connect(port, { within = 30000, after } = {}) {
  const target = await until(
    async () => {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        return list.find((t) => t.type === "page" && t.url.startsWith("https://0.0.0.1/") && t.id !== after?.id);
      } catch {
        return null; // the web view has not opened the port yet
      }
    },
    "the app's page",
    { within, every: 200 }
  );
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("The debugging port refused the connection"));
  });

  let lastId = 0;
  const waiting = new Map();
  const listeners = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      if (!waiting.has(message.id)) return; // too late
      const { resolve, reject, method } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    } else for (const { method, fn } of listeners) if (method === message.method) fn(message.params);
  };
  socket.onclose = () => {
    for (const { reject, method } of waiting.values()) reject(new Error(`${method}: the page is gone`));
    waiting.clear();
  };

  const page = {
    id: target.id,
    /** Another page is being loaded in place of this one. */
    leaving: false,
    send(method, params = {}) {
      const id = ++lastId;
      return new Promise((resolve, reject) => {
        // A page that hangs or crashed gives no answer at all
        const timer = setTimeout(() => waiting.delete(id) && reject(new Error(`${method}: no answer`)), ANSWER_WITHIN);
        const ending = (end) => (value) => {
          clearTimeout(timer);
          end(value);
        };
        waiting.set(id, { resolve: ending(resolve), reject: ending(reject), method });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    on: (method, fn) => listeners.push({ method, fn }),
    /** Runs a function in the page. `args` must be JSON. */
    async run(fn, ...args) {
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
        expression: `(${fn})(...${JSON.stringify(args)})`,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    /** Waits until a function in the page gives something. An element counts, but cannot be sent from there. */
    until: (fn, what, options, ...args) => until(() => page.run(`(...args) => Boolean((${fn})(...args))`, ...args).catch(() => null), what, options),
    async open(path) {
      const loaded = new Promise((resolve) => listeners.push({ method: "Page.loadEventFired", fn: resolve }));
      page.leaving = true;
      await page.send("Page.navigate", { url: `https://0.0.0.1${path}` });
      await loaded;
      page.leaving = false;
    },
    /** A real click, in the middle of the button with this name, once it has stopped moving. `begins`: the name goes on. */
    async click(name, { begins = false } = {}) {
      const find = (n, begins) => {
        const isIt = (button) => {
          const text = (button?.getAttribute("aria-label") ?? button?.textContent ?? "").trim();
          return begins ? text.startsWith(n) : text === n;
        };
        const button = [...document.querySelectorAll("button")].find((b) => isIt(b) && b.offsetParent !== null && !b.disabled);
        if (!button) return null;
        if (!window.isAwaited) window.addEventListener("click", (e) => (window.wasClicked ||= window.isAwaited(e.target.closest?.("button"))), true);
        window.isAwaited = isIt;
        window.wasClicked = false;
        button.scrollIntoView({ block: "center" });
        const box = button.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      let before = null;
      const at = await until(
        async () => {
          const now = await page.run(find, name, begins).catch(() => null);
          const still = now && before?.x === now.x && before.y === now.y;
          before = now;
          return still ? now : null;
        },
        `the button "${name}"`
      );
      for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
      const missed = await page.run(() => window.wasClicked === false && `the page is ${innerWidth} × ${innerHeight}`).catch(() => false);
      if (missed) throw new Error(`The button "${name}" at ${at.x.toFixed(0)}, ${at.y.toFixed(0)} did not get the click: ${missed}`);
    },
    async press(key, windowsVirtualKeyCode) {
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode });
    },
    text: () => page.run(() => document.body.innerText),
    close: () => socket.close(),
  };
  for (const domain of ["Runtime", "Log", "Network", "Page"]) await page.send(`${domain}.enable`);
  // Its first page is ready before the first step
  await page.until(() => document.readyState === "complete" && document.getElementById("root")?.childElementCount > 0, "the studio");
  return page;
}

export { sleep };
