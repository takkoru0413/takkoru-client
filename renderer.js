const { ipcRenderer } = require('electron');

// UI Elements
const launchBtn = document.getElementById('launch-btn');
const versionSelect = document.getElementById('version-select');
const modModeSelect = document.getElementById('mod-mode'); // Added modMode select element
const statusDisplay = document.getElementById('status-display');
const logContainer = document.getElementById('log-container');
const progressWrapper = document.getElementById('progress-wrapper');
const progressBar = document.getElementById('launch-progress');
const progressText = document.getElementById('progress-text');
const progressPercent = document.getElementById('progress-percent');

// Settings Elements
const useSystemRootCb = document.getElementById('use-system-root');
const memorySlider = document.getElementById('memory-slider');
const memoryValue = document.getElementById('memory-value');
const useFabricCb = document.getElementById('use-fabric');
const installModsCb = document.getElementById('install-mods');

// Skin Elements (New UI)
const skinGrid = document.getElementById('skin-grid');
const skinUsernameInput = document.getElementById('skin-username-input');
const addSkinByNameBtn = document.getElementById('add-skin-by-name-btn');
const addSkinFileBtn = document.getElementById('add-skin-file-btn');
const skinFileInput = document.getElementById('skin-file-input');
const skinPreviewImg = document.getElementById('skin-preview-img');
const skinTypeClassic = document.getElementById('skin-type-classic');
const skinTypeSlim = document.getElementById('skin-type-slim');
const applySkinBtn = document.getElementById('apply-skin-btn');

// Auth Elements
const addAccountBtn = document.getElementById('add-account-btn');
const accountList = document.getElementById('account-list');
const loginStatus = document.getElementById('login-status');

let skins = []; // Array of { id, name, path, type: 'classic'|'slim' }
let selectedSkinId = null;
let accounts = [];
let selectedAccountUuid = null;

// --- SETTINGS PERSISTENCE ---
const SETTINGS_KEY = 'takkoru_settings';
const DEFAULT_SETTINGS = {
    version: '1.20.1',
    memory: '4',
    useSystemRoot: true,
    useFabric: true,
    installMods: true,
    installMods: true,
    modMode: 'survival' // Default
};

