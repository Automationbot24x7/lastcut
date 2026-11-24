// LastCutAudio: component on the LastCutAudio SceneObject (child of LastCutWorkbench).
// Owns one AudioComponent per sound effect (created in onAwake) and the master volume:
// three one-shots (colour cleared chime, final print chime, paper peel), the block pick-up
// tock, and the soft scraping loop that plays while the gouge is cutting.
// @inputs: the five tracks (optional, fall back to the generated WAVs via requireAsset),
// volume (0 to 1).
// Must not: count chimes or decide when to play. Only the scrape loops, and only between
// startScrape and stopScrape.

const COLOUR_CLEARED_FALLBACK = requireAsset("../GeneratedSFX/ColourClearedChime.wav") as AudioTrackAsset
const FINAL_PRINT_FALLBACK = requireAsset("../GeneratedSFX/FinalPrintChime.wav") as AudioTrackAsset
const PAPER_PEEL_FALLBACK = requireAsset("../GeneratedSFX/PaperPeel.wav") as AudioTrackAsset
const SCRAPE_FALLBACK = requireAsset("../GeneratedSFX/LinoScrapeLoop.wav") as AudioTrackAsset
const PICK_UP_FALLBACK = requireAsset("../GeneratedSFX/BlockPickUp.wav") as AudioTrackAsset

@component
export class LastCutAudio extends BaseScriptComponent {
  @input @allowUndefined @hint("Assets/GeneratedSFX/ColourClearedChime.wav") colourClearedChime: AudioTrackAsset
  @input @allowUndefined @hint("Assets/GeneratedSFX/FinalPrintChime.wav") finalPrintChime: AudioTrackAsset
  @input @allowUndefined @hint("Assets/GeneratedSFX/PaperPeel.wav") paperPeel: AudioTrackAsset
  @input @allowUndefined @hint("Assets/GeneratedSFX/LinoScrapeLoop.wav") scrapeLoop: AudioTrackAsset
  @input @allowUndefined @hint("Assets/GeneratedSFX/BlockPickUp.wav") blockPickUp: AudioTrackAsset

  @input
  @widget(new SliderWidget(0, 1, 0.05))
  volume: number = 0.8

  @input
  @widget(new SliderWidget(0, 1, 0.05))
  @hint("Loudness of the carving scrape at full speed")
  scrapeVolume: number = 0.55

  private colourClearedAudio: AudioComponent | null = null
  private finalChimeAudio: AudioComponent | null = null
  private paperPeelAudio: AudioComponent | null = null
  private scrapeAudio: AudioComponent | null = null
  private pickUpAudio: AudioComponent | null = null
  private scrapeLevel = 0
  private scrapeTarget = 0
  private scrapeOn = false

  onAwake(): void {
    this.colourClearedAudio = this.createAudio(this.pickTrack(this.colourClearedChime, COLOUR_CLEARED_FALLBACK), "colour cleared chime")
    this.finalChimeAudio = this.createAudio(this.pickTrack(this.finalPrintChime, FINAL_PRINT_FALLBACK), "final print chime")
    this.paperPeelAudio = this.createAudio(this.pickTrack(this.paperPeel, PAPER_PEEL_FALLBACK), "paper peel")
    this.scrapeAudio = this.createAudio(this.pickTrack(this.scrapeLoop, SCRAPE_FALLBACK), "scrape loop")
    this.pickUpAudio = this.createAudio(this.pickTrack(this.blockPickUp, PICK_UP_FALLBACK), "block pick up")
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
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

  playPickUp(): void {
    this.playOnce(this.pickUpAudio, "block pick up")
  }

  /** Starts the scrape loop silent; setScrapeLevel raises it while the gouge cuts. */
  startScrape(): void {
    const a = this.scrapeAudio
    if (!a || isNull(a) || !a.audioTrack) return
    this.scrapeOn = true
    this.scrapeTarget = 0
    try {
      if (!a.isPlaying()) {
        this.scrapeLevel = 0
        a.volume = 0
        a.play(-1)
      }
    } catch (e) {
      print("LastCutAudio: failed to start the scrape: " + e)
    }
  }

  /** 0 (gliding over cut lino) to 1 (cutting fast). Smoothed per frame. */
  setScrapeLevel(level: number): void {
    this.scrapeTarget = Math.max(0, Math.min(1, level))
  }

  stopScrape(): void {
    this.scrapeOn = false
    this.scrapeTarget = 0
  }

  private onUpdate(): void {
    const a = this.scrapeAudio
    if (!a || isNull(a)) return
    const dt = getDeltaTime()
    const rate = this.scrapeTarget > this.scrapeLevel ? 18 : 7
    this.scrapeLevel += (this.scrapeTarget - this.scrapeLevel) * Math.min(1, dt * rate)
    if (a.isPlaying()) {
      a.volume = this.scrapeLevel * this.scrapeVolume * this.volume
      if (!this.scrapeOn && this.scrapeLevel < 0.01) {
        try {
          a.stop(false)
        } catch (e) {
          print("LastCutAudio: failed to stop the scrape: " + e)
        }
      }
    }
  }

  private pickTrack(wired: AudioTrackAsset, fallback: AudioTrackAsset): AudioTrackAsset | null {
    if (wired && !isNull(wired)) return wired
    if (fallback && !isNull(fallback)) return fallback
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
    if (!audio || isNull(audio) || !audio.audioTrack) return
    try {
      if (audio.isPlaying()) audio.stop(false)
      audio.play(1)
    } catch (e) {
      print("LastCutAudio: failed to play " + label + ": " + e)
    }
  }
}
