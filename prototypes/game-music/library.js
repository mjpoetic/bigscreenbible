window.openAdminPreview(() => {
  document.getElementById("sound-library").hidden = false;

  const gameAudio = "../../assets/audio/game-music/";
  const ambientAudio = "../../assets/audio/ambient/";

  const categories = {
    celebrations: [
      ["Joyful, Joyful, We Adore Thee", "joyful-complete.mp3", "Perfect result or new record"],
      ["When We All Get to Heaven", "heaven-complete.mp3", "Perfect result or new record"],
      ["To God Be the Glory", "to-god-be-the-glory.mp3?v=stereo-mix", "Bright hymn fanfare with fireworks"],
      ["Doxology", "doxology.mp3?v=stereo-mix", "Upbeat Old Hundredth with fireworks"],
      ["Level Complete", "level-complete.mp3", "Round completion"],
      ["Sad Trombone", "sad-trombone.mp3?v=brass-warble", "Low score · acoustic trombone with a wah finish"],
    ],
    auditions: [
      ["Victory Fanfare", "./audio/victory-fanfare.mp3", "Upbeat gospel-style cue · original melody"],
    ],
    soundtracks: [
      ["Word Garden", "word-garden.wav", "Word Search"],
      ["Still Waters", "still-waters-16bit.wav", "Crossword"],
      ["Unfolding Mystery", "unfolding-mystery.wav", "Hidden Word"],
      ["Bright Answers", "bright-answers.wav", "Trivia"],
      ["Ordered Light", "ordered-light.wav", "Verse Order"],
      ["Quiet Clues", "quiet-clues.wav", "Reference Rush · Untimed"],
      ["Final Run", "reference-rush-final-run.wav", "Reference Rush · Timed"],
      ["Canon Run", "canon-run.wav", "Book Sprint"],
      ["Hidden Voice", "hidden-voice.wav", "Who Said It?"],
    ],
    originals: [
      ["Peaceful Piano", "./audio/peaceful-piano.mp3", "Original Big Screen Bible instrumental"],
      ["Amazing Grace · Lo-fi", "./audio/grace-lofi.mp3", "Arrangement of NEW BRITAIN"],
      ["Still Waters", "./audio/still-waters-16bit.mp3", "Original mellow puzzle audition"],
      ["Final Run", "./audio/reference-rush-final-run.mp3", "Original timed Reference Rush audition"],
    ],
    ambient: [
      ["Gentle Rain", "rain.mp3", "Ylmir · CC0"],
      ["Ocean Waves", "ocean.mp3", "SamsterBirdies · CC0"],
    ],
  };

  // Each voice specifies onset, duration, start/end frequency, gain, and shape.
  const cues = {
    "Enter Reader": [[0, .2, 1750, 520, .016, "paper"]],
    "Enter Parallel": [[0, .15, 1750, 520, .014, "paper"], [.09, .15, 1750, 520, .012, "paper"]],
    "Enter Big Screen": [[0, .28, 196, 294, .014], [.065, .19, 587, 740, .009]],
    "Enter Memorize": [[0, .1, 659.25, 659.25, .012], [.065, .1, 830.61, 830.61, .01], [.13, .14, 987.77, 987.77, .008]],
    "Enter Games": [[0, .075, 523.25, 523.25, .022, "triangle"], [.08, .1, 659.25, 659.25, .018, "triangle"]],
    "Passage scroll tick": [[0, .023, 1380, 850, .045]],
    "Passage scroll milestone": [[0, .023, 1020, 660, .065]],
    "Save to Memorize": [[0, .22, 1046.5, 1046.5, .035], [.076, .22, 1318.51, 1318.51, .03], [.152, .22, 1760, 1760, .025]],
    "Game button": [[0, .045, 880, 740, .025, "square"]],
    "Game menu": [[0, .085, 660, 990, .025, "square"]],
    "Word found": [[0, .09, 523.25, 622.25, .045], [.065, .105, 659.25, 783.99, .038]],
    "Incorrect word": [[0, .12, 220, 174.61, .04, "triangle"]],
    "Timer tick": [[0, .05, 920, 920, .065, "square"]],
    "Final-seconds tick": [[0, .05, 1180, 1180, .1, "square"]],
    "Ready, set, go": [[0, .12, 520, 520, .12], [1, .12, 520, 520, .12], [2, .12, 520, 520, .12], [3, .32, 1040, 1040, .12]],
    "Coloring zoom limit": [[0, .09, 540, 540, .055]],
  };

  const players = [];
  const loopToggle = document.getElementById("loop");
  const status = document.getElementById("status");
  let context;
  let activeCue;

  function stopCue() {
    activeCue?.disconnect();
    activeCue = null;
  }

  function pausePlayers(except) {
    players.forEach((player) => {
      if (player !== except) player.pause();
    });
  }

  for (const [category, tracks] of Object.entries(categories)) {
    const container = document.querySelector(`#${category} .tracks`);
    const base = { celebrations: gameAudio, soundtracks: gameAudio, ambient: ambientAudio }[category] ?? "";
    for (const [title, file, description] of tracks) {
      const card = document.createElement("article");
      const heading = document.createElement("h3");
      const detail = document.createElement("p");
      const player = document.createElement("audio");
      heading.textContent = title;
      detail.textContent = description;
      player.src = base + file;
      player.controls = true;
      player.preload = "none";
      player.setAttribute("aria-label", title);
      if (["soundtracks", "originals", "ambient"].includes(category)) {
        player.loop = loopToggle.checked;
        loopToggle.addEventListener("change", () => { player.loop = loopToggle.checked; });
      }
      player.addEventListener("play", () => {
        if (player.paused) return;
        pausePlayers(player);
        stopCue();
        status.textContent = "";
      });
      player.addEventListener("error", () => { status.textContent = `Audio unavailable for ${title}.`; });
      players.push(player);
      card.append(heading, detail, player);
      container.append(card);
    }
  }

  function playVoice(output, start, [offset, duration, from, to, level, type = "sine"]) {
    const at = start + offset;
    const end = at + duration;
    const gain = context.createGain();
    let source;
    if (type === "paper") {
      const frames = Math.ceil(duration * context.sampleRate);
      const buffer = context.createBuffer(1, frames, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < frames; i++) {
        const progress = i / frames;
        samples[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * progress) * (1 - progress * .35);
      }
      source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = .7;
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(filter);
      filter.connect(gain);
    } else {
      source = context.createOscillator();
      source.type = type;
      source.frequency.setValueAtTime(from, at);
      source.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(gain);
    }
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + Math.min(.025, duration * .3));
    gain.gain.exponentialRampToValueAtTime(.0001, end);
    gain.connect(output);
    source.start(at);
    source.stop(end);
  }

  for (const [name, voices] of Object.entries(cues)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.addEventListener("click", async () => {
      pausePlayers();
      stopCue();
      status.textContent = "";
      let output;
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context ||= new AudioContext();
        output = context.createGain();
        activeCue = output;
        if (context.state !== "running") await context.resume();
        if (activeCue !== output) return;
        output.connect(context.destination);
        const start = context.currentTime + .01;
        voices.forEach((voice) => playVoice(output, start, voice));
      } catch {
        if (activeCue === output) stopCue();
        status.textContent = `Audio unavailable for ${name}.`;
      }
    });
    document.querySelector("#effects .effects").append(button);
  }

  document.getElementById("stop").addEventListener("click", () => {
    pausePlayers();
    stopCue();
    players.forEach((player) => { if (player.readyState) player.currentTime = 0; });
    status.textContent = "Playback stopped.";
  });
  window.addEventListener("pagehide", () => {
    pausePlayers();
    stopCue();
  });
});
