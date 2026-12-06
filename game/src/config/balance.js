// @ts-check
// Balance constants. Source: spec/buildings-and-tech-tree.md, spec/game-dilemma.md,
// spec/dashboard.md, spec/lighting-shadows-particles.md. (javaslat) = proposal not yet approved.

export const BALANCE = {
  startMoney: 1000,                 // (javaslat)
  startStock: { energy: 150 },      // approved; 0 coal is a proposal
  energyLoss: 0.1,                  // lost without a transformer
  spentFuelRemovalFee: 150,         // $ per unit, automatic (approved 2026-12-06; spent fuel takes 10 storage places each)
  decorationFine: 20,               // $ per decorated cell built over
  specializationDiscount: 0.1,
  vehicleBonusEach: 0.01,
  vehicleBonusMax: 0.1,
  excavatorBoost: 0.5,
  scrubCap: 0.9,                    // (javaslat) multiplicative stacking, at most 90%
  reserveMinutesDefault: 5,         // operating reserve kept back from selling
  destroyRefund: 0.5,
  secondsPerDay: 120,               // 1 game day = 2 real minutes
  fogWindowBuckets: 120,            // (javaslat) 120 buckets of 5 s = last 5 game days
  fogBucketSeconds: 5,
  fogReference: 500,                // (javaslat) E_ref: emission of the last 5 days that means full fog
  co2Full: 6240,                    // CO2 points that make 100% (a strong fossil base adds ~52 points/min)
  co2Lethal: 20,                    // percent: game over (approved 2026-12-05; ~24 min for a strong fossil base)
  co2Warn: 15,                      // percent: the HUD value flashes red (approved)
  simStep: 0.1,                     // seconds per logic step
  speeds: [1, 2, 5],                // game speed choices (approved 2026-12-06)
  buildingGap: 1,                   // free cells required between two buildings (approved 2026-12-06)
  scrubRange: 1,                    // a scrubber cleans buildings at most this many free cells away
};