function loadSettings() {
    try {
        const saved = localStorage.getItem(SETTINGS_KEY);
        return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch (e) {
        return DEFAULT_SETTINGS;
    }
}

function saveSettings() {
    const settings = {
        version: versionSelect.value,
        memory: memorySlider.value,
        useSystemRoot: useSystemRootCb.checked,
        useFabric: useFabricCb.checked,
        installMods: installModsCb.checked,
        installMods: installModsCb.checked,
        modMode: modModeSelect.value
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// Apply saved settings on load
function applySettings() {
    const settings = loadSettings();
    versionSelect.value = settings.version;
    memorySlider.value = settings.memory;
    memoryValue.textContent = `${settings.memory} GB`;
    useSystemRootCb.checked = settings.useSystemRoot;
    useFabricCb.checked = settings.useFabric;
    installModsCb.checked = settings.installMods;
    installModsCb.checked = settings.installMods;
    modModeSelect.value = settings.modMode || 'survival';
}

// Save settings when changed
versionSelect.addEventListener('change', saveSettings);
memorySlider.addEventListener('change', saveSettings);
useSystemRootCb.addEventListener('change', saveSettings);
useFabricCb.addEventListener('change', saveSettings);
installModsCb.addEventListener('change', saveSettings);
installModsCb.addEventListener('change', saveSettings);
modModeSelect.addEventListener('change', saveSettings);

// Apply settings immediately
applySettings();

// --- TABS LOGIC ---
const tabs = document.querySelectorAll('.tab-btn');
const contents = document.querySelectorAll('.tab-content');

tabs.forEach(tab => {
    tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        contents.forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        const targetId = `tab-${tab.dataset.tab}`;
        document.getElementById(targetId).classList.add('active');
    });
});

// --- LOGGING ---
function appendLog(message) {
    const line = document.createElement('div');
    line.style.borderBottom = '1px solid #222';
    line.style.padding = '2px 0';
    if (typeof message === 'object') {
        line.textContent = JSON.stringify(message);
    } else {
        line.textContent = message;
    }
    logContainer.appendChild(line);
    logContainer.scrollTop = logContainer.scrollHeight;
}

// --- ACCOUNT MANAGER ---

function renderAccounts() {
    accountList.innerHTML = '';

    if (accounts.length === 0) {
        // No accounts
        const ph = document.createElement('div');
        ph.textContent = "No accounts added. Please login.";
        ph.style.color = "#666";
        ph.style.textAlign = "center";
        ph.style.padding = "10px";
        accountList.appendChild(ph);

        // Default guest logic?
        if (!selectedAccountUuid) {
            statusDisplay.textContent = "Guest Mode (Offline)";
        }
        return;
    }

    // Auto-select first if none selected
    if (!selectedAccountUuid && accounts.length > 0) {
        selectAccount(accounts[0].uuid);
    }

    accounts.forEach(acc => {
        const card = document.createElement('div');
        card.className = `account - card ${acc.uuid === selectedAccountUuid ? 'selected' : ''} `;
        card.onclick = (e) => {
            if (!e.target.classList.contains('account-delete')) {
                selectAccount(acc.uuid);
            }
        };

        const headUrl = `https://mc-heads.net/avatar/${acc.uuid}/40`;

        card.innerHTML = `
            <div class="account-info">
                <img src="${headUrl}" class="account-head" onerror="this.src='https://mc-heads.net/avatar/Steve/40'">
                <div>
                    <div class="account-name">${acc.name}</div>
                    <div class="account-status">${acc.type || 'Microsoft'}</div>
                </div>
            </div>
            <button class="account-delete" title="Remove Account">🗑</button>
        `;

        const delBtn = card.querySelector('.account-delete');
        delBtn.onclick = (e) => {
            e.stopPropagation(); // Don't trigger select
            if (confirm(`Remove account ${acc.name}?`)) {
                ipcRenderer.send('delete-account', acc.uuid);
            }
        };

        accountList.appendChild(card);
    });
}

function selectAccount(uuid) {
    selectedAccountUuid = uuid;
    const acc = accounts.find(a => a.uuid === uuid);
    if (acc) {
        ipcRenderer.send('select-account', uuid);
        statusDisplay.textContent = `Ready: ${acc.name}`;
    }
    renderAccounts(); // Update styles
}

addAccountBtn.addEventListener('click', () => {
    if (addAccountBtn.disabled) return; // Prevent double clicks
    addAccountBtn.disabled = true;
    addAccountBtn.textContent = "Logging in...";
    ipcRenderer.send('login-microsoft');
});

ipcRenderer.on('update-accounts', (event, newAccounts) => {
    accounts = newAccounts;
    renderAccounts();
});

ipcRenderer.on('login-success', (event, user) => {
    // Update UI to reflect successful login
    addAccountBtn.disabled = true; // Disable further login attempts
    addAccountBtn.textContent = "ログイン済み";
    addAccountBtn.style.background = "#4CAF50";
    appendLog(`ログイン成功: ${user.name}`);
    // Refresh account list and select the logged-in account
    selectAccount(user.uuid);
});

ipcRenderer.on('login-fail', (event, err) => {
    addAccountBtn.disabled = false;
    addAccountBtn.innerHTML = "<span>+</span> Microsoft アカウント";
    loginStatus.textContent = `Login failed: ${err}`;
    loginStatus.style.color = "red";
    appendLog(`Login Error: ${err}`);
});

ipcRenderer.on('account-selected', (event, acc) => {
    if (!acc) {
        selectedAccountUuid = null;
        statusDisplay.textContent = "Guest Mode";
        renderAccounts();
    }
});


// --- INITIALIZATION ---
ipcRenderer.send('get-skins');
ipcRenderer.send('get-accounts'); // Load stored accounts

// --- EVENT LISTENERS (Others) ---

memorySlider.addEventListener('input', (e) => {
    memoryValue.textContent = `${e.target.value}GB`;
});

// (Old addSkinBtn code removed - using new skin management system)


// Launch
launchBtn.addEventListener('click', () => {
    const version = versionSelect.value;
    const modMode = modModeSelect.value;

    // Settings
    const useSystemRoot = useSystemRootCb.checked;
    const memory = memorySlider.value;

    // Auto-enable Fabric if install mods is checked or based on mode?
    // For now, respect user checkboxes for Fabric/Mods
    let useFabric = useFabricCb.checked;
    let installMods = installModsCb.checked;

    // Builder/Survival modes might imply Fabric usage, but let's stick to user choice + logic in main process.
    // The main process will force Baritone/Freecam installation if installMods is true.
    // So we don't need 'useCheats' logic here anymore.

    // Get skin path from new skin system
    let skinPath = null;
    if (selectedSkinId) {
        const skin = skins.find(s => s.id === selectedSkinId);
        if (skin) skinPath = skin.path;
    }

    // UI Updates
    statusDisplay.textContent = "Launching...";
    progressWrapper.style.display = 'block';
    progressText.textContent = "Initializing...";
    appendLog(`=== LAUNCHING ${version} ===`);
    appendLog(`Mode: ${useSystemRoot ? 'System' : 'Isolated'}`);
    appendLog(`Memory: ${memory}GB | Mods: ${installMods}`);

    launchBtn.disabled = true;
    launchBtn.textContent = "起動中 (LAUNCHING...)";
    launchBtn.style.background = "#555";

    ipcRenderer.send('launch-game', {
        version,
        skinPath,
        useSystemRoot,
        memory,
        useFabric,
        installMods,
        installMods,
        modMode
    });
});

ipcRenderer.on('log', (event, message) => appendLog(message));
ipcRenderer.on('download-status', (event, status) => {
    progressWrapper.style.display = 'block';
    if (status.total > 0) {
        const percent = (status.current / status.total) * 100;
        progressBar.value = percent;
        progressText.textContent = `Downloading ${status.name || 'assets'}...`;
        progressPercent.textContent = `${Math.round(percent)}%`;
    }
});
ipcRenderer.on('progress', (event, status) => { /* simple progress */ });
ipcRenderer.on('game-closed', (event, code) => {
    launchBtn.disabled = false;
    launchBtn.textContent = "起動 (LAUNCH)";
    launchBtn.style.background = "linear-gradient(145deg, #4CAF50, #45a049)";
    statusDisplay.textContent = "Ready.";
    progressWrapper.style.display = 'none';
    progressBar.value = 0;
});
// Manual Mod Management
// document.getElementById('dl-xray-btn') removed

document.getElementById('open-mods-btn').addEventListener('click', () => {
    const version = versionSelect.value;
    ipcRenderer.send('open-mods-folder', version);
});

// Log Toggle
// (logContainer is already defined at top)
const toggleLogBtn = document.getElementById('toggle-log-btn');
let logExpanded = false;

toggleLogBtn.addEventListener('click', () => {
    logExpanded = !logExpanded;
    if (logExpanded) {
        logContainer.classList.add('expanded');
        toggleLogBtn.textContent = "縮小 ⤡";
    } else {
        logContainer.classList.remove('expanded');
        toggleLogBtn.textContent = "ログ拡大 ⤢";
    }
});

// ==================== SKIN MANAGEMENT ====================

// Load skins from main process on startup
async function loadSkins() {
    skins = await ipcRenderer.invoke('get-skins');
    renderSkinGrid();
}

// Render the skin grid
function renderSkinGrid() {
    skinGrid.innerHTML = '';

    // Add existing skin cards
    skins.forEach(skin => {
        const card = document.createElement('div');
        card.className = 'skin-card' + (skin.id === selectedSkinId ? ' selected' : '');
        card.innerHTML = `
            <button class="delete-btn" data-id="${skin.id}">×</button>
            <img src="${skin.preview || skin.path}" alt="${skin.name}">
            <div class="skin-name">${skin.name}</div>
        `;
        card.addEventListener('click', (e) => {
            if (!e.target.classList.contains('delete-btn')) {
                selectSkin(skin.id);
            }
        });
        card.querySelector('.delete-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteSkin(skin.id);
        });
        skinGrid.appendChild(card);
    });

    // Add empty card for adding new skins
    const emptyCard = document.createElement('div');
    emptyCard.className = 'skin-card-empty';
    emptyCard.innerHTML = `
        <div class="skin-empty-icon">+</div>
        <div>スキンを追加</div>
    `;
    emptyCard.addEventListener('click', () => skinFileInput.click());
    skinGrid.appendChild(emptyCard);
}

