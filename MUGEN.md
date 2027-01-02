# Importing a MUGEN character

Open a project and choose **Entities → Import MUGEN character**. The Workbench reads the files locally. It saves the converted model and selected sprites, palettes and sound effects to this project. Keep your original character folder for future imports.

1. **Character** — Drop a folder, ZIP or RAR, or select all relevant files together. An AIR file supplies the animation list. An SFF supplies artwork and sprite axes. A DEF supplies the character name, file matches and palette preferences. Include the ACT files for SFF v1. Add CNS, ST, CMD and SND files for combat settings and audio. The DEF identifies companion files. Use Character palette to preview a different color set or return to embedded colors. The selected colors are baked into the exported PNGs. Reimport existing characters under a new name to compare them without overwriting old files. Check the chosen files, especially if there are multiple variants. For loose artwork use group_index.png or PCX names such as 0000000001.pcx. Include the SFF extraction TXT for PCX axes. Without axes, check and adjust offsets in the editor. AIR alone can create a draft.
2. **Animations** — Click an action number to preview. Blue outlines show the body and red outlines show attacks. Pause and scrub to check a frame. Search by action number or animation name. Suggested mappings are starting points. Select All includes every action with readable frames, clears the filter and preserves manual assignments. Unmapped actions get temporary mugen_ names based on the source action number. Rename them to supported OpenBOR animations or remove them before registration. Suggested resets the assignments and Clear deselects all. Clear a name to skip an action. Assign a unique OpenBOR name to each action you want to keep. Check custom names and animation limits against your engine.
3. **Model** — Choose player, enemy or NPC. Set health, MP, speed, fallback damage and scale. **Use CNS stats** copies life and power, then estimates OpenBOR walk speed as ten times the source walk.fwd value (rounded and limited to 5–300). Adjust the result for your game. Scale applies to the images, offsets and boxes. When multiple boxes of one type occur, Merge creates an enclosing rectangle that can include empty space. Keep first ignores the remaining boxes. Check the preview. Draft leaves the model out of data/models.txt. Know registers it on demand. Load requests it at startup.
4. **Combat & audio** — Choose damage, attack chain, sounds, special moves and extra palettes. See the detailed instructions below.
5. **Review** — Check missing images, warnings and the generated source. Go back to change settings before import. Missing or unreadable selected images require Draft. Resolve them before changing registration later. After import, use the editor to adjust boxes and animation timing. Choose **Model ZIP** to download the model, available sprites, palette PNGs, WAVs and registration instructions. Add the model to a working game for playtesting.

## Combat & audio walkthrough

1. Choose **HitDef, then fallback** for detected damage. For a flat value, choose **Fallback only**. Adjust animation lets you override either value per move, including setting damage to zero. Check the source state if multiple states use the same AIR animation. Only frames with attack boxes receive attack damage. The first numeric damage value is treated as normal damage. Guard damage, conditional logic and dynamic expressions require manual tuning.
2. For a normal combo, select attack1, attack2 and attack3 during animation mapping. Enter **1 1 2 3** under Attack chain to repeat attack1 before the second and third attacks. The chain accepts up to 12 steps with attack numbers 1 through 20. Leave it empty to use the engine default.
3. Open **Map a special move** and choose a source command. The Workbench follows the destination state to its AIR action. Assign it to an available freespecial slot and check the proposed command and MP cost. If the animation already has an ordinary mapping, clear that assignment first. One action has one destination. For manual setup, give an action a name such as freespecial2 during animation mapping and select it in Adjust animation.
4. A sequence such as **~D, DF, F, a** suggests **D F A**. The converter simplifies diagonal and release timing. Its default a/b/c/x/y/z suggestions are A/A2/A3/A4/S/J. Choose your own buttons for your game. Unsupported inputs such as simultaneous button presses need a manual mapping. Commands trigger the animation. You must add projectile spawning, helpers and other state-dependent effects separately.
5. **Assigned sounds only** includes frame and impact cues. **All available sounds** adds every decoded clip to the character folder. **Off** skips audio. Listen to sound previews the source group and index. Frame sound replaces automatic cues with one clip at the chosen frame. Impact sound overrides the attack effect. Verify timing and volume in playtest. The importer converts 8-bit and 16-bit mono or stereo PCM clips to 22,050 Hz mono 16-bit WAV. It skips unsupported formats, clips over two minutes and clips beyond 128 MiB of decoded audio per sound bank.
6. **Alternate palettes** adds up to 12 variants from ACT files or compatible embedded SFF v2 palette entries. The importer writes indexed PNGs with palette and alternatepal directives. Verify that effects and sprites share the expected color indices.
7. **Mapping presets** on Animations and Review store action names, input commands, MP costs and attack chains locally in this browser. Save after configuring commands. Apply a preset to a new import with comparable action numbers. Applying clears character-specific overrides. Check the results before importing.

