# Astra Circuits

An electronics workbench for exploring circuits in the browser. Each circuit is a set of editable parts, connections and scope channels. The solver builds a SPICE netlist and runs ngspice locally in WebAssembly.

## Test the circuit engine

Use Node.js 22.13 or newer and npm.

```sh
npm ci
npm run typecheck
npm test
```

The tests cover real DC operating points, time-domain signals and frequency sweeps. They include invalid connections, circuit editing, file and share link round trips, all 46 catalog entries and 18 example circuits.

## Explore the source

- [Component catalog](src/catalog.ts) defines units, ranges, terminals and descriptions.
- [Example circuits](src/examples) includes a 555 flasher, a voltage divider, an AM receiver and a binary half adder.
- [Netlist generation and simulation](src/engine) turns explicit wires and shared ground symbols into ngspice nodes.
- [Signal measurements](src/signals.ts) uses the solver’s time coordinates, including variable time steps.

## Scope

These are educational component models. Logic, regulators, amplifiers and the timer use simplified models. Simulated values depend on those assumptions. A working simulation does not certify a physical build.

The simulator uses [ngspice](https://ngspice.sourceforge.io/) via [ngspice-wasm](https://github.com/z-wasm/ngspice-wasm). The installed package includes its license and the upstream licensing notices.
