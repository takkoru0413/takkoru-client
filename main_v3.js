const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const DiscordRPC = require('discord-rpc');

// Discord RPC Setup
const clientId = '1328653696773030011'; // Takkoru Client (PlaceHolder ID / Generic)
DiscordRPC.register(clientId);

let rpcClient;

async function setActivity() {
    if (!rpcClient) return;
    rpcClient.setActivity({
        details: 'Launcher Menu',
        state: 'Configuring Mods',
        startTimestamp: Date.now(),
        largeImageKey: 'minecraft_icon', // Make sure you have an asset or standard key
        largeImageText: 'Takkoru Client',
        instance: false,
    }).catch(console.error);
}

// Connect RPC
app.on('ready', () => {
    // Discord RPC DELETED due to crash loops
    // Do not re-enable until 'discord-rpc' library issues are resolved
});

// ... (existing code)

const fetchVersion = async (targetVer) => {
    const apiUrl = `https://api.modrinth.com/v2/project/${slug}/version?loaders=["${loader}"]&game_versions=["${targetVer}"]`;
    return new Promise((resolve, reject) => {
        // Reduced timeout to 1900ms to prevent long freezes on fallback loop
        const req = https.get(apiUrl, { headers: { 'User-Agent': 'TakkoruClient/1.0' }, timeout: 1900 }, (res) => {
            if (res.statusCode !== 200) { res.resume(); return resolve(null); }
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (Array.isArray(json) && json.length > 0) {
                        resolve(json[0].files.find(f => f.primary) || json[0].files[0]);
                    } else {
                        resolve(null);
                    }
                } catch (e) { resolve(null); }
            });
        });
        req.on('error', (e) => {
            // console.warn(`Modrinth API Error for ${slug}: ${e.message}`);
            resolve(null);
        });
        req.on('timeout', () => {
            req.destroy();
            // console.warn(`Modrinth API Timeout for ${slug}`);
            resolve(null);
        });
    });
};

// IPC Handlers for Manual Mod Management
ipcMain.on('open-url', (event, url) => {
    shell.openExternal(url);
});

ipcMain.on('open-folder', (event, pathStr) => {
    shell.openPath(pathStr);
});

ipcMain.on('open-mods-folder', (event, version) => {
    // Open the valid isolated instance folder
    // Default to 1.20.1 if not provided, though renderer should provide it.
    const targetVer = version || '1.20.1';
    // FIX: Match the new launch logic: instances/<version>/mods
    const modsPath = path.join(getDataPath(), 'instances', targetVer, 'mods');

    if (!fs.existsSync(modsPath)) {
        fs.mkdirSync(modsPath, { recursive: true });
    }
    shell.openPath(modsPath);
});

ipcMain.on('get-mods-path', (event) => {
    const modsPath = path.join(process.env.APPDATA, '.minecraft', 'versions', 'takkoru.client', 'minecraft', 'mods');
    // Wait, let's use the actual gameDirectory variable correctly if possible, 
    // but context is tricky here. Let's use the one passed from renderer or calculate it dynamically later.
    // Simpler: Just handle 'open-mods-folder' with dynamic path in the launch handler or just use fixed path if known.
    // Actually, 'gameDirectory' is defined inside ipcMain.on('launch', ...).
    // Let's pass the mods directory via an event reply or just hardcode the likely path for now, 
    // OR better: handle 'open-mods-folder' inside the launch handler scope? No, needs to be accessible anytime.
    // Stick to generic open-folder and pass path from renderer (renderer won't know path).

    // Let's just add the handler here and figure out the path.
    // Actually, checking lines 284: const modsDir = path.join(gameDirectory, 'mods');
    // gameDirectory depends on 'useSystemRoot'.
    // Let's rely on the user dragging to the folder opened by a specific "Open Mods Folder" button 
    // that we calculate when needed.
});

// ... inside launch handler ...
// REMOVE XRay from list

const path = require('path');
const { Client, Authenticator } = require('minecraft-launcher-core');
const launcher = new Client();
const fs = require('fs');
const https = require('https');
const { Auth } = require("msmc"); // Import globally for refresh capability

// Refresh Token Helpers
const authManager = new Auth("select_account");

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 800,
        height: 600,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        },
        autoHideMenuBar: true
    });

    mainWindow.loadFile('index.html');
}

// Helper to determine Data Path (Fix for ASAR/Packed App)
function getDataPath() {
    // 1. Portable Mode: Check for adjacent folder
    // Note: checking if specific env var is set or just check executable path
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
        return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'takkoru_data');
    }

    // 2. Installed/Standard Mode: Use AppData
    if (app.isPackaged) {
        return path.join(app.getPath('userData'), 'data');
    }

    // 3. Dev Mode: Use local directory
    return __dirname;
}

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// Helper to download text file (no ZIP validation - for JSON, etc.)
function downloadTextFile(url, dest) {
    return new Promise((resolve, reject) => {
        const urlObj = new URL(url);
        const protocol = urlObj.protocol === 'https:' ? https : require('http');

        const request = protocol.get(url, (response) => {
            if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
                const redirectUrl = response.headers.location.startsWith('http')
                    ? response.headers.location
                    : `${urlObj.protocol}//${urlObj.host}${response.headers.location}`;
                downloadTextFile(redirectUrl, dest).then(resolve).catch(reject);
                return;
            }

            if (response.statusCode !== 200) {
                reject(new Error(`HTTP ${response.statusCode}: Failed to download`));
                return;
            }

            const file = fs.createWriteStream(dest);
            response.pipe(file);

            file.on('finish', () => {
                file.close(() => resolve());
            });

            file.on('error', (err) => {
                fs.unlink(dest, () => { });
                reject(err);
            });
        });

        request.on('error', reject);
    });
}

