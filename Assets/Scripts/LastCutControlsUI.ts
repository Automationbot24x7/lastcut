// LastCutControlsUI.ts
//
// Owns: the LastCutControls tray at the block's near edge. A UIKit RoundedRectangle backing,
// the StatusText line (with a MarkerAnchor slot at its left end, where LastCutMain docks the
// colour marker), the three UIKit Buttons (TestPrintButton, PrintColourButton,
// ShowFinishedButton) and the GlassesViewButton toggle, laid out with UIKit FlexLayout (a
// column holding the status line above a row of buttons). Craft icons: a peeling print for
// Test print, a brayer for Print this colour, an eye for Show finished picture, glasses for
// Glasses view (drawn by tools/make_icons.py).
// It is a passive view: it shows the status string it is given, greys out the Print button
// on request, and reports presses through events.
//
// @inputs (look only): statusColour, panelColour, statusTextSize, buttonTextSize.
//
// Host contract: attach to LastCutControls. Child hosts named StatusText, TestPrintButton,
// PrintColourButton, ShowFinishedButton and GlassesViewButton are adopted by name when they are authored in the
// scene (anywhere under LastCutControls) and created otherwise, so the exact names that LEAF
// looks up always exist. Each Button keeps its Interactable on the object with that name.
//
// Must not: hold domain state, decide what the status says, play audio, or reach into other
// components. LastCutMain subscribes to the events in its OnStart and calls the setters.
//
// Size: about 500 lines because the panel is composed in code (backing, flex layout, four
// icon buttons with pinch-only targeting) against the installed UIKit 4.0 declarations,
// with no shared helper module; it is still one passive view.

import {TargetingMode} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {ElementContent, IconLayout, TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexAlign, FlexAlignSelf, FlexDirection, FlexJustify} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer, setTransformZOffset} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {enableDepthOcclusion} from "UIKit.lspkg/Scripts/Utility/UIKitUtilities"
import {RoundedRectangle, RoundedRectBlendMode} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"

// ---- Scene object names (LEAF finds these by name; never rename) ----
const STATUS_NAME = "StatusText"
const TEST_PRINT_NAME = "TestPrintButton"
const PRINT_COLOUR_NAME = "PrintColourButton"
const SHOW_FINISHED_NAME = "ShowFinishedButton"
const GLASSES_VIEW_NAME = "GlassesViewButton"
const MARKER_ANCHOR_NAME = "MarkerAnchor"

// ---- Button labels ----
const TEST_PRINT_LABEL = "Test print"
const PRINT_COLOUR_LABEL = "Print this colour"
const SHOW_FINISHED_LABEL = "Show finished picture"
const GLASSES_VIEW_LABEL = "Glasses"

// ---- Layout (local cm) ----
// Under 60% of the round 1 panel's area (16.4 x 5.8) and narrower than the block (17.6 cm),
// so block, proof and tray fit one 30 x 37 degree view from a seat about 55 cm away. Every
// label fits its button on one line at these sizes (a wrapped second line would be cut
// off). These are layout invariants, not look knobs.
const PANEL_W = 15.8
const PANEL_H = 3.5
const PANEL_CORNER_CM = 0.55
const PANEL_BORDER_CM = 0.06
const PAD_X = 0.3
const PAD_Y = 0.22
const ROW_GAP = 0.14
const STATUS_H = 0.86
const BUTTON_GAP = 0.2
const INNER_W = PANEL_W - 2 * PAD_X // 15.2
const BUTTON_H = PANEL_H - 2 * PAD_Y - STATUS_H - ROW_GAP // 2.06
const TOGGLE_W = 2.5
const BUTTON_W = (INNER_W - 3 * BUTTON_GAP - TOGGLE_W) / 3 // 4.03
const BUTTON_DEPTH = 0.6
const ICON_CM = 0.78
const BUTTON_CONTENT_SPACING = 0.1
const BUTTON_CONTENT_PAD_X = 0.15
const BUTTON_CONTENT_PAD_Y = 0.2
// The colour marker (swatches and "Colour 1 of 2") docks at the left of the status line.
const MARKER_W = 3.8
// One +Z lift for the layer stacked on the backing (status text and buttons). Flex keeps Z,
// so this is set once on the content host and never per nesting level.
const CONTENT_Z = 0.1

