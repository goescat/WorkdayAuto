const $ = (id) => document.getElementById(id);

const startTime = $("startTime");
const endTime = $("endTime");
const comment = $("comment");
const skipFilled = $("skipFilled");
const autoOk = $("autoOk");

const fillWeekBtn = $("fillWeekBtn");
const saveBtn = $("saveBtn");
const status = $("status");

const STORAGE_KEY = "workday-helper";

async function loadSettings() {
    const result = await chrome.storage.sync.get(STORAGE_KEY);

    if (!result[STORAGE_KEY]) {
        return;
    }

    const data = result[STORAGE_KEY];

    startTime.value = data.startTime || "09:00";
    endTime.value = data.endTime || "18:00";
    comment.value = data.comment || "";
    skipFilled.checked = data.skipFilled ?? true;
    autoOk.checked = data.autoOk ?? true;
}

async function saveSettings(showMessage = true) {

    const data = {

        startTime: startTime.value,
        endTime: endTime.value,
        comment: comment.value,

        skipFilled: skipFilled.checked,
        autoOk: autoOk.checked

    };

    await chrome.storage.sync.set({
        [STORAGE_KEY]: data
    });

    if (showMessage) {
        setStatus("✅ Settings saved.");
    }
}

async function sendToContentScript() {

    await saveSettings(false);

    const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true
    });

    if (!tab) {
        setStatus("No active tab.");
        return;
    }

    try {

        const response = await chrome.tabs.sendMessage(
            tab.id,
            {
                action: "fillWeek",

                settings: {

                    startTime: startTime.value,
                    endTime: endTime.value,
                    comment: comment.value,

                    skipFilled: skipFilled.checked,
                    autoOk: autoOk.checked

                }

            }
        );

        if (response?.success) {

            setStatus("🚀 Filling week...");

            window.close();

        } else {

            setStatus(response?.message || "Unable to start.");

        }

    } catch (e) {

        console.error(e);

        setStatus("Please open Workday first.");

    }

}

function setStatus(text) {
    status.textContent = text;
}

saveBtn.addEventListener("click", () => {
    saveSettings();
});

fillWeekBtn.addEventListener("click", () => {
    sendToContentScript();
});

document.addEventListener("DOMContentLoaded", () => {
    loadSettings();
});