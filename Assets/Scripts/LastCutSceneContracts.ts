/**
 * LastCutSceneContracts
 *
 * Owns: the exact scene object names (LEAF tests find objects by these names), the
 * generated sfx asset paths, the icon names the controls panel uses, and the layout and
 * timing defaults read in code (block, print stand and mat sizes, page turn, pulse, carving
 * feel, edge snap, glasses view).
 * The block rig and the mat are authored in the scene; the controls tray, the hint and the
 * print stand are placed from these numbers relative to the block, so the whole work area
 * keeps fitting one view.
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
    glassesViewButton: "GlassesViewButton",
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

/** Craft icons used by the controls tray (Assets/Icons/<name>.png, drawn by tools/make_icons.py). */
export const LastCutIconNames = {
    testPrint: "lc_peel_sheet",
    printColour: "lc_brayer",
    showFinished: "lc_finished_eye",
    glassesView: "lc_glasses",
};

/**
 * Sizes in cm. The block frame origin is the centre of the carving area on the block top;
 * the workbench (mat) frame origin is the centre of the mat top.
 */
export const LastCutLayout = {
    /** Lino block: a 16 x 12 carving area (a common lino size) plus a 0.8 cm bevelled rim. */
    blockHalfW: 8.8,
    blockHalfD: 6.8,
    blockThick: 1.0,
    bevelDrop: 0.45,
    /**
     * Test print: the paper is the block's size. It is hinged along the block's far edge,
     * turns up over that edge and rests leaning back at this angle from the table, just
     * behind the block, like a proof on a stand.
     */
    printTiltDeg: 60,
    printHingeY: 0.08,
    /** Cutting mat: an A3 self-healing mat on the table, its border and corners in view. */
    matW: 45,
    matD: 32,
    /** Layer heights above the lino top (block frame y). */
    guideY: 0.01,
    carveY: 0.02,
    blockStrayY: 0.035,
    cursorY: 0.05,
    glowY: 0.045,
    cursorRingWidthCm: 0.1,
    /** Corner zone of the rim that turns the block instead of sliding it. */
    turnCornerCm: 2.8,
    maxTurnDeg: 60,
    /** Controls tray: leans on the mat with its top edge this far past the block's near edge. */
    trayGapCm: 0.3,
    /** Tray bottom edge height above the mat. */
    trayLiftCm: 0.1,
    /** Tray tilt back from upright: flat enough to stay below the block's carving area. */
    trayTiltDeg: 68,
    /** First-use hint: just above the block's far edge, in front of where the proof stands. */
    hintHeightCm: 3.0,
    hintBackCm: 0.8,
};

/** Behaviour and timing defaults, read in code. Only some have an Inspector knob. */
export const LastCutDefaults = {
    brushRadiusCm: 0.6,
    stampSpacingCm: 0.12,
    /**
     * Edge snap. While the gouge tip is on the guide or within this distance of it, the cut
     * stops at the guide line and closes any sliver it leaves against the line. A tip that
     * strays further out cuts for real.
     */
    snapCm: 0.3,
    /** Lazy-mouse string: the gouge follows the pointer only once it is pulled this far. */
    lazyRadiusCm: 0.3,
    peelSeconds: 1.25,
    foldSeconds: 0.4,
    ghostSeconds: 3.0,
    ghostAlpha: 0.7,
    ghostFadeSeconds: 0.6,
    pulseHz: 1.1,
    strayAlphaMin: 0.4,
    strayAlphaMax: 1.0,
    inkFlashSeconds: 0.8,
    sfxVolume: 0.8,
    inactiveSwatchBrightness: 0.35,
    /** Glasses view: how much of the stand-in block and mat still shows. */
    glassesBlockAlpha: 0.1,
    glassesMatAlpha: 0.0,
    glassesFadeSeconds: 0.35,
    /** Glasses view: the tray backing lightens to this, so it still reads as a plate on the display. */
    glassesPanelColour: [0.24, 0.28, 0.34, 0.72],
};
