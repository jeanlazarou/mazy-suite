# Massembler - Multi-Track Audio Sequencer

A web-based multi-track audio sequencer that allows you to upload audio files, create clips from selected portions, and arrange them across multiple tracks with full playback control, project management, and audio export capabilities.

**▶ [Try it live](https://jeanlazarou.github.io/mazy-suite/massembler/)** — part of the [Mazy Suite](https://jeanlazarou.github.io/mazy-suite/). Everything runs in the browser; no audio is uploaded anywhere, unless you connect a [server of your own](#vocals-drums-and-bass-the-optional-server).

![The clip library, its audio files above the clips, beside a four-track arrangement playing inside a loop: every clip shows its waveform, three clips across three tracks share an orange border and link badge marking them as one group, clips carry Cathedral, Telephone, Distant, Lo-fi and Deep effect badges, a repeated Piano clip trails its phantom copies, a green loop region spans the ruler from 6.3 s to 16.4 s, two tracks are panned left and right, and the level meter beside the master knob is lit](docs/screenshots/main-view.png)

## 🎉 Major Features

### Core Editing Features
- **Audio File Upload**: Any format the browser can decode (WAV, MP3, M4A, FLAC…), via Material UI Speed Dial
- **Waveform Editor**: The one place clips are made, opened from a file in the
  library's Audio Files list
  - Drag to select a region; drag an edge, or the middle, to adjust it. A
    stray click leaves the selection alone
  - **Listen while you cut**: Space plays and stops the selection, with a
    playhead; **Loop** repeats it and follows its edges as you move them, so
    the cut points can be heard while they are placed
  - Zoom with the wheel around the pointer, pan with a sideways swipe or
    Shift+drag; close up, the waveform is drawn from the samples themselves
  - Regions already made into clips show behind the waveform
  - Stays open after **Create Clip**, ready for the next clip from the same file
- **Analysis Layers**: The Waveform Editor listens to the file and shows what it
  finds as lanes under the waveform, to help find the parts worth a clip
  - Sections, loudness, tempo, busy / sparse, percussive / tonal, dark / bright
    and key; the **Layers** panel shows or hides each one, and remembers it
  - Click a region to select it, Shift+click to add it to the selection
  - Vocals, drums, bass and other instruments too, when you run the optional
    [massembler_server](../massembler_server/)
  - Without that server it all runs in the browser: nothing is uploaded. See
    [Find Parts with the Layers](#2a-find-parts-with-the-layers)
- **Clip Library**: Create and manage audio clips from uploaded files (collapsible sidebar)
  - The ▶ button on a clip plays it on its own, to find the one you want;
    one plays at a time
- **Editable Clips**: Clips are not write-once
  - A clip nothing references can have its region and name changed
  - A clip already placed on a track has its region locked (changing it would
    shift audio arranged on the timeline) and only its name can change
  - The library row shows how many track clips use it
- **Duplicate Clips**: Copy a clip's region into a new library entry, named
  `<name> copy`, as a starting point for a variation. Track placements stay
  with the original.
- **Multi-Track Timeline**: Arrange clips across multiple tracks
  - Each clip block shows its waveform - the stretch it actually plays,
    mirrored when reversed
- **Drag & Drop**:
  - Easy placement of clips from library to tracks
  - Drag to reposition clips within tracks
  - Drag clips between different tracks
  - Custom drag preview showing clip appearance
- **Snap**: While dragging, resizing or dropping a clip, an edge that comes
  within a few pixels of another clip's edge (on any track), the playhead or
  the start is pulled onto it, and a guide line shows where
  - Clips can be butted exactly edge to edge, with no gap and no overlap
  - Toggle it with the **Snap** checkbox next to the zoom slider; the setting
    is remembered

### Advanced Editing
- **Split**: **S** (or **Split** in the clip panel) cuts the selected clips in
  two at the playhead; each part keeps its own audio, effect and volume, the
  fade-in staying with the first and the fade-out going to the second
- **Duplicate and copy**:
  - **Alt-drag** a clip to drag a copy away, leaving the original in place
    (a linked group is copied whole, as a new group)
  - **⌘D / Ctrl+D** places a copy straight after the selection; press it again
    to keep going
  - **⌘C / ⌘V** copy the selection and paste it at the playhead, each clip on
    the track it came from
- **Delete** (or Backspace) deletes the selected clips; **Escape** clears the
  selection
- **Clip volume**: A knob in the clip panel, from silent up to 200%; the clip's
  waveform on the timeline grows and shrinks with it
- **Crossfades at joins**: Put a clip right where another ends (Snap makes them
  touch) and give it a crossfade length in its panel. Centred on the join, the
  earlier clip plays on past its end while fading out and the later one starts
  early while fading in, each borrowing audio from beyond its own cut - the
  clips themselves never overlap. Equal-power curves keep the level steady
  across the join; an X on the timeline marks it
  - Where there is less audio beyond a cut than asked for, the crossfade is
    shortened to fit, and the panel says how long it really is
  - The setting stays with the clip when the two part, and works again when
    they touch
- **Clip Resizing**: Adjust clip length by dragging left or right edges
  - Each clip instance can be trimmed independently
  - Left edge resize moves the clip position for intuitive editing
- **Repeat Functionality**: Mark clips to repeat with configurable repeat count
  - Visual phantom clips show where repetitions will play
  - Can be disabled by setting count to 1
  - Repetitions count as part of what the clip occupies: a move or a stretch is
    refused when the *last* repetition would run into the next clip, not the
    first. Repeats are never dropped to make something fit — shortening a clip
    is a resize, and stays something you ask for
- **Linked Clips**: Tie clips that belong together into a group, across any tracks
  - Moving one moves the group, every relative position intact. It travels as
    one or not at all, so a member with nowhere to land blocks the whole drag
  - Resizing behaves like a plunger: the dragged edge carries along each
    member's edge it runs into, and leaves alone the ones it never reaches.
    Growing an edge therefore disturbs nobody — it only moves away from them
  - A carried repeating clip counts as one long clip: it gives up whole
    repetitions first, and only once the last one is gone does its trim move
  - The gesture halts before any member is squeezed below its minimum length,
    rather than letting the group quietly come apart
  - Each group wears its own colour and a chain badge carrying its size
  - Deleting a linked clip deletes its group; **Unlink** rescues a member first
- **Fades**: Per-clip fade in/out, draggable directly on the clip's waveform
  - Starting playback inside a fade picks it up at the right level
  - Fades longer than half the clip meet in a peak rather than jumping
- **Clip Effects**: One-click treatments applied per track clip, no parameters to tune
  - **Reverse** — plays the clip backwards
  - **Underwater** — muffled, slowly wobbling
  - **Telephone** — thin, bandlimited, slightly crunchy
  - **Cathedral** — long reverberant tail
  - **Distant** — dulled and set back, as if through a wall
  - **Tremolo** — level pulsing at a steady rate
  - **Lo-fi** — coarsely quantised and dulled
  - **Deep** — slowed down and pitched below the original
  - Playback and export share one implementation, so the exported WAV matches
    what you hear; reverb tails are given room rather than being cut off
- **Undo/Redo**: Every change to the arrangement can be undone, 100 steps deep:
  - Audio files: uploading, and removing - with every clip made from the file
  - Library clips: creating, editing, duplicating, deleting
  - Track clips: placing, moving, resizing, fades, effects, repeats, linking, deleting
  - Tracks: adding, removing, renaming, volume, mute, solo
  - A drag is one step, however many clips it carried; so is a burst of
    edits to one control, like turning a knob or typing a name
  - Keyboard shortcuts (Ctrl+Z / Cmd+Z for undo, Ctrl+Shift+Z / Cmd+Shift+Z for redo)

### Track Controls
- **Volume Knob**: Rotary control with an arc and centred value
  - Drag up/down to turn it — grabbing it never jumps the value
  - Mouse wheel, and arrow / Page / Home / End keys when focused
  - Hold `Shift` for fine adjustment, double-click to restore the default
- **Pan Knob**: Places the track from left (L100) through the centre (C) to
  right (R100); double-click centres it
- **Mute/Unmute**: Toggle with visual icons (speaker with/without X)
- **Solo**: Hear only the tracks you are working on
  - Additive: solo as many tracks as you like and hear that group together
  - Tracks silenced by someone else's solo are dimmed, so a quiet track never
    looks like a broken one
  - Mute wins over solo, so soloing a group never resurrects a track you had
    deliberately taken out
  - Applies to Export Mix too: what you hear is what gets rendered
- **Add/Remove Tracks**: Flexible track management
- **Reorder Tracks**: Drag the grip beside a track's name up or down
- **Rename Tracks**: Click track name to edit

### Playback
- **Play, Pause, Stop**: Full playback controls
- **Playhead**: A line across the ruler and every track showing where playback
  has reached
- **Follow Playhead**: Optionally scrolls the timeline to keep the playhead in
  view, jumping a page at a time so waveforms stay readable
  - Scrolling by hand while playing turns following off, so it never fights you
  - Disabled, and marked *(not needed)*, while the whole arrangement already
    fits on screen
- **Timeline Scrubbing**: Jump to any position, from the seek bar or by
  clicking or dragging along the ruler
- **Space** plays and pauses (except while typing in a field)
- **Loop**: Shift-drag on the ruler to mark a region (it snaps like a clip
  edge); playback then goes round it without a gap until you switch looping
  off with the **Loop** button or **L**. Shift-click the ruler to clear the
  region. Export ignores the loop
- **Master**: A master volume knob for the whole mix, and a level meter (left
  and right) whose light stays red once the output has clipped - click it to
  reset. The master volume is saved with the project and applies to the export
- **Edits heard while playing**: Volume, pan, mute and solo take effect at once;
  moving, trimming or changing clips is picked up as soon as you pause or let
  go, without stopping playback
- **Real-time Progress**: Visual playback position display
- **Timeline Zoom**: Adjust scale for precision editing

### Project Management
- **Export Mix** 🎵: Render all tracks to a single WAV file
  - Uses `OfflineAudioContext` for offline rendering
  - The same mix as playback: track volumes, pans, mute and solo, clip
    volumes, and the master volume
  - Handles clip trimming and repeats correctly
  - A mix loud enough to clip is turned down as a whole, to just under full
    scale, and a message says by how much; one that fits is left untouched
  - Shows real-time progress during export
  - Downloads as `[ProjectName]-mix.wav`

- **Save Project** 💾: Save complete project as `.mass` file (ZIP format)
  - Contains `project.json` with all state (tracks, clips, positions, trim values, volumes, etc.)
  - Includes `audio/` folder holding each file **in its original encoding**
  - An MP3-sourced project stays MP3-sized instead of being re-encoded to PCM
  - Progress indicator during save
  - Downloads as `[ProjectName].mass`

- **Optimize Project** 🗜️: Trim audio down to the regions clips actually use
  - Lists every audio file with exact byte counts, ranked by absolute saving
  - Sizes are computed, not estimated: the archive stores uncompressed PCM
  - Savings can be **negative** — re-encoding a trimmed compressed file to PCM
    often costs more than it saves, so those are flagged and never preselected
  - Unused audio files are dropped entirely
  - Keeps a margin around each region so clip edges stay resizable; an edge
    stops at its region's end rather than running on into another part of
    the recording
  - Writes a copy; the project you have open is left untouched
  - **Relink** points an optimized file back at its original recording, expanding
    every clip time back as it goes

- **Load Project** 📂: Load `.mass` files and completely restore state
  - Extracts and decodes all audio files
  - Restores tracks, clips, trim values, positions, repeats, etc.
  - Progress indicator during load
  - Everything works exactly as it did before save
  - Projects saved by earlier versions open too

- **Autosave**: The open project is kept in the browser as you work
  - Stored a second after each change, audio included; each audio file is
    written once, in its original encoding
  - On the next visit, offers to pick up where you left off or start fresh
  - Closing the tab only warns when the latest changes are not stored yet
  - One project per browser: with two tabs open, the last one changed is kept
  - A safety net, not a replacement for Save Project - clearing the browser's
    site data clears it too

### UI/UX Features
- **Material UI Speed Dial**: Beautiful floating action button (bottom-right) with:
  - 📄 New Project (asks first when the open one has work in it)
  - 📁 Upload Audio - or drop audio files anywhere on the window; dropping a
    `.mass` file opens it
  - 📂 Load Project (⌘O / Ctrl+O)
  - 💾 Save Project (⌘S / Ctrl+S)
  - 🗜️ Optimize Project
  - 🎵 Export Mix
- **Guided Tour**: Walks through the app step by step, the way the player's
  tour does. It starts by itself on a first visit, and the **?** button next
  to Undo/Redo replays it any time
- **Collapsible Clip Library**: Hide the whole sidebar down to a narrow rail
  when you are arranging rather than defining clips, giving the timeline the
  space back. The rail keeps the clip count in view and reopens on a click.
- **Audio Files list**: Each file opens the Waveform Editor; its trash button
  removes it, along with the clips made from it and their place on the
  timeline (one Undo brings them all back). Collapsible to save space
- **Editable Project Name**: Click title in header to rename project
- **Version in the header**: Shows which build is running, so a stale cached
  page is easy to spot
- **Progress Indicators**: All long-running operations show progress bars with percentages
- **Toast Notifications**: Failures and confirmations appear as dismissible toasts
  rather than blocking browser dialogs; failures stay until dismissed so their
  detail can be read

## Getting Started

### Prerequisites

- Node.js (v18 or higher recommended)
- pnpm (the suite uses pnpm workspaces)

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd massembler
```

2. Install dependencies:
```bash
pnpm install
```

3. Start the development server:
```bash
pnpm dev
```

4. Open your browser and navigate to `http://localhost:5173`

5. Run the tests (Vitest, no browser needed):
```bash
pnpm test
```

## 🎮 How to Use

New here? The tour starts by itself on your first visit; the **?** button at
the top right replays it.

### 1. Upload Audio Files

Drop audio files anywhere on the window, or click the **Speed Dial** button (the
blue **+** at the bottom-right) → **Upload Audio** → select one or more audio
files. They appear in the library's **Audio Files** list. (Dropping a `.mass`
file opens that project instead.)

**New Project** in the same Speed Dial starts over with one empty track; it
asks first when the open project has work in it.

### 2. Create Clips

1. Click a file in the library's **Audio Files** list: the Waveform Editor opens on it
2. Drag across the waveform to select a region, or click one in the layers
   under it (the **Layers** panel chooses which are shown)
3. Press **Space** to hear it. Tick **Loop** to keep it repeating, then drag
   the green edges (or the middle, to slide the whole region) until the cut
   points sound right - the loop follows them as they move
4. Zoom in with the wheel where you need precision; swipe sideways or
   Shift+drag to pan
5. Type a name and press **Enter** (or click **Create Clip**)
6. The editor stays open, the new clip shown in grey behind the waveform:
   select the next region, or click **Done**

Once your clips are defined, collapse the library with the **«** button in its
header — it shrinks to a rail on the left and hands the width to the timeline.
Click the rail to bring it back.

### 2a. Find Parts with the Layers

![The Waveform Editor on the demo song Against Myself, all seven analysis layers shown as coloured lanes under the waveform: sections lettered A B C B A D E F, loudness, a single 120 BPM tempo, busy or sparse, percussive or tonal, dark or bright, and key. The second A section is selected, and the Layers panel on the right lists each layer with an eye button](docs/screenshots/analysis-layers.png)

*"Against Myself", from the suite's [demo album](../examples/): one click on the
second **A** selected the part that sounds like the intro.*

The editor listens to a file when you open it, which takes a few seconds. Each
layer then cuts the file into regions:

| Layer | What it shows |
|---|---|
| **Sections** | Parts that sound alike share a letter |
| **Loudness** | Silent, quiet, medium or loud, against the file's loud parts |
| **Tempo** | Beats per minute, with a tick on each beat once zoomed in |
| **Busy / sparse** | How many notes or hits a second, against the file's usual rate |
| **Percussive / tonal** | Mostly hits, mostly held notes, or a mix |
| **Dark / bright** | The tone, against the rest of the file |
| **Key** | The musical key, where one stands out |

- The eye buttons in the **Layers** panel show and hide the lanes. Your choice
  is kept for next time
- Hover over a region to see it on the waveform, with its times and details
- Click a region to select it, or Shift+click to stretch the selection to it.
  Then adjust the edges and create the clip as usual

Take them as hints and check by ear. Sections and keys are estimates, the key
most of all, and a tempo may read as half or double the one you feel. The layers
are not saved with the project: the file is listened to again the next time you
open the app.

#### Vocals, Drums and Bass: the Optional Server

Telling a voice from a guitar takes more than a browser can do well. If you run
[massembler_server](../massembler_server/) on your computer, the editor gains
four more layers: **Vocals**, **Drums**, **Bass** and **Other instruments**.

1. Start the server: `uv run massembler_server` in its folder
2. At the bottom of the **Layers** panel, click **Vocals, drums…: set a server**
   and connect to `http://localhost:8770`
3. Switch on the layers you want

The **Tempo** layer then follows the server's beats, with a taller tick on the
first beat of each bar. The song is only sent once one of the four layers is on,
and only to the address you gave. **Change**, then **Remove**, takes the server
and its layers away again.

### 2b. Edit a Clip

Click **Duplicate** on a clip to copy its region into a new library entry —
useful as a starting point when you want a variation on a region you already
found. The copy is independent: it can be edited freely, and the original keeps
its track placements.

Click **Edit** on any clip in the library. If nothing references the clip yet you
can change its region and its name. Once it has been placed on a track the region
is locked — changing it would move audio already arranged on the timeline — and
only the name can be edited. The row tells you which case applies.

### 3. Arrange Clips on Tracks

1. Drag a clip from the library onto a track
2. Drop it at the desired position on the timeline
3. **Reposition**: Drag clip blocks left or right to move them. With **Snap**
   on, an edge near another clip's edge or the playhead lands exactly on it -
   an amber line shows where
4. **Move Between Tracks**: Drag clips up or down to different tracks
5. **Resize Clips**: Hover over clip edges and drag left/right edge to adjust trim
   - Each instance can be resized independently
   - Left edge resize moves the clip position for intuitive editing
6. Click a clip block to open its properties panel below the timeline:
   - Turn its **volume** up or down
   - Pick a one-click **effect** (reverse, underwater, cathedral, …)
   - Set fade in/out, either numerically or by dragging the green/red handles
     on the clip's waveform
   - Crossfade with the clip just before it, when the two touch
   - Toggle repeat on/off and adjust the repeat count (set to 1 to disable)
   - **Split** it at the playhead (**S**), **Duplicate** it (**⌘D**), or
     delete it from the track (**Delete**)
   - Alt-drag a clip to place a copy anywhere; ⌘C / ⌘V copy and paste at the
     playhead

   Clips carrying an effect show a badge on the timeline block.

7. **Link clips that belong together**: click one clip, then ⌘-click (Ctrl-click
   on Windows and Linux) each of the others — on any track, including the same
   one — and press **Link** in the properties panel. The group gets a colour of
   its own and a chain badge showing how many clips are in it.
   - Drag any member and the whole group follows, spacing unchanged
   - Trim any member and the edge you drag carries along the members' edges it
     reaches on the way. Ones it never reaches, including anything reaching
     further out than the clip you are dragging, stay exactly as they are
   - Growing an edge is always free: it moves away from the others
   - The drag stops as soon as a carried clip has no length left to give
   - ⌘-click a selected clip again to drop it from the selection; a plain click
     starts a new one
   - **Unlink** takes a clip back out of its group. **Delete** on a linked clip
     removes the whole group, so unlink first if you only meant the one
   - Linking survives save and load: groups come back as you left them

### 4. Control Tracks

- **Volume**: Rotate the volume knob (shows value in center)
- **Pan**: The smaller knob beside it moves the track left or right
- **Mute**: Click the speaker icon to mute/unmute a track
- **Solo**: Click **S** to hear only that track. Solo several tracks to hear
  just that group — the rest dim to show they are being held silent. Click **S**
  again to release. Solo state is saved with the project, so a project saved
  while soloing reopens that way.
- **Rename**: Click on the track name to edit it
- **Add Track**: Click the "+ Track" button to add a new track
- **Remove Track**: Click the trash icon to remove a track

### 5. Playback

- **Play**: Start playback from the current position
- **Pause**: Pause playback (can be resumed)
- **Stop**: Stop playback and return to the beginning
- **Space**: Play or pause from anywhere but a text field
- **Seek**: Drag the timeline scrubber, or click or drag along the ruler above
  the tracks, to jump to a specific position
- **Loop a section**: Shift-drag on the ruler over the part to repeat; playback
  goes round it until you press **L** or the **Loop** button again
- **Master**: The knob at the right of the bar sets the whole mix's volume;
  watch the meter beside it, and turn down if its light goes red
- **Edit while listening**: No need to stop - turn a knob, mute or solo a
  track, or move a clip, and you hear the change straight away
- **Zoom**: Adjust the timeline zoom level for better precision
- **Follow the playhead**: A red line tracks playback across the ruler and
  tracks. Tick **Follow playhead** (next to the zoom slider) and the view
  scrolls to keep it visible once it would otherwise run off the right-hand
  edge. On a short arrangement the playhead never leaves the screen, so the
  option stays disabled and marked *(not needed)* until you zoom in or arrange
  further along.

### 6. Undo/Redo

- **Undo**: Click the "Undo" button or press Ctrl+Z (Cmd+Z on Mac)
- **Redo**: Click the "Redo" button or press Ctrl+Shift+Z (Cmd+Shift+Z on Mac) or Ctrl+Y (Cmd+Y on Mac)
- Everything you do to audio files, clips and tracks can be undone: uploading
  or removing a file, placing, moving, resizing, fades, effects, repeats,
  linking, deleting, and the track controls (name, volume, mute, solo)
- A move or resize undoes in one step, putting every clip it carried back
  where it was. Turning a knob or typing a name is one step too, not one per
  notch or keystroke
- The project name and the zoom level are not undone. While typing in a text
  field, Ctrl+Z undoes the typing
- Loading a project starts a fresh history

### 7. Save and Export

**Save Your Work**:
- Click Speed Dial → **Save Project**
- Downloads a `.mass` file containing your complete project
- The browser also keeps your project as you work, and offers it back when
  you return - but only a `.mass` file is safe from clearing site data

**Load Saved Project**:
- Click Speed Dial → **Load Project**
- Select a `.mass` file to restore your work

**Export Final Mix**:
- Click Speed Dial → **Export Mix**
- Renders all tracks to a single WAV file, effects and fades included
- Downloads as `[ProjectName]-mix.wav`

**Shrink a Project**:
- Click Speed Dial → **Optimize Project**
- Review the per-file savings, tick the files worth trimming, and save the copy
- Rows shown in red would *grow* the project: their audio is already compressed,
  and trimming it means storing PCM instead

## 📦 Technical Stack

- **React 18**: UI framework with hooks
- **TypeScript**: Type-safe development
- **Vite**: Fast build tool and dev server
- **Zustand**: Lightweight state management with undo/redo
- **Tailwind CSS**: Utility-first styling
- **Material UI**: Modern UI components (Speed Dial, icons)
- **Web Audio API**: Audio playback and processing
- **JSZip**: Project file compression and management

### Key Technical Features
- **OfflineAudioContext**: High-quality audio rendering for export
- **AudioBuffer Management**: Efficient in-memory audio handling
- **Shared Effect Chains**: One implementation drives both realtime playback and
  offline rendering, so exports match what you hear
- **Custom Drag & Drop**: Enhanced drag preview with visual feedback
- **ResizeObserver**: Responsive waveform rendering
- **WAV Encoding**: Client-side WAV file generation
- **ZIP Archive**: Project files packaged as `.mass` (ZIP format)

## Project Structure

```
massembler/
├── src/
│   ├── components/
│   │   ├── ClipLibrary.tsx         # Clip management (collapsible)
│   │   ├── WaveformEditorModal.tsx # Advanced waveform editor / clip editor
│   │   ├── AnalysisLayers.tsx      # The editor's layers panel and lanes
│   │   ├── Timeline.tsx            # Multi-track timeline
│   │   ├── Track.tsx               # Individual track component
│   │   ├── TrackClipBlock.tsx      # Clip block with resize/repeat/linking
│   │   ├── ClipPropertiesPanel.tsx # Per-clip effects, fades, repeats, linking
│   │   ├── VolumeKnob.tsx          # Rotary volume control
│   │   ├── PlaybackControls.tsx    # Playback UI
│   │   ├── UndoRedoControls.tsx    # Undo/redo UI
│   │   ├── ToastContainer.tsx      # Non-blocking notifications
│   │   ├── OptimizeDialog.tsx      # Per-file savings and relinking
│   │   └── ProjectActions.tsx      # Speed Dial for save/load/export
│   ├── utils/
│   │   ├── audioEngine.ts          # Web Audio API engine
│   │   ├── audioAnalysis.ts        # Sections, loudness, tempo, key...
│   │   ├── analysisServer.ts       # Talks to the optional massembler_server
│   │   ├── stemLayers.ts           # Vocals, drums, bass... from its answer
│   │   ├── clipEffects.ts          # Preset effect chains, shared by
│   │   │                           #   playback and export
│   │   ├── clipTiming.ts           # How long a track clip occupies
│   │   ├── clipLinks.ts            # Linked groups: what a move or a resize
│   │   │                           #   does to the rest of the group
│   │   ├── projectOptimizer.ts     # Trim analysis, remapping, relinking
│   │   ├── undoRedo.ts             # Undo/redo manager
│   │   └── projectManager.ts       # Save/load/export logic
│   ├── types.ts                    # TypeScript interfaces
│   ├── store.ts                    # Zustand state management
│   ├── App.tsx                     # Main app component
│   ├── main.tsx                    # Entry point
│   └── index.css                   # Global styles
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── tailwind.config.js
```

## File Format

### .mass Project Files

Project files use the `.mass` extension and are standard ZIP archives containing:

```
project.mass (ZIP file)
├── project.json          # Project metadata and state
└── audio/
    ├── [audioId1].mp3    # stored in whatever encoding it arrived as
    ├── [audioId2].wav
    └── ...
```

Audio is stored in its **source encoding** rather than re-encoded to PCM, which
keeps projects close to the size of the files they were built from. Trimmed
(optimized) audio has no original encoding left, so it is written as WAV.

**project.json structure:**
```json
{
  "version": 3,
  "name": "My Project",
  "tracks": [...],           // All tracks with clips
  "clips": [...],            // All clip definitions
  "audioFiles": [...],       // Audio file metadata
  "pixelsPerSecond": 50      // Timeline zoom level
}
```

A track clip in a link group carries a `linkId`; every clip sharing one is in
the same group. The field is simply absent on an unlinked clip, so projects
saved before linking existed load unchanged and the format version stays at 3.

Each entry in `audioFiles` names the file that holds it inside the archive, and
optimized files additionally record what was kept:

```json
{
  "id": "audio-1",
  "name": "drums.mp3",
  "duration": 182.4,
  "storedFile": "audio-1.mp3",
  "optimization": {
    "originalName": "drums.mp3",
    "originalDuration": 182.4,
    "segments": [{ "start": 8, "end": 14 }, { "start": 47, "end": 55 }]
  }
}
```

`segments` are in original-recording time, and the stored audio is those
segments concatenated in order — which is what lets **Relink** map clip times
back onto the full recording.

### Format versions

`version` is a number and is checked on load; an unrecognised value is refused
rather than half-loaded.

| Version | Change |
| ------- | ------ |
| 1 | Audio always stored as `<id>.wav` (decoded PCM) |
| 2 | Audio stored in its source encoding, named by `storedFile` |
| 3 | Audio may be trimmed to used regions, described by `optimization` |

Only the current version is readable — earlier ones were never released.

The `.mass` format is compatible with standard ZIP tools, so you can inspect or manually edit projects if needed.

## Development

### Build for Production

```bash
pnpm build
```

The built files will be in the `dist/` directory.

### Preview Production Build

```bash
pnpm preview
```

### Linting

```bash
pnpm lint
```

## Browser Support

Modern browsers with Web Audio API support:
- Chrome/Edge 88+
- Firefox 85+
- Safari 14+

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## Roadmap

Future feature ideas:
- Adjustable effect parameters, for when a preset is nearly right
- A pitched-*up* preset (needs a decision on reading past a clip's trim)
- Configurable optimizer margin, currently a fixed 2 seconds
- MIDI support
- Automation curves for volume/pan
- Collaborative editing
- More export formats (MP3, FLAC)
- Waveform caching for large files
