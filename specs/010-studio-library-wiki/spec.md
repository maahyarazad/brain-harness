# Feature Specification: One-canvas Studio, a Library and a Wiki

**Feature Branch**: `010-studio-library-wiki`

**Created**: 2027-01-01

**Status**: Planned, nothing built yet

**Input**, in the user's words: "This is new revamp to the whole application and project. Below is the list of new parts from the current project which should be added the Sync Audio Visual section: Phyllotaxis, Reaction–diffusion, Game of Life, Boids (keep the mode where mic is off and user can play with to Boids the shift to scare them), Times-table circle, Julia set, Lorenz attractor.

1. Move all the current parts from the Studio to the library section where we keep all the previous works
2. Move all the "How it works" sections to a new wiki path and show each parts in details there
3. There is only one canvas when Studio loads (move settings to the available space from How it works, and in the desktop view and when mouse hovers to the right side lets say allocate 200 px on the right side inside the canvas and load all the available Audio Visual as a image there so by default the studio runs the randomize visualization and when user hovers on"

## Assumptions, to be corrected by the user

The plan was shown with these four points. They were neither confirmed nor changed.

- **A1**: The message ends at "when user hovers on". Read as: on the right side, the pictures appear, and a click switches the canvas to that visualization.
- **A2**: The Library holds the 24 visualizations without sound, including the originals of the seven. The fluid, the dunes, the Kaleidoscope and Random are in the Studio only.
- **A3**: The seven become new sound versions. Their originals do not change, so saved visualizations and links keep their look.
- **A4**: With the microphone off, the fluid is an empty dark picture. Random therefore picks it only while it listens.

## User Scenarios & Testing

### User Story 1 - The Library (Priority: P1)

All visualizations without sound are in a section of their own, with search and categories as today. Every old link, saved visualization and exported file still opens.

**Why this priority**: the Studio's page can only become one canvas when the catalog has a place of its own.

**Independent Test**: open `/library`, search, open the Julia set, save it, copy its link. Open a link from before this change: same picture, same settings.

**Acceptance Scenarios**:

1. **Given** the website, **When** a visitor opens Library, **Then** 24 visualizations show in five categories, with search.
2. **Given** an old link `/studio/julia?c=…`, **When** it is opened, **Then** the Julia set opens in the Library with the link's settings, and Back does not return to the old address.
3. **Given** saved visualizations and an exported file from version 1.0.1, **When** they are opened or imported, **Then** all of them work.

### User Story 2 - The Wiki, and Settings in its place (Priority: P2)

Each visualization has a page that explains it in detail. In the viewers, Presets and Settings stand where "How it works" was.

**Why this priority**: it frees the space that the Studio's settings need.

**Independent Test**: open any visualization, press "How it works", and find every setting and preset explained; go back to the same visualization.

**Acceptance Scenarios**:

1. **Given** `/wiki`, **When** it opens, **Then** it lists 28 explanations with pictures.
2. **Given** a page, **When** it is read, **Then** it has the idea, what to try, every setting and every preset, and how to play with it if it is interactive.
3. **Given** a wide window, **When** a visualization opens, **Then** Presets and Settings are at the top of the side column.
4. **Given** an installed app without network, **When** the Wiki opens, **Then** it works the same.

### User Story 3 - Seven visualizations move with sound (Priority: P3)

Phyllotaxis, Reaction–diffusion, Game of Life, Boids, Times-table circle, Julia set and Lorenz attractor have sound versions in the Studio.

**Why this priority**: the one canvas is richer with ten pictures than with three, and each of the seven can be tried alone before.

**Independent Test**: open each one, play music: low, middle and bright sounds each move their own part. Stop the music: it is calm within 2 seconds and keeps moving slowly.

**Acceptance Scenarios**:

1. **Given** music beside the microphone, **When** one of the seven listens, **Then** it moves until the music ends.
2. **Given** Boids with the microphone off, **When** the pointer moves over the canvas, **Then** the flock follows it, and holding Shift scares the flock.
3. **Given** Boids with the microphone on, **When** the visitor does the same, **Then** it works the same, and beats scare the flock too.
4. **Given** the original Boids in the Library, **When** it is compared with version 1.0.1, **Then** nothing has changed.

### User Story 4 - One canvas in the Studio (Priority: P4)

The Studio opens with one canvas that plays Random. On a computer, moving the mouse to the right side shows the pictures of all sound visualizations; a click switches the canvas.

**Why this priority**: it is the heart of the revamp, and needs the other three.

**Independent Test**: open `/studio`, press Microphone, pick three pictures one after the other in full screen: full screen stays, the microphone keeps listening.

**Acceptance Scenarios**:

1. **Given** the website's first page, **When** it opens, **Then** one canvas plays Random at full width, and no cards show.
2. **Given** a mouse, **When** it rests in the right 200 px of the canvas, **Then** 11 pictures slide in. **When** it leaves them, **Then** they slide out.
3. **Given** the pictures, **When** one is clicked, **Then** the canvas shows that visualization, its settings stand beside it, and the address names it.
4. **Given** a phone, **When** the Studio opens, **Then** the pictures are a row under the canvas.
5. **Given** a running microphone, **When** another picture is picked, **Then** it goes on listening without a new question.

### User Story 5 - The apps, version 1.1.0 (Priority: P5)

The Windows app has all of this without network and is offered as version 1.1.0. Android follows with the user's signing key.

**Independent Test**: install the new package over the old one, switch the network off, and try Stories 1 to 4.

### Edge Cases

- A link to an unknown name in any of the three sections: the section opens with a short message.
- No WebGL 2: Random plays those that run without it (Phyllotaxis, and the processor versions). Only if none runs does it show the message.
- The microphone stops while Random shows the fluid: it changes to another one within 10 seconds.
- Recording while the mouse goes to the right side: the pictures stay closed, and no recording contains them.
- Dragging in the fluid or the Lorenz attractor to the right side: the pictures stay closed until the button is up.
- "Reduce motion": the Studio starts paused with a picture, as every visualization does today.
- An app left open on its first page must not keep a phone's screen on for ever.
- A laptop with touch and mouse: a small handle at the right edge opens the pictures by tap.

## Requirements

### Functional Requirements

**Library and addresses**

- **FR-001**: `/library` MUST show the 24 visualizations without sound with search, categories and counts, as the catalog does today.
- **FR-002**: `/library/<id>` MUST open one of them. New links, "Copy link" included, MUST use this address.
- **FR-003**: `/studio/<id>` of a Library visualization, `/studio?q=…` and `/studio?category=…` MUST lead to the Library, with settings and search, and without an extra step in the browser's history.
- **FR-004**: Saved visualizations, exported files and the addresses `/studio?view=mine`, `/studio?view=apps` and `/studio/saved/<id>` MUST keep working.
- **FR-005**: The header MUST show Studio, Library, Wiki, My visualizations and (website only) Get the app, mark the current one, and fit a 320 px wide window.
- **FR-006**: Every address, old ones included, MUST have its own title, text and picture for link previews.

**Wiki and viewers**

- **FR-007**: `/wiki` MUST list 28 pages, and `/wiki/<id>` MUST show one. A sound version's address MUST lead to the section "With sound" of the original's page.
- **FR-008**: A page MUST have the picture, the idea, what to try, every visible setting and every preset, the controls of interactive ones, and a link that opens the visualization.
- **FR-009**: Viewers MUST NOT show the explanation any more. They MUST link to the page, and interactive ones MUST show one line on how to play with them.
- **FR-010**: Presets and Settings MUST stand at the top of the side column. On phones they stay a panel that slides up.
- **FR-011**: The Wiki MUST work in the apps without network, and say correctly where the sound is analysed: on the server (website) or on the device (apps).

**Seven with sound**

- **FR-012**: The seven MUST be in the Studio as new entries. Their originals MUST NOT change.
- **FR-013**: They MUST follow the same rules for sound as the other four (`specs/009-sound-kaleidoscope-downloads/contracts/sound-detection.md`).
- **FR-014**: Without sound they MUST move slowly by themselves, and be back in that state within 2 seconds after a sound.
- **FR-015**: Low, middle and bright sounds MUST each move a part of their own (`contracts/sound-version.md`).
- **FR-016**: In Boids the pointer MUST attract the flock and Shift MUST scare it, with the microphone on or off.
- **FR-017**: Each MUST have the settings Sensitivity and the strength of low, middle and bright sounds, a palette, and the settings of its original that sound does not move.

**One canvas**

- **FR-018**: `/studio` MUST open with one canvas that plays Random at the full width of the page.
- **FR-019**: Random MUST choose from the other ten, change every 3 to 5 minutes, and pick the fluid only while it listens.
- **FR-020**: With a mouse, the 11 pictures MUST appear in the right 200 px of the canvas when it rests there, and on keyboard focus, in full screen too. Escape MUST close them.
- **FR-021**: Without a mouse, or in a narrow window, the pictures MUST be a row under the canvas that scrolls sideways.
- **FR-022**: Picking a picture MUST switch the canvas without leaving full screen, show the settings, and change the address, so that Back returns to the one before.
- **FR-023**: The microphone MUST keep listening while the visitor switches, chooses a preset or resets inside the Studio. It MUST stop when they leave the Studio.
- **FR-024**: The pictures MUST stay closed while the visitor drags or records, and MUST NOT be in any saved image or video.
- **FR-025**: The first page MUST load only Random and the visualization it starts with. The next one loads in the background.
- **FR-026**: In the apps, the screen MUST stay on only after the visitor has done something in the Studio.

**Apps**

- **FR-027**: The apps MUST have the same pages without network, without "Get the app", as version 1.1.0.
- **FR-028**: Before packages are published, the source of exactly that version MUST be public under the tag `v1.1.0` (GPL, because of FFTW).

### Key Entities

- **Section**: Studio (sound) or Library (without). It follows from the category.
- **Visualization**: as today; the seven sound versions are new ones that use an original.
- **Wiki page**: the explanation of one original, or of one of the four that were with sound from the start.

## Success Criteria

- **SC-001**: 100% of the addresses, saved records and export files of version 1.0.1 in the tests open the right visualization with the right settings.
- **SC-002**: Every visible setting and preset of all 35 visualizations is explained; a test fails when one is missing.
- **SC-003**: In each of the seven, with 30 s of music, the picture moves in each 5-second part; 2 s after the end it is at its calm values.
- **SC-004**: Each of the ten runs at 50 pictures a second or more on the user's computer at 1,200 × 900 with sound, and no fade drops below 25.
- **SC-005**: The first picture of `/studio` appears at most 1 second later than the catalog does today, on the same connection. At most 350 KB of scripts load before it (today 238 KB for the catalog).
- **SC-006**: A visitor switches between three visualizations in full screen without a new question for the microphone and without leaving full screen.
- **SC-007**: All web, graphics, C# and app checks pass.

## Out of scope

- Changing the originals, the detector of `specs/009`, or the server.
- The Mac and iPhone apps (`specs/008`, Phases 10 to 14). They get the same pages with their next build.
- Videos or moving pictures in the strip: the pictures are still images, as the user asked.
