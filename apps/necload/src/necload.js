// NEC 220.82 — Optional feeder/service load calculation for a single dwelling unit,
// 120/240 V single-phase. Pure functions, no I/O.
//
// Scope of this kernel (v1.0):
//   1) 3 VA/ft² general lighting + 1500 VA per 20 A small-appliance circuit + 1500 VA laundry
//      -> 100% of the first 3000 VA, 35% of everything above 3000 VA
//   2) every fastened-in-place appliance at 100% of nameplate (ranges/dryers entered by nameplate)
//   3) heating or A/C: 100% of the largest of the four 220.82(C) options:
//        a) A/C only                       -> 100%
//        b) heat pump                      -> compressor 100% + aux/supplemental 65%
//        c) electric space heating (<=4 separately controlled units) -> 65%
//        d) anything else                  -> 100%
// 220.83 (existing-dwelling add-on check) is deliberately NOT in 1.0 — it lands in 1.1
// after the clause text is verified against the NEC handbook.

const VA_PER_SQFT = 3;
const SMALL_APPLIANCE_VA = 1500;
const LAUNDRY_VA = 1500;
const GENERAL_AT_100_VA = 3000;
const GENERAL_REMAINDER_FACTOR = 0.35;
const HEAT_PUMP_AUX_FACTOR = 0.65;
const SPACE_HEAT_FACTOR = 0.65;
const SPACE_HEAT_UNIT_LIMIT = 4;
const VOLTS = 240;

const STANDARD_SERVICES = [100, 125, 150, 200, 225, 320, 400];

const HVAC_TYPES = {
  ac: 'A/C only',
  heatpump: 'Heat pump',
  electricHeat: 'Electric space heating',
  other: 'Other heating',
};

function num(value, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value, digits) {
  const p = Math.pow(10, digits === undefined ? 2 : digits);
  return Math.round(value * p) / p;
}

// 220.82(C): pick the single largest of the four heating/A/C options.
function hvacDemand(hvac) {
  if (!hvac || !hvac.type) {
    return { va: 0, option: 'none', label: 'No heating or A/C entered', detail: 'Service size excludes HVAC' };
  }
  const type = String(hvac.type);
  const acVa = num(hvac.acVa, 0);
  const compressorVa = num(hvac.compressorVa, 0);
  const auxVa = num(hvac.auxVa, 0);
  const heatVa = num(hvac.heatVa, 0);
  const units = Math.max(1, num(hvac.units, 1));
  const otherVa = num(hvac.otherVa, 0);

  const options = [];
  if (acVa > 0) options.push({ va: acVa, option: 'ac', label: HVAC_TYPES.ac, detail: `100% of ${Math.round(acVa)} VA` });
  if (compressorVa > 0 || auxVa > 0) {
    options.push({
      va: compressorVa + HEAT_PUMP_AUX_FACTOR * auxVa,
      option: 'heatpump',
      label: HVAC_TYPES.heatpump,
      detail: `compressor 100% + aux 65% (${Math.round(compressorVa)} + 0.65 × ${Math.round(auxVa)})`,
    });
  }
  if (heatVa > 0) {
    const factor = units <= SPACE_HEAT_UNIT_LIMIT ? SPACE_HEAT_FACTOR : 1;
    options.push({
      va: heatVa * factor,
      option: 'electricHeat',
      label: HVAC_TYPES.electricHeat,
      detail: `${factor === 1 ? '100%' : '65%'} of ${Math.round(heatVa)} VA (${units} unit${units === 1 ? '' : 's'})`,
    });
  }
  if (otherVa > 0) options.push({ va: otherVa, option: 'other', label: HVAC_TYPES.other, detail: `100% of ${Math.round(otherVa)} VA` });

  if (!options.length) {
    return { va: 0, option: 'none', label: 'No heating or A/C entered', detail: 'Service size excludes HVAC' };
  }

  // keep the requested type when it ties, otherwise take the largest
  const wanted = options.find((o) => o.option === type);
  let best = options[0];
  for (const o of options) if (o.va > best.va) best = o;
  if (wanted && wanted.va >= best.va) best = wanted;
  return best;
}

function serviceFor(amps) {
  for (const size of STANDARD_SERVICES) if (size >= amps) return size;
  return null;
}

