// Workday Helper - content script

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Convert "09:00" (HTML time input) to "9:00 AM" (Workday format)
function toWorkdayTime(t) {
    const [hStr, mStr] = t.split(":");
    let h = parseInt(hStr, 10);
    const m = mStr;
    const ampm = h < 12 ? "AM" : "PM";
    if (h === 0) h = 12;
    else if (h > 12) h -= 12;
    return `${h}:${m} ${ampm}`;
}

// Set a GWT/React input value and fire all necessary events
function setInputValue(input, value) {
    const nativeInput = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
    );
    nativeInput.set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("blur", { bubbles: true }));
}

function setTextareaValue(ta, value) {
    const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value"
    );
    nativeSetter.set.call(ta, value);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    ta.dispatchEvent(new Event("change", { bubbles: true }));
}

// Wait for a selector to appear in DOM (timeout ms)
function waitFor(selector, timeout = 8000, root = document) {
    return new Promise((resolve, reject) => {
        const el = root.querySelector(selector);
        if (el) return resolve(el);

        const observer = new MutationObserver(() => {
            const found = root.querySelector(selector);
            if (found) {
                observer.disconnect();
                resolve(found);
            }
        });
        observer.observe(root.body ?? root, { childList: true, subtree: true });

        setTimeout(() => {
            observer.disconnect();
            reject(new Error(`Timeout waiting for: ${selector}`));
        }, timeout);
    });
}

// Wait until selector disappears from DOM
function waitForGone(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
        if (!document.querySelector(selector)) return resolve();

        const observer = new MutationObserver(() => {
            if (!document.querySelector(selector)) {
                observer.disconnect();
                resolve();
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });

        setTimeout(() => {
            observer.disconnect();
            // If dialog is still there, resolve anyway (user may have dismissed it)
            resolve();
        }, timeout);
    });
}

// Read hours entered for a calendar day slot (0=Sun..6=Sat)
function getHoursEntered(dayIndex) {
    const el = document.querySelector(
        `[data-automation-id="hoursEntered_${dayIndex}"]`
    );
    if (!el) return 0;
    const match = el.textContent.match(/Hours:\s*([\d.]+)/);
    return match ? parseFloat(match[1]) : 0;
}

// Click in the appointment panel at the column for dayIndex, around 9 AM row
function clickCalendarDay(dayIndex) {
    const panel = document.querySelector(".gwt-appointment-panel");
    if (!panel) throw new Error("Calendar panel not found");

    const rect = panel.getBoundingClientRect();

    const x = rect.left + ((dayIndex + 0.5) / 7) * rect.width;
    const y = rect.top + (9 / 24) * rect.height;

    const target = document.elementFromPoint(x, y);

    if (!target) {
        throw new Error("No element at point");
    }

    const events = [
        "pointermove",
        "mousemove",
        "pointerdown",
        "mousedown",
        "pointerup",
        "mouseup",
        "click"
    ];

    for (const type of events) {
        target.dispatchEvent(
            new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
                button: 0,
                buttons: type.includes("down") ? 1 : 0,
                view: window
            })
        );
    }
}

// Fill In/Out time fields inside an open Enter Time dialog
async function fillDialog(dialog, settings) {
    // Time widgets: first = In, second = Out
    const timeWidgets = dialog.querySelectorAll(
        '[data-automation-id="standaloneTimeWidget"]'
    );
    if (timeWidgets.length < 2) throw new Error("Time inputs not found in dialog");

    const inInput = timeWidgets[0].querySelector("input.gwt-TextBox");
    const outInput = timeWidgets[1].querySelector("input.gwt-TextBox");
    if (!inInput || !outInput) throw new Error("gwt-TextBox not found");

    // Focus In field and set value
    inInput.focus();
    setInputValue(inInput, toWorkdayTime(settings.startTime));
    await sleep(300);

    // Focus Out field and set value
    outInput.focus();
    setInputValue(outInput, toWorkdayTime(settings.endTime));
    await sleep(300);

    // Fill comment if provided
    if (settings.comment) {
        const ta = dialog.querySelector('[data-automation-id="textAreaField"]');
        if (ta) {
            ta.focus();
            setTextareaValue(ta, settings.comment);
            await sleep(200);
        }
    }
}

// Click the OK button inside an open Enter Time dialog
function clickOK(dialog) {
    const ok = dialog.querySelector(
        'button[title="OK"][data-automation-id="wd-CommandButton"]'
    );
    if (!ok) throw new Error("OK button not found");
    ok.click();
}

// Main fill loop
async function fillWeek(settings) {

    console.log("=== fillWeek start ===");
    console.log(settings);

    const workDays = [1,2,3,4,5];

    for (const dayIndex of workDays) {

        console.log("----------------");
        console.log("Day", dayIndex);

        if (settings.skipFilled) {

            const h = getHoursEntered(dayIndex);

            console.log("Hours =", h);

            if (h > 0) {
                console.log("Skip");
                continue;
            }
        }

        clickCalendarDay(dayIndex);

        console.log("Waiting dialog...");

        let dialog;

        try {

            dialog = await waitFor(
                '[data-automation-id="popUpDialog"]',
                5000
            );

            console.log("Dialog opened", dialog);

        } catch(e) {

            console.error("Dialog NOT opened");

            continue;
        }

        try {

            await fillDialog(dialog, settings);

            console.log("Dialog filled");

            if(settings.autoOk){

                clickOK(dialog);

                console.log("Clicked OK");

                await waitForGone(
                    '[data-automation-id="popUpDialog"]'
                );

                console.log("Dialog closed");

                await sleep(1500);
            }

        } catch(e){

            console.error(e);

            throw e;
        }

        await sleep(800);
    }

    console.log("=== finished ===");
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action !== "fillWeek") return;

    fillWeek(message.settings)
        .then(() => sendResponse({ success: true }))
        .catch((err) => sendResponse({ success: false, message: err.message }));

    return true; // keep channel open for async response
});
