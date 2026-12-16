# Astra Circuits

[Open the workbench](https://circuits.alfaify.dev/) · [Try a first circuit](https://circuits.alfaify.dev/#example=First%20light) · [Explore the guided AM radio](https://circuits.alfaify.dev/radio/)

Build a circuit from 46 parts, test it with ngspice in your browser and see the same design on a 3D board. Start with a blank grid or take apart any of the 18 examples. No account or installation required.

[![A 555 timer driving a blinking LED in the 3D workbench](public/preview.jpg)](https://circuits.alfaify.dev/#example=Blinking%20LED&view=3d)

## Try it in 30 seconds

1. Open [First light](https://circuits.alfaify.dev/#example=First%20light). A 5 V battery powers a green LED through a switch and a resistor.
2. Double-click **S1**, or select it and set the switch to **Open**. The LED goes dark. The current drops from about 8.54 mA to a few nanoamps.
3. Close the switch. Select **R1** and increase its resistance from 330 Ω to 2 kΩ. Type `2k` and press Enter. The current falls to about 1.48 mA.
4. Choose **3D board**. Orbit the board, select the resistor and change its value again. The LED and measurements update together.

| Experiment | What to try |
| --- | --- |
| [Blinking LED](https://circuits.alfaify.dev/#example=Blinking%20LED&view=3d) | Press **Run**, then change R2 from 10 kΩ to 22 kΩ. The LED slows from about 5.84 to 2.96 flashes per simulated second. |
| [Voltage divider](https://circuits.alfaify.dev/#example=Voltage%20divider) | Double R2 to 2 kΩ. The midpoint moves from 2.50 V to 3.33 V. |
| [Low-pass filter](https://circuits.alfaify.dev/#example=Low-pass%20filter) | Move the cursor to about 1.59 kHz and compare magnitude and phase. |
| [Binary half adder](https://circuits.alfaify.dev/#example=Binary%20half%20adder) | Set both inputs to 100 Hz and watch the sum and carry signals. |
| [AM radio](https://circuits.alfaify.dev/#example=AM%20radio) | Listen to the recovered tone. Set C2 to 1 pF, listen again and undo. |

## Make your own circuit

- Open the project name and choose **New circuit**. Tap a part and then the grid, or drag a part from the library. Select a part to change its parameters.
- Connect two terminal dots. Tap the grid between them to add bends. End a wire on another wire to create a junction. A crossing alone leaves the wires separate. Include a ground symbol. All grounds share a node.
- Choose **DC** for steady values, **Time** for an oscilloscope or **AC sweep** for small-signal frequency response. The solver runs after electrical edits. **Run** replays a solved interval over six seconds. The audio control plays samples at signal speed.
- Probe a pin or wire. Add up to four channels for voltage, voltage difference or current. Download the readings as CSV or the generated ngspice netlist as a `.cir` file.
- Use **Share** to copy an editable snapshot. Open the 3D board before sharing to start the recipient in that view. The design is encoded in the link. Anyone with that link can read the design. Use JSON for large projects, backups or moving to another browser.

Projects autosave in local browser storage. When storage is blocked or full, the workbench keeps the current session in memory. Download a copy before leaving. No server stores the circuits.

## Run locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. A modern browser with WebAssembly and workers is required. The 3D view uses WebGL 2. The schematic and simulation work without it.

```sh
npm run verify
npm run preview
```

Verification checks formatting, component models, circuit examples, editing, serialization, audio and 3D geometry. It type-checks and builds the application, then runs the compiled worker in a Node thread and exercises the editor with that worker. The [Pages workflow](.github/workflows/pages.yml) verifies pull requests and publishes the built `dist/` directory from the main branch.

## How it works

- [Catalog](src/catalog.ts) defines each component’s pins, units and ranges. [Examples](src/examples) use the same design format as the editor.
- [Circuit engine](src/engine) maps terminals to electrical nodes, validates connections, emits a netlist and runs [ngspice](https://ngspice.sourceforge.io/) in an isolated WebAssembly worker. The app never executes imported SPICE text.
- [Instruments](src/signals.ts) measure samples on ngspice’s actual time axis and prepare audio and CSV exports. [3D view](src/board) builds component geometry and applies the solved readings.
- [Guided radio lab](radio) is a separate experiment with a tuned receiver model and reference checks. Open the editable AM example for the full circuit solver.

### Model limits

The timer, logic, amplifiers, sensors and other devices use simplified models. The 3D view illustrates the connections and uses approximate dimensions. It is unsuitable for manufacturing or checking a physical layout. The radio uses a synthetic AM source. Reception, component tolerances, heating and hardware safety require separate physical checks.

The app bundles [ngspice-wasm](https://github.com/z-wasm/ngspice-wasm), Three.js, fonts and other dependencies. The build emits [third-party notices](https://circuits.alfaify.dev/notices.txt) with their license texts and source references.
