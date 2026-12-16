import type { Mode, Part } from '../types'

// Each implementation receives only validated numeric parameters and internally
// assigned node names. Device and model names are scoped by the unique part ID.
export function model(part: Part, nodes: string[], mode: Mode, drive: boolean): string[] {
  const { kind, id, values: v } = part
  const [a, b, c, d, e] = nodes
  const x = 'x_' + id,
    y = 'y_' + id
  const ac = drive ? 'AC 1' : 'AC 0'
  const name = 'm_' + id
  const resistor = (ohms: number) => ['R_' + id + ' ' + a + ' ' + b + ' ' + ohms]
  const diode = (params: string) => [
    'D_' + id + ' ' + a + ' ' + b + ' ' + name,
    '.model ' + name + ' D(' + params + ')',
  ]
  switch (kind) {
    case 'ground':
    case 'probe':
    case 'junction':
      return []
    case 'battery':
    case 'dc':
      return [`V_${id} ${a} ${b} DC ${v.voltage} ${ac}`]
    case 'current':
      return [`I_${id} ${a} ${b} DC ${v.current} ${ac}`]
    case 'sine':
      return [`V_${id} ${a} ${b} DC ${v.offset} ${ac} SIN(${v.offset} ${v.amplitude} ${v.frequency})`]
    case 'pulse': {
      // Width is measured between the midpoints of the two equal ramps.
      const period = 1 / v.frequency,
        on = (period * v.duty) / 100
      if (v.rise >= Math.min(on, period - on)) {
        throw Error(id + ' needs shorter edges. Reduce the edge time or lower the pulse frequency.')
      }
      return [
        `V_${id} ${a} ${b} DC ${v.low} ${ac} PULSE(${v.low} ${v.high} 0 ${v.rise} ${v.rise} ${on - v.rise} ${period})`,
      ]
    }
    case 'triangle': {
      const period = 1 / v.frequency,
        width = period * 1e-7,
        ramp = period / 2 - width
      const low = v.offset - v.amplitude,
        high = v.offset + v.amplitude
      return [`V_${id} ${a} ${b} DC ${low} ${ac} PULSE(${low} ${high} 0 ${ramp} ${ramp} ${width} ${period})`]
    }
    case 'am':
      if (v.message >= v.carrier) throw Error(id + ' needs a carrier faster than its message frequency.')
      return [
        `B_${id} ${x} ${b} V = {${v.amplitude}*(1+${v.depth / 100}*sin(2*pi*${v.message}*time))*sin(2*pi*${v.carrier}*time)}`,
        `Vac_${id} ${y} ${x} DC 0 ${ac}`,
        `R_${id} ${y} ${a} ${v.resistance}`,
      ]
    case 'resistor':
      return resistor(v.resistance)
    case 'capacitor':
    case 'polarized':
      return [`C_${id} ${a} ${b} ${v.capacitance}`]
    case 'inductor':
    case 'speaker':
      if (!v.inductance) return resistor(v.resistance)
      if (!v.resistance) return [`L_${id} ${a} ${b} ${v.inductance}`]
      return [`L_${id} ${a} ${x} ${v.inductance}`, `R_${id} ${x} ${b} ${v.resistance}`]
    case 'pot': {
      const wiper = (v.resistance * v.position) / 100
      const first = Math.max(0.001, Math.min(wiper, v.resistance - 0.001))
      return [`Ra_${id} ${a} ${c} ${first}`, `Rb_${id} ${c} ${b} ${v.resistance - first}`]
    }
    case 'transformer':
      return [
        `Rp_${id} ${a} ${x} 0.1`,
        `Lp_${id} ${x} ${b} ${v.inductance}`,
        `Rs_${id} ${c} ${y} 0.1`,
        `Ls_${id} ${y} ${d} ${v.inductance * v.ratio * v.ratio}`,
        `K_${id} Lp_${id} Ls_${id} ${v.coupling}`,
      ]
    case 'crystal': {
      const motionalL = 1 / ((2 * Math.PI * v.frequency) ** 2 * 20e-15)
      return [
        `R_${id} ${a} ${x} 20`,
        `L_${id} ${x} ${y} ${motionalL}`,
        `C_${id} ${y} ${b} 20f`,
        `Cp_${id} ${a} ${b} 3p`,
      ]
    }
    case 'switch':
      return resistor(v.closed ? 0.01 : 1e9)
    case 'spdt':
      return [
        `Ra_${id} ${a} ${b} ${v.position === 0 ? '0.01' : '1g'}`,
        `Rb_${id} ${a} ${c} ${v.position === 1 ? '0.01' : '1g'}`,
      ]
    case 'relay':
      return [
        ...resistor(v.resistance),
        `S_${id} ${c} ${d} ${a} ${b} ${name}`,
        `.model ${name} SW(Ron=0.01 Roff=1g Vt=${v.threshold * 0.9} Vh=${v.threshold * 0.1})`,
      ]
    case 'ldr':
      return resistor(v.lux === 0 ? 1e9 : Math.min(1e9, 1e4 * (10 / v.lux) ** 0.7))
    case 'thermistor':
      return resistor(v.resistance * Math.exp(v.beta * (1 / (v.temperature + 273.15) - 1 / 298.15)))
    case 'diode':
      return diode('Is=4.352n N=1.906 Rs=0.6458 Cjo=0.7048p Vj=0.869 M=0.03 Tt=3.48n Bv=110 Ibv=100u')
    case 'zener':
      return diode(`Is=1n N=1.7 Rs=2 Bv=${v.voltage} Ibv=1m Cjo=30p`)
    case 'schottky':
      return diode('Is=300n N=1.12 Rs=0.8 Cjo=12p Bv=40 Ibv=10u')
    case 'led': {
      // Choose saturation current to give this color's typical drop at 10 mA,
      // including the drop across 5 ohms series resistance, at 27 deg C.
      const forward = [1.9, 2.2, 3.1, 2.0, 3.2][v.color]
      const sat = 0.01 / Math.expm1((forward - 0.05) / (2.5 * 0.025865))
      return diode(`Is=${sat} N=2.5 Rs=5 Cjo=10p`)
    }
    case 'npn':
    case 'pnp':
      return [
        `Q_${id} ${a} ${b} ${c} ${name}`,
        `.model ${name} ${kind} (Is=1e-14 Bf=150 Br=4 Vaf=100 Rb=20 Rc=0.5 Re=0.2 Cje=10p Cjc=5p Tf=0.5n Tr=50n)`,
      ]
    case 'nmos':
    case 'pmos':
      return [
        `M_${id} ${a} ${b} ${c} ${c} ${name} L=1u W=1u`,
        `.model ${name} ${kind} (Level=1 Vto=${kind === 'nmos' ? 1.5 : -1.5} Kp=.2 Lambda=.02 Rd=.05 Rs=.05)`,
      ]
    case 'opamp':
    case 'comparator': {
      const bottom = kind === 'comparator' ? 0 : -v.rail
      return [
        `Rin_${id} ${a} ${b} 1g`,
        `B_${id} ${x} 0 V = {min(${v.rail},max(${bottom},${v.gain}*v(${a},${b})))}`,
        `R_${id} ${x} ${c} 1`,
      ]
    }
    case 'timer':
      return timer(id, nodes, mode)
    case 'lm386':
      return [
        `Rp_${id} ${a} ${e} 50k`,
        `Rn_${id} ${b} ${e} 50k`,
        `E_${id} ${x} ${e} ${a} ${b} ${v.gain}`,
        `Rlp_${id} ${x} ${y} 1k`,
        `Clp_${id} ${y} ${e} 530.516p`,
        `B_${id} drive_${id} ${e} V = {v(${d},${e})<2 ? 0 : max(1,min(v(${d},${e})-1,v(${d},${e})/2+v(${y},${e})))}`,
        `Rout_${id} drive_${id} ${c} 0.3`,
        // Approximate a push-pull stage. Source positive output current from
        // the supply and sink negative current to ground. No quiescent draw.
        `Bdraw_${id} ${d} ${e} I = {max(0,v(drive_${id},${c})/0.3)}`,
      ]
    case 'regulator':
      // Mirror load current at the input without adding a quiescent current.
      return [
        `B_${id} ${x} ${b} V = {max(0,min(${v.voltage},v(${a},${b})-2))}`,
        `Vload_${id} ${x} ${y} 0`,
        `Rout_${id} ${y} ${c} 0.1`,
        `Fload_${id} ${a} ${b} Vload_${id} 1`,
      ]
    case 'lamp':
      return resistor(v.voltage ** 2 / v.power)
    case 'ammeter':
      return resistor(0.001)
    case 'not':
    case 'buffer':
    case 'and':
    case 'or':
    case 'nand':
    case 'nor':
    case 'xor':
    case 'xnor': {
      const unary = kind === 'not' || kind === 'buffer'
      const high = (node: string) => '(v(' + node + ')>' + v.voltage / 2 + ')'
      const operation = {
        not: '',
        buffer: '',
        and: '&&',
        nand: '&&',
        or: '||',
        nor: '||',
        xor: '!=',
        xnor: '!=',
      }[kind]
      const expr = unary ? high(a) : high(a) + operation + high(b)
      const invert = ['not', 'nand', 'nor', 'xnor'].includes(kind)
      return [
        `Ra_${id} ${a} 0 1g`,
        ...(!unary ? [`Rb_${id} ${b} 0 1g`] : []),
        `B_${id} ${x} 0 V = {(${expr}) ? ${invert ? 0 : v.voltage} : ${invert ? v.voltage : 0}}`,
        `Rout_${id} ${x} ${unary ? b : c} 10`,
      ]
    }
    default: {
      const unknownKind: never = kind
      throw Error('Missing electrical model for ' + unknownKind + '.')
    }
  }
}

