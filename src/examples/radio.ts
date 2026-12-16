import { makePart as p } from '../catalog'
import { blank, defaultAnalysis, wires, type Example } from './starters'

const g=(i:number,x:number,y:number)=>p('ground','GND'+i,x,y)
const j=(i:number,x:number,y:number)=>p('junction','J'+i,x,y)

export const radio: Example = {
  group:'Radio',
  summary:'A tuned AM receiver extracts a tone and sends it through an amplifier to a speaker.',
  tryIt:'Listen to the speaker. Change C2 from 220 pF to 1 pF to move the receiver away from 1 MHz, then undo.',
  design:{
    ...blank('AM radio'),
    analysis:{...defaultAnalysis,duration:.004},
    parts:[
      p('am','V1',-36,0,{},90),
      p('inductor','L1',-27,0,{inductance:100e-6,resistance:7},90),
      p('capacitor','C1',-18,0,{capacitance:33.3e-12},90),
      p('capacitor','C2',-9,0,{capacitance:220e-12},90),
      p('diode','D1',-3,-8),
      p('resistor','R1',3,0,{resistance:10e3},90),
      p('capacitor','C3',11,0,{capacitance:10e-12},90),
      p('lm386','U1',21,-6),
      p('battery','BT1',8,-16,{voltage:9},0),
      p('polarized','C4',31,-6,{capacitance:150e-6}),
      p('speaker','SP1',38,1,{},90),
      j(1,-27,-8),j(2,-18,-8),j(3,-9,-8),j(4,3,-8),j(5,11,-8),
      g(1,-36,7),g(2,-27,7),g(3,-18,7),g(4,-9,7),g(5,3,7),g(6,11,7),
      g(7,17,3),g(8,21,3),g(9,38,7),g(10,12,-15),
    ],
    wires:wires([
      ['V1:0','J1:0',[-36,-8]],['J1:0','J2:0'],['J2:0','J3:0'],['J3:0','D1:0'],
      ['J1:0','L1:0'],['J2:0','C1:0'],['J3:0','C2:0'],
      ['D1:1','J4:0'],['J4:0','J5:0'],['J5:0','U1:0'],
      ['J4:0','R1:0'],['J5:0','C3:0'],['U1:2','C4:0'],['C4:1','SP1:0',[38,-6]],
      ['V1:1','GND1:0'],['L1:1','GND2:0'],['C1:1','GND3:0'],['C2:1','GND4:0'],
      ['R1:1','GND5:0'],['C3:1','GND6:0'],['U1:1','GND7:0'],['U1:4','GND8:0'],
      ['SP1:1','GND9:0'],['BT1:1','GND10:0'],['BT1:0','U1:3',[-1,-16],[-1,-21],[21,-21]]
    ]),
    channels:[{positive:'SP1:0',current:true,label:'Speaker'},{positive:'C3:0',label:'Detector'}],
  }
}