// Helper to download file with proper redirect handling and ZIP validation
function downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
        const urlObj = new URL(url);
        const protocol = urlObj.protocol === 'https:' ? https : require('http');

        const request = protocol.get(url, (response) => {
            // Handle redirects
            if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
                const redirectUrl = response.headers.location.startsWith('http')
                    ? response.headers.location
                    : `${urlObj.protocol}//${urlObj.host}${response.headers.location}`;
                downloadFile(redirectUrl, dest).then(resolve).catch(reject);
                return;
            }

            // Check for successful response
            if (response.statusCode !== 200) {
                reject(new Error(`HTTP ${response.statusCode}: Failed to download`));
                return;
            }

            // Optional: Check Content-Type (loose check as some CDNs vary)
            // const contentType = response.headers['content-type'];
            // if (contentType && !contentType.includes('java-archive') && !contentType.includes('octet-stream')) { ... }

            const file = fs.createWriteStream(dest);
            response.pipe(file);

            file.on('finish', () => {
                file.close(() => {
                    // Validate file size and magic bytes (PK..)
                    try {
                        const stats = fs.statSync(dest);
                        if (stats.size < 1000) {
                            fs.unlinkSync(dest);
                            reject(new Error('Downloaded file too small (<1KB), possibly corrupted'));
                            return;
                        }

                        // Check magic bytes for ZIP/JAR
                        const fd = fs.openSync(dest, 'r');
                        const buffer = Buffer.alloc(4);
                        fs.readSync(fd, buffer, 0, 4, 0);
                        fs.closeSync(fd);

                        // PK.. (0x50 0x4B 0x03 0x04)
                        if (buffer[0] !== 0x50 || buffer[1] !== 0x4B) {
                            fs.unlinkSync(dest);
                            reject(new Error('Invalid file signature (Not a ZIP/JAR)'));
                            return;
                        }

                        resolve();
                    } catch (err) {
                        fs.unlink(dest, () => { }); // Cleanup on error
                        reject(err);
                    }
                });
            });

            file.on('error', (err) => {
                fs.unlink(dest, () => { });
                reject(err);
            });
        });

        request.on('error', (err) => {
            fs.unlink(dest, () => { });
            reject(err);
        });

        request.setTimeout(30000, () => {
            request.destroy();
            reject(new Error('Download timeout'));
        });
    });
}

// Helper to get JSON for Patching
function fetchJson(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch (e) { reject(e); }
            });
        }).on('error', reject);
    });
}

// --- SKINS (New Management System) ---
const SKINS_DIR = path.join(getDataPath(), 'skins');
const SKINS_META_FILE = path.join(SKINS_DIR, 'skins.json');
if (!fs.existsSync(SKINS_DIR)) {
    fs.mkdirSync(SKINS_DIR, { recursive: true });
}

// Load skins metadata
function loadSkinsMeta() {
    if (fs.existsSync(SKINS_META_FILE)) {
        try {
            return JSON.parse(fs.readFileSync(SKINS_META_FILE, 'utf8'));
        } catch (e) { return []; }
    }
    return [];
}

// Save skins metadata
function saveSkinsMeta(skins) {
    fs.writeFileSync(SKINS_META_FILE, JSON.stringify(skins, null, 2));
}

// Get all skins
ipcMain.handle('get-skins', async () => {
    return loadSkinsMeta();
});

// Fetch skin by Minecraft username (Crafatar API)
ipcMain.handle('fetch-skin-by-username', async (event, username) => {
    try {
        // Get UUID from Mojang API
        const mojangRes = await new Promise((resolve, reject) => {
            https.get(`https://api.mojang.com/users/profiles/minecraft/${username}`, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    if (res.statusCode === 200) {
                        resolve(JSON.parse(data));
                    } else {
                        reject(new Error('ユーザーが見つかりません'));
                    }
                });
            }).on('error', reject);
        });

        const uuid = mojangRes.id;
        const skinUrl = `https://crafatar.com/skins/${uuid}`;
        // Initial preview URL (Crafatar) -- will be updated if fallback is used
        let previewUrl = `https://crafatar.com/renders/body/${uuid}?overlay`;

        // Download skin file (Try Crafatar first, then Minotar)
        const skinId = `skin_${Date.now()}`;
        const skinPath = path.join(SKINS_DIR, `${skinId}.png`);

        const downloadSkin = (url) => {
            return new Promise((resolve, reject) => {
                https.get(url, (res) => {
                    if (res.statusCode !== 200) {
                        reject(new Error(`HTTP ${res.statusCode}`));
                        return;
                    }
                    const file = fs.createWriteStream(skinPath);
                    res.pipe(file);
                    file.on('finish', () => { file.close(); resolve(); });
                }).on('error', reject);
            });
        };

        try {
            await downloadSkin(`https://crafatar.com/skins/${uuid}`);
        } catch (crafatarErr) {
            console.warn(`Crafatar failed (${crafatarErr.message}), trying Minotar...`);
            // Fallback to Minotar
            try {
                await downloadSkin(`https://minotar.net/skin/${uuid}`);
                // Use Minotar for preview as well if Crafatar failed
                previewUrl = `https://minotar.net/armor/body/${uuid}/128.png`;
            } catch (minotarErr) {
                // If both fail
                throw new Error(`スキンの取得に失敗しました (Crafatar: ${crafatarErr.message}, Minotar: ${minotarErr.message})`);
            }
        }

        const skin = {
            id: skinId,
            name: username,
            path: skinPath,
            preview: previewUrl,
            type: 'classic'
        };

        const skins = loadSkinsMeta();
        skins.push(skin);
        saveSkinsMeta(skins);

        return { success: true, skin };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// Save skin from file