function sizeService(input) {
  const src = input || {};
  const area = num(src.areaSqFt, 0);
  if (!(area > 0)) throw new Error('Floor area must be greater than 0 sq ft');

  const circuits = Math.max(0, num(src.smallApplianceCircuits, 2));
  const laundry = src.laundryCircuit === false ? 0 : LAUNDRY_VA;

  const generalLightingVa = VA_PER_SQFT * area;
  const generalVa = generalLightingVa + SMALL_APPLIANCE_VA * circuits + laundry;
  const generalAt100 = Math.min(generalVa, GENERAL_AT_100_VA);
  const generalRemainder = Math.max(0, generalVa - GENERAL_AT_100_VA);
  const generalDemand = generalAt100 + GENERAL_REMAINDER_FACTOR * generalRemainder;

  const appliances = Array.isArray(src.appliances) ? src.appliances : [];
  let applianceVa = 0;
  const applianceRows = [];
  for (const a of appliances) {
    const va = Math.max(0, num(a && a.va, 0));
    if (!va) continue;
    applianceVa += va;
    applianceRows.push({ name: (a && a.name) || 'Appliance', va: round(va) });
  }

  const hvac = hvacDemand(src.hvac);
  const totalVa = generalDemand + applianceVa + hvac.va;
  const amps = totalVa / VOLTS;
  const recommended = serviceFor(amps);
  const serviceVa = recommended ? recommended * VOLTS : null;

  const warnings = [];
  if (!src.hvac || !src.hvac.type) warnings.push('No heating or A/C entered — add the nameplate so the service is sized for the worst case.');
  if (area < 200) warnings.push('Floor area looks small for a dwelling — check the input.');
  if (!applianceVa) warnings.push('No fastened-in-place appliances entered — range, dryer, water heater usually dominate the result.');
  if (recommended === null) warnings.push(`Calculated ${round(amps, 1)} A exceeds the largest standard residential service (400 A) — plan a split service or a load study.`);
  if (recommended && amps / recommended > 0.95) warnings.push(`${recommended} A has under 5% headroom — the next size up is usually cheaper than a service upgrade later.`);

  const breakdown = [
    { key: 'lighting', label: `General lighting & receptacles (${VA_PER_SQFT} VA/ft² × ${round(area, 0)} ft²)`, va: generalLightingVa, demandVa: null },
    { key: 'circuits', label: `Small-appliance circuits (${circuits} × 1500 VA)`, va: SMALL_APPLIANCE_VA * circuits, demandVa: null },
    { key: 'laundry', label: 'Laundry circuit (1500 VA)', va: laundry, demandVa: null },
    { key: 'general', label: 'General load after 220.82(B): 100% of first 3 kVA + 35% of remainder', va: generalVa, demandVa: round(generalDemand) },
  ];
  for (const row of applianceRows) breakdown.push({ key: `appliance:${row.name}`, label: row.name, va: row.va, demandVa: row.va });
  breakdown.push({ key: 'hvac', label: `Heating / A/C — ${hvac.label}`, va: hvac.va, demandVa: round(hvac.va), detail: hvac.detail });

  return {
    areaSqFt: area,
    generalVa: round(generalVa),
    generalAt100: round(generalAt100),
    generalRemainder: round(generalRemainder),
    generalDemand: round(generalDemand),
    applianceVa: round(applianceVa),
    hvacVa: round(hvac.va),
    hvacOption: hvac.option,
    hvacDetail: hvac.detail,
    totalVa: round(totalVa),
    amps: round(amps, 1),
    recommendedService: recommended,
    serviceVa,
    headroomPct: serviceVa ? round(((serviceVa - totalVa) / serviceVa) * 100, 1) : null,
    breakdown,
    warnings,
  };
}

// Reverse check: given a service size, how much spare capacity is left for new load?
function spareCapacity(result, serviceAmps) {
  const amps = num(serviceAmps, result && result.recommendedService);
  if (!amps) throw new Error('Service size is required');
  const capacityVa = amps * VOLTS;
  const used = num(result && result.totalVa, 0);
  return {
    serviceAmps: amps,
    capacityVa: round(capacityVa),
    usedVa: round(used),
    spareVa: round(capacityVa - used),
    spareAmps: round((capacityVa - used) / VOLTS, 1),
    overloaded: used > capacityVa,
  };
}

module.exports = {
  VA_PER_SQFT,
  SMALL_APPLIANCE_VA,
  LAUNDRY_VA,
  GENERAL_AT_100_VA,
  VOLTS,
  STANDARD_SERVICES,
  HVAC_TYPES,
  hvacDemand,
  serviceFor,
  sizeService,
  spareCapacity,
};
