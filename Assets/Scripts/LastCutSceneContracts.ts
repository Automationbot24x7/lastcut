/**
 * LastCutSceneContracts
 *
 * Owns: the exact scene object names (LEAF tests find objects by these names),
 * the generated sfx asset paths, the icon names the controls panel uses, and the
 * layout and timing defaults (workbench pose, print hinge, peel and fold angles,
 * ghost lift). These are in-code reference values. Some components read them
 * directly; the Inspector knobs (brush radius, print rest angle, peel, fold and
 * ghost timing, pulse speed, ink colours) are separate literals on the components.
 * The scene itself is authored, so editing a position here does not move anything:
 * move objects in the scene, or use LastCutPrintSheet.restAngleDeg for the print.
 *
 * Inputs: none (plain module).
 *
 * Must not: hold runtime state, touch the scene, or import any component.
 */

/** Stable scene object names. Keep in sync with the authored scene. */
export const LastCutNames = {
    workbench: "LastCutWorkbench",
    virtualTable: "VirtualTable",
    linoBlock: "LinoBlock",
    carveSurface: "CarveSurface",
    blockStrayMarks: "BlockStrayMarks",
    carveCursor: "CarveCursor",
    printHinge: "PrintHinge",
    testPrintSheet: "TestPrintSheet",
    printFace: "PrintFace",
    paperBack: "PaperBack",
    printStrayMarks: "PrintStrayMarks",
    finishedGhost: "FinishedGhost",
    colourSwatches: "ColourSwatches",
    swatchOrange: "SwatchOrange",
    swatchViolet: "SwatchViolet",
    controls: "LastCutControls",
    statusText: "StatusText",
    testPrintButton: "TestPrintButton",
    printColourButton: "PrintColourButton",
    showFinishedButton: "ShowFinishedButton",
    audio: "LastCutAudio",
};

/** Generated sound effects (project paths). */
export const LastCutSfxPaths = {
    colourClearedChime: "Assets/GeneratedSFX/ColourClearedChime.wav",
    finalPrintChime: "Assets/GeneratedSFX/FinalPrintChime.wav",
    paperPeel: "Assets/GeneratedSFX/PaperPeel.wav",
};

/** Icons used by the controls panel (Assets/Icons/<name>.png). */
export const LastCutIconNames = {
    testPrint: "print",
    printColour: "format_paint",
    showFinished: "photo",
};

/**
 * Layout reference values in workbench local cm (the workbench origin is the
 * centre of the block's top surface). They record the authored layout; only
 * cursorYCm, cursorRingWidthCm and foldAngleDeg are read at runtime.
 */
export const LastCutLayout = {
    workbenchWorldCm: { x: 0, y: -15, z: -48 },
    hingeLocalCm: { x: 0, y: 0.3, z: -7.5 },
    sheetOffsetCm: 7.5,
    restAngleDeg: 115,
    foldAngleDeg: 180,
    ghostLiftCm: 1,
    carveSurfaceYCm: 0.02,
    cursorYCm: 0.1,
    cursorRingWidthCm: 0.15,
};

/** Behaviour and timing defaults, read in code. Only some have an Inspector knob (see the header). */
export const LastCutDefaults = {
    brushRadiusCm: 0.8,
    stampSpacingCm: 0.25,
    peelSeconds: 0.9,
    foldSeconds: 0.35,
    ghostSeconds: 3.0,
    ghostAlpha: 0.6,
    ghostFadeSeconds: 0.6,
    pulseHz: 2.0,
    strayAlphaMin: 0.25,
    strayAlphaMax: 1.0,
    strayDilateCells: 2,
    inkFlashSeconds: 0.8,
    sfxVolume: 0.8,
    inactiveSwatchBrightness: 0.35,
    swatchPulseAmount: 0.08,
    swatchPulseHz: 0.8,
};
