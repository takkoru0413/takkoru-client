const Jimp = require('jimp');

async function removeBackground() {
    try {
        const image = await Jimp.read('icon.png');
        const threshold = 30; // Color distance threshold

        image.scan(0, 0, image.bitmap.width, image.bitmap.height, function(x, y, idx) {
            const r = this.bitmap.data[idx + 0];
            const g = this.bitmap.data[idx + 1];
            const b = this.bitmap.data[idx + 2];

            // If pixel is close to black, make it transparent
            if (r < threshold && g < threshold && b < threshold) {
                this.bitmap.data[idx + 3] = 0; // Set alpha to 0 (transparent)
            }
        });

        await image.writeAsync('icon.png');
        console.log('Background removed!');
    } catch (err) {
        console.error(err);
    }
}

removeBackground();
