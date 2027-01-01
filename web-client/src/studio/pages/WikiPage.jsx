// The Wiki (specs/010-studio-library-wiki, Story 2, contracts/wiki-page.md): a list of everything that is explained, and
// a page for each. Texts come from ../wiki/, names, limits and defaults from the visualization's module.
import { Fragment, useCallback, useEffect, useState } from "react";
import { useNav } from "../../Root.jsx";
import { CATALOG, CATEGORIES, findEntry, SOUND_CATEGORY } from "../catalog.js";
import CatalogCard from "../components/CatalogCard.jsx";
import { addressOf, sectionOf, wikiAddressOf } from "../core/addresses.js";
import { applyPreset, defaultsOf } from "../core/knobs.js";
import { follow } from "../core/links.js";
import { encodeConfig } from "../core/shareLink.js";
import { WIKI } from "../wiki/index.js";
import { KEYS, LISTENING, MOVES, presetsOf, settingsOf, withSound } from "../wiki/shared.js";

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

/** The module of an entry and the addresses of its presets, as soon as they are there. No instance is created. */
function useVisualization(entry) {
  const [found, setFound] = useState({ module: null, links: {} });
  useEffect(() => {
    if (!entry) return undefined;
    let current = true;
    entry.load().then(
      async ({ default: module }) => {
        if (current) setFound({ module, links: {} });
        const links = await Promise.all(module.presets.map(async (p) => [p.id, await presetAddress(entry, module, p.id)]));
        if (current) setFound({ module, links: Object.fromEntries(links) });
      },
      () => {} // without it the texts still show
    );
    return () => {
      current = false;
    };
  }, [entry]);
  return found;
}

function Explanation({ page: { entry, load } }) {
  const { hash, navigate } = useNav();
  const [text, setText] = useState(null);
  const [failed, setFailed] = useState(false);
  const soundEntry = CATALOG.find((e) => e.original === entry.id);
  const own = useVisualization(entry);
  const withMusic = useVisualization(soundEntry);

  useEffect(() => {
    let current = true;
    load().then((t) => current && setText(t), () => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [load]);

  // An address with a part ("#sound") shows that part as soon as everything above it is there.
  const ready = Boolean(text && own.module);
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [ready, hash]);

  const { module } = own;
  const listens = entry.category === SOUND_CATEGORY;
  return (
    <article className="wiki-page">
      <div className="viewer-toolbar">
        <a className="btn btn-quiet back-btn" href="/wiki" onClick={follow(navigate, "/wiki")}>
          ← Wiki
        </a>
        <h2>{entry.name}</h2>
      </div>
      <div className="wiki-body">
        <Picture entry={entry} />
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
              {listens && <Listening />}
              <Settings entry={entry} text={text} {...own} />
              {soundEntry && text.sound && (
                <section id="sound" className="wiki-part wiki-sound">
                  <h3>With sound</h3>
                  <Paragraphs texts={text.sound.idea} />
                  <Picture entry={soundEntry} />
                  <List terms={MOVES.map(([key, name]) => ({ key, name, text: text.sound.moves[key] }))} />
                  <Settings entry={soundEntry} text={withSound(text)} {...withMusic} Title="h4" prefix="sound-" />
                  <Listening Title="h4" />
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function Picture({ entry }) {
  const { navigate } = useNav();
  const to = addressOf(entry);
  const section = sectionOf(entry);
  return (
    <figure className="wiki-figure">
      <img src={`/thumbs/${entry.id}.webp`} alt={`A sample picture of ${entry.name}${entry.original ? " with sound" : ""}`} width={320} height={240} loading="lazy" />
      <a className="btn btn-primary" href={to} onClick={follow(navigate, to)}>
        Open in the {SECTION_NAME[section]}
      </a>
    </figure>
  );
}

/** Every setting and preset of a visualization, once its module is there. */
function Settings({ entry, module, links, text, Title, prefix = "" }) {
  const { navigate } = useNav();
  const settings = module ? settingsOf(module, text) : [];
  const presets = module ? presetsOf(module, text) : [];
  return (
    <>
      {settings.length > 0 && (
        <Part id={`${prefix}settings`} title="Settings" Title={Title}>
          <List terms={settings} />
        </Part>
      )}
      {presets.length > 0 && (
        <Part id={`${prefix}presets`} title="Presets" Title={Title}>
          <List
            terms={presets.map((p) => {
              const to = links[p.id] ?? addressOf(entry);
              const name = (
                <a href={to} onClick={follow(navigate, to)}>
                  {p.name}
                </a>
              );
              return { key: p.id, name, text: p.text };
            })}
          />
        </Part>
      )}
    </>
  );
}

const Listening = ({ Title }) => (
  <Part id="listening" title="Listening" Title={Title}>
    <List terms={LISTENING.map(([name, text]) => ({ key: name, name, text }))} />
  </Part>
);

function Part({ id, title, children, Title = "h3" }) {
  return (
    <section id={id} className="wiki-part">
      <Title>{title}</Title>
      {children}
    </section>
  );
}

const Paragraphs = ({ texts }) => texts.map((t) => <p key={t}>{t}</p>);

const List = ({ terms }) => (
  <dl className="wiki-list">
    {terms.map(({ key, name, limits, text }) => (
      <Fragment key={key}>
        <dt>
          <span className="wiki-name">{name}</span>
          {limits && <span className="wiki-limits">{limits}</span>}
        </dt>
        <dd>{text}</dd>
      </Fragment>
    ))}
  </dl>
);
