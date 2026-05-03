/**
 * Procgen 9000 - ComfyUI Frontend Extension
 *
 * Adds a live color swatch row beneath the style dropdown.
 * Clickable color swatches replace the RGB fields when Custom mode is used.
 */

import { app } from "../../scripts/app.js";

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
                
                // 1) Hide the original RGB widgets completely so they don't take up space
                const customWidgets = [
                    "sky_r", "sky_g", "sky_b",
                    "sun_r", "sun_g", "sun_b",
                    "layer1_r", "layer1_g", "layer1_b",
                    "layer2_r", "layer2_g", "layer2_b",
                    "layer3_r", "layer3_g", "layer3_b",
                    "layer4_r", "layer4_g", "layer4_b"
                ];

                for (const w of this.widgets) {
                    if (customWidgets.includes(w.name)) {
                        w.type = "hidden";
                        w.computeSize = () => [0, 0];
                    }
                }

                // 2) Add Custom HTML Widget for Swatches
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
                
                const swatchWidget = this.addDOMWidget("swatches", "swatches", swatchEl, {
                    serialize: false,
                    hideOnZoom: false,
                });

                // Create a hidden color input for the color picker
                const colorInput = document.createElement("input");
                colorInput.type = "color";
                colorInput.style.display = "none";
                document.body.appendChild(colorInput);

                let activeColorIndex = null;
                const widgetMap = [
                    ["sky_r", "sky_g", "sky_b"],
                    ["sun_r", "sun_g", "sun_b"],
                    ["layer1_r", "layer1_g", "layer1_b"],
                    ["layer2_r", "layer2_g", "layer2_b"],
                    ["layer3_r", "layer3_g", "layer3_b"],
                    ["layer4_r", "layer4_g", "layer4_b"]
                ];

                colorInput.addEventListener("input", (e) => {
                    if (activeColorIndex !== null) {
                        const hex = e.target.value;
                        const rStr = parseInt(hex.substring(1, 3), 16);
                        const gStr = parseInt(hex.substring(3, 5), 16);
                        const bStr = parseInt(hex.substring(5, 7), 16);
                        
                        const widgetsToUpdate = widgetMap[activeColorIndex];
                        this.widgets.find(w => w.name === widgetsToUpdate[0]).value = rStr;
                        this.widgets.find(w => w.name === widgetsToUpdate[1]).value = gStr;
                        this.widgets.find(w => w.name === widgetsToUpdate[2]).value = bStr;
                        
                        updateSwatches();
                    }
                });

                const styleWidget = this.widgets.find((w) => w.name === "style");
                const seedWidget = this.widgets.find((w) => w.name === "seed");

                const toRGB = (arr) => `rgb(${arr[0]}, ${arr[1]}, ${arr[2]})`;
                const toHex = (arr) => "#" + arr.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');

                const updateSwatches = () => {
                    const style = styleWidget.value;
                    let palette = null;
                    const isCustom = (style === "Custom");

                    if (isCustom) {
                        const getW = (n) => this.widgets.find(w => w.name === n)?.value || 0;
                        palette = {
                            sky: [getW("sky_r"), getW("sky_g"), getW("sky_b")],
                            sun: [getW("sun_r"), getW("sun_g"), getW("sun_b")],
                            layers: [
                                [getW("layer1_r"), getW("layer1_g"), getW("layer1_b")],
                                [getW("layer2_r"), getW("layer2_g"), getW("layer2_b")],
                                [getW("layer3_r"), getW("layer3_g"), getW("layer3_b")],
                                [getW("layer4_r"), getW("layer4_g"), getW("layer4_b")],
                            ]
                        };
                    } else if (style === "Random") {
                        palette = getRandomPalette(seedWidget.value);
                    } else {
                        palette = PALETTES[style];
                    }

                    if (!palette) return;

                    swatchEl.innerHTML = "";
                    
                    const addSwatch = (colorArr, flex, index, title) => {
                        const s = document.createElement("div");
                        s.style.flex = flex;
                        s.style.backgroundColor = toRGB(colorArr);
                        s.title = isCustom ? `Click to change ${title} color` : title;
                        s.style.cursor = isCustom ? "pointer" : "default";
                        
                        if (isCustom) {
                            s.onclick = () => {
                                activeColorIndex = index;
                                colorInput.value = toHex(colorArr);
                                colorInput.click();
                            };
                        }
                        swatchEl.appendChild(s);
                    };

                    addSwatch(palette.sky, "2", 0, "Sky");
                    addSwatch(palette.sun, "1", 1, "Sun");
                    palette.layers.forEach((layerColor, i) => {
                        addSwatch(layerColor, "1.5", 2 + i, `Layer ${i + 1}`);
                    });
                };

                const origStyleCallback = styleWidget.callback;
                styleWidget.callback = function() {
                    if (origStyleCallback) origStyleCallback.apply(this, arguments);
                    
                    // If we just switched to custom, we might want to copy the current palette's colors into the widgets
                    // so it doesn't default back to Twilight colors if we were on Forest.
                    if (styleWidget.value === "Custom") {
                        // We will just let it be whatever the Custom widgets already have 
                        // (which is Twilight by default from nodes.py).
                    }
                    
                    updateSwatches();
                };

                const origSeedCallback = seedWidget.callback;
                seedWidget.callback = function() {
                    if (origSeedCallback) origSeedCallback.apply(this, arguments);
                    if (styleWidget.value === "Random") updateSwatches();
                };

                setTimeout(() => {
                    this.setSize(this.computeSize());
                    app.graph.setDirtyCanvas(true, true);
                    updateSwatches();
                }, 100);

                return r;
            };
        }
    }
});
