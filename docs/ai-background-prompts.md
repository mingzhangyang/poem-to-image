# AI background prompt composition

Both providers use one Worker-side composition contract in `src/aiBackgroundPrompt.ts`.

- **System:** always request background-only artwork, generous quiet negative space and no letters, seals, watermarks or frames. The poem is inspiration, not typography.
- **Artwork context:** the current aspect ratio, up to 800 UTF-16 units of the poem, and the actual poem box's position, writing direction, optional width and text color. Positions describe the padded artwork, not a pixel-perfect measured mask.
- **User direction:** up to 500 UTF-16 units of optional visual requirements. Clicking a style suggestion fills this same field. It does not replace the other layers.

The editor sends these fields only when the user explicitly generates a background. The Worker validates the inputs and builds the final prompt before reserving credits or calling a provider. Only prompt length, not prompt text, is recorded by the generation ledger. The editor and privacy policy explain the context shared with the chosen provider. Older clients supplying only `prompt` and `aspectRatio` remain supported, including the system constraints; they cannot supply the newer layout context.

No change to model selection, image output size, credit prices, D1 schema or request body byte limit. Provider compliance with layout instructions is probabilistic, not guaranteed. Test with the same poem in horizontal and vertical modes, left/right placement, empty/custom/preset visual requirements, and both models after deployment.