// ---- Look defaults ----
// Text sizes are font units, sized so the longest label ("Show finished picture") fits its
// 4 cm button on one line and the status line fits beside the colour marker, read from
// about 50 cm.
const DEFAULT_STATUS_TEXT_SIZE = 13.5
const DEFAULT_BUTTON_TEXT_SIZE = 12.5
const DEFAULT_STATUS_COLOUR = new vec4(0.96, 0.94, 0.9, 1)
const DEFAULT_PANEL_COLOUR = new vec4(0.09, 0.1, 0.13, 0.85)
const PANEL_BORDER_COLOUR = new vec4(0.55, 0.58, 0.66, 0.55)
const STATUS_WEIGHT = 500

const UI_THEME = "System3"
const BUTTON_SHAPE = "Rectangle"
const BUTTON_STYLE = "Primary"

@component
export class LastCutControlsUI extends BaseScriptComponent {
  @input
  @widget(new ColorWidget())
  @hint("Status line colour. Keep it light: the Specs display is additive, dark text disappears.")
  statusColour: vec4 = new vec4(0.96, 0.94, 0.9, 1)

  @input
  @widget(new ColorWidget())
  @hint("Panel backing colour and opacity (dark and translucent reads best).")
  panelColour: vec4 = new vec4(0.09, 0.1, 0.13, 0.85)

  @input
  @widget(new SliderWidget(0, 30, 0.5))
  @hint("Status line text size in font units (0 = layout default).")
  statusTextSize: number = 0

  @input
  @widget(new SliderWidget(0, 30, 0.5))
  @hint("Button label text size in font units (0 = layout default).")
  buttonTextSize: number = 0

  // Emitters are created in field initialisers so LastCutMain can subscribe in its OnStart.
  private readonly testPrintEvent: Event<void> = new Event<void>()
  private readonly printColourEvent: Event<void> = new Event<void>()
  private readonly showFinishedEvent: Event<void> = new Event<void>()
  private readonly glassesViewEvent: Event<boolean> = new Event<boolean>()

  /** Fires when the Test print button is pinched. */
  public readonly onTestPrint: PublicApi<void> = this.testPrintEvent.publicApi()
  /** Fires when the Print this colour button is pinched (never while it is disabled). */
  public readonly onPrintColour: PublicApi<void> = this.printColourEvent.publicApi()
  /** Fires when the Show finished picture button is pinched. */
  public readonly onShowFinished: PublicApi<void> = this.showFinishedEvent.publicApi()
  /** Fires with the new state when the Glasses view toggle is pinched. */
  public readonly onGlassesView: PublicApi<boolean> = this.glassesViewEvent.publicApi()

  private canvasController: CanvasController | null = null
  private statusText: Text | null = null
  private testPrintButton: Button | null = null
  private printColourButton: Button | null = null
  private showFinishedButton: Button | null = null
  private glassesViewButton: Button | null = null
  private markerAnchor: SceneObject | null = null
  private glassesOn: boolean = false

  private statusValue: string = ""
  private statusWasSet: boolean = false
  private printColourEnabled: boolean = true
  private built: boolean = false

  onAwake(): void {
    this.createEvent("OnDestroyEvent").bind(() => this.release())
    this.build()
  }

  // ---- Public API (ui_api contract) ----

  /** Shows `text` on the status line. Wraps to two lines and shrinks if it is ever longer. */
  public setStatus(text: string): void {
    this.statusValue = text === undefined || text === null ? "" : text
    this.statusWasSet = true
    if (this.statusText && !isNull(this.statusText)) {
      this.statusText.text = this.statusValue
    }
  }

