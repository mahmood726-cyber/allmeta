/**
 * Smoke tests for WinRatioEngine
 *
 * Minimum coverage to prevent syntactic damage from shipping undetected
 * (the maicSTC.js incident of 2026-04-15). Deeper domain tests welcome.
 *
 * Win Ratio per Pocock et al. (2012), Buyse (2010), Dong et al. (2018).
 */

'use strict';

const { WinRatioEngine, normalCDF, normalQuantile } = require('../../src/engine/winRatio');

describe('WinRatioEngine - smoke', () => {
    test('module exports WinRatioEngine constructor', () => {
        expect(typeof WinRatioEngine).toBe('function');
    });

    test('default constructor does not throw', () => {
        expect(() => new WinRatioEngine()).not.toThrow();
    });

    test('instance has expected prototype', () => {
        const engine = new WinRatioEngine();
        expect(engine).toBeInstanceOf(WinRatioEngine);
    });

    test('normalCDF(0) equals 0.5 within tolerance', () => {
        expect(Math.abs(normalCDF(0) - 0.5)).toBeLessThan(1e-6);
    });

    test('normalQuantile(0.5) equals 0 within tolerance', () => {
        expect(Math.abs(normalQuantile(0.5))).toBeLessThan(1e-6);
    });

    test('accepts custom confidence level', () => {
        const engine = new WinRatioEngine({ confidenceLevel: 0.99 });
        expect(engine).toBeInstanceOf(WinRatioEngine);
    });
});


test.each(['matched', 'unmatched'])('follow-up censors late events (%s)', method => {
    const followUp = 10;
    const treatment = { time: 20, event: 1 };
    const control = { time: 10, event: 0 };
    // Administrative event indicator: delta_tau = delta * I(T <= tau).
    const tEvent = treatment.event * Number(treatment.time <= followUp);
    const cEvent = control.event * Number(control.time <= followUp);
    const expectedTies = Number(tEvent === 0 && cEvent === 0);
    const result = new WinRatioEngine().compute(
        [{ id: 1, outcomes: { death: treatment } }],
        [{ id: 1, outcomes: { death: control } }], ['death'], { followUp, method });
    expect(result.ties).toBe(expectedTies);
    expect(result.losses).toBe(0);
    expect(result.wins).toBe(0);
});
