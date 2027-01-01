// One-color icons for the studio's buttons, drawn in the text color. Decorative: every button keeps its words, so
// the icon is hidden from assistive technology.

const PATHS = {
  play: <path d="M6.5 4.6v10.8a.6.6 0 0 0 .9.5l8.4-5.4a.6.6 0 0 0 0-1L7.4 4.1a.6.6 0 0 0-.9.5Z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="5.5" y="4.5" width="3" height="11" rx=".8" fill="currentColor" stroke="none" />
      <rect x="11.5" y="4.5" width="3" height="11" rx=".8" fill="currentColor" stroke="none" />
    </>
  ),
  step: (
    <>
      <path d="M5 5.2v9.6a.5.5 0 0 0 .8.4l6.6-4.8a.5.5 0 0 0 0-.8L5.8 4.8a.5.5 0 0 0-.8.4Z" fill="currentColor" stroke="none" />
      <path d="M15 5v10" />
    </>
  ),
  restart: (
    <>
      <path d="M4.6 10a5.4 5.4 0 1 0 1.7-3.9" />
      <path d="M4.5 3.8v3.4h3.4" />
    </>
  ),
  link: (
    <>
      <path d="M8.4 11.6a3.2 3.2 0 0 0 4.6 0l2.6-2.6A3.2 3.2 0 0 0 11 4.4l-.9.9" />
      <path d="M11.6 8.4a3.2 3.2 0 0 0-4.6 0L4.4 11A3.2 3.2 0 0 0 9 15.6l.9-.9" />
    </>
  ),
  image: (
    <>
      <path d="M10 3.5v8.5" />
      <path d="M6.3 8.6 10 12.3l3.7-3.7" />
      <path d="M4 15.5h12" />
    </>
  ),
  settings: (
    <>
      <path d="M3.5 6.5h7M14.5 6.5h2M3.5 13.5h2M9.5 13.5h7" />
      <circle cx="12.5" cy="6.5" r="2" />
      <circle cx="7.5" cy="13.5" r="2" />
    </>
  ),
  help: (
    <>
      <circle cx="10" cy="10" r="6.8" />
      <path d="M8 8.1a2 2 0 1 1 2.9 1.8c-.6.3-.9.7-.9 1.3" />
      <path d="M10 13.6v.1" />
    </>
  ),
  record: <circle cx="10" cy="10" r="4.5" fill="currentColor" stroke="none" />,
};

export default function Icon({ name, size = 16 }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
