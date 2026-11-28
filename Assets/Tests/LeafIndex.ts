/**
 * LeafIndex: registers the LastCut LEAF scenarios (one per done criterion in
 * devpost/design-brief.md, plus c6 for sliding and turning the block, c7 for Glasses view and
 * demo_miss_fix, the miss, test print, fix, clean test print loop used for the demo video).
 * Run them from the LEAF panel or the LEAF MCP tools.
 */
import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {C1BlockAndMirroredGuide} from "./C1BlockAndMirroredGuide"
import {C2DragClearsOnlyWhereDragged} from "./C2DragClearsOnlyWhereDragged"
import {C3TestPrintShowsMissedRidge} from "./C3TestPrintShowsMissedRidge"
import {C4FixRidgeCleanPrintNextColour} from "./C4FixRidgeCleanPrintNextColour"
import {C5FinalTwoColourPrint} from "./C5FinalTwoColourPrint"
import {C6GrabSlideTurnBlock} from "./C6GrabSlideTurnBlock"
import {C7GlassesView} from "./C7GlassesView"
import {DemoMissFix} from "./DemoMissFix"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {id: "c1-block-and-mirrored-guide", typename: C1BlockAndMirroredGuide.getTypeName()},
    {id: "c2-drag-clears-only-where-dragged", typename: C2DragClearsOnlyWhereDragged.getTypeName()},
    {id: "c3-test-print-shows-missed-ridge", typename: C3TestPrintShowsMissedRidge.getTypeName()},
    {id: "c4-fix-ridge-clean-print-next-colour", typename: C4FixRidgeCleanPrintNextColour.getTypeName()},
    {id: "c5-final-two-colour-print", typename: C5FinalTwoColourPrint.getTypeName()},
    {id: "c6-grab-slide-turn-block", typename: C6GrabSlideTurnBlock.getTypeName()},
    {id: "c7-glasses-view", typename: C7GlassesView.getTypeName()},
    {
      id: "demo_miss_fix",
      typename: DemoMissFix.getTypeName(),
      parameters: {
        stop_at: {type: "enum", default: "end", options: ["miss", "proof", "fixed", "end"]},
        hold_ms: "1500",
        glasses: {type: "enum", default: "off", options: ["off", "on"]},
      },
    },
  ]
}
