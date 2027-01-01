// The Wiki (specs/010-studio-library-wiki, Story 2, contracts/wiki-page.md): a list of everything that is explained, and
// a page for each. Texts come from ../wiki/, names, limits and defaults from the visualization's module.
import { useCallback, useEffect, useState } from "react";
import { useNav } from "../../Root.jsx";
import { CATEGORIES, findEntry, SOUND_CATEGORY } from "../catalog.js";
import CatalogCard from "../components/CatalogCard.jsx";
import { addressOf, sectionOf, wikiAddressOf } from "../core/addresses.js";
import { applyPreset, defaultsOf } from "../core/knobs.js";
import { follow } from "../core/links.js";
import { encodeConfig } from "../core/shareLink.js";
import { WIKI } from "../wiki/index.js";
import { KEYS, LISTENING, presetsOf, settingsOf } from "../wiki/shared.js";

const SECTION_NAME = { studio: "Studio", library: "Library" };

/** `id`: the page, or null for the list. */
export default function WikiPage({ id }) {
  const page = WIKI.find((w) => w.id === id);
  return page ? <Explanation key={id} page={page} /> : <WikiList unknown={Boolean(id)} />;
}

function WikiList({ unknown }) {
  const { navigate } = useNav();
  const open = useCallback((id) => navigate(wikiAddressOf(findEntry(id))), [navigate]);
  return (
    <>
      {unknown && (
        <p className="studio-notice" role="status">
          That page doesn't exist. Pick one from the Wiki.
        </p>
      )}
      <div className="wiki-head">
        <h2>Wiki</h2>
        <p>How each visualization works, what to look for, and what every setting does.</p>
      </div>
      {CATEGORIES.map((c) => (
        <section key={c.id} className="catalog-section" aria-labelledby={`wiki-${c.id}`}>
          <div className="catalog-section-head">
            <h3 id={`wiki-${c.id}`}>{c.name}</h3>
          </div>
          <ul className="cards">
            {WIKI.filter((w) => w.entry.category === c.id).map(({ entry }) => (
              <li key={entry.id}>
                <CatalogCard entry={entry} href={wikiAddressOf(entry)} onOpen={open} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** The address of a visualization with the settings of a preset, as a share link would carry them. */
async function presetAddress(entry, module, id) {
  const { values, input, view } = applyPreset(module, id);
  const r = await encodeConfig(module, { ...defaultsOf(module), values, input: input ?? null, view: view ?? null, presetId: id });
  return addressOf(entry, r.ok ? r : {});
}

function Explanation({ page: { entry, load } }) {
  const { hash, navigate } = useNav();
  const [text, setText] = useState(null);
  const [module, setModule] = useState(null);
  const [links, setLinks] = useState({}); // preset id → address
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    load().then((t) => current && setText(t), () => current && setFailed(true));
    // Only for the names, limits and defaults: no instance is created. Without it the texts still show.
    entry.load().then(
      async ({ default: m }) => {
        if (!current) return;
        setModule(m);
        const made = await Promise.all(m.presets.map(async (p) => [p.id, await presetAddress(entry, m, p.id)]));
        if (current) setLinks(Object.fromEntries(made));
      },
      () => {}
    );
    return () => {
      current = false;
    };
  }, [entry, load]);

  // An address with a part ("#settings") shows that part as soon as everything above it is there.
  const ready = Boolean(text && module);
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [ready, hash]);

  const sound = entry.category === SOUND_CATEGORY;
  const settings = ready ? settingsOf(module, text) : [];
  const presets = ready ? presetsOf(module, text) : [];
  return (
    <article className="wiki-page">
      <div className="viewer-toolbar">
        <a className="btn btn-quiet back-btn" href="/wiki" onClick={follow(navigate, "/wiki")}>
          ← Wiki
        </a>
        <h2>{entry.name}</h2>
      </div>
      <div className="wiki-body">
        <figure className="wiki-figure">
          <img src={`/thumbs/${entry.id}.webp`} alt={`A sample picture of ${entry.name}`} width={320} height={240} />
          <a className="btn btn-primary" href={addressOf(entry)} onClick={follow(navigate, addressOf(entry))}>
            Open in the {SECTION_NAME[sectionOf(entry)]}
          </a>
        </figure>
        <div className="wiki-text">
          {failed && (
            <p className="studio-notice" role="alert">
              This page couldn't load. Check the connection and open it again.
            </p>
          )}
          {!text && !failed && <p className="studio-loading">Loading…</p>}
          {text && (
            <>
              <Part id="idea" title="The idea">
                <Paragraphs texts={text.idea} />
              </Part>
              <Part id="look" title="What to look for">
                <p>{text.look}</p>
              </Part>
              <Part id="try" title="Try this">
                <ul>
                  {text.tryThis.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </Part>
              {(text.controls || module?.animated) && (
                <Part id="controls" title="Controls">
                  <ul>
                    {[...(text.controls ?? []), ...(module?.animated ? [KEYS] : [])].map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </Part>
              )}
              {sound && (
                <Part id="listening" title="Listening">
                  <dl className="wiki-list">
                    {LISTENING.map(([what, t]) => (
                      <Term key={what} name={what} text={t} />
                    ))}
                  </dl>
                </Part>
              )}
              {settings.length > 0 && (
                <Part id="settings" title="Settings">
                  <dl className="wiki-list">
                    {settings.map((s) => (
                      <Term key={s.key} name={s.name} detail={s.limits} text={s.text} />
                    ))}
                  </dl>
                </Part>
              )}
              {presets.length > 0 && (
                <Part id="presets" title="Presets">
                  <dl className="wiki-list">
                    {presets.map((p) => {
                      const to = links[p.id] ?? addressOf(entry);
                      const name = (
                        <a href={to} onClick={follow(navigate, to)}>
                          {p.name}
                        </a>
                      );
                      return <Term key={p.id} name={name} text={p.text} />;
                    })}
                  </dl>
                </Part>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function Part({ id, title, children }) {
  return (
    <section id={id} className="wiki-part">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

const Paragraphs = ({ texts }) => texts.map((t) => <p key={t}>{t}</p>);

function Term({ name, detail, text }) {
  return (
    <>
      <dt>
        <span className="wiki-name">{name}</span>
        {detail && <span className="wiki-limits">{detail}</span>}
      </dt>
      <dd>{text}</dd>
    </>
  );
}