  /** Enables or greys out the Print this colour button. A disabled button ignores pinches. */
  public setPrintColourEnabled(enabled: boolean): void {
    this.printColourEnabled = enabled
    if (this.printColourButton && !isNull(this.printColourButton)) {
      this.printColourButton.inactive = !enabled
    }
  }

  // ---- Added read-only helpers (safe for tests and other scripts) ----

  /** The status text currently shown. */
  public getStatus(): string {
    if (this.statusText && !isNull(this.statusText)) {
      return this.statusText.text
    }
    return this.statusValue
  }

  /** Whether the Print this colour button currently accepts pinches. */
  public isPrintColourEnabled(): boolean {
    return this.printColourEnabled
  }

  /** The slot at the left of the status line where the colour marker docks. */
  public getMarkerAnchor(): SceneObject | null {
    return this.markerAnchor
  }

  /** Whether the Glasses view toggle is on. */
  public isGlassesViewOn(): boolean {
    return this.glassesOn
  }

  /** Panel size in cm (width, height), for placing the tray. */
  public getPanelSize(): vec2 {
    return new vec2(PANEL_W, PANEL_H)
  }

  // ---- Build ----

  private build(): void {
    if (this.built) {
      return
    }
    this.built = true
    const root = this.sceneObject

    // Canvas with hierarchy sorting: the backing draws first, then button faces, then text,
    // whatever the camera angle. Without it the stacked transparent surfaces can z-fight.
    try {
      this.canvasController = new CanvasController(root)
      this.canvasController.ensure(new vec2(PANEL_W, PANEL_H))
    } catch (e) {
      print("LastCutControlsUI: could not set up the panel Canvas, continuing without it. " + e)
      this.canvasController = null
    }

    // Icons are loaded here, never at module top level, so a missing file cannot take the
    // whole component down. A missing icon falls back to a text-only button.
    const peelIcon = this.loadIcon("lc_peel_sheet", () => requireAsset("../Icons/lc_peel_sheet.png") as Texture)
    const brayerIcon = this.loadIcon("lc_brayer", () => requireAsset("../Icons/lc_brayer.png") as Texture)
    const eyeIcon = this.loadIcon("lc_finished_eye", () => requireAsset("../Icons/lc_finished_eye.png") as Texture)
    const glassesIcon = this.loadIcon("lc_glasses", () => requireAsset("../Icons/lc_glasses.png") as Texture)

    // Backing plate (first child, so it draws first under the Canvas).
    const backing = this.findOrCreateChild(root, "PanelBacking")
    this.resetHost(backing, 0)
    this.buildBacking(backing)

    // Content layer, lifted once in front of the backing.
    const content = this.findOrCreateChild(root, "PanelContent")
    this.resetHost(content, CONTENT_Z)
    const column = this.getOrAdd<FlexLayout>(content, FlexLayout.getTypeName())
    column.autoDiscoverItemsOnStart = false // required before addItems
    column.direction = FlexDirection.Column
    column.width = PANEL_W
    column.height = PANEL_H
    column.paddingTop = PAD_Y
    column.paddingBottom = PAD_Y
    column.paddingLeft = PAD_X
    column.paddingRight = PAD_X
    column.rowGap = ROW_GAP
    column.justifyContent = FlexJustify.Center
    column.alignItems = FlexAlign.Stretch

    // Status line on top: a row holding the colour marker's slot, then the status text.
    const statusRow = this.findOrCreateChild(content, "StatusRow")
    this.resetHost(statusRow, 0)
    const statusRowItem = this.getOrAdd<FlexItem>(statusRow, FlexItem.getTypeName())
    statusRowItem.overrideWidth = INNER_W
    statusRowItem.overrideHeight = STATUS_H
    statusRowItem.flexGrow = 0
    statusRowItem.flexShrink = 0
    const statusFlex = this.getOrAdd<FlexLayout>(statusRow, FlexLayout.getTypeName())
    statusFlex.autoDiscoverItemsOnStart = false // required before addItems
    statusFlex.direction = FlexDirection.Row
    statusFlex.width = INNER_W
    statusFlex.height = STATUS_H
    statusFlex.columnGap = 0
    statusFlex.justifyContent = FlexJustify.Start
    statusFlex.alignItems = FlexAlign.Center
    column.addItems([statusRowItem])

    const slot = this.findOrCreateChild(statusRow, "MarkerSlot")
    this.resetHost(slot, 0)
    const slotItem = this.getOrAdd<FlexItem>(slot, FlexItem.getTypeName())
    slotItem.overrideWidth = MARKER_W
    slotItem.overrideHeight = STATUS_H
    slotItem.flexGrow = 0
    slotItem.flexShrink = 0
    // The marker's origin is its first swatch: sit it near the slot's left end.
    const anchor = this.findOrCreateChild(slot, MARKER_ANCHOR_NAME)
    anchor.getTransform().setLocalRotation(quat.quatIdentity())
    anchor.getTransform().setLocalScale(vec3.one())
    anchor.getTransform().setLocalPosition(new vec3(-MARKER_W * 0.5 + 0.45, 0, 0.02))
    this.markerAnchor = anchor

    const statusObject = this.adoptOrCreate(root, STATUS_NAME, statusRow)
    this.statusText = this.buildStatusText(statusObject)
    const statusItem = this.getOrAdd<FlexItem>(statusObject, FlexItem.getTypeName())
    statusItem.overrideWidth = INNER_W - MARKER_W
    statusItem.overrideHeight = STATUS_H
    statusItem.flexGrow = 0
    statusItem.flexShrink = 0
    statusFlex.addItems([slotItem, statusItem])

    // Row of three big pinch buttons below.
    const row = this.findOrCreateChild(content, "ButtonRow")
    this.resetHost(row, 0)
    const rowItem = this.getOrAdd<FlexItem>(row, FlexItem.getTypeName())
    rowItem.overrideWidth = INNER_W
    rowItem.overrideHeight = BUTTON_H
    rowItem.flexGrow = 0
    rowItem.flexShrink = 0
    const rowFlex = this.getOrAdd<FlexLayout>(row, FlexLayout.getTypeName())
    rowFlex.autoDiscoverItemsOnStart = false // required before addItems
    rowFlex.direction = FlexDirection.Row
    rowFlex.width = INNER_W
    rowFlex.height = BUTTON_H
    rowFlex.columnGap = BUTTON_GAP
    rowFlex.justifyContent = FlexJustify.Center
    rowFlex.alignItems = FlexAlign.Center
    column.addItems([rowItem])

    this.testPrintButton = this.buildButton(root, row, rowFlex, TEST_PRINT_NAME, TEST_PRINT_LABEL, peelIcon, BUTTON_W, false, () => {
      this.testPrintEvent.invoke()
    })
    this.printColourButton = this.buildButton(root, row, rowFlex, PRINT_COLOUR_NAME, PRINT_COLOUR_LABEL, brayerIcon, BUTTON_W, false, () => {
      if (this.printColourEnabled) {
        this.printColourEvent.invoke()
      }
    })
    this.showFinishedButton = this.buildButton(root, row, rowFlex, SHOW_FINISHED_NAME, SHOW_FINISHED_LABEL, eyeIcon, BUTTON_W, false, () => {
      this.showFinishedEvent.invoke()
    })
    // Glasses view: a toggle. It stays lit while on.
    this.glassesViewButton = this.buildButton(root, row, rowFlex, GLASSES_VIEW_NAME, GLASSES_VIEW_LABEL, glassesIcon, TOGGLE_W, true, () => {
      const btn = this.glassesViewButton
      this.glassesOn = btn && !isNull(btn) ? btn.isOn : !this.glassesOn
      this.glassesViewEvent.invoke(this.glassesOn)
    })

    // Apply any state pushed before the build (or keep the default enabled state).
    this.printColourButton.inactive = !this.printColourEnabled
  }

