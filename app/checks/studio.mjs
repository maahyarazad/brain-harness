// The steps of the check, the same for Windows and Android (specs/008-csharp-maui/quickstart.md). The scripts for the two
// systems start the app in its check mode, with BH_TONE and BH_FILES, and give the steps a page and the app's folder.
import { LINKS_101 } from "../../web-client/src/__tests__/helpers/version101.js";
import { readFileSync } from "node:fs";
import { connect, sleep, until } from "./devtools.mjs";

const RECORDED = new URL("../../tests/Server.Tests/Recorded/fft-512.f32", import.meta.url);

export const TONE = 1000; // Hz, for BH_TONE in the first part

/** Every visualization of catalog.js, one line e("id", …) each, read as text: the file needs Vite. */
const ENTRIES = [...readFileSync(new URL("../../web-client/src/studio/catalog.js", import.meta.url), "utf8").matchAll(/\be\("([a-z0-9-]+)", "[^"]*", "([a-z-]+)"/g)].map(([, id, category]) => ({ id, sound: category === "sync-audio-visual" }));
/** The addresses of the visualizations with sound, which the Studio shows. */
export const WITH_SOUND = ENTRIES.filter((e) => e.sound).map((e) => `/studio/${e.id}`);
/** How many cards the Library has: one for each visualization without sound. */
export const CARDS = ENTRIES.length - WITH_SOUND.length;

/** Collects the results and prints each at once. */
export function createReport() {
  const failed = [];
  return {
    failed,
    async step(name, work) {
      const from = Date.now();
      try {
        const said = await work();
        console.log(`  ok    ${name}${said ? `: ${said}` : ""} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
      } catch (error) {
        failed.push(name);
        console.log(`  FAIL  ${name}: ${error.message}`);
      }
    },
  };
}

export function expect(condition, message) {
  if (!condition) throw new Error(message);
}

/** Everything that went wrong in the page, and every address it asked for outside the app. */
export function watch(page) {
  const seen = { errors: [], outside: [] };
  page.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) => seen.errors.push(d.exception?.description ?? d.text));
  page.on("Runtime.consoleAPICalled", ({ type, args }) => {
    if (type !== "error") return;
    const text = args.map((a) => a.value ?? a.description).join(" ");
    // The last message of a page that is being left may not arrive. The app starts afresh with the next page
    if (page.leaving && text.startsWith("HybridWebView: failed to send message to .NET host")) return;
    seen.errors.push(text);
  });
  page.on("Log.entryAdded", ({ entry }) => entry.level === "error" && seen.errors.push(`${entry.text} ${entry.url ?? ""}`));
  page.on("Network.requestWillBeSent", ({ request }) => {
    if (!/^(https:\/\/0\.0\.0\.1\/|blob:|data:)/.test(request.url)) seen.outside.push(request.url);
  });
  page.on("Network.webSocketCreated", ({ url }) => seen.outside.push(url));
  return seen;
}

const card = () => [...document.querySelectorAll("ul.cards a[href^='/library/']")].map((a) => a.getAttribute("href"));

/** Opens the Library and waits for all of its cards. → their addresses */
export async function openLibrary(page) {
  await page.open("/library");
  await page.until((cards) => document.querySelectorAll("ul.cards a[href^='/library/']").length === cards, `the Library with ${CARDS} cards`, {}, CARDS);
  return page.run(card);
}

/** Keeps the spectra as they arrive from the app, beside the page's own code. */
function keepSpectra() {
  window.spectra = [];
  window.addEventListener("HybridWebViewMessageReceived", ({ detail }) => {
    const m = JSON.parse(detail.message);
    if (m.t === "mic.spectra") window.spectra.push({ ...m, arrived: Date.now() });
  });
}

function floats(text) {
  const bytes = Buffer.from(text, "base64url");
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

/** The highest bass, mid and treble that the panel showed. They are 0 until the studio hears a sound over the background. */
const keepLevels = () => {
  window.levels = { bass: 0, mid: 0, treble: 0 };
  setInterval(() => {
    for (const dt of document.querySelectorAll("dl dt")) {
      const name = dt.textContent.trim();
      if (name in window.levels) window.levels[name] = Math.max(window.levels[name], parseFloat(dt.nextElementSibling?.textContent) || 0);
    }
  }, 50);
};

/** The numbers of the panels, by their names. */
const panel = () => Object.fromEntries([...document.querySelectorAll("dl dt")].map((dt) => [dt.textContent.trim(), dt.nextElementSibling?.textContent.trim()]));

/**
 * The first part: a tone instead of the microphone.
 * @param {{ page: object, seen: object, step: Function, files: { list: () => string[], read: (name: string) => Buffer, write: (name: string, text: string) => void } }} o
 */
export async function checkStudio({ page, seen, step, files }) {
  const newFile = async (press, pattern) => {
    const before = new Set(await files.list());
    await press();
    const name = await until(async () => (await files.list()).find((f) => !before.has(f) && pattern.test(f)), `a file like ${pattern}`);
    await page.until(() => /Saved to /.test(document.body.innerText), 'the message "Saved to …"');
    return { name, bytes: await files.read(name) };
  };
  let ids = [];

  await step("the studio starts", async () => {
    await page.until(() => document.querySelector(".studio-nav [aria-current]")?.textContent === "Studio", "the first page");
    expect(CARDS > 0 && WITH_SOUND.length > 0, "catalog.js could not be read");
    ids = [...WITH_SOUND, ...(await openLibrary(page))];
    const fonts = await page.run(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === "loaded").length;
    });
    expect(fonts > 0, "no font was loaded");
    return `${WITH_SOUND.length} with sound, ${CARDS} in the Library`;
  });

  // No network is needed for any of it: what the page asks for outside the app is counted until the end
  await step("the Studio plays Random, and its pictures change it under one microphone", async () => {
    await page.open("/studio");
    const shows = (name) => page.until((n) => document.querySelector(".viewer-toolbar h2")?.textContent === n && document.querySelector(".canvas-wrap canvas")?.width > 0 && !document.querySelector(".canvas-loading"), `${name} in the Studio`, undefined, name);
    await shows("Random");
    const pictures = await page.run(() => [...document.querySelectorAll(".strip a")].map((a) => ({ href: a.getAttribute("href"), there: a.querySelector("img").complete && a.querySelector("img").naturalWidth > 0 })));
    expect(pictures.map((p) => p.href).join() === WITH_SOUND.join(), `the pictures lead to ${pictures.map((p) => p.href).join(", ")}`);
    expect(pictures.every((p) => p.there), "a picture is missing");
    await page.run(() => {
      window.place = document.querySelector(".canvas-wrap");
      window.states = [];
      window.addEventListener("HybridWebViewMessageReceived", ({ detail }) => {
        const m = JSON.parse(detail.message);
        if (m.t === "mic.state") window.states.push(m.state);
      });
    });
    await page.run(keepSpectra);
    await page.click("Microphone");
    await page.until(() => window.states.at(-1) === "on" && window.spectra.length > 5, "listening");
    for (const [id, name] of [["audio-boids", "Boids"], ["audio-julia", "Julia set"], ["audio-random", "Random"]]) {
      await page.run((href) => document.querySelector(`.strip a[href="${href}"]`).click(), `/studio/${id}`);
      await shows(name);
      const heard = await page.run(() => window.spectra.length);
      await page.until((n) => window.spectra.length > n + 5, `spectra for ${name}`, undefined, heard);
    }
    const { states, same, sessions } = await page.run(() => ({ states: window.states.join(), same: document.querySelector(".canvas-wrap") === window.place, sessions: new Set(window.spectra.map((m) => m.session)).size }));
    expect(states === "on" && sessions === 1, `the microphone was ${states}, in ${sessions} sessions`);
    expect(same, "the page was built again");
    return `${pictures.length} pictures, three changes`;
  });

  await step("the Wiki explains a visualization, in the app's words", async () => {
    await page.open("/wiki/boids");
    await page.until(() => document.querySelector(".studio h2")?.textContent === "Boids" && document.querySelector(".wiki-sound"), "the page about Boids");
    const text = await page.run(() => document.querySelector(".studio").textContent);
    expect(/on this device/i.test(text), 'it does not say "on this device"');
    expect(!/server|browser|website/i.test(text), `it says "${/server|browser|website/i.exec(text)?.[0]}"`);
  });

  await step("every visualization opens", async () => {
    const wrong = [];
    for (const path of ids) {
      const errors = seen.errors.length;
      await page.open(path);
      try {
        await page.until(() => document.querySelector(".canvas-wrap canvas")?.width > 0 && !document.querySelector(".canvas-loading"), `the picture of ${path}`);
        await sleep(400);
        const message = await page.run(() => [...document.querySelectorAll(".viewer-error, .canvas-message, .studio-notice")].map((e) => e.textContent).join(" "));
        if (/needs|doesn't|couldn't|isn't|can't/.test(message)) wrong.push(`${path}: ${message}`);
      } catch (error) {
        wrong.push(error.message);
      }
      for (const e of seen.errors.slice(errors)) wrong.push(`${path}: ${e}`);
    }
    expect(!wrong.length, wrong.join("\n        "));
    return `${ids.length} without an error`;
  });

  await step(`a tone of ${TONE} Hz is analysed`, async () => {
    await page.open("/studio/audio-dunes");
    await page.run(keepSpectra);
    await page.click("Microphone");
    await page.until(() => window.spectra.length > 20, "spectra");
    await sleep(6000);
    const { got, numbers } = await page.run(`() => ({ got: window.spectra.slice(20), numbers: (${panel})() })`);
    const [first, last] = [got[0], got.at(-1)];
    const spectra = got.slice(1).reduce((sum, m) => sum + m.count, 0);
    const perSecond = (spectra * 1000) / (last.arrived - first.arrived);
    const late = got.map((m) => m.arrived - m.at).sort((a, b) => a - b);
    const latency = late[late.length >> 1];
    const values = floats(last.data).subarray(-257);
    const highest = values.indexOf(Math.max(...values));
    expect(perSecond >= 85 && perSecond <= 87, `${perSecond.toFixed(1)} spectra a second`);
    expect(last.first + last.count - first.first === spectra + first.count, "spectra are missing");
    expect(highest === Math.round((TONE * 512) / 22050), `the highest value is number ${highest}`);
    expect(latency < 100, `${latency.toFixed(0)} ms latency`);
    return `${perSecond.toFixed(1)} a second, latency ${latency.toFixed(0)} ms (highest ${late.at(-1).toFixed(0)}), highest value at ${highest}; the panel says ${JSON.stringify(numbers)}`;
  });

  await step("Download data", async () => {
    const { name, bytes } = await newFile(() => page.click("Download data"), /\.json$/);
    const data = JSON.parse(bytes);
    expect(data.sampleRate === 22050 && data.hopSize === 256 && data.frames.length > 400, "the file is not as expected");
    return `${name}, ${data.frames.length} rows`;
  });

  await step("Stop", async () => {
    await page.click("Stop");
    await sleep(300);
    const before = await page.run(() => window.spectra.length);
    await sleep(500);
    expect((await page.run(() => window.spectra.length)) === before, "spectra still arrive");
  });

  await step("an address of version 1.0.1 leads to the Library", async () => {
    await page.open(`/studio/julia?c=${LINKS_101.find((link) => link.id === "julia").payload}`);
    await page.until(() => location.pathname === "/library/julia" && location.search.startsWith("?c=1.") && document.querySelector(".canvas-wrap canvas")?.width > 0, "the Julia set in the Library");
  });

  await step("Download image", async () => {
    await page.open("/library/julia");
    await sleep(1000);
    const { name, bytes } = await newFile(() => page.click("Download image"), /\.png$/);
    expect(bytes.subarray(1, 4).toString() === "PNG" && bytes.length > 10000, `${bytes.length} bytes, not a picture`);
    return `${name}, ${bytes.length} bytes`;
  });

  await step("Export settings, and Import", async () => {
    const { name, bytes } = await newFile(() => page.click("Export settings"), /\.vizstudio\.json$/);
    const file = JSON.parse(bytes);
    const imported = "From the check";
    file.items[0].name = imported;
    await files.write("pick.json", JSON.stringify(file));
    await page.open("/studio?view=mine");
    await page.click("Import");
    await page.until((n) => document.body.innerText.includes(n), "the imported visualization in the list", undefined, imported);
    return name;
  });

  // Only the website offers the apps (tasks.md T157, T173). The last address is the website's section
  await step("no downloads in the app", async () => {
    const pages = ["/studio", "/library", "/studio?view=mine", "/library/julia", "/studio?view=apps"];
    for (const address of pages) {
      await page.open(address);
      await page.until(() => document.querySelector(".studio-nav a"), `the header of ${address}`);
      const { header, links, text } = await page.run(() => ({
        header: [...document.querySelectorAll(".studio-nav a")].map((a) => a.textContent.trim()),
        links: [...document.querySelectorAll("a[href]")].filter((a) => a.origin !== location.origin || /\/downloads\/|view=apps/.test(a.href)).map((a) => a.href),
        text: /get the app|download (installer|zip|apk|disk image)|sha-256/i.exec(document.body.textContent)?.[0],
      }));
      expect(header.join() === "Studio,Library,Wiki,My visualizations", `the header of ${address} has ${header.join(", ")}`);
      expect(!links.length, `${address} links to ${links.join(", ")}`);
      expect(!text, `${address} says "${text}"`);
    }
    await page.until(() => document.querySelector(".studio-nav [aria-current]")?.textContent === "Studio", "the Studio in place of the downloads");
    return `${pages.length} pages without a link or a text of them`;
  });

  await step("Copy link", async () => {
    await page.open("/library/julia");
    await page.click("Copy link");
    await page.until(() => /Link copied/.test(document.body.innerText), 'the message "Link copied"');
    const link = String(await files.read("clipboard.txt"));
    expect(link.startsWith("https://visualization-playground.space/library/julia?c=1."), link);
    return link;
  });

  await step("Full screen, on and off", async () => {
    const inner = () => page.run(() => [innerWidth, innerHeight, screen.width, screen.height]);
    const before = await inner();
    await page.click("Full screen");
    await page.until(() => document.querySelector(".app-fullscreen") && innerWidth === screen.width && innerHeight === screen.height, "the picture on the whole screen");
    const [width, height] = await inner();
    await page.press("Escape", 27);
    await page.until(([w, h]) => !document.querySelector(".app-fullscreen") && innerWidth === w && innerHeight === h, "the window as it was", undefined, before);
    await page.click("Full screen");
    await page.click("Exit full screen");
    await page.until(([w, h]) => innerWidth === w && innerHeight === h, "the window as it was, with the button", undefined, before);
    return `${width} × ${height}`;
  });

  await step("nothing is asked from outside", async () => {
    expect(!seen.outside.length, [...new Set(seen.outside)].join(", "));
    // Without the page's own policy the app must refuse, too. The address does not exist, so nothing could be reached
    const errors = seen.errors.length;
    await page.send("Page.setBypassCSP", { enabled: true });
    await page.open("/studio");
    const status = new Promise((resolve) => page.on("Network.responseReceived", ({ response }) => response.url.includes("example.invalid") && resolve(response.status)));
    await page.run(() => fetch("https://example.invalid/", { mode: "no-cors" }).catch(() => null));
    const answer = await Promise.race([status, sleep(3000)]);
    await page.run(() => void window.open("https://example.invalid/window"));
    await page.run(() => void (location.href = "https://example.invalid/page"));
    await sleep(500);
    const place = await page.run(() => location.href);
    await page.send("Page.setBypassCSP", { enabled: false });
    seen.errors.length = errors;
    expect(answer === 403, `the app answered ${answer} instead of 403`);
    expect(place === "https://0.0.0.1/studio", `the window went to ${place}`);
    return "and a request, a new window and a page from outside are refused";
  });

  await step("no error in the page", async () => expect(!seen.errors.length, [...new Set(seen.errors)].join("\n        ")));
}

/** The person leaves the app and comes back. `hide` and `show` do what the system's own buttons do. */
export async function checkHiding({ page, step, hide, show }) {
  await step("out of sight it stops listening, and goes on by itself", async () => {
    await page.open("/studio/audio-dunes");
    await page.run(() => {
      window.states = [];
      window.addEventListener("HybridWebViewMessageReceived", ({ detail }) => {
        const m = JSON.parse(detail.message);
        if (m.t === "mic.state") window.states.push([m.state, m.why].filter(Boolean).join(" "));
      });
    });
    await page.click("Microphone");
    await page.until(() => window.states.at(-1) === "on", "listening");
    await hide();
    await page.until(() => window.states.at(-1) === "paused hidden", "the pause while it cannot be seen");
    await show();
    await page.until(() => window.states.at(-1) === "on", "listening again");
    return (await page.run(() => window.states)).join(", ");
  });
}

/** Ends the program behind the page. Afterwards `page` is of no use. */
export async function checkCrash({ page: old, port, step }) {
  await step("a page whose program crashed is opened again", async () => {
    old.send("Page.crash").catch(() => {}); // never answers
    const page = await connect(port, { after: old });
    await page.until(() => document.querySelector(".studio-nav a"), "the first page");
    await page.open("/studio/audio-dunes");
    await page.click("Microphone");
    await page.until(() => [...document.querySelectorAll("dd")].some((dd) => dd.textContent.trim() === "open"), "listening");
    page.close();
  });
}

/** The second part, with BH_TONE=signal: the app's spectra against the ones fft.c made. */
export async function checkSignal({ page, step }) {
  await step("the test signal gives the recorded spectra", async () => {
    const recorded = new Float32Array(new Uint8Array(readFileSync(RECORDED)).buffer);
    const count = recorded.length / 257;
    await page.open("/studio/audio-dunes");
    // The graphics driver may need a second for the first picture. The signal's bright part would be over by then, and
    // the panel, which is new twice a second, would never show its treble
    await page.until(() => document.querySelector(".canvas-wrap canvas")?.width > 0 && !document.querySelector(".canvas-loading"), "the dunes");
    await sleep(1500);
    await page.run(keepSpectra);
    await page.run(keepLevels);
    await page.click("Microphone");
    await page.until((n) => window.spectra.reduce((sum, m) => sum + m.count, 0) >= n, "all spectra", undefined, count);
    const got = await page.run(() => window.spectra);
    let next = 0;
    let worst = 0;
    for (const m of got) {
      expect(m.first === next, `spectrum ${next} is missing`);
      const values = floats(m.data);
      for (let i = 0; i < values.length && next * 257 + i < recorded.length; i++) {
        const right = recorded[next * 257 + i];
        const share = Math.abs(values[i] - right) / (1e-4 + 1e-6 * right);
        worst = Math.max(worst, share);
        expect(share <= 1, `spectrum ${next + Math.floor(i / 257)}, value ${i % 257}: ${values[i]} instead of ${right}`);
      }
      next += m.count;
    }
    return `${count} spectra, the largest difference is ${(worst * 100).toFixed(1)}% of what is allowed`;
  });

  // A steady tone from the start is background for the studio, so only this signal, which changes, moves the levels that drive the pictures
  await step("the test signal is heard as sound", async () => {
    await sleep(1000);
    const highest = await page.run(() => window.levels);
    for (const name of ["bass", "mid", "treble"]) expect(highest[name] > 0.2, `${name} reached only ${highest[name]}`);
    return `highest levels ${JSON.stringify(highest)}`;
  });
}