ipcMain.handle('save-skin-file', async (event, filePath) => {
    try {
        const skinId = `skin_${Date.now()}`;
        const fileName = path.basename(filePath);
        const destPath = path.join(SKINS_DIR, `${skinId}.png`);

        fs.copyFileSync(filePath, destPath);

        const skin = {
            id: skinId,
            name: fileName.replace('.png', ''),
            path: destPath,
            preview: destPath,
            type: 'classic'
        };

        const skins = loadSkinsMeta();
        skins.push(skin);
        saveSkinsMeta(skins);

        return { success: true, skin };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// Delete skin
ipcMain.handle('delete-skin', async (event, skinId) => {
    let skins = loadSkinsMeta();
    const skin = skins.find(s => s.id === skinId);
    if (skin && skin.path) {
        try { fs.unlinkSync(skin.path); } catch (e) { }
    }
    skins = skins.filter(s => s.id !== skinId);
    saveSkinsMeta(skins);
    return { success: true };
});

// Update skin type
ipcMain.handle('update-skin-type', async (event, skinId, type) => {
    const skins = loadSkinsMeta();
    const skin = skins.find(s => s.id === skinId);
    if (skin) {
        skin.type = type;
        saveSkinsMeta(skins);
    }
    return { success: true };
});

// Set active skin (for game launch)
let activeSkinId = null;
ipcMain.handle('set-active-skin', async (event, skinId) => {
    activeSkinId = skinId;
    return { success: true };
});

// Open skin dialog
ipcMain.handle('open-skin-dialog', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Skin Image', extensions: ['png'] }]
    });

    if (canceled || filePaths.length === 0) {
        return { success: false };
    }

    try {
        const filePath = filePaths[0];
        const skinId = `skin_${Date.now()}`;
        const fileName = path.basename(filePath);
        const destPath = path.join(SKINS_DIR, `${skinId}.png`);

        fs.copyFileSync(filePath, destPath);

        const skin = {
            id: skinId,
            name: fileName.replace('.png', ''),
            path: destPath,
            preview: destPath,
            type: 'classic'
        };

        const skins = loadSkinsMeta();
        skins.push(skin);
        saveSkinsMeta(skins);

        return { success: true, skin };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// Get active skin path (used during launch)
function getActiveSkinPath() {
    if (!activeSkinId) return null;
    const skins = loadSkinsMeta();
    const skin = skins.find(s => s.id === activeSkinId);
    return skin ? skin.path : null;
}

// Upload skin to Mojang API
ipcMain.handle('upload-skin', async (event, skinId) => {
    // 1. Check Authentication
    if (!userAuth || !userAuth.access_token) {
        return { success: false, error: "ログインしていません。Microsoftアカウントでログインしてください。" };
    }

    // 2. Get Skin Info
    const skins = loadSkinsMeta();
    const skin = skins.find(s => s.id === skinId);
    if (!skin || !skin.path || !fs.existsSync(skin.path)) {
        return { success: false, error: "スキンファイルが見つかりません。" };
    }

    try {
        event.sender.send('log', 'スキンをアップロード中...');

        // 3. Prepare Multipart Data manually (without external libs like form-data)
        const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
        const skinData = fs.readFileSync(skin.path);
        const variant = skin.type === 'slim' ? 'slim' : 'classic';

        // Construct Body
        // Part 1: variant
        let body = `--${boundary}\r\n`;
        body += `Content-Disposition: form-data; name="variant"\r\n\r\n`;
        body += `${variant}\r\n`;

        // Part 2: file
        body += `--${boundary}\r\n`;
        body += `Content-Disposition: form-data; name="file"; filename="skin.png"\r\n`;
        body += `Content-Type: image/png\r\n\r\n`;

        const bodyHead = Buffer.from(body, 'utf-8');
        const bodyTail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8');

        const payload = Buffer.concat([bodyHead, skinData, bodyTail]);

        // 4. Send Request
        const res = await new Promise((resolve, reject) => {
            const req = https.request('https://api.minecraftservices.com/minecraft/profile/skins', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${userAuth.access_token}`,
                    'Content-Type': `multipart/form-data; boundary=${boundary}`,
                    'Content-Length': payload.length
                }
            }, (res) => {
                if (res.statusCode === 200 || res.statusCode === 204) {
                    resolve({ success: true });
                } else {
                    // Read error details
                    let data = '';
                    res.on('data', c => data += c);
                    res.on('end', () => {
                        resolve({ success: false, error: `API Error ${res.statusCode}: ${data}` });
                    });
                }
            });

            req.on('error', (e) => resolve({ success: false, error: e.message }));
            req.write(payload);
            req.end();
        });

        if (res.success) {
            // Also set as active local skin
            activeSkinId = skinId;
            return { success: true };
        } else {
            return res;
        }

    } catch (err) {
        console.error("Skin upload failed:", err);
        return { success: false, error: err.message };
    }
});


// --- AUTH & LAUNCH ---
let userAuth = Authenticator.getAuth("Player"); // Default offline
const ACCOUNTS_FILE = path.join(getDataPath(), 'accounts.json');

// Helper: Load Accounts
function loadAccounts() {
    if (fs.existsSync(ACCOUNTS_FILE)) {
        try {
            return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
        } catch (e) { console.error(e); return []; }
    }
    return [];
}

// Helper: Save Accounts
function saveAccounts(accounts) {
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2));
}

ipcMain.on('get-accounts', (event) => {
    event.reply('update-accounts', loadAccounts());
});

ipcMain.on('login-microsoft', async (event) => {
    try {
        event.reply('log', 'Microsoftログイン開始...');

        event.reply('log', 'Microsoftログイン開始...');

        // MSMC v5 uses Auth class (initialized globally)
        // const authManager = new Auth("select_account");

        // Launch with electron - this opens the popup
        event.reply('log', 'ログインウィンドウを開いています...');
        const xboxManager = await authManager.launch("electron");

        // Get Minecraft token
        event.reply('log', 'Minecraftトークン取得中...');
        const token = await xboxManager.getMinecraft();

        // Convert to MCLC format
        const auth = {
            access_token: token.mcToken,
            client_token: token.mcToken,
            uuid: token.profile.id,
            name: token.profile.name,
            user_properties: '{}',
            meta: {
                type: "msa",
                demo: false
            }
        };

        console.log('Login success:', auth.name);

        // Save to Persistence (with refresh token if available)
        // Note: MSMC v3/v4 had getXbox(), v5 might behave differently. 
        // We need to save the 'xboxManager' state or the refresh token.
        // xboxManager.save() returns the refresh token string in v5?
        let refreshToken = null;
        try {
            refreshToken = xboxManager.save();
        } catch (e) { console.error("Failed to save refresh token", e); }

        // Augment auth object with our internal refresh token
        auth._msmcRef = refreshToken;

        const accounts = loadAccounts();
        const existingIdx = accounts.findIndex(a => a.uuid === auth.uuid);
        if (existingIdx !== -1) {
            accounts[existingIdx] = auth;
        } else {
            accounts.push(auth);
        }
        saveAccounts(accounts);

        userAuth = auth;

        event.reply('log', `ログイン成功！ようこそ、${auth.name}さん`);
        event.reply('login-success', auth);
        event.reply('update-accounts', accounts);
    } catch (err) {
        console.error('Login failed:', err);
        event.reply('log', `Login error: ${err.message || err}`);
        event.reply('login-fail', err.message || "ログインがキャンセルされました");
    }
});

ipcMain.on('select-account', async (event, uuid) => {
    const accounts = loadAccounts();
    let account = accounts.find(a => a.uuid === uuid);

    if (account) {
        event.reply('log', `Checking session for: ${account.name}...`);

        // Attempt Refresh if we have a token
        if (account._msmcRef) {
            try {
                event.reply('log', `セッション更新中 (Refreshing)...`);
                const xboxManager = await authManager.refresh(account._msmcRef);
                const token = await xboxManager.getMinecraft();

                // Update Access Token
                account.access_token = token.mcToken;
                account.client_token = token.mcToken;
                account.uuid = token.profile.id;
                account.name = token.profile.name;
                account.meta = { type: "msa", demo: false };

                // Save new refresh token if it changed (optimization)
                const newRef = xboxManager.save();
                if (newRef) account._msmcRef = newRef;

                // Save back to disk
                const idx = accounts.findIndex(a => a.uuid === uuid);
                if (idx !== -1) accounts[idx] = account;
                saveAccounts(accounts);

                event.reply('log', `セッションの更新に成功しました！`);
            } catch (refreshErr) {
                console.error("Refresh failed", refreshErr);
                event.reply('log', `[Warning] セッション更新失敗: ${refreshErr.message}`);
                event.reply('log', `再ログインが必要かもしれません。`);
            }
        }

        userAuth = account;
        event.reply('log', `Selected account: ${account.name}`);
        event.reply('account-selected', account);
    }
});

ipcMain.on('delete-account', (event, uuid) => {
    let accounts = loadAccounts();
    accounts = accounts.filter(a => a.uuid !== uuid);
    saveAccounts(accounts);
    event.reply('update-accounts', accounts);

    // Fallback if current user deleted
    if (userAuth.uuid === uuid) {
        userAuth = Authenticator.getAuth("Player");
        event.reply('account-selected', null); // Logged out
    }
});

ipcMain.on('launch-game', async (event, args) => {
    // args: { version, skinPath, useSystemRoot, memory, useFabric, installMods }

    let options = {};
    if (typeof args === 'string') {
        options = { version: args, useSystemRoot: false, memory: '2' };
    } else {
        options = args;
    }

    const { version, skinPath, useSystemRoot, memory, useFabric, installMods } = options;
    // Removed useCheats from options destructuring, force logic below

    console.log('Launch options:', options);

    // 1. Determine Root and Game Directory
    // 1. Determine Root and Game Directory
    // ISOLATION STRATEGY: 
    // rootPath = Shared assets/libraries (System .minecraft or local ./minecraft)
    // gameDirectory = Isolated version folder (./instances/<version>) -> passed to 'overrides'
    // CHANGED: Reverted to version-specific isolation to ensure mods load correctly.
    const instanceDir = path.join(getDataPath(), 'instances', version);
    // const instanceDir = path.join(getDataPath(), 'instances', 'main');

    if (!fs.existsSync(instanceDir)) {
        fs.mkdirSync(instanceDir, { recursive: true });
    }

    // Always isolate game data
    let gameDirectory = instanceDir;
    let rootPath;

    if (useSystemRoot) {
        // Shared System Root
        rootPath = path.join(process.env.APPDATA, ".minecraft");
        console.log(`Using Shared System Assets: ${rootPath}`);
        event.reply('log', `システムアセット使用 (共有): ${rootPath}`);
    } else {
        // Shared Local Root
        rootPath = path.join(getDataPath(), "minecraft");
        if (!fs.existsSync(rootPath)) {
            fs.mkdirSync(rootPath, { recursive: true });
        }
        console.log(`Using Shared Local Assets: ${rootPath}`);
        event.reply('log', `ローカルアセット使用 (共有): ${rootPath}`);
    }

    console.log(`Using Isolated Instance Data: ${gameDirectory}`);
    event.reply('log', `インスタンス隔離 (Mod/Config): ${gameDirectory}`);

    // 2. Prepare Mod Directory
    // Mods MUST be in gameDirectory/mods for the loader to find them automatically.
    const modsDir = path.join(gameDirectory, 'mods');
    if (!fs.existsSync(modsDir)) {
        fs.mkdirSync(modsDir, { recursive: true });
    }

    // Helper to get latest version from Modrinth API
    // Helper to get latest version from Modrinth API with Fallback
    const getModrinthUrl = async (slug, loader, mcVer) => {
        const fetchVersion = async (targetVer) => {
            const apiUrl = `https://api.modrinth.com/v2/project/${slug}/version?loaders=["${loader}"]&game_versions=["${targetVer}"]`;
            return new Promise((resolve, reject) => {
                const req = https.get(apiUrl, { headers: { 'User-Agent': 'TakkoruClient/1.0' }, timeout: 5000 }, (res) => {
                    if (res.statusCode !== 200) { res.resume(); return resolve(null); }
                    let data = '';
                    res.on('data', (chunk) => data += chunk);
                    res.on('end', () => {
                        try {
                            const json = JSON.parse(data);
                            if (Array.isArray(json) && json.length > 0) {
                                resolve(json[0].files.find(f => f.primary) || json[0].files[0]);
                            } else {
                                resolve(null);
                            }
                        } catch (e) { resolve(null); }
                    });
                });
                req.on('error', (e) => {
                    console.warn(`Modrinth API Error for ${slug}: ${e.message}`);
                    resolve(null);
                });
                req.on('timeout', () => {
                    req.destroy();
                    console.warn(`Modrinth API Timeout for ${slug}`);
                    resolve(null);
                });
            });
        };

        // 1. Try exact version
        // 1. Try exact version
        try {
            let file = await fetchVersion(mcVer);

            // 2. Smart Fallback (Fuzzy Matching)
            if (!file) {
                // Try 1.21.4 (Stable) if on 1.21.x (e.g. 1.21.8)
                if (mcVer.startsWith('1.21')) {
                    file = await fetchVersion('1.21.4');
                }

                // If 1.21.4 failed or not applicable, try Major (1.21)
                if (!file) {
                    const parts = mcVer.split('.');
                    if (parts.length === 3) { // Is 1.21.4 etc
                        const majorVer = `${parts[0]}.${parts[1]}`; // 1.21
                        file = await fetchVersion(majorVer);
                    }
                }
            }

            // 3. Reverse Fallback (1.21 -> 1.21.1)
            if (!file && mcVer.split('.').length === 2) {
                const upgrades = { '1.21': '1.21.1', '1.20': '1.20.1' };
                if (upgrades[mcVer]) file = await fetchVersion(upgrades[mcVer]);
            }

            if (file) return file.url;
        } catch (e) {
            console.error(`Failed to fetch metadata for ${slug}`, e);
        }

        // 3. EMERGENCY FALLBACK (Ensures "Something" is always installed)
        // If Modrinth fails, give them the 1.21.1 version (Most compatible stable build)
        // This fulfills "Install it on all versions" demand.
        const emergencyLinks = {
            // Updated to 1.15.0 Unoptimized so it works on ALL 1.21 versions (including 1.21.8)
            'baritone': 'https://github.com/cabaletta/baritone/releases/download/v1.15.0/baritone-unoptimized-fabric-1.15.0.jar',
        };
        if (emergencyLinks[slug]) {
            console.log(`[Warn] Using Emergency Fallback for ${slug}`);
            return emergencyLinks[slug];
        }

        return null;
    };

    // 3. Install Mods if requested
    if (installMods && useFabric) {
        console.log('Mod installation enabled.');
        event.reply('log', `MODの更新を確認中 (${version})...`);

        let modsToInstall = [
            // Essential Dependencies
            { name: 'Fabric API', slug: 'fabric-api', file: 'fabric-api.jar' },
            { name: 'Fabric Language Kotlin', slug: 'fabric-language-kotlin', file: 'fabric-language-kotlin.jar' },
            { name: 'Cloth Config', slug: 'cloth-config', file: 'cloth-config.jar' },
            { name: 'Mod Menu', slug: 'modmenu', file: 'modmenu.jar' },

            // Optimization (Sodium Stack)
            { name: 'Sodium', slug: 'sodium', file: 'sodium.jar' },
            { name: 'Lithium', slug: 'lithium', file: 'lithium.jar' },
            { name: 'Sodium Extra', slug: 'sodium-extra', file: 'sodium-extra.jar' },
            { name: 'Reeses Sodium Options', slug: 'reeses-sodium-options', file: 'reeses-sodium-options.jar' },
            { name: 'Clumps', slug: 'clumps', file: 'clumps.jar' },
            { name: 'Ferrite Core', slug: 'ferrite-core', file: 'ferrite-core.jar' },
            { name: 'Entity Culling', slug: 'entityculling', file: 'entity-culling.jar' },

            // Common Utilities
            { name: 'Gamma Utils', slug: 'gamma-utils', file: 'gamma-utils.jar' },
            { name: 'WI Zoom', slug: 'wi-zoom', file: 'wi-zoom.jar' },
            { name: 'AppleSkin', slug: 'appleskin', file: 'appleskin.jar' },
            { name: 'InvMove', slug: 'invmove', file: 'invmove.jar' },
            { name: 'Chat Heads', slug: 'chat-heads', file: 'chat-heads.jar' },
            { name: 'Caramel Chat', slug: 'caramel-chat', file: 'caramel-chat.jar' },
            { name: 'Armor HUD (Uku)', slug: 'ukus-armor-hud', file: 'armor-hud.jar' },
            { name: 'Ukulib', slug: 'ukulib', file: 'ukulib.jar' },

            // New User Requested Mods
            { name: 'Attack Through Grass', slug: 'attack-through-grass', file: 'attack-through-grass-fix.jar' },
            { name: 'Simple Health Indicator', slug: 'simple-health-indicator', file: 'simple-health-indicator-fix.jar' },
            { name: 'Status Effect Bars', slug: 'status-effect-bars', file: 'status-effect-bars-fix.jar' },
            // Replaced 'Reach Circles' (1.21+ only) with 'Reacharound' (1.20.1 compatible)
            { name: 'Reacharound', slug: 'reacharound', file: 'reacharound-fix.jar' }
        ];

        // Mod List Logic (Unified)
        // Standardize Baritone for everyone (useful for pathing/building)
        // Add Freecam for everyone (useful for building/spectating)
        const standardTools = [
            {
                name: 'Baritone',
                slug: 'baritone',
                file: 'baritone.jar',
                manualUrl: options.version === '1.21.8' ? 'https://github.com/cabaletta/baritone/releases/download/v1.15.0/baritone-unoptimized-fabric-1.15.0.jar' : undefined
            },
            { name: 'Freecam', slug: 'freecam', file: 'freecam.jar' }
        ];

        modsToInstall.push(...standardTools);

        // 2. Mode-Specific Mods
        if (options.modMode === 'builder') {
            console.log('Mode: Builder (Architecture)');
            event.reply('log', 'モード: 建築 (Builder)');
            modsToInstall.push(
                { name: 'Axiom', slug: 'axiom', file: 'axiom.jar' },
                { name: 'WorldEdit', slug: 'worldedit', file: 'worldedit.jar' },
                { name: 'Litematica', slug: 'litematica', file: 'litematica.jar' },
                { name: 'MaLiLib', slug: 'malilib', file: 'malilib.jar' }, // Litematica Dep
                { name: 'Inventory Profiles Next', slug: 'inventory-profiles-next', file: 'inventory-profiles-next.jar' },
                { name: 'libIPN', slug: 'libipn', file: 'libipn.jar' } // IPN Dep
            );
        } else {
            console.log('Mode: Survival (Vanilla/PvP)');
            event.reply('log', 'モード: サバイバル (Vanilla/PvP)');
            // Survival Specifics
            modsToInstall.push(
                { name: 'Auto Totem', slug: 'autototem', file: 'autototem.jar' },
                // User Requested: Inventory Profiles Next for PvP
                { name: 'Inventory Profiles Next', slug: 'inventory-profiles-next', file: 'inventory-profiles-next.jar' },
                { name: 'libIPN', slug: 'libipn', file: 'libipn.jar' } // IPN Dep
            );
        }

        try {
            // CLEANUP: Delete mods not in the install list
            // Remove 'xray' from whitelist since we deleted it
            const manualModPatterns = []; // Strict cleanup now
            const allowedFiles = modsToInstall.map(m => m.file);
            const existingFiles = fs.readdirSync(modsDir);
            for (const file of existingFiles) {
                const lowerFile = file.toLowerCase();
                const isManualMod = manualModPatterns.some(p => lowerFile.includes(p));
                const isAllowed = allowedFiles.includes(file);

                // DEBUG LOG
                // console.log(`[CLEANUP CHECK] File: ${file} | Allowed: ${isAllowed} | Manual: ${isManualMod}`);

                if (file.endsWith('.jar') && !isAllowed && !isManualMod) {
                    const filePath = path.join(modsDir, file);
                    try {
                        console.log(`[CLEANUP] Deleting extraneous mod: ${file}`);
                        event.reply('log', `モード外MODを削除: ${file}`);
                        fs.unlinkSync(filePath);
                    } catch (e) {
                        console.error(`Failed to delete ${file}:`, e.message);
                        event.reply('log', `削除失敗: ${file} (${e.message})`);
                    }
                }
            }

            console.log(`Checking ${modsToInstall.length} mods...`);
            // Parallel execution for speed
            await Promise.all(modsToInstall.map(async (mod) => {
                const dest = path.join(modsDir, mod.file);
                // DEBUG: Inspect mod object
                console.log(`[DEBUG] Processing ${mod.name}: manualUrl=${mod.manualUrl}, slug=${mod.slug}`);

                if (!fs.existsSync(dest)) {
                    let downloadUrl = null;
                    let usedManual = false;

                    // A. Determine initial source
                    if (mod.manualUrl) {
                        downloadUrl = mod.manualUrl;
                        usedManual = true;
                    } else if (mod.slug) {
                        downloadUrl = await getModrinthUrl(mod.slug, 'fabric', version);
                    }

                    if (downloadUrl) {
                        event.reply('log', `DL開始: ${mod.name}`);
                        try {
                            await downloadFile(downloadUrl, dest);
                            console.log(`Success: ${mod.name}`);
                            event.reply('log', `完了: ${mod.name}`);
                        } catch (dlErr) {
                            console.error(`Failed ${mod.name} (Direct/Manual):`, dlErr.message);

                            // FAILOVER: If manual failed, try Modrinth Search as backup
                            if (usedManual && mod.slug) {
                                console.log(`[Failover] Retrying ${mod.name} via Modrinth Search...`);
                                event.reply('log', `再試行 (Modrinth): ${mod.name}`);
                                try {
                                    const backupUrl = await getModrinthUrl(mod.slug, 'fabric', version);
                                    if (backupUrl) {
                                        await downloadFile(backupUrl, dest);
                                        console.log(`Success (Failover): ${mod.name}`);
                                        event.reply('log', `完了 (復旧): ${mod.name}`);
                                        return; // Success!
                                    }
                                } catch (backupErr) {
                                    console.error(`Failed Failover for ${mod.name}:`, backupErr.message);
                                }
                            }

                            event.reply('log', `失敗: ${mod.name}`);
                        }
                    } else {
                        console.error(`Mod not found: ${mod.name}`);
                    }
                }
            }));
            event.reply('log', 'MODチェック完了');
        } catch (err) {
            console.error(err);
            event.reply('log', `MODインストールエラー: ${err.message}`);
        }
    }

    // 4. Configure Launch Options
    const launchVersion = {
        number: version,
        type: "release"
    };

    // Fabric Logic
    if (useFabric) {
        console.log('=== FABRIC BLOCK ENTERED ===');
        event.reply('log', 'Fabricロジック開始...');
        const versionsDir = path.join(rootPath, 'versions');
        console.log('versionsDir:', versionsDir);
        const FABRIC_LOADER_VERSION = "0.18.2";
        const targetFabricId = `fabric-loader-${FABRIC_LOADER_VERSION}-${version}`;
        console.log('targetFabricId:', targetFabricId);

        try {
            // ALWAYS delete old/wrong Fabric versions first
            if (fs.existsSync(versionsDir)) {
                console.log('versionsDir exists, checking for old Fabric...');
                const dirs = fs.readdirSync(versionsDir);
                console.log('Found directories:', dirs.filter(d => d.includes('fabric')));
                dirs.forEach(d => {
                    if (d.includes('fabric') && d.includes(version) && d !== targetFabricId) {
                        const oldPath = path.join(versionsDir, d);
                        event.reply('log', `古いFabricを削除: ${d}`);
                        try {
                            fs.rmSync(oldPath, { recursive: true, force: true });
                        } catch (e) {
                            console.error('Failed to delete old Fabric:', e);
                        }
                    }
                });
            }

            // Now check if correct version exists
            // Now check if correct version exists AND has valid JSON
            let fabricVer = null;
            if (fs.existsSync(versionsDir)) {
                const dirs = fs.readdirSync(versionsDir);
                const foundDir = dirs.find(d => d === targetFabricId);

                if (foundDir) {
                    const jsonPath = path.join(versionsDir, foundDir, `${foundDir}.json`);
                    if (fs.existsSync(jsonPath)) {
                        fabricVer = foundDir;
                        event.reply('log', `Fabric検索: 見つかりました (JSON確認済み)`);
                    } else {
                        console.log('Fabric folder exists but JSON missing. Deleting...');
                        event.reply('log', `FabricフォルダはありますがJSONがありません。再インストールします。`);
                        try {
                            fs.rmSync(path.join(versionsDir, foundDir), { recursive: true, force: true });
                        } catch (e) {
                            console.error('Failed to cleanup empty fabric dir:', e);
                        }
                    }
                } else {
                    event.reply('log', `Fabric検索: 見つかりません`);
                }
            } else {
                console.log('versionsDir does not exist!');
                event.reply('log', `versionsフォルダが存在しません: ${versionsDir}`);
            }

            if (!fabricVer) {
                // Fabric NOT found or wrong version. Install correct one.
                console.log('Starting Fabric installation...');
                event.reply('log', `Fabric ${FABRIC_LOADER_VERSION} をインストール中...`);
                try {
                    // STEP 1: Download Fabric JSON for specific version + loader
                    // Uses FABRIC_LOADER_VERSION defined above
                    const fabricVersionId = `fabric-loader-${FABRIC_LOADER_VERSION}-${version}`;
                    const fabricDir = path.join(versionsDir, fabricVersionId);

                    if (!fs.existsSync(fabricDir)) fs.mkdirSync(fabricDir, { recursive: true });

                    // STEP 1: Ensure vanilla version JSON exists (required for inheritance)
                    const vanillaDir = path.join(versionsDir, version);
                    const vanillaJsonPath = path.join(vanillaDir, `${version}.json`);

                    if (!fs.existsSync(vanillaJsonPath)) {
                        event.reply('log', `Vanillaバージョン ${version} をダウンロード中...`);
                        if (!fs.existsSync(vanillaDir)) fs.mkdirSync(vanillaDir, { recursive: true });

                        // Fetch manifest to get vanilla JSON URL
                        const manifestUrl = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
                        const manifest = await fetchJson(manifestUrl);
                        const versionEntry = manifest.versions.find(v => v.id === version);

                        if (versionEntry) {
                            const vanillaJson = await fetchJson(versionEntry.url);
                            fs.writeFileSync(vanillaJsonPath, JSON.stringify(vanillaJson, null, 2));
                            event.reply('log', `Vanilla ${version} JSON 保存完了`);
                        }
                    }

                    // STEP 2: Download Fabric profile
                    const fabricJsonUrl = `https://meta.fabricmc.net/v2/versions/loader/${version}/${FABRIC_LOADER_VERSION}/profile/json`;
                    const fabricJsonPath = path.join(fabricDir, `${fabricVersionId}.json`);

                    event.reply('log', `Fabric Profile ダウンロード中: ${fabricVersionId}`);
                    await downloadTextFile(fabricJsonUrl, fabricJsonPath);

                    // Validate JSON (Check for 404/XML)
                    const fileContent = fs.readFileSync(fabricJsonPath, 'utf8');
                    try {
                        JSON.parse(fileContent);
                    } catch (e) {
                        event.reply('log', 'Fabric JSON破損。削除して再試行...');
                        fs.unlinkSync(fabricJsonPath);
                        throw new Error("Invalid JSON downloaded. Please try again.");
                    }

                    // STEP 3: Fabric JSON already has inheritsFrom, so MCLC should handle it
                    // But we still need to ensure downloads field exists for older MCLC versions
                    let fabricJson = JSON.parse(fileContent);

                    // ALWAYS patch to make Fabric JSON standalone (not rely on inheritsFrom)
                    event.reply('log', 'Fabric JSONを完全版にパッチ中...');

                    // Fetch Version Manifest to find the correct Vanilla JSON URL
                    const manifestUrl = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
                    const manifest = await fetchJson(manifestUrl);

                    const versionEntry = manifest.versions.find(v => v.id === version);
                    if (!versionEntry) throw new Error(`Version ${version} not found in manifest!`);

                    const vanillaJson = await fetchJson(versionEntry.url);

                    if (vanillaJson) {
                        // Merge ALL required fields from vanilla
                        // Remove inheritsFrom since we now have all data
                        // NOTE: If MCLC supports inheritsFrom correctly, we should NOT do this.
                        // But MCLC often needs downloads.client.

                        // We will ONLY merge downloads and assets, NOT libraries.
                        fabricJson.downloads = vanillaJson.downloads;
                        fabricJson.assetIndex = vanillaJson.assetIndex;
                        fabricJson.assets = vanillaJson.assets;

                        // DO NOT MERGE LIBRARIES manually. This causes VerifyClasspath errors (duplicate ASM).
                        // However, if we delete inheritsFrom, MCLC won't load vanilla libs.
                        // So we MUST NOT delete inheritsFrom if we don't merge libs?
                        // Actually, if we want to fix the "missing client jar" error, we just need downloads.

                        // Strategy: KEEP inheritsFrom. Just add downloads.client.
                        // But MCLC might ignore local JSON if it has inheritsFrom and tries to download parent?

                        // Let's TRY keeping inheritsFrom and just adding 'downloads'.
                        // If that fails, we fallback to full patch WITHOUT lib merge (MCLC might handle it).

                        // Actually, safest for MCLC custom version is:
                        // 1. Copy 'downloads', 'assetIndex', 'assets'
                        // 2. Keep 'inheritsFrom' (so MCLC loads vanilla libs via inheritance logic)
                        // 3. Save.

                        // BUT, if MCLC fails to resolve inheritance from a custom release json...
                        // We might need to keep deletes.

                        // Fix for VerifyClasspath: Remove the library merging block.
                        // And... we should probably keep inheritsFrom if possible.
                        // But previous logic deleted it.
                        // Let's try: Don't delete inheritsFrom, don't merge libs. Just ensure downloads is there.

                        // fabricJson.inheritsFrom is likely "1.20.1". MCLC should find it.

                        // Discord Fix: Add net.minecraft.client.main.Main to arguments safely
                        if (!fabricJson.arguments) fabricJson.arguments = {};
                        if (!fabricJson.arguments.game) fabricJson.arguments.game = [];

                        const discordHack = "net.minecraft.client.main.Main";
                        if (!fabricJson.arguments.game.includes(discordHack)) {
                            fabricJson.arguments.game.push("--discordHack");
                            fabricJson.arguments.game.push(discordHack);
                        }

                        fs.writeFileSync(fabricJsonPath, JSON.stringify(fabricJson, null, 2));
                        event.reply('log', 'Fabric JSONパッチ完了 (Discord Fix applied)');
                    } else {
                        throw new Error('Failed to fetch Vanilla info for patching.');
                    }

                    // Success
                    fabricVer = fabricVersionId;
                    event.reply('log', 'Fabricインストール完了！');

                } catch (err) {
                    console.error("Failed to install Fabric:", err);
                    event.reply('log', `Error installing Fabric: ${err.message}`);
                    event.reply('log', 'Vanillaで起動します。');
                }
            }

            if (fabricVer) {
                // Fabric folder exists - check if JSON is properly patched with libraries
                const fabricJsonPath = path.join(versionsDir, fabricVer, `${fabricVer}.json`);
                if (fs.existsSync(fabricJsonPath)) {
                    try {
                        let fabricJson = JSON.parse(fs.readFileSync(fabricJsonPath, 'utf8'));

                        // Check if needs patching (missing downloads, inheritsFrom, OR missing Discord hack)
                        const hasDiscordHack = fabricJson.arguments && fabricJson.arguments.game && fabricJson.arguments.game.some(arg => typeof arg === 'string' && arg.includes('net.minecraft.client.main.Main'));

                        // Patch if: missing downloads, has inheritsFrom, or missing Discord hack
                        if (!fabricJson.downloads || !fabricJson.downloads.client || fabricJson.inheritsFrom || !hasDiscordHack) {
                            event.reply('log', '既存Fabric JSONを完全版にパッチ中...');

                            const manifestUrl = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
                            const manifest = await fetchJson(manifestUrl);
                            const versionEntry = manifest.versions.find(v => v.id === version);

                            if (versionEntry) {
                                const vanillaJson = await fetchJson(versionEntry.url);
                                if (vanillaJson) {
                                    fabricJson.downloads = vanillaJson.downloads;
                                    fabricJson.assetIndex = vanillaJson.assetIndex;
                                    fabricJson.assets = vanillaJson.assets;

                                    // DO NOT MERGE LIBRARIES. (Fixes VerifyClasspath error)
                                    // if (vanillaJson.libraries) { ... }

                                    // CRITICAL FIX: Force inheritsFrom
                                    fabricJson.inheritsFrom = version;

                                    // Discord Fix: Add net.minecraft.client.main.Main to arguments safely
                                    if (!fabricJson.arguments) fabricJson.arguments = {};
                                    if (!fabricJson.arguments.game) fabricJson.arguments.game = [];

                                    const discordHack = "net.minecraft.client.main.Main";
                                    const hasHack = fabricJson.arguments.game.some(arg => typeof arg === 'string' && arg.includes(discordHack));

                                    if (!hasHack) {
                                        fabricJson.arguments.game.push("--discordHack");
                                        fabricJson.arguments.game.push(discordHack);
                                    }

                                    fs.writeFileSync(fabricJsonPath, JSON.stringify(fabricJson, null, 2));
                                    event.reply('log', 'Fabric JSONパッチ完了 (Discord Fix applied)');
                                }
                            }
                        } else {
                            event.reply('log', 'Fabric JSONは正常です');
                        }
                    } catch (e) {
                        console.error('Fabric JSON check failed:', e);
                        event.reply('log', 'Fabric JSONチェックに失敗。Vanillaで起動します。');
                        fabricVer = null;
                    }
                }

                if (fabricVer) {
                    // Keep number as vanilla version, only set custom to Fabric
                    // This tells MCLC to use the custom Fabric JSON
                    launchVersion.custom = fabricVer;
                    event.reply('log', `Fabric使用: ${fabricVer}`);
                }
            } else {
                event.reply('log', 'Fabric未インストール。Vanillaで起動します。');
            }
        } catch (fabricError) {
            console.error('Fabric error:', fabricError);
            event.reply('log', `Fabricエラー: ${fabricError.message}`);
        }
    }

    // Use launcher-specific mods folder (ISOLATED)
    const launcherModsDir = path.join(getDataPath(), 'mods', version);
    if (!fs.existsSync(launcherModsDir)) {
        fs.mkdirSync(launcherModsDir, { recursive: true });
    }
    event.reply('log', `MODフォルダ: ${launcherModsDir}`);

    const opts = {
        clientPackage: null,
        authorization: userAuth,
        root: rootPath,
        version: launchVersion,
        memory: {
            max: `${memory}G`,
            min: "1G"
        },
        overrides: {
            gameDirectory: gameDirectory,
            modsDirectory: launcherModsDir  // Use isolated mods folder
        }
    };

    // JVM Arguments
    opts.customArgs = [
        "-XX:+UseG1GC",
        "-XX:+ParallelRefProcEnabled",
        "-XX:MaxGCPauseMillis=200",
        "-XX:+UnlockExperimentalVMOptions",
        "-XX:+DisableExplicitGC",
        "-XX:+AlwaysPreTouch",
        "-XX:G1NewSizePercent=30",
        "-XX:G1MaxNewSizePercent=40",
        "-XX:G1HeapRegionSize=8M",
        "-XX:G1ReservePercent=20",
        "-XX:G1HeapWastePercent=5",
        "-XX:G1MixedGCCountTarget=4",
        "-XX:InitiatingHeapOccupancyPercent=15",
        "-XX:G1MixedGCLiveThresholdPercent=90",
        "-XX:G1RSetUpdatingPauseTimePercent=5",
        "-XX:SurvivorRatio=32",
        "-XX:+PerfDisableSharedMem",
        "-XX:+PerfDisableSharedMem",
        "-XX:MaxTenuringThreshold=1",
        "-Ddiscord.fix=net.minecraft.client.main.Main"
    ];

    if (skinPath) {
        console.log(`Using custom skin: ${skinPath}`);
        event.reply('log', `Selected skin: ${path.basename(skinPath)}`);
    }

    console.log(`Launching ${version} with ${memory}GB RAM...`);
    event.reply('log', `Launching Minecraft ${version} (${memory}GB RAM)...`);

    // Register event listeners BEFORE launching
    launcher.on('debug', (e) => {
        if (mainWindow) mainWindow.webContents.send('log', `[MCLC] ${e}`);
    });

    launcher.on('data', (e) => {
        if (mainWindow) mainWindow.webContents.send('log', e);
    });

    launcher.on('progress', (e) => {
        if (mainWindow) mainWindow.webContents.send('progress', e);
    });

    launcher.on('download-status', (e) => {
        if (mainWindow) mainWindow.webContents.send('download-status', e);
    });

    launcher.on('start', () => {
        if (mainWindow) mainWindow.webContents.send('log', 'Minecraft process started!');
    });

    launcher.on('close', (e) => {
        if (mainWindow) {
            mainWindow.webContents.send('log', `Game closed with code ${e}`);
            mainWindow.webContents.send('game-closed', e);
        }
    });

    // NOW launch after all listeners are registered
    event.reply('log', 'Starting game process...');
    launcher.launch(opts);
});
