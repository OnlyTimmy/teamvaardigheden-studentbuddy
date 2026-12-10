import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const debuggingUrl = process.env.CHROME_DEBUGGING_URL ?? 'http://127.0.0.1:9222';
const httpUrl = 'http://127.0.0.1:8765/html/index.html#pomodoro';
const fileUrl = `${pathToFileURL(resolve('html/index.html')).href}#pomodoro`;
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));

const targets = await fetch(`${debuggingUrl}/json/list`).then((response) => response.json());
const pageTarget = targets.find((target) => target.type === 'page');
assert.ok(pageTarget, 'Chrome heeft geen beschikbaar paginadoel');

const socket = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((resolveOpen, rejectOpen) => {
    socket.addEventListener('open', resolveOpen, { once: true });
    socket.addEventListener('error', rejectOpen, { once: true });
});

let nextMessageId = 1;
const pendingCommands = new Map();
const eventWaiters = new Map();
let browserErrors = [];

socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
        const pending = pendingCommands.get(message.id);
        pendingCommands.delete(message.id);
        if (message.error) {
            pending.reject(new Error(message.error.message));
        } else {
            pending.resolve(message.result);
        }
        return;
    }

    if (message.method === 'Runtime.exceptionThrown') {
        browserErrors.push(message.params.exceptionDetails.exception?.description
            ?? message.params.exceptionDetails.text);
    }
    if (message.method === 'Log.entryAdded'
        && message.params.entry.level === 'error'
        && !message.params.entry.url?.endsWith('/favicon.ico')) {
        browserErrors.push(message.params.entry.text);
    }

    const waiters = eventWaiters.get(message.method) ?? [];
    waiters.splice(0).forEach((resolveEvent) => resolveEvent(message.params));
});

function send(method, params = {}) {
    const id = nextMessageId;
    nextMessageId += 1;
    socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolveCommand, rejectCommand) => {
        pendingCommands.set(id, { resolve: resolveCommand, reject: rejectCommand });
    });
}

function waitForEvent(method, timeout = 10000) {
    return new Promise((resolveEvent, rejectEvent) => {
        const waiters = eventWaiters.get(method) ?? [];
        const timer = setTimeout(() => rejectEvent(new Error(`Timeout voor ${method}`)), timeout);
        waiters.push((params) => {
            clearTimeout(timer);
            resolveEvent(params);
        });
        eventWaiters.set(method, waiters);
    });
}

async function advanceVirtualTime(milliseconds) {
    const virtualTimeFinished = waitForEvent('Emulation.virtualTimeBudgetExpired');
    await send('Emulation.setVirtualTimePolicy', {
        policy: 'advance',
        budget: milliseconds,
        maxVirtualTimeTaskStarvationCount: 100,
    });
    await virtualTimeFinished;
}

async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
    });
    if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result.value;
}

async function navigate(url) {
    browserErrors = [];
    await send('Page.navigate', { url });
    for (let attempt = 0; attempt < 50; attempt += 1) {
        await delay(100);
        if (await evaluate('document.readyState === "complete"')) {
            await delay(300);
            return;
        }
    }
    throw new Error(`Pagina werd niet tijdig geladen: ${url}`);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 1,
    mobile: true,
});

await navigate(fileUrl);
const fileResult = {
    timerBeforeClick: await evaluate('document.querySelector("#pomodoro-time").textContent'),
    studyTipCount: await evaluate('document.querySelectorAll("#study-tips-list .study-tip").length'),
    consoleErrors: browserErrors,
};
await evaluate('document.querySelector("#start-pomodoro").click()');
await delay(1250);
fileResult.timerAfterClick = await evaluate('document.querySelector("#pomodoro-time").textContent');

await navigate(httpUrl);
await evaluate(`
    localStorage.removeItem('studentbuddy-theme');
    localStorage.removeItem('studentbuddy-points');
`);
await navigate(httpUrl);
assert.equal(await evaluate('document.querySelector("#points-balance").textContent'), '0');
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'light');
assert.equal(await evaluate('document.querySelector(".theme-toggle").hidden'), false);
assert.equal(await evaluate('document.querySelector(".theme-toggle").getAttribute("aria-label")'), 'Schakel naar donkere modus');

await evaluate('document.querySelector(".theme-toggle").click()');
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');
assert.equal(await evaluate('localStorage.getItem("studentbuddy-theme")'), 'dark');
assert.equal(await evaluate('document.querySelector(".theme-toggle").getAttribute("aria-label")'), 'Schakel naar lichte modus');
assert.deepEqual(
    await evaluate(`
        [...document.querySelectorAll('.content-panel, .study-tip, .relaxation-card, .pomodoro-card, .exercise-player, input')]
            .map((element) => getComputedStyle(element).backgroundColor)
            .filter((color, index, colors) => colors.indexOf(color) === index)
    `),
    ['rgb(23, 37, 45)', 'rgb(28, 45, 54)', 'rgb(26, 42, 50)'],
);