// Select a skin
function selectSkin(id) {
    selectedSkinId = id;
    const skin = skins.find(s => s.id === id);
    if (skin) {
        skinPreviewImg.src = skin.preview || skin.path;
        // Update type toggle
        if (skin.type === 'slim') {
            skinTypeSlim.classList.add('active');
            skinTypeClassic.classList.remove('active');
        } else {
            skinTypeClassic.classList.add('active');
            skinTypeSlim.classList.remove('active');
        }
    }
    renderSkinGrid();
}

// Delete a skin
async function deleteSkin(id) {
    await ipcRenderer.invoke('delete-skin', id);
    skins = skins.filter(s => s.id !== id);
    if (selectedSkinId === id) {
        selectedSkinId = null;
        skinPreviewImg.src = '';
    }
    renderSkinGrid();
}

// Add skin by username (Crafatar API)
addSkinByNameBtn.addEventListener('click', async () => {
    const username = skinUsernameInput.value.trim();
    if (!username) return;

    addSkinByNameBtn.disabled = true;
    addSkinByNameBtn.textContent = '取得中...';

    try {
        // Get UUID from Mojang API (via main process to avoid CORS)
        const result = await ipcRenderer.invoke('fetch-skin-by-username', username);
        if (result.success) {
            skins.push(result.skin);
            selectSkin(result.skin.id);
            skinUsernameInput.value = '';
        } else {
            alert(result.error || 'スキンの取得に失敗しました');
        }
    } catch (err) {
        alert('エラー: ' + err.message);
    }

    addSkinByNameBtn.disabled = false;
    addSkinByNameBtn.textContent = '取得';
});

