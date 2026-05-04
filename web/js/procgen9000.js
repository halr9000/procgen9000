/**
 * Procgen 9000 - ComfyUI Frontend Extension
 *
 * Adds a live color swatch row beneath the style dropdown.
 * Clicking any color opens a color picker, automatically switching to "Custom" mode.
 */

import { app } from "../../../scripts/app.js";

// Keep this in sync with nodes.py PALETTES
const PALETTES = {
    "Twilight": {
        sky: [34, 13, 64],
        sun: [255, 180, 60],
        layers: [
            [85, 40, 120],
            [55, 20, 90],
            [35, 10, 65],
            [18, 5, 40],
        ],
    },
    "Desert Dusk": {
        sky: [255, 140, 60],
        sun: [255, 230, 100],
        layers: [
            [200, 100, 50],
            [160, 70, 30],
            [120, 50, 20],
            [80, 30, 10],
        ],
    },
    "Arctic": {
        sky: [190, 220, 255],
        sun: [255, 255, 240],
        layers: [
            [210, 235, 255],
            [180, 210, 240],
            [150, 185, 220],
            [100, 140, 190],
        ],
    },
    "Forest": {
        sky: [80, 140, 200],
        sun: [255, 245, 180],
        layers: [
            [60, 120, 55],
            [45, 95, 40],
            [30, 70, 25],
            [15, 45, 12],
        ],
    },
    "Volcanic": {
        sky: [20, 10, 10],
        sun: [255, 80, 20],
        layers: [
            [100, 30, 10],
            [70, 18, 5],
            [45, 10, 3],
            [20, 4, 1],
        ],
    },
    "Ocean": {
        sky: [10, 60, 120],
        sun: [180, 230, 255],
        layers: [
            [20, 90, 160],
            [15, 70, 130],
            [10, 50, 100],
            [5, 30, 70],
        ],
    },
};