await navigate(httpUrl);
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');
assert.equal(await evaluate('document.querySelector(".theme-toggle").getAttribute("aria-pressed")'), 'true');
await evaluate('document.querySelector(".theme-toggle").click()');
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'light');
assert.equal(await evaluate('localStorage.getItem("studentbuddy-theme")'), 'light');

await evaluate('localStorage.setItem("studentbuddy-theme", "onbekend")');
await navigate(httpUrl);
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'light');
await evaluate('document.querySelector(".theme-toggle").click()');
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');

for (const viewport of [
    { width: 768, height: 900 },
    { width: 1440, height: 1000 },
]) {
    await send('Emulation.setDeviceMetricsOverride', {
        ...viewport,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await delay(100);
    assert.equal(await evaluate('window.innerWidth'), viewport.width);
    assert.notEqual(await evaluate('getComputedStyle(document.querySelector(".theme-toggle")).display'), 'none');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".menu-toggle")).display'), 'none');
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
}

await send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 1,
    mobile: true,
});
await delay(100);
assert.equal(await evaluate('window.innerWidth'), 375);
assert.notEqual(await evaluate('getComputedStyle(document.querySelector(".theme-toggle")).display'), 'none');
assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
assert.equal(await evaluate('document.querySelector(".menu-toggle").hidden'), false);
assert.equal(await evaluate('getComputedStyle(document.querySelector("#main-navigation")).display'), 'none');
assert.deepEqual(
    await evaluate('[...document.querySelectorAll(".nav-links a")].map((link) => link.hash)'),
    ['#home', '#studietips', '#takenlijst', '#pomodoro', '#ontspanning', '#contact'],
);

for (const sectionId of ['home', 'studietips', 'takenlijst', 'ontspanning', 'pomodoro', 'contact']) {
    await evaluate('document.querySelector(".menu-toggle").click()');
    assert.equal(await evaluate('document.querySelector(".menu-toggle").getAttribute("aria-expanded")'), 'true');
    await evaluate(`document.querySelector('a[href="#${sectionId}"]').click()`);
    await delay(100);
    assert.equal(await evaluate('location.hash'), `#${sectionId}`);
    assert.equal(await evaluate(`document.querySelector('#${sectionId}').hidden`), false);
    assert.equal(await evaluate('document.querySelector(".menu-toggle").getAttribute("aria-expanded")'), 'false');
}

assert.equal(await evaluate('document.querySelector("#pomodoro-time").textContent'), '25:00');
assert.equal(await evaluate('document.querySelector("#start-pomodoro").disabled'), false);

await evaluate(`
    location.hash = 'contact';
    document.querySelector('.contact-form').requestSubmit();
`);
assert.equal(await evaluate('document.querySelector("#contact-name-error").textContent'), 'Vul dit veld in.');
assert.equal(await evaluate('document.querySelector("#contact-name").getAttribute("aria-invalid")'), 'true');

await evaluate(`
    document.querySelector("#contact-name").value = 'Teststudent';
    document.querySelector("#contact-email").value = 'geen-email';
    document.querySelector("#contact-message").value = 'Een suggestie.';
    document.querySelector('.contact-form').requestSubmit();
`);
assert.equal(await evaluate('document.querySelector("#contact-email-error").textContent'), 'Vul een geldig e-mailadres in.');
assert.equal(await evaluate('document.querySelector("#contact-email").getAttribute("aria-invalid")'), 'true');

await evaluate(`
    document.querySelector("#contact-email").value = 'student@example.com';
    document.querySelector('.contact-form').requestSubmit();
`);
assert.equal(await evaluate('document.querySelector("#contact-status").hidden'), false);
assert.match(await evaluate('document.querySelector("#contact-status").textContent'), /niet verzonden of opgeslagen/);
assert.deepEqual(
    await evaluate('[...document.querySelectorAll(".contact-form input, .contact-form textarea")].map((field) => field.value)'),
    ['', '', ''],
);

await evaluate('document.querySelector("#start-pomodoro").click()');
await delay(1250);
const studyRunningTime = await evaluate('document.querySelector("#pomodoro-time").textContent');
if (studyRunningTime === '25:00') {
    console.error(JSON.stringify({
        status: await evaluate('document.querySelector("#pomodoro-status").textContent'),
        startDisabled: await evaluate('document.querySelector("#start-pomodoro").disabled'),
        pauseDisabled: await evaluate('document.querySelector("#pause-pomodoro").disabled'),
        browserErrors,
    }, null, 2));
}
assert.notEqual(studyRunningTime, '25:00', 'studietimer telt niet af na Start');

