export default {
  idea: [
    "This is a fluid with colored ink in it. At every moment the ink and the motion itself are carried along by the flow, so a push turns into swirls that stretch, fold and mix.",
    "The simulation follows simplified Navier–Stokes equations, the ones that describe water and air. After each move it works out the pressure, which keeps the fluid from piling up in one place and leaving gaps in another. All of this runs on the graphics card, for every point of the picture at once.",
  ],
  look: "Where two streams meet, pairs of swirls turn in opposite directions. Ink thins out along the edges of the flow into fine threads.",
  tryThis: [
    "Drag fast, then slowly: a faster drag pushes harder.",
    "Set curl to 0 and then to 50. Without it small swirls smooth away; with much of it the fluid boils.",
    "Set the density dissipation to its lowest value and stir one corner for a while.",
    "On a touch screen, use several fingers. Each one stirs on its own.",
  ],
  controls: ["Drag to push the fluid and add ink. A faster drag pushes harder.", "Burst (B) adds several splashes at once, and Clear (C) empties the picture."],
  settings: {
    pressureIterations: "How carefully the pressure is worked out. More spread the fluid more evenly and cost more work for each picture.",
    pressure: "How much of the last pressure is kept as a start for the next one.",
    curl: "Keeps small swirls alive instead of letting them smooth away.",
    splatRadius: "How wide the stroke of ink is.",
    splatForce: "How hard a drag pushes the fluid.",
    velocityDissipation: "How quickly the motion calms down. At 0 it goes on for a long time.",
    densityDissipation: "How quickly the ink fades. Low values leave long trails, high ones short bursts.",
    quality: "How fine the grid of the fluid is. Auto starts at Medium and changes to Low when the picture stutters.",
    palette: "The colors of the ink. Every stroke takes the next one.",
  },
  presets: {
    "lingering-ink": "Motion and ink stay for a long time, like ink in still water.",
    "quick-splashes": "Everything calms down and fades within moments.",
    turbulent: "Hard pushes and much curl: the fluid breaks up into many small swirls.",
  },
};
