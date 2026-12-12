# VESA DSC PPS Generator

[Open the web app](https://fanickee.github.io/VESA-DSC-PPS-Generator/)

Inspect, edit and compare 128-byte VESA Display Stream Compression picture parameter sets for DSC 1.1 and 1.2. The web app and Tauri desktop app share the same editor. PPS data stays in the browser or desktop WebView.

## Working with captures

- **Import HEX** accepts contiguous hex, byte lists with or without `0x` prefixes, and a C array initializer. For example, `12 5A 00 89 30 80 04 38 07 80` sets DSC 1.2, identifier 90, 8 bpc, 8 bpp and a 1920 × 1080 picture. It is a partial capture for inspection.
- **Short inputs are padded with zeros at the end.** For the 10-byte example, 118 zero bytes are appended. For longer inputs, only the first 128 bytes are kept. Check the count before importing. Invalid characters and incomplete hex pairs keep the current payload unchanged.
- Click a byte to edit it and open its field group. Press Enter to apply or Escape to cancel. Use the arrow keys to move between bytes. The row addresses are hexadecimal and the PPS field numbers are decimal.
- **Compare A / B** highlights byte differences, including reserved bits, and lists individual changed fields, thresholds and rate control ranges. **Clone A** replaces B with a copy of A.
- **Copy HEX** and **Export .h** use the current 128 bytes. The exported C header defines `static const uint8_t dsc_pps_payload[128]` and can be imported again.

## Encoding notes

The form shows logical BPP multiplied by 16. A value of 128 means 8 bpp. In native 4:2:0 or 4:2:2 mode the encoded value doubles to 256. The summary shows the logical rate in bpp.

Form edits preserve unrelated reserved bits. Switching the form from DSC 1.2 to 1.1 clears PPS88–93. Leaving native 4:2:0 clears its second-line parameters. Direct byte editing keeps the exact bytes for debugging. The form enforces field widths and mode constraints, without checking all DSC conformance rules or calculating a complete rate control configuration.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

The development server runs at [localhost on port 3000](http://localhost:3000/).

| Command | Purpose |
| --- | --- |
| `npm test` | Run the codec and import/export regression tests |
| `npm run typecheck` | Check TypeScript types |
| `npm run build` | Build for the GitHub Pages project path |
| `npm run build_tauri` | Build the frontend with relative asset paths |
| `npx tauri dev` | Run the desktop app with the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) installed |
| `npx tauri build` | Package the native application |
