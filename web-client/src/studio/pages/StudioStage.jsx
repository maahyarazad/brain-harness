// The Studio (specs/010-studio-library-wiki/contracts/studio-stage.md §1): one canvas for all visualizations with sound.
// It opens with Random; the pictures at its right side change what it shows. It stays while the address changes inside the
// Studio, so full screen and the microphone go on, and ends the microphone when the Studio is left.
import { useCallback, useEffect, useState } from "react";
import { findEntry, STUDIO } from "../catalog.js";
import { addressOf } from "../core/addresses.js";
import { createSharedAudio } from "../audio/sharedAudio.js";
import Viewer from "../components/Viewer.jsx";

const RANDOM = findEntry("audio-random");

/**
 * @param {object} o
 * @param {object} [o.entry] the visualization in the address; Random without one
 * @param {boolean} [o.unknown] the address names one that does not exist
 * @param {(address: string) => void} o.navigate
 * @param {object} o.viewer the rest of what the viewer needs, as for the Library's
 */
export default function StudioStage({ entry, unknown = false, navigate, ...viewer }) {
  const [audio] = useState(createSharedAudio);
  useEffect(() => () => audio.destroy(), [audio]);
  const onPick = useCallback((picked) => navigate(picked === RANDOM ? "/studio" : addressOf(picked)), [navigate]);
  return (
    <>
      {unknown && (
        <p className="studio-notice" role="status">
          That visualization doesn't exist. Pick one at the picture's right side or below it.
        </p>
      )}
      <Viewer {...viewer} entry={entry ?? RANDOM} audio={audio} pictures={STUDIO} onPick={onPick} quiet />
    </>
  );
}