// A pseudo-random generator replicating Python's random behavior enough for preview
function seededRandom(seed) {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

function getRandomPalette(seed) {
    let currentSeed = seed;
    function randByte() {
        const val = Math.floor(seededRandom(currentSeed) * 256);
        currentSeed++; // basic iteration to get different numbers
        return val;
    }
    
    return {
        sky: [randByte(), randByte(), randByte()],
        sun: [randByte(), randByte(), randByte()],
        layers: [
            [randByte(), randByte(), randByte()],
            [randByte(), randByte(), randByte()],
            [randByte(), randByte(), randByte()],
            [randByte(), randByte(), randByte()]
        ]
    };
}

app.registerExtension({
    name: "procgen9000.LandscapeGenerator",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name === "LandscapeGenerator") {
            const onNodeCreated = nodeType.prototype.onNodeCreated;
            
            nodeType.prototype.onNodeCreated = function () {
                const r = onNodeCreated ? onNodeCreated.apply(this, arguments) : undefined;
                
                // Hide the custom_colors JSON string widget permanently
                const customColorsWidget = this.widgets.find(w => w.name === "custom_colors");
                if (customColorsWidget) {
                    customColorsWidget.type = "hidden";
                    customColorsWidget.computeSize = () => [0, 0];
                }

                // Container to prevent the swatch from stretching vertically
                const container = document.createElement("div");
                Object.assign(container.style, {
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "flex-start", // Keeps the swatch at the top and prevents stretching
                    justifyContent: "center",
                });

                // Add Custom HTML Widget for Swatches
                const swatchEl = document.createElement("div");
                Object.assign(swatchEl.style, {
                    display: "flex",
                    flexDirection: "row",
                    width: "100%",
                    height: "24px",
                    marginTop: "4px",
                    marginBottom: "4px",
                    borderRadius: "4px",
                    overflow: "hidden",
                    border: "1px solid #000"
                });
                
                container.appendChild(swatchEl);
                
                const swatchWidget = this.addDOMWidget("swatches", "swatches", container, {
                    serialize: false,
                    hideOnZoom: false,
                });
                swatchWidget.computeSize = () => [0, 32];

                // Create a hidden color input for the color picker
                const colorInput = document.createElement("input");
                colorInput.type = "color";
                Object.assign(colorInput.style, {
                    position: "fixed",
                    opacity: "0",
                    pointerEvents: "none",
                    zIndex: "9999",
                });
                document.body.appendChild(colorInput);

                let activeColorType = null; // 'sky', 'sun', or 'layerX'
                let activeColorIndex = null; // index for layers

                colorInput.addEventListener("input", (e) => {
                    const hex = e.target.value;
                    const r = parseInt(hex.substring(1, 3), 16);
                    const g = parseInt(hex.substring(3, 5), 16);
                    const b = parseInt(hex.substring(5, 7), 16);
                    const rgb = [r, g, b];

                    let currentPalette;
                    try {
                        currentPalette = JSON.parse(customColorsWidget.value || "{}");
                    } catch(err) {
                        currentPalette = JSON.parse(JSON.stringify(PALETTES["Twilight"])); // Fallback
                    }

                    if (activeColorType === "sky") currentPalette.sky = rgb;
                    else if (activeColorType === "sun") currentPalette.sun = rgb;
                    else if (activeColorType === "layer") currentPalette.layers[activeColorIndex] = rgb;

                    customColorsWidget.value = JSON.stringify(currentPalette);
                    updateSwatches();
                });

                const styleWidget = this.widgets.find((w) => w.name === "style");
                const seedWidget = this.widgets.find((w) => w.name === "seed");

                const toRGB = (arr) => `rgb(${arr[0]}, ${arr[1]}, ${arr[2]})`;
                const toHex = (arr) => "#" + arr.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');

                const updateSwatches = () => {
                    const style = styleWidget.value;
                    let palette = null;

                    if (style === "Custom") {
                        try {
                            palette = JSON.parse(customColorsWidget.value);
                            // validate structure
                            if (!palette.sky || !palette.sun || !palette.layers) throw new Error();
                        } catch(err) {
                            // Default to Twilight structure if empty or invalid
                            palette = JSON.parse(JSON.stringify(PALETTES["Twilight"]));
                            customColorsWidget.value = JSON.stringify(palette);
                        }
                    } else if (style === "Random") {
                        palette = getRandomPalette(seedWidget.value);
                    } else {
                        palette = PALETTES[style] || PALETTES["Twilight"];
                    }

                    swatchEl.innerHTML = "";
                    
                    const addSwatch = (colorArr, flex, type, index, title) => {
                        const s = document.createElement("div");
                        s.style.flex = flex;
                        s.style.backgroundColor = toRGB(colorArr);
                        s.title = `Click to customize ${title} color`;
                        s.style.cursor = "pointer";
                        
                        s.onclick = (e) => {
                            // If not already Custom, switch to Custom and save the current view's palette
                            if (styleWidget.value !== "Custom") {
                                styleWidget.value = "Custom";
                                customColorsWidget.value = JSON.stringify(palette);
                                styleWidget.callback && styleWidget.callback(styleWidget.value);
                            }
                            activeColorType = type;
                            activeColorIndex = index;
                            colorInput.value = toHex(colorArr);
                            
                            // Move the invisible input to the mouse cursor so the picker spawns there
                            colorInput.style.left = e.clientX + "px";
                            colorInput.style.top = e.clientY + "px";
                            colorInput.click();
                        };
                        
                        swatchEl.appendChild(s);
                    };

                    addSwatch(palette.sky, "2", "sky", null, "Sky");
                    addSwatch(palette.sun, "1", "sun", null, "Sun");
                    palette.layers.forEach((layerColor, i) => {
                        addSwatch(layerColor, "1.5", "layer", i, `Layer ${i + 1}`);
                    });
                };

                const origStyleCallback = styleWidget.callback;
                styleWidget.callback = function() {
                    if (origStyleCallback) origStyleCallback.apply(this, arguments);
                    updateSwatches();
                };

                const origSeedCallback = seedWidget.callback;
                seedWidget.callback = function() {
                    if (origSeedCallback) origSeedCallback.apply(this, arguments);
                    if (styleWidget.value === "Random") updateSwatches();
                };

                // Initial size fix
                setTimeout(() => {
                    const sz = this.computeSize();
                    // Guarantee there is enough space for the swatch
                    sz[1] = Math.max(sz[1], 160);
                    this.setSize(sz);
                    app.graph.setDirtyCanvas(true, true);
                    updateSwatches();
                }, 50);

                return r;
            };
        }
    }
});
