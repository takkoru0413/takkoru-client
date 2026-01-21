const https = require('https');

const mods = [
    { name: 'Attack Through Grass', slug: 'attack-through-grass' },
    { name: 'Simple Health Indicator', slug: 'simple-health-indicator' },
    { name: 'Status Effect Bars', slug: 'status-effect-bars' },
    { name: 'Reach Circles', slug: 'reach-circles' }
];

const version = '1.20.1';
const loader = 'fabric';

async function fetchVersion(slug, targetVer) {
    const apiUrl = `https://api.modrinth.com/v2/project/${slug}/version?loaders=["${loader}"]&game_versions=["${targetVer}"]`;
    return new Promise((resolve) => {
        https.get(apiUrl, { headers: { 'User-Agent': 'TakkoruClient/Test' } }, (res) => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (Array.isArray(json) && json.length > 0) {
                        console.log(`[OK] ${slug}: Found ${json[0].version_number}`);
                        resolve(true);
                    } else {
                        console.log(`[FAIL] ${slug}: Not found for ${targetVer}`);
                        resolve(false);
                    }
                } catch (e) {
                    console.log(`[ERR] ${slug}: ${e.message}`);
                    resolve(false);
                }
            });
        }).on('error', e => {
            console.log(`[ERR] ${slug}: ${e.message}`);
            resolve(false);
        });
    });
}

(async () => {
    console.log(`Checking mods for ${version}...`);
    for (const mod of mods) {
        await fetchVersion(mod.slug, version);
    }
})();