  private buildBacking(host: SceneObject): void {
    const plate = this.getOrAdd<RoundedRectangle>(host, RoundedRectangle.getTypeName())
    plate.size = new vec2(PANEL_W, PANEL_H)
    plate.cornerRadius = PANEL_CORNER_CM
    plate.gradient = false // backgroundColor is ignored while a gradient is on
    plate.backgroundColor = this.resolveColour(this.panelColour, DEFAULT_PANEL_COLOUR)
    plate.border = true
    plate.borderSize = PANEL_BORDER_CM
    plate.borderColor = PANEL_BORDER_COLOUR
    plate.blendMode = RoundedRectBlendMode.Normal
    if (plate.initialized) {
      enableDepthOcclusion(plate)
    } else {
      plate.onInitialized.add(() => enableDepthOcclusion(plate))
    }
  }

  private buildStatusText(host: SceneObject): Text {
    let text = host.getComponent("Component.Text") as Text | null
    const authoredText = text && !isNull(text) ? text.text : ""
    if (!text || isNull(text)) {
      text = host.createComponent("Component.Text") as Text
    }
    // Light, readable, centred, wraps to two lines and shrinks rather than spill.
    text.size = this.resolveSize(this.statusTextSize, DEFAULT_STATUS_TEXT_SIZE)
    text.weight = STATUS_WEIGHT
    text.depthTest = true
    text.horizontalAlignment = HorizontalAlignment.Center
    text.verticalAlignment = VerticalAlignment.Center
    text.horizontalOverflow = HorizontalOverflow.Wrap
    text.verticalOverflow = VerticalOverflow.Shrink
    text.textFill.color = this.resolveColour(this.statusColour, DEFAULT_STATUS_COLOUR)
    text.layoutRect = Rect.create(-(INNER_W - MARKER_W) * 0.5, (INNER_W - MARKER_W) * 0.5, -STATUS_H * 0.5, STATUS_H * 0.5)
    // A status pushed before the build wins; otherwise keep any text authored on the host.
    text.text = this.statusWasSet ? this.statusValue : authoredText
    return text
  }

