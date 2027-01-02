# MUGEN 3.0.1 Windows fix

The component import explicitly targets Studio.tsx. The helper module is now studioCore.ts. When updating an existing checkout, remove the obsolete src/mugen/studio.ts file and keep Studio.tsx. Restart with npm run dev -- --force.

# MUGEN Phase 3

Deploy the full dist directory under /OpenBOR-Workbench/ and refresh the browser. The source is included for local development with npm ci and npm run dev. Existing characters are unchanged until you choose a destination and append animations.

Open **Entities → Import MUGEN character**. Choose **Batch conversion** on the first screen for several drafts, **Destination** on the Animations screen to extend a model, or **Conversion studio** at Review to edit a single conversion. See [MUGEN.md](MUGEN.md).

# MUGEN Phase 2

Deploy the entire dist folder including worker, WASM and JavaScript chunks under /OpenBOR-Workbench/. Run npm ci and npm run dev for local development. Open Entities → Import MUGEN character. See [MUGEN.md](MUGEN.md) for the new Combat & audio step, mapping presets and an example. Existing imports are unchanged. Reimport the original folder or archive to use the additional files.

# Delete and retry

Open the model and choose **Delete model**, or use the trash icon in the Entities tree or table. Export a Model ZIP first if you want a backup. Confirm the model path and leave generated sprite deletion checked to reuse that folder. The Workbench removes matching registrations, revisions and the local draft. It preserves sprites referenced by other project entities, their revisions or their autosaved drafts. Check external scripts and templates separately. Files on disk stay unchanged.

Older MUGEN imports use generated sprite names from the original creation revision for cleanup. If this revision is unavailable or shared files remain, choose another output folder. The Workbench cannot identify files from a model already deleted in a previous release.

# MUGEN importer update

Deploy the entire dist folder, including the worker and unrar WASM assets. This release adds direct RAR intake, character DEF matching, shared palette fixes, ACT color previews for SFF v1, and Select All. Previously converted PNGs keep their original colors. Import again to apply a new palette.

# MUGEN Phase 1

Deploy the entire dist directory at /OpenBOR-Workbench/ including all JavaScript and CSS chunks. For development run npm ci and npm run dev. See [MUGEN.md](MUGEN.md) for the new importer.

# Model Creator release

## Creating models

Open a project and choose **Entities → Create model**. Choose a preset, a blank model or a custom template. Set the name, destination, properties and registration. Pick animations and a sprite, then review the generated source and warnings. Creation opens the editor. Use Frames to add or remove animations.

- **Draft** saves the model in the project and leaves it out of data/models.txt. Use this while the model is unfinished. Switching an existing model to Draft removes its registration. Check for references from other game files first.
- **know** is the default. The engine can load the model when referenced.
- **load** requests startup loading.

Change the method later in the editor. Custom templates are saved in this browser and retain asset references. Export the template text to move it elsewhere. Model ZIP includes registration instructions and available model assets. Verify shared scripts, sounds and other dependencies separately. Supported browsers can also write a new model export folder. Neither option replaces the desktop game's models.txt.

# Compatibility and player sizing

Deploy the complete dist folder to the existing /OpenBOR-Workbench/ URL or run npm ci and npm run dev from the source folder. Close old playtest tabs, refresh Workbench and select Play from Entities or the editor. Existing projects can be reused.

## Launching

After the player reads the project, it shows a compatibility report. Expand the line with the rule and warning counts for affected paths and source lines. Choose Launch game to proceed. Settings are saved locally per project. The report runs every time so it includes unsaved editor text and current assets.

- Automatic enables all three supported rules. It is the default for new projects.
- Manual lets you choose player depth lookups, browser WebM playback and case-insensitive file matching independently.
- Strict disables all three. Expect errors for games that depend on these fixes. The same browser engine and virtual Data root are still used.

The report looks for explicit OpenBOR version hints in top-level configuration text, checks models.txt and levels.txt references, and detects supported script and scene patterns. A hint is not a verified version. Missing references may be unused. Only the bundled OpenBOR 4.0 build 7728 is included. Unknown commands are not rewritten. The report shows up to 100 examples per rule. Compatibility adjustments only affect the player copy.