### Example using Kagetsura

Choose the suggested animations, then Use CNS stats. Add the **estrella** command with the forward motion. It links state 3260 to action 260. The suggested command is **D F A** and the proposed cost is 100. This action has no attack boxes. Inspect the original projectile behavior and recreate the effect before using the move in combat. The sample references sound 0,4, which is absent from the supplied SND. Choose a replacement in the affected animation or leave it silent.

## Conversion details

- The importer translates 60 Hz ticks to centiseconds with cumulative rounding. Zero-duration frames become one centisecond. Indefinite holds use delay -1. The preview briefly displays holds so you can inspect subsequent frames. Check transitions in your game.
- SFF v1 uses indexed PCX. SFF v2 supports raw indexed data, RLE8, RLE5, LZ5 and supported embedded PNGs. PNG output uses index zero for transparency. True-color PNGs with over 255 opaque colors require palette reduction first. Partial alpha is thresholded. Special effects, interpolation, rotation and scripted palette switching require manual conversion.
- The importer reads text definitions without executing character code. It supports simple Time and AnimElem timing and literal values. AI, conditional triggers, state transitions, advanced physics and complex move logic require manual work. A successful import still needs gameplay tuning.
- Use single-volume RAR archives without passwords. ZIP and RAR intake limits relevant expanded character files to 512 MiB per archive. Use individual files for larger inputs. Converted PNGs are limited to 512 MiB per operation. The main project importer retains its separate 4 GiB limit.
- The converter keeps the first duplicate sprite ID. Output names encode sprite group, image number and flip flags. Repeated frames reuse the same file. Use another name or destination if a file already exists.

## Conversion studio

Choose **Review conversion → Conversion studio**. Pick an animation, then step through frames or use **Play both**. The left pane shows AIR sprite placement and source boxes. The right pane shows the converted sprite and editable OpenBOR boxes. The panes follow the same frame using the OpenBOR delay. A hold previews for 800 ms. Use Playtest to check engine behavior.

- Select **Body box** or **Attack box**, drag to move and drag the white corner to resize. You can also enter precise values, add or remove boxes, change damage and delay, or use **Offset** to move the sprite and boxes together. Expand **OpenBOR frame code** to inspect the result.
- **Align feet** estimates a ground anchor for each frame of the current animation from the lowest visible pixels. Try it on idle or walking poses. Shadows, weapons and airborne frames can throw it off. Use Undo or adjust individual offsets.
- Under **Split or merge animations**, choose the first frame of the second part and enter a unique animation name to split. The loop follows its frame. A merge appends the second animation to the first, retains the first loop setting and turns a hold at the join into one centisecond. Remove any command, chain or energy cost on the second animation before merging.
- Choose **Apply edits** and review the updated code before importing. Going back to configuration regenerates the conversion and discards studio edits.

## Add animations to an existing model

Save or discard any unsaved edits to the destination first. In **Animations → Destination**, choose the model, then **Skip existing names** or **Clear** and map just the new actions. Duplicate and temporary names are blocked. Choose the scale and check the boxes against your existing sprites. Review the animation blocks, then choose **Append animations**.

The importer keeps existing text, registration and header settings. Set commands, energy costs, palettes and chains separately when extending a model. New assets use a free import prefix in the destination folder. The model history includes a before-import revision. Restoring text leaves imported files in the project.

## Batch conversion

Choose **Batch conversion** on the first screen. Select ZIP or RAR archives, or a parent folder with one character per directory. Review the selected names and deselect unwanted entries. **Review batch** uses automatic file choices, suggested actions and default settings. Inspect each character's warnings before **Save drafts**. The group saves together without registering the characters. Use single-character import for custom mappings, variants or studio edits.

## Future classroom progression

An instructor could start students with individual frame mapping, separate WAV uploads to the model folder and handwritten sound and hitfx lines. Later lessons could enable combat and audio assistance, followed by studio and batch tools. This release leaves all tools available and does not add separate WAV uploads or lesson locks.