await evaluate('document.querySelector("#pause-pomodoro").click()');
const pausedTime = await evaluate('document.querySelector("#pomodoro-time").textContent');
await delay(1250);
assert.equal(await evaluate('document.querySelector("#pomodoro-time").textContent'), pausedTime);
assert.equal(await evaluate('document.querySelector("#pause-pomodoro").textContent'), 'Hervatten');

await evaluate('document.querySelector("#pause-pomodoro").click()');
await delay(1250);
assert.notEqual(await evaluate('document.querySelector("#pomodoro-time").textContent'), pausedTime);

await evaluate('document.querySelector("#reset-pomodoro").click()');
assert.equal(await evaluate('document.querySelector("#pomodoro-time").textContent'), '25:00');
assert.equal(await evaluate('document.querySelector("#points-balance").textContent'), '0');

await evaluate('document.querySelector("[data-pomodoro-mode=break]").click()');
assert.equal(await evaluate('document.querySelector("#pomodoro-time").textContent'), '05:00');
await evaluate('document.querySelector("#start-pomodoro").click()');
await delay(1250);
assert.notEqual(await evaluate('document.querySelector("#pomodoro-time").textContent'), '05:00');

assert.equal(await evaluate('document.querySelectorAll("#study-tips-list .study-tip").length'), 4);
await evaluate(`
    location.hash = 'takenlijst';
    document.querySelector('#task-input').value = 'Browsertest';
    document.querySelector('.task-form').requestSubmit();
`);
await delay(100);
assert.equal(await evaluate('document.querySelectorAll(".task-list .task-item").length'), 1);
assert.equal(await evaluate(`document.querySelector('a[href="#takenlijst"]').getAttribute('aria-current')`), 'page');

await evaluate(`
    location.hash = 'ontspanning';
    document.querySelector('[data-start-exercise="breathing"]').click();
`);
await delay(400);
assert.equal(await evaluate('document.querySelector("#exercise-player").hidden'), false);
assert.notEqual(await evaluate('document.querySelector("#exercise-timer").textContent'), '');
await evaluate('document.querySelector("#stop-exercise").click()');

await evaluate('document.querySelector(".theme-toggle").click()');
assert.equal(await evaluate('document.documentElement.dataset.theme'), 'light');
assert.equal(await evaluate('localStorage.getItem("studentbuddy-theme")'), 'light');

await advanceVirtualTime(301000);
assert.equal(await evaluate('document.querySelector("#pomodoro-time").textContent'), '00:00');
assert.match(await evaluate('document.querySelector("#pomodoro-status").textContent'), /Pauzesessie voltooid/);
assert.equal(await evaluate('document.querySelector("#points-balance").textContent'), '0');

await evaluate(`
    document.querySelector('[data-pomodoro-mode="study"]').click();
    document.querySelector('#start-pomodoro').click();
`);
await advanceVirtualTime(1501000);
assert.equal(await evaluate('document.querySelector("#points-balance").textContent'), '10');
assert.equal(await evaluate('localStorage.getItem("studentbuddy-points")'), '10');
assert.match(await evaluate('document.querySelector("#pomodoro-status").textContent'), /10 punten verdiend/);

await evaluate(`
    document.querySelector('#reset-pomodoro').click();
    document.querySelector('#start-pomodoro').click();
`);
await advanceVirtualTime(1501000);
assert.equal(await evaluate('document.querySelector("#points-balance").textContent'), '20');
assert.equal(await evaluate('localStorage.getItem("studentbuddy-points")'), '20');

assert.deepEqual(browserErrors, [], `Consolefouten via HTTP: ${browserErrors.join('\n')}`);
const httpResult = {
    start: studyRunningTime,
    pause: pausedTime,
    reset: '25:00',
    breakMode: '05:00',
    completion: 'Pauze voltooid zonder punten; twee studiesessies leveren 20 punten op',
    points: '0, 10 en 20 direct zichtbaar en opgeslagen',
    themes: 'light, dark, opslag, reload en ongeldige waarde ok',
    responsiveThemes: 'ok op 375px, 768px en 1440px',
    hamburgerMenu: 'ok op 375px; alle 6 links sluiten en navigeren correct',
    contactForm: 'verplichte velden, e-mailvalidatie, formulier leegmaken en statusmelding ok',
    existingFeatures: 'ok',
    consoleErrors: browserErrors,
};

console.log(JSON.stringify({ http: httpResult, file: fileResult }, null, 2));
socket.close();
