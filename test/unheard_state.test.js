// Provisional 'unheard' note state: no verdict yet, and the live pitch
// detector hasn't heard the note shortly after it reached the strike line.
// Renderers can show it as missed early (3D highway "missed notes fall off");
// the final verdict still decides the score.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadDetectionCore } = require('./_loader');

const base = { note: { s: 1, f: 3 }, chartTime: 10, latencyOffset: 0.08, liveFresh: true };

test('_ndIsUnheard: only after latency + 0.12 s, and only while not heard', () => {
    const { isUnheard } = loadDetectionCore();
    assert.equal(isUnheard({ ...base, songT: 10.1 }), false, 'too early: the sound is still on its way');
    assert.equal(isUnheard({ ...base, songT: 10.21 }), true, 'not heard by 0.2 s');
    assert.equal(isUnheard({ ...base, songT: 10.21, heardAt: 10.05 }), false, 'heard');
    assert.equal(isUnheard({ ...base, songT: 10.21, heardAt: 12 }), true, 'heard on a later pass (seek back) does not count');
    assert.equal(isUnheard({ ...base, songT: 10.21, heardAt: 9 }), true, 'heard long before the note does not count');
});

test('_ndIsUnheard: needs a running live detector, skips unpitched notes', () => {
    const { isUnheard } = loadDetectionCore();
    assert.equal(isUnheard({ ...base, songT: 10.3, liveFresh: false }), false);
    for (const flag of ['mt', 'hm', 'hp', 'fhm']) {
        assert.equal(isUnheard({ ...base, note: { s: 1, f: 3, [flag]: 1 }, songT: 10.3 }), false, flag);
    }
});

test('_ndIsUnheard: a sustained note is unheard early too, until the verdict is due', () => {
    const { isUnheard } = loadDetectionCore();
    const sus = { ...base, note: { s: 1, f: 3, sus: 2 } };
    assert.equal(isUnheard({ ...sus, songT: 10.25 }), true, 'early, not after the 2 s sustain');
    assert.equal(isUnheard({ ...sus, songT: 13.4 }), true);
    assert.equal(isUnheard({ ...sus, songT: 13.6 }), false, 'past sustain + 1.5 s');
});

test('noteStateFor returns unheard without a verdict, and the verdict wins', () => {
    const core = loadDetectionCore();
    const det = core.createNoteDetector();
    let t = 0;
    core.highway.getTime = () => t;
    det._setEnabledForTest(true);
    det._setLivePitchForTest(-1, 0);          // live detector running, hearing nothing
    const note = { s: 1, f: 3 };
    t = 10.05;
    assert.equal(det._noteStateFor(note, 10), null, 'still within the heard window');
    t = 10.25;
    det._setLivePitchForTest(-1, 0);
    const st = det._noteStateFor(note, 10);
    assert.equal(st && st.state, 'unheard');
    // A final verdict replaces the provisional state.
    det._recordJudgment('10.000_1_3', { hit: true, note, noteTime: 10, judgedAt: 10.25 });
    const after = det._noteStateFor(note, 10);
    assert.equal(after && after.state, 'hit');
    det.destroy();
});