  private buildButton(
    root: SceneObject,
    row: SceneObject,
    rowFlex: FlexLayout,
    name: string,
    label: string,
    icon: Texture | null,
    width: number,
    toggle: boolean,
    onPress: () => void
  ): Button {
    const host = this.adoptOrCreate(root, name, row)

    let button = host.getComponent(Button.getTypeName()) as Button | null
    const created = !button || isNull(button)
    if (created) {
      button = host.createComponent(Button.getTypeName()) as Button
    }
    // Variant before size and before initialize: the visual is picked at init time.
    button.setVariant({theme: UI_THEME, shape: BUTTON_SHAPE, style: BUTTON_STYLE})
    button.size = new vec3(width, BUTTON_H, BUTTON_DEPTH)
    if (toggle) {
      button.setIsToggleable(true)
    }
    // Pinch only (near or far), no poke. UIKit enables every targeting mode at init; with the
    // panel lying low and tilted up, a fingertip passing over a neighbouring button would
    // otherwise poke it (measured: one pinch fired the button next to it as well).
    // onInitialized replays, so this also covers an authored Button that inits in OnStart.
    const pinchButton = button
    pinchButton.onInitialized.add(() => {
      pinchButton.interactable.targetingMode = TargetingMode.Direct | TargetingMode.Indirect
    })
    if (created) {
      // Build in this frame. An authored Button initializes itself in its own OnStart.
      button.initialize()
    }

    // Companion label: icon above the text, sized for the compact tray.
    let content = host.getComponent(ElementContent.getTypeName()) as ElementContent | null
    if (!content || isNull(content)) {
      content = addContentToElement(host, {
        text: label,
        leadingIcon: icon !== null ? icon : undefined,
        iconLayout: IconLayout.Top,
        textAlignment: TextAlignment.Center,
        textSize: this.resolveSize(this.buttonTextSize, DEFAULT_BUTTON_TEXT_SIZE)
      })
    } else {
      content.text = label
      if (icon !== null) {
        content.leadingIcon = icon
      }
      content.iconLayout = IconLayout.Top
      content.textAlignment = TextAlignment.Center
      content.textSize = this.resolveSize(this.buttonTextSize, DEFAULT_BUTTON_TEXT_SIZE)
    }
    content.leadingIconSize = ICON_CM
    content.spacing = BUTTON_CONTENT_SPACING
    content.padding = {
      top: BUTTON_CONTENT_PAD_Y,
      right: BUTTON_CONTENT_PAD_X,
      bottom: BUTTON_CONTENT_PAD_Y,
      left: BUTTON_CONTENT_PAD_X
    }

    const item = this.getOrAdd<FlexItem>(host, FlexItem.getTypeName())
    item.overrideWidth = width
    item.overrideHeight = BUTTON_H
    item.flexGrow = 0
    item.flexShrink = 0
    rowFlex.addItems([item])

    // Element-level event: hover highlight and press states come from the theme. A toggle
    // reports on its value change, after its on/off state has flipped.
    if (toggle) {
      button.onValueChange.add((v: number) => {
        print("LastCutControlsUI: " + name + (v === 1 ? " on" : " off"))
        onPress()
      })
    } else {
      button.onTriggerUp.add(() => {
        print("LastCutControlsUI: " + name + " pressed")
        onPress()
      })
    }
    return button
  }

