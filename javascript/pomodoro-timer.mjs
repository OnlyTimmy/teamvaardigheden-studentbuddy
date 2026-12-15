// Pomodoro Timer Module where we deside how long a study sessios or break is
export const POMODORO_MODES = {
    study: { label: 'Studie', durationSeconds: 25 * 60 },
    break: { label: 'Pauze', durationSeconds: 5 * 60 },
};

//how many points you get for completing a study session
export const STUDY_COMPLETION_REWARD = 10;

// Creates a tracker for rewarding points after completing a study session.
export function createPomodoroRewardTracker(pointsStore) {
    let rewardedCurrentSession = false;

    return {
        startNewSession() {
            rewardedCurrentSession = false;
        },

        rewardCompletion(modeId) {
            if (modeId !== 'study' || rewardedCurrentSession || !pointsStore) {
                return 0;
            }

            rewardedCurrentSession = true;
            pointsStore.addPoints(STUDY_COMPLETION_REWARD);
            return STUDY_COMPLETION_REWARD;
        },
    };
}


// CountdownTimer class that handles the countdown logic for the Pomodoro timer.
export class CountdownTimer {
    constructor({
        durationSeconds,
        onTick,
        onComplete,
        now = () => Date.now(),
        setTimer = (callback, delay) => window.setInterval(callback, delay),
        clearTimer = (timerId) => window.clearInterval(timerId),
    }) {
        this.durationMilliseconds = durationSeconds * 1000;
        this.remainingMilliseconds = this.durationMilliseconds;
        this.onTick = onTick;
        this.onComplete = onComplete;
        this.now = now;
        this.setTimer = setTimer;
        this.clearTimer = clearTimer;
        this.timerId = null;
        this.endsAt = null;
    }

    // Returns true if the timer is currently running, false otherwise.
    get isRunning() {
        return this.timerId !== null;
    }
// Returns the remaining time in seconds, rounded up to the nearest whole number.
    get remainingSeconds() {
        return Math.ceil(this.remainingMilliseconds / 1000);
    }
// Starts the countdown timer if it's not already running and there is remaining time.
    start() {
        if (this.isRunning || this.remainingMilliseconds <= 0) {
            return;
        }

        this.endsAt = this.now() + this.remainingMilliseconds;
        this.timerId = this.setTimer(() => this.update(), 250);
        this.emitTick();
    }
// Pauses the countdown timer if it's currently running, preserving the remaining time.
    pause() {
        if (!this.isRunning) {
            return;
        }

        this.remainingMilliseconds = Math.max(0, this.endsAt - this.now());
        this.stopInterval();
        this.emitTick();
    }
// Resets the countdown timer to a specified duration (in seconds) or the original duration if not provided.
    reset(durationSeconds = this.durationMilliseconds / 1000) {
        this.stopInterval();
        this.durationMilliseconds = durationSeconds * 1000;
        this.remainingMilliseconds = this.durationMilliseconds;
        this.emitTick();
    }
// Updates the remaining time and emits a tick event. If the timer reaches zero, it stops and calls the onComplete callback.
    update() {
        if (!this.isRunning) {
            return;
        }

        this.remainingMilliseconds = Math.max(0, this.endsAt - this.now());
        this.emitTick();

        if (this.remainingMilliseconds === 0) {
            this.stopInterval();
            this.onComplete();
        }
    }
// Destroys the timer by stopping any ongoing interval and resetting the endsAt property.
    destroy() {
        this.stopInterval();
    }
// Emits a tick event to update the remaining time and progress percentage.
    emitTick() {
        const progress = this.durationMilliseconds === 0
            ? 100
            : ((this.durationMilliseconds - this.remainingMilliseconds) / this.durationMilliseconds) * 100;
        this.onTick(this.remainingSeconds, Math.min(100, Math.max(0, progress)));
    }
// Stops the interval timer if it's currently running and resets the endsAt property.
    stopInterval() {
        if (this.timerId !== null) {
            this.clearTimer(this.timerId);
            this.timerId = null;
        }
        this.endsAt = null;
    }
}