// Add skin by file (use IPC dialog since file.path doesn't work in Electron)
addSkinFileBtn.addEventListener('click', async () => {
    const result = await ipcRenderer.invoke('open-skin-dialog');
    if (result.success) {
        skins.push(result.skin);
        selectSkin(result.skin.id);
    } else if (result.error) {
        alert(result.error);
    }
});

// Skin type toggle
skinTypeClassic.addEventListener('click', () => {
    skinTypeClassic.classList.add('active');
    skinTypeSlim.classList.remove('active');
    if (selectedSkinId) {
        const skin = skins.find(s => s.id === selectedSkinId);
        if (skin) skin.type = 'classic';
        ipcRenderer.invoke('update-skin-type', selectedSkinId, 'classic');
    }
});

skinTypeSlim.addEventListener('click', () => {
    skinTypeSlim.classList.add('active');
    skinTypeClassic.classList.remove('active');
    if (selectedSkinId) {
        const skin = skins.find(s => s.id === selectedSkinId);
        if (skin) skin.type = 'slim';
        ipcRenderer.invoke('update-skin-type', selectedSkinId, 'slim');
    }
});

// Apply skin button
applySkinBtn.addEventListener('click', () => {
    if (selectedSkinId) {
        const skin = skins.find(s => s.id === selectedSkinId);
        if (skin) {
            if (confirm(`スキン「${skin.name}」をゲーム内（Mojangサーバー）に適用しますか？\n\n※反映には数分かかる場合があります。\n※Microsoftアカウントでのログインが必要です。`)) {

                applySkinBtn.disabled = true;
                applySkinBtn.textContent = "適用中...";

                ipcRenderer.invoke('upload-skin', selectedSkinId).then(result => {
                    applySkinBtn.disabled = false;
                    applySkinBtn.textContent = "適用 (Apply)";

                    if (result.success) {
                        alert(`成功しました！\nスキン「${skin.name}」に変更されました。\n変更が反映されるまで少しお待ちください。`);
                        ipcRenderer.invoke('set-active-skin', selectedSkinId);
                    } else {
                        alert(`失敗しました: ${result.error}`);
                    }
                }).catch(err => {
                    applySkinBtn.disabled = false;
                    applySkinBtn.textContent = "適用 (Apply)";
                    alert(`エラーが発生しました: ${err.message}`);
                });
            }
        }
    } else {
        alert('スキンを選択してください');
    }
});

// Load skins on startup
loadSkins();
