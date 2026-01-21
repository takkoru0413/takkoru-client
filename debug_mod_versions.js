const https = require('https');

const mods = [
    { name: 'Simple Health Indicator', slug: 'simple-health-indicator' },
    { name: 'Status Effect Bars', slug: 'status-effect-bars' }
];

const loader = 'fabric';

async function check(slug) {
    console.log(`\nChecking ${slug}...`);
    // Check files for 1.21.4 specifically
    await getVersions(slug, '1.21.4');
    // Check files for 1.21 specifically
    await getVersions(slug, '1.21');
}

async function getVersions(slug, gameVersion) {
    const url = `https://api.modrinth.com/v2/project/${slug}/version?loaders=["${loader}"]&game_versions=["${gameVersion}"]`;
    return new Promise(resolve => {
        https.get(url, { headers: { 'User-Agent': 'TakkoruClient/Test' } }, res => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.length > 0) {
                        const v = json[0]; // Newest
                        console.log(`  [${gameVersion}] Found: ${v.version_number} (Filename: ${v.files[0].filename}, ID: ${v.id})`);
                        // Show dependencies/game_versions of the newest one
                        console.log(`       Supported Game Versions: ${JSON.stringify(v.game_versions)}`);
                    } else {
                        console.log(`  [${gameVersion}] Not found`);
                    }
                } catch (e) { console.log(`  [${gameVersion}] Error: ${e.message}`); }
                resolve();
            });
        }).on('error', () => resolve());
    });
}

(async () => {
    for (const mod of mods) await check(mod.slug);
})();
