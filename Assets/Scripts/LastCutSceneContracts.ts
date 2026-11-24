/**
 * LastCutSceneContracts
 *
 * Owns: the exact scene object names (LEAF tests find objects by these names), the
 * generated sfx asset paths, the icon names the controls panel uses, and the layout and
 * timing defaults read in code (block, print and mat sizes, page turn, pulse, carving feel).
 * The scene itself is authored: editing a position here does not move an authored object.
 *
 * Inputs: none (plain module).
 *
 * Must not: hold runtime state, touch the scene, or import any component.
 */

/** Stable scene object names. Keep in sync with the authored scene. */
export const LastCutNames = {
    workbench: "LastCutWorkbench",
    cuttingMat: "CuttingMat",
    blockRig: "BlockRig",
    linoBlock: "LinoBlock",
    carveSurface: "CarveSurface",
    blockStrayMarks: "BlockStrayMarks",
    carveCursor: "CarveCursor",
    printHinge: "PrintHinge",
    testPrintSheet: "TestPrintSheet",
    printStrayMarks: "PrintStrayMarks",
    finishedGhost: "FinishedGhost",
    controls: "LastCutControls",
    statusText: "StatusText",
    testPrintButton: "TestPrintButton",
    printColourButton: "PrintColourButton",
    showFinishedButton: "ShowFinishedButton",
    firstUseHint: "FirstUseHint",
    stepLabel: "StepLabel",
    progressRing: "ProgressRing",
    audio: "LastCutAudio",
};

/** Generated sound effects (project paths). */
export const LastCutSfxPaths = {
    colourClearedChime: "Assets/GeneratedSFX/ColourClearedChime.wav",
    finalPrintChime: "Assets/GeneratedSFX/FinalPrintChime.wav",
    paperPeel: "Assets/GeneratedSFX/PaperPeel.wav",
    scrapeLoop: "Assets/GeneratedSFX/LinoScrapeLoop.wav",
    blockPickUp: "Assets/GeneratedSFX/BlockPickUp.wav",
};

/** Icons used by the controls panel (Assets/Icons/<name>.png). */
export const LastCutIconNames = {
    testPrint: "print",
    printColour: "format_paint",
    showFinished: "photo",
};

/**
 * Sizes in cm. The block frame origin is the centre of the carving area on the block top;
 * the workbench (mat) frame origin is the centre of the mat top.
 */
export const LastCutLayout = {
    /** Lino block: the 20 x 15 carving area plus a 0.8 cm bevelled rim all round. */
    blockHalfW: 10.8,
    blockHalfD: 8.3,
    blockThick: 1.0,
    bevelDrop: 0.45,
    /** Paper is the same size as the block; it lands this far to the right of the block. */
    printGap: 2.0,
    /** Cutting mat. */
    matW: 60,
    matD: 45,
    /** Layer heights above the lino top (block frame y). */
    guideY: 0.01,
    carveY: 0.02,
    blockStrayY: 0.035,
    cursorY: 0.05,
    cursorRingWidthCm: 0.12,
    /** Corner zone of the rim that turns the block instead of sliding it. */
    turnCornerCm: 3.2,
    maxTurnDeg: 60,
};

/** Behaviour and timing defaults, read in code. Only some have an Inspector knob. */
export const LastCutDefaults = {
    brushRadiusCm: 0.6,
    stampSpacingCm: 0.15,
    peelSeconds: 1.25,
    foldSeconds: 0.4,
    ghostSeconds: 3.0,
    ghostAlpha: 0.65,
    ghostFadeSeconds: 0.6,
    pulseHz: 1.1,
    strayAlphaMin: 0.35,
    strayAlphaMax: 1.0,
    inkFlashSeconds: 0.8,
    sfxVolume: 0.8,
    inactiveSwatchBrightness: 0.35,
};
