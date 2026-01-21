const https = require('https');

const mods = [
    { name: 'Simple Health Indicator', slug: 'simple-health-indicator' },
    { name: 'Status Effect Bars', slug: 'status-effect-bars' },
    { name: 'Attack Through Grass', slug: 'attack-through-grass' },
    { name: 'Reacharound', slug: 'reacharound' } // Reacharound for 1.20+, checking 1.21.8 support
];

const targetVersions = ['1.21.8', '1.21.4', '1.21.1', '1.21'];
const loader = 'fabric';

async function check(slug) {
    console.log(`\nChecking ${slug}...`);
    for (const v of targetVersions) {
        const url = `https://api.modrinth.com/v2/project/${slug}/version?loaders=["${loader}"]&game_versions=["${v}"]`;
        await new Promise(resolve => {
            https.get(url, { headers: { 'User-Agent': 'TakkoruClient/Test' } }, res => {
                let data = '';
                res.on('data', c => data += c);
                res.on('end', () => {
                    if (res.statusCode === 200) {
                        try {
                            const json = JSON.parse(data);
                            if (json.length > 0) {
                                console.log(`  [OK] ${v}: Found ${json[0].version_number} (Files: ${json[0].files.length})`);
                            } else {
                                console.log(`  [--] ${v}: Not found`);
                            }
                        } catch (e) { console.log(`  [ERR] ${v}: JSON error`); }
                    } else {
                        console.log(`  [ERR] ${v}: HTTP ${res.statusCode}`);
                    }
                    resolve();
                });
            }).on('error', () => resolve());
        });
    }
}

(async () => {
    for (const mod of mods) await check(mod.slug);
})();
