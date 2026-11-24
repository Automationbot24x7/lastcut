// LastCutAudio: component on the LastCutAudio SceneObject (child of LastCutWorkbench).
// Owns one AudioComponent per sound effect track (created in onAwake on its own SceneObject) and the volume.
// @inputs: colourClearedChime, finalPrintChime, paperPeel (AudioTrackAsset, optional, fall back to
// the generated WAVs via requireAsset), volume (number, 0 to 1).
// Must not: count chimes, decide when to play, play music, or loop anything (never play(-1)).

const COLOUR_CLEARED_FALLBACK = requireAsset("../GeneratedSFX/ColourClearedChime.wav") as AudioTrackAsset
const FINAL_PRINT_FALLBACK = requireAsset("../GeneratedSFX/FinalPrintChime.wav") as AudioTrackAsset
const PAPER_PEEL_FALLBACK = requireAsset("../GeneratedSFX/PaperPeel.wav") as AudioTrackAsset

@component
export class LastCutAudio extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("Assets/GeneratedSFX/ColourClearedChime.wav")
  colourClearedChime: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Assets/GeneratedSFX/FinalPrintChime.wav")
  finalPrintChime: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Assets/GeneratedSFX/PaperPeel.wav")
  paperPeel: AudioTrackAsset

  @input
  @widget(new SliderWidget(0, 1, 0.05))
  volume: number = 0.8

  private colourClearedAudio: AudioComponent | null = null
  private finalChimeAudio: AudioComponent | null = null
  private paperPeelAudio: AudioComponent | null = null

  onAwake(): void {
    this.colourClearedAudio = this.createAudio(
      this.pickTrack(this.colourClearedChime, COLOUR_CLEARED_FALLBACK),
      "colour cleared chime"
    )
    this.finalChimeAudio = this.createAudio(
      this.pickTrack(this.finalPrintChime, FINAL_PRINT_FALLBACK),
      "final print chime"
    )
    this.paperPeelAudio = this.createAudio(
      this.pickTrack(this.paperPeel, PAPER_PEEL_FALLBACK),
      "paper peel"
    )
  }

  playColourCleared(): void {
    this.playOnce(this.colourClearedAudio, "colour cleared chime")
  }

  playFinalChime(): void {
    this.playOnce(this.finalChimeAudio, "final print chime")
  }

  playPaperPeel(): void {
    this.playOnce(this.paperPeelAudio, "paper peel")
  }

  private pickTrack(wired: AudioTrackAsset, fallback: AudioTrackAsset): AudioTrackAsset | null {
    if (wired && !isNull(wired)) {
      return wired
    }
    if (fallback && !isNull(fallback)) {
      return fallback
    }
    return null
  }

  private createAudio(track: AudioTrackAsset | null, label: string): AudioComponent | null {
    if (!track) {
      print("LastCutAudio: no track for " + label + ", cue disabled")
      return null
    }
    try {
      const audio = this.getSceneObject().createComponent("Component.AudioComponent") as AudioComponent
      audio.audioTrack = track
      audio.volume = this.volume
      audio.playbackMode = Audio.PlaybackMode.LowLatency
      return audio
    } catch (e) {
      print("LastCutAudio: could not create audio for " + label + ": " + e)
      return null
    }
  }

  private playOnce(audio: AudioComponent | null, label: string): void {
    if (!audio || isNull(audio) || !audio.audioTrack) {
      return
    }
    try {
      if (audio.isPlaying()) {
        audio.stop(false)
      }
      audio.play(1)
    } catch (e) {
      print("LastCutAudio: failed to play " + label + ": " + e)
    }
  }
}
