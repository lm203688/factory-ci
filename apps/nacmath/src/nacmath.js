// NacMath kernel — NFPA 72 style NAC circuit and battery sizing.
// All constants are published values; nothing here calls the network.

export const SYSTEM_VOLTS = 24;

// NEC Chapter 9 Table 8 — uncoated stranded copper, ohms per 1000 ft.
export const AWG = {
  12: { ohmsPer1000ft: 1.93, label: '12 AWG' },
  14: { ohmsPer1000ft: 3.07, label: '14 AWG' },
  16: { ohmsPer1000ft: 4.89, label: '16 AWG' },
  18: { ohmsPer1000ft: 7.77, label: '18 AWG' },
};

export const STANDARD_BATTERY_AH = [4, 7, 12, 26, 40, 60];

export const DERATE = 1.25; // battery capacity derating used on submittals
export const AGING = 1.2; // end-of-life margin

// Voltage drop allowance on a 24 V NAC: 10 % of system voltage.
export const DROP_LIMIT_PCT = 10;

// Typical 24 V appliance currents. Editorial defaults only — the field value
// must come from the device datasheet, and the UI says so.
export const DEVICE_LIBRARY = [
  { kind: 'horn', label: 'Horn', mA: 40, inrushMa: 0 },
  { kind: 'strobe', label: 'Strobe', mA: 60, inrushMa: 0 },
  { kind: 'combo', label: 'Horn/strobe combo', mA: 110, inrushMa: 0 },
  { kind: 'speaker', label: 'Speaker (25 V tap)', mA: 0, inrushMa: 0 },
  { kind: 'relay', label: 'Relay module', mA: 25, inrushMa: 0 },
];

export function awgInfo(awg) {
  const rec = AWG[awg];
  if (!rec) throw new Error('unsupported AWG: ' + awg);
  return rec;
}

export function checksFor(input) {
  const issues = [];
  if (!(input.feet > 0) || input.feet > 2000) issues.push('Run length must be 1–2000 ft.');
  if (!(input.branches >= 1) || input.branches > 8) issues.push('Branches must be 1–8.');
  if (!AWG[input.awg]) issues.push('Wire size must be 12, 14, 16 or 18 AWG.');
  return issues;
}

export function totalCurrent(devices) {
  let runMa = 0;
  let inrushMa = 0;
  for (const d of devices || []) {
    const qty = Number(d.qty) || 0;
    const mA = Number(d.mA) || 0;
    runMa += qty * mA;
    inrushMa += qty * (Number(d.inrushMa) || 0);
  }
  return { runMa, inrushMa };
}

/**
 * NAC circuit voltage drop.
 * drop = 2 * I * (ohmsPer1000ft * feet / 1000) / branches
 * The factor 2 covers the out-and-back leg; branches split the current.
 */
export function nacCircuit(input) {
  const devices = input.devices || [];
  const awg = input.awg;
  const feet = Number(input.feet);
  const branches = Number(input.branches) || 1;
  const issues = checksFor({ awg, feet, branches });
  if (issues.length) throw new Error(issues.join(' '));

  const { runMa, inrushMa } = totalCurrent(devices);
  const amps = runMa / 1000;
  const ohmsPerFoot = awgInfo(awg).ohmsPer1000ft / 1000;
  const loopOhms = 2 * ohmsPerFoot * feet;
  const dropV = (amps * loopOhms) / branches;
  const dropPct = (dropV / SYSTEM_VOLTS) * 100;

  return {
    runMa,
    inrushMa,
    amps: Number(amps.toFixed(4)),
    loopOhms: Number(loopOhms.toFixed(4)),
    dropV: Number(dropV.toFixed(3)),
    dropPct: Number(dropPct.toFixed(2)),
    limitV: Number(((SYSTEM_VOLTS * DROP_LIMIT_PCT) / 100).toFixed(2)),
    pass: dropPct <= DROP_LIMIT_PCT,
    verdict: dropPct <= DROP_LIMIT_PCT
      ? 'Within the 10 % NAC drop allowance.'
      : 'Over the 10 % allowance — shorten the run, split branches or move up a wire size.',
  };
}

/**
 * Battery sizing: (standby + alarm) * 1.25 derating, then a 1.2 end-of-life margin.
 */
export function battery(input) {
  const standbyMa = Number(input.standbyMa);
  const standbyHours = Number(input.standbyHours);
  const alarmMa = Number(input.alarmMa);
  const alarmMinutes = Number(input.alarmMinutes);

  if (!(standbyMa >= 0) || !(alarmMa > 0)) throw new Error('Standby and alarm currents must be positive.');
  if (!(standbyHours > 0) || standbyHours > 96) throw new Error('Standby hours must be 1–96.');
  if (!(alarmMinutes > 0) || alarmMinutes > 60) throw new Error('Alarm minutes must be 1–60.');

  const standbyAh = (standbyMa / 1000) * standbyHours;
  const alarmAh = (alarmMa / 1000) * (alarmMinutes / 60);
  const requiredAh = (standbyAh + alarmAh) * DERATE;
  const withMarginAh = requiredAh * AGING;
  const nextStandardAh = STANDARD_BATTERY_AH.find((ah) => ah >= requiredAh) || STANDARD_BATTERY_AH[STANDARD_BATTERY_AH.length - 1];
  const recommendedAh = STANDARD_BATTERY_AH.find((ah) => ah >= withMarginAh) || STANDARD_BATTERY_AH[STANDARD_BATTERY_AH.length - 1];

  return {
    standbyAh: Number(standbyAh.toFixed(3)),
    alarmAh: Number(alarmAh.toFixed(3)),
    requiredAh: Number(requiredAh.toFixed(3)),
    withMarginAh: Number(withMarginAh.toFixed(3)),
    nextStandardAh,
    recommendedAh,
    verdict: recommendedAh === nextStandardAh
      ? 'A ' + recommendedAh + ' Ah battery covers standby plus alarm with the 20 % aging margin.'
      : 'Required ' + nextStandardAh + ' Ah, but the 20 % aging margin pushes it to ' + recommendedAh + ' Ah.',
  };
}

export const __internal = { AWG, DERATE, AGING, SYSTEM_VOLTS, DROP_LIMIT_PCT };
