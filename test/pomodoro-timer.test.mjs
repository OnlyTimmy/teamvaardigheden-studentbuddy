import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CountdownTimer,
    createPomodoroRewardTracker,
    POMODORO_MODES,
    STUDY_COMPLETION_REWARD,
} from '../javascript/pomodoro-timer.mjs';

function createTimer(durationSeconds = 10) {
    let currentTime = 0;
    let scheduledCallback = null;
    let completionCount = 0;
    const ticks = [];

    const timer = new CountdownTimer({
        durationSeconds,
        now: () => currentTime,
        setTimer: (callback) => {
            scheduledCallback = callback;
            return 1;
        },
        clearTimer: () => {
            scheduledCallback = null;
        },
        onTick: (remaining, progress) => ticks.push({ remaining, progress }),
        onComplete: () => {
            completionCount += 1;
        },
    });

    return {
        timer,
        ticks,
        advance(milliseconds) {
            currentTime += milliseconds;
            scheduledCallback?.();
        },
        get completionCount() {
            return completionCount;
        },
    };
}

test('productietijden blijven 25 en 5 minuten', () => {
    assert.equal(POMODORO_MODES.study.durationSeconds, 1500);
    assert.equal(POMODORO_MODES.break.durationSeconds, 300);
});

test('telt af op basis van werkelijk verstreken tijd', () => {
    const clock = createTimer();
    clock.timer.start();
    clock.advance(3250);

    assert.equal(clock.ticks.at(-1).remaining, 7);
    assert.equal(Math.round(clock.ticks.at(-1).progress), 33);
});

test('pauzeren en hervatten behoudt de resterende tijd', () => {
    const clock = createTimer();
    clock.timer.start();
    clock.advance(4000);
    clock.timer.pause();
    clock.advance(3000);

    assert.equal(clock.timer.remainingSeconds, 6);
    clock.timer.start();
    clock.advance(6000);
    assert.equal(clock.timer.remainingSeconds, 0);
    assert.equal(clock.completionCount, 1);
});

test('reset stopt de timer en herstelt de volledige duur', () => {
    const clock = createTimer();
    clock.timer.start();
    clock.advance(5000);
    clock.timer.reset();

    assert.equal(clock.timer.isRunning, false);
    assert.equal(clock.timer.remainingSeconds, 10);
    assert.equal(clock.ticks.at(-1).progress, 0);
});

test('wisselen van modus stopt de sessie en gebruikt de nieuwe duur', () => {
    const clock = createTimer(POMODORO_MODES.study.durationSeconds);
    clock.timer.start();
    clock.advance(5000);
    clock.timer.reset(POMODORO_MODES.break.durationSeconds);

    assert.equal(clock.timer.isRunning, false);
    assert.equal(clock.timer.remainingSeconds, POMODORO_MODES.break.durationSeconds);
    assert.equal(clock.ticks.at(-1).progress, 0);
});

test('voltooit exact eenmaal en gaat niet onder nul', () => {
    const clock = createTimer();
    clock.timer.start();
    clock.advance(15000);
    clock.advance(1000);

    assert.equal(clock.timer.remainingSeconds, 0);
    assert.equal(clock.timer.isRunning, false);
    assert.equal(clock.completionCount, 1);
});

test('herhaald starten maakt geen tweede interval', () => {
    const clock = createTimer();
    clock.timer.start();
    const endTimeAfterFirstStart = clock.timer.endsAt;
    clock.timer.start();

    assert.equal(clock.timer.endsAt, endTimeAfterFirstStart);
});

test('een voltooide studiesessie levert exact eenmaal tien punten op', () => {
    let balance = 0;
    const rewards = createPomodoroRewardTracker({
        addPoints(amount) {
            balance += amount;
        },
    });

    assert.equal(rewards.rewardCompletion('study'), STUDY_COMPLETION_REWARD);
    assert.equal(rewards.rewardCompletion('study'), 0);
    assert.equal(balance, 10);
});

test('een tweede volledig afgeronde studiesessie brengt het saldo op twintig', () => {
    let balance = 0;
    const rewards = createPomodoroRewardTracker({ addPoints: (amount) => { balance += amount; } });

    rewards.rewardCompletion('study');
    rewards.startNewSession();
    rewards.rewardCompletion('study');
    assert.equal(balance, 20);
});

test('pauze, vroegtijdige reset en moduswissel leveren geen punten op', () => {
    let balance = 0;
    const rewards = createPomodoroRewardTracker({ addPoints: (amount) => { balance += amount; } });

    rewards.rewardCompletion('break');
    rewards.startNewSession();
    rewards.startNewSession();
    rewards.rewardCompletion('break');
    assert.equal(balance, 0);
});
