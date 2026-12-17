// @ts-check
// Balance constants. Source: spec/buildings-and-tech-tree.md, spec/game-dilemma.md,
// spec/dashboard.md, spec/lighting-shadows-particles.md. (javaslat) = proposal not yet approved.

export const BALANCE = {
  startMoney: 1000,                 // (javaslat)
  homeSpacing: 1000,                // multiplayer: cells (5 m) at least between two players' starts (2026-12-08)
  homeJitter: 100,                  // up to this many cells more, per axis, from the seed (so the starts vary)
  startStock: { energy: 150 },      // approved; 0 coal is a proposal
  energyLoss: 0.1,                  // lost without a transformer
  spentFuelRemovalFee: 30,          // $ per unit, taken away only by hand on the MARKET page (economy review J8, 2026-12-06)
  decorationFine: 20,               // $ per decorated cell built over
  specializationDiscount: 0.1,
  vehicleBonusEach: 0.01,
  vehicleBonusMax: 0.1,
  excavatorBoost: 0.5,
  scrubCap: 0.9,                    // (javaslat) multiplicative stacking, at most 90% (CO2 and smog alike)
  reserveMinutesDefault: 5,         // operating reserve kept back from selling
  destroyRefund: 0.5,
  secondsPerDay: 120,               // 1 game day = 2 real minutes
  fogWindowBuckets: 120,            // (javaslat) 120 buckets of 5 s = last 5 game days
  fogBucketSeconds: 5,
  fogReference: 500,                // (javaslat) E_ref: emission of the last 5 days that means full fog
  co2Full: 6240,                    // CO2 points that make 100% (a strong fossil base adds ~52 points/min)
  co2Lethal: 20,                    // percent: game over (approved 2026-12-05; ~24 min for a strong fossil base)
  co2Warn: 15,                      // percent: the HUD value flashes red (approved)
  // CrazyGames rewarded ads, single player (spec/crazygames.md#reklám; approved 2026-12-17):
  rewardBonusMin: 500,              // the money bonus: the last whole day's sales, at least this much
  rewardBonusFirstSec: 300,         // real seconds of play before the first money bonus is offered
  rewardBonusEverySec: 600,         // real seconds between two money bonuses
  secondChanceCo2: 15,              // percent: the CO2 after the second chance at GAME OVER (once per game)
  simStep: 0.1,                     // seconds per logic step
  speeds: [1, 2, 5],                // game speed choices (approved 2026-12-06)
  buildingGap: 1,                   // free cells required between two buildings (approved 2026-12-06)
  scrubRange: 3,                    // a scrubber cleans buildings at most this many free cells away
  // ---- economy review, approved 2026-12-06 (plans/economy-review.md); the numbers are proposals to be play-tested
  carbonFeePerDay: 0.25,            // J6: polluters pay $ per CO2 point; the fee grows by this much every game day
  carbonFeeMax: 20,                 //     ... up to this many $ per point
  marketHalfLife: 240,              // J2: seconds until half of a flooded market recovers (2 game days)
  marketDepthMul: { energy: 0.6 }, // per-product factor of the market depth: energy saturates sooner (a pure-energy economy is capped)
  marketDepth: 30000,               //     $ of base value sold within the recovery time that halves a product's price
  greenPerDay: 0.985,               // J4: clean build prices x this every game day (the world learns) ...
  greenPerBuild: 0.995,              //     ... and x this for every clean building the player has built (own experience)
  greenFloor: 0.5,                  //     never below this share of the list price
  switchOnMinutes: 5,               // energy rule: a building it switched off goes back on if the production surplus
                                    //     covers it, or the stored energy covers the deficit for this many minutes
};
