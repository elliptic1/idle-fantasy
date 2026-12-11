// Title music on the splash (Todd, 2026-12-10: "there's no music playing on it. The music doesn't
// start until you tap the splash screen"). boot() runs this before the splash is drawn: the game's
// Sound and Music settings are applied FIRST, then the title theme is chosen and the audio context
// is started, with no user gesture. A muted game creates the context but keeps it suspended; with
// music off the scheduler plays nothing. Leaving the splash changes the music scene, and the engine
// crossfades the title into the prologue or the world theme on the next bar.

export interface TitleAudio {
  setMuted(m: boolean): void;
  setMusicEnabled(on: boolean): void;
  setMusic(track: 'title'): void;
  initAudio(): void;
}

export interface SoundSettings { muted: boolean; music: boolean }

export function startTitleMusic(audio: TitleAudio, settings: SoundSettings): void {
  audio.setMuted(settings.muted);
  audio.setMusicEnabled(settings.music);
  audio.setMusic('title');
  audio.initAudio();
}