function timer(id: string, [g, trig, out, reset, ctrl, thr, dis, supply]: string[], mode: Mode) {
  // Two comparators set/reset a latch between one and two thirds of the rail.
  // Holding discharge on for the initial operating point gives timing capacitors
  // a deterministic starting condition in an astable circuit.
  const lo = 'lo_' + id,
    state = 'state_' + id,
    next = 'next_' + id
  const resetTest = mode === 'tran' ? '(time<1n)||' : ''
  return [
    `Ra_${id} ${supply} ${ctrl} 5k`,
    `Rb_${id} ${ctrl} ${lo} 5k`,
    `Rc_${id} ${lo} ${g} 5k`,
    `Bmem_${id} ${next} ${g} V = {${resetTest}(v(${reset},${g})<0.7) ? 0 :`,
    `+ (v(${trig},${g})<v(${lo},${g}) ? 1 : (v(${thr},${g})>v(${ctrl},${g}) ? 0 : (v(${state},${g})>0.5 ? 1 : 0)))}`,
    `Rmem_${id} ${next} ${state} 1k`,
    `Cmem_${id} ${state} ${g} 20p`,
    // Complementary output switches draw load current from the real rails.
    `Shi_${id} ${supply} ${out} ${state} ${g} hi_${id}`,
    `Slo_${id} ${out} ${g} ${g} ${state} m_${id}`,
    `S_${id} ${dis} ${g} ${g} ${state} m_${id}`,
    `.model hi_${id} SW(Ron=10 Roff=1g Vt=0.5 Vh=0.05)`,
    `.model m_${id} SW(Ron=10 Roff=1g Vt=-0.5 Vh=0.05)`,
  ]
}