## Sizing

The player uses OpenBOR's initialized video dimensions, falling back to the canvas size. It fills the available height above the log unless constrained by window width. The visible image stays centered at the game's aspect ratio. The game resolution, recorded assets and game coordinates are unchanged. Movies retain their own aspect ratio.

# Scene video playback

Replace the full dist folder under the same Workbench URL, including openbor-wasm/content/scene-video.js. For development, use the updated source and restart Vite. Reload Workbench and launch a new player tab. Existing projects containing the movies can be reused.

## What changed

OpenBOR build 7728 read both tracks of orges-mayhem-intro.webm and then stopped at an empty decoder queue in avidplay.c. During Play, Workbench now uses browser video for WebM video commands in scene text. Temporary GIF cues trigger the browser player in sequence. The next engine sleep waits for the video to finish, skip or fail. Original media, scene files, exported projects and desktop builds remain untouched.

- Click Play video with sound if your browser blocks autoplay.
- Click Skip video or press Escape to skip a skippable movie. This skips the current clip only. Desktop skip-whole-scene behavior may differ.
- Check the WebM log entries for playback, completion, skips and failures. If a file is missing or decoding fails, the player logs it and moves on.
- Browser codec support still applies. Direct playwebm calls from game scripts are outside the scene-text fix.

## Verification

A controlled Chromium run used the bundled OpenBOR engine and a synthetic 1280×720 VP9 WebM at 60000/1001 fps with a silent 44.1 kHz stereo Vorbis track. First clip completed, second was skipped, and a deliberately invalid third clip reported a decode failure. The engine then opened the following scene. The original game movie and full game have not been tested.

# Player diagnostics and game resources

## Player depth compatibility fix

The browser engine (OpenBOR v4.0 build 7728) failed when the shared animation script requested PLAYER_MIN_Z as a constant. The player now redirects literal openborconstant calls for PLAYER_MIN_Z and PLAYER_MAX_Z to openborvariant in its temporary .c, .h and .txt copies. The original project, exports and desktop files stay unchanged. Each adjustment appears as a Compatibility line in the log.

Deploy the entire updated dist folder at the existing URL. Refresh Workbench, close old playtest tabs and click Play. A project imported with the player logs release can be reused. No reimport is required for this change.

A controlled test with the Ogres Mayhem animation script reproduced the error at line 230, column 16. With this change the browser compiled the script and began loading the next test model. Full gameplay remains unverified.

## Importing from older versions

Use a fresh project if the original import skipped game assets. Choose the unpacked build/Data folder. Older projects remain available in the same browser profile on the same origin. Keep the original game files and export your edits before changing projects.

## Diagnose a shutdown

1. Click Play in Entities or the Editor. The game opens with a log below the canvas.
2. Look for Check entries for video.txt, menu.txt, levels.txt and models.txt. Available means the file reached the engine filesystem. Opened means the engine successfully opened it. Optional files vary by game and engine build.
3. You can hide the log during gameplay. A detected crash or nonzero exit reopens it. The summary highlights a likely error. Check the preceding messages for context. Failed opens can be routine probes for optional files.
4. Use Copy or Save before closing or reloading the player. Save creates OpenBOR-playtest.log. The panel shows the latest 400 lines and the exported log retains up to 5,000 lines. Review paths and game output before sharing.
5. If the game freezes without a reported exit, open the log manually. A browser process crash or a completely blocked tab may prevent access to the controls.

## File handling

The importer keeps video.txt, Menu.txt and other root configuration as game files, even if they contain model-like commands. The Data tree accepts custom extensions and extensionless resources. Common desktop metadata files are excluded. These files are passed to the bundled engine. Support for their commands and media formats depends on that engine. To add supporting files alone, use Import into project. Choose the Data folder for a fresh project to preserve nested paths. A single loose file is placed at the Data root.

The 4 GiB / 100,000-file selection limits remain. Use npm ci followed by npm run dev for local development. The included dist folder uses /OpenBOR-Workbench/ as its production URL path. Deploy all files together, including openbor-wasm/content/player-log.js.