// Formats a given total number of seconds into a string in the format "MM:SS".
function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}
// Initializes the Pomodoro timer functionality on the page, setting up event listeners and rendering the initial state.
export function initializePomodoroTimer({ pointsStore } = {}) {
    const timeDisplay = document.querySelector('#pomodoro-time');
    if (!timeDisplay) {
        return;
    }

    //
    const modeButtons = document.querySelectorAll('[data-pomodoro-mode]');
    const modeLabel = document.querySelector('#pomodoro-mode-label');
    const progress = document.querySelector('#pomodoro-progress');
    const progressBar = progress.querySelector('span');
    const startButton = document.querySelector('#start-pomodoro');
    const pauseButton = document.querySelector('#pause-pomodoro');
    const resetButton = document.querySelector('#reset-pomodoro');
    const status = document.querySelector('#pomodoro-status');
    let activeModeId = 'study';
    const rewardTracker = createPomodoroRewardTracker(pointsStore);

    // Renders the remaining time and progress percentage on the page, updating the display and accessibility attributes.
    function render(remainingSeconds, progressPercentage) {
        const minutes = Math.floor(remainingSeconds / 60);
        const seconds = remainingSeconds % 60;
        timeDisplay.textContent = formatTime(remainingSeconds);
        timeDisplay.setAttribute('aria-label', `${minutes} minuten en ${seconds} seconden resterend`);
        progress.setAttribute('aria-valuenow', Math.round(progressPercentage).toString());
        progressBar.style.width = `${progressPercentage}%`;
    }

    function showReadyStatus(message = 'Klaar om te starten.') {
        status.textContent = message;
        status.classList.remove('is-complete');
    }
// Creates a new CountdownTimer instance with the selected mode's duration and sets up callbacks for ticking and completion.
    const timer = new CountdownTimer({
        durationSeconds: POMODORO_MODES[activeModeId].durationSeconds,
        onTick: render,
        onComplete: () => {
            const mode = POMODORO_MODES[activeModeId];
            const earnedPoints = rewardTracker.rewardCompletion(activeModeId);
            startButton.disabled = true;
            pauseButton.disabled = true;
            pauseButton.textContent = 'Pauzeren';
            status.textContent = earnedPoints > 0
                ? `Goed gedaan! Je hebt 25 minuten gestudeerd en ${earnedPoints} punten verdiend.`
                : `${mode.label}sessie voltooid! Kies een sessie om verder te gaan.`;
            status.classList.add('is-complete');
        },
    });

    function selectMode(modeId) {
        const mode = POMODORO_MODES[modeId];
        if (!mode) {
            return;
        }

        activeModeId = modeId;
        timer.reset(mode.durationSeconds);
        rewardTracker.startNewSession();
        modeButtons.forEach((button) => {
            const isActive = button.dataset.pomodoroMode === modeId;
            button.classList.toggle('is-active', isActive);
            button.setAttribute('aria-pressed', isActive.toString());
        });
        modeLabel.textContent = `${mode.label} is geselecteerd`;
        startButton.disabled = false;
        pauseButton.disabled = true;
        pauseButton.textContent = 'Pauzeren';
        showReadyStatus(`${mode.label}sessie ingesteld op ${formatTime(mode.durationSeconds)}.`);
    }

    modeButtons.forEach((button) => {
        button.addEventListener('click', () => selectMode(button.dataset.pomodoroMode));
    });

    startButton.addEventListener('click', () => {
        timer.start();
        startButton.disabled = true;
        pauseButton.disabled = false;
        pauseButton.textContent = 'Pauzeren';
        showReadyStatus(`${POMODORO_MODES[activeModeId].label}sessie is gestart.`);
    });

    pauseButton.addEventListener('click', () => {
        if (timer.isRunning) {
            timer.pause();
            pauseButton.textContent = 'Hervatten';
            status.textContent = 'Timer gepauzeerd.';
            return;
        }

        timer.start();
        pauseButton.textContent = 'Pauzeren';
        status.textContent = 'Timer hervat.';
    });

    resetButton.addEventListener('click', () => {
        timer.reset(POMODORO_MODES[activeModeId].durationSeconds);
        rewardTracker.startNewSession();
        startButton.disabled = false;
        pauseButton.disabled = true;
        pauseButton.textContent = 'Pauzeren';
        showReadyStatus('Timer opnieuw ingesteld.');
    });

    window.addEventListener('pagehide', () => timer.destroy(), { once: true });
    render(POMODORO_MODES[activeModeId].durationSeconds, 0);
}
