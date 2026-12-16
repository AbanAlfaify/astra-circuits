// Run Vite's compiled worker in a Node thread. Map the browser transport
// to parentPort and leave the computational module untouched.
import { parentPort, workerData } from 'node:worker_threads'

globalThis.self = globalThis
globalThis.WorkerGlobalScope = Object
globalThis.postMessage = (data, options) => parentPort.postMessage(data, options?.transfer)
globalThis.process = undefined
await import(workerData.url)
parentPort.on('message', (data) => self.onmessage({ data }))