  // ---- Helpers ----

  private loadIcon(name: string, load: () => Texture): Texture | null {
    try {
      const texture = load()
      if (texture && !isNull(texture)) {
        return texture
      }
    } catch (e) {
      print("LastCutControlsUI: icon '" + name + "' not available, using a text-only button. " + e)
    }
    return null
  }

  private getOrAdd<T extends Component>(host: SceneObject, typeName: string): T {
    const existing = host.getComponent(typeName as any) as unknown as T | null
    if (existing && !isNull(existing)) {
      return existing
    }
    return host.createComponent(typeName as any) as unknown as T
  }

  /** A direct child of `parent` with this name, or a new one on the parent's layer. */
  private findOrCreateChild(parent: SceneObject, name: string): SceneObject {
    const count = parent.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = parent.getChild(i)
      if (child.name === name) {
        return child
      }
    }
    return createChildSceneObjectWithParentLayer(name, parent)
  }

  /**
   * Adopts the scene-authored host named `name` anywhere under `root` and moves it into
   * `layoutParent`; creates it there when the scene does not author it.
   */
  private adoptOrCreate(root: SceneObject, name: string, layoutParent: SceneObject): SceneObject {
    const found = this.findDescendant(root, name)
    if (found) {
      found.setParent(layoutParent)
      this.resetHost(found, 0)
      return found
    }
    return createChildSceneObjectWithParentLayer(name, layoutParent)
  }

  private findDescendant(parent: SceneObject, name: string): SceneObject | null {
    const count = parent.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = parent.getChild(i)
      if (child.name === name) {
        return child
      }
      const deeper = this.findDescendant(child, name)
      if (deeper) {
        return deeper
      }
    }
    return null
  }

  /** Unit scale, no rotation, and the given local Z. Flex owns local X/Y. */
  private resetHost(host: SceneObject, z: number): void {
    const transform = host.getTransform()
    transform.setLocalRotation(quat.quatIdentity())
    transform.setLocalScale(vec3.one())
    setTransformZOffset(transform, z)
  }

  // A serialized-unset numeric input can arrive as 0: fall back to the design default.
  private resolveSize(value: number, fallback: number): number {
    return value !== undefined && value !== null && value > 0 ? value : fallback
  }

  private resolveColour(value: vec4, fallback: vec4): vec4 {
    return value && value.a > 0 ? value : fallback
  }

  private release(): void {
    if (this.canvasController) {
      this.canvasController.release()
      this.canvasController = null
    }
  }
}
