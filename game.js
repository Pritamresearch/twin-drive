(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const W = 1280;
  const H = 720;
  const TRACK_GROUND_Y = [260, 610];
  const GRAVITY = 1580;
  const JUMP_VEL = -630;
  const SPRING_VEL = -840;
  const BASE_SPEED = 280;

  // UI Elements
  const btnRestart = document.getElementById("btn-restart");
  const btnPlay = document.getElementById("btn-play");
  const iconPlay = document.getElementById("icon-play");
  const iconPause = document.getElementById("icon-pause");
  const btnSound = document.getElementById("btn-sound");
  const iconSoundOn = document.getElementById("icon-sound-on");
  const iconSoundOff = document.getElementById("icon-sound-off");
  const btnMode = document.getElementById("btn-mode");
  const btnOnline = document.getElementById("btn-online");

  const raceTimerEl = document.getElementById("race-timer");
  const progP1 = document.getElementById("progress-fill-p1");
  const progP2 = document.getElementById("progress-fill-p2");
  const p1Tag = document.getElementById("p1-tag");
  const p2Tag = document.getElementById("p2-tag");

  const overlayOnline = document.getElementById("overlay-online");
  const btnCloseOnline = document.getElementById("btn-close-online");
  const btnHostRoom = document.getElementById("btn-host-room");
  const hostInfo = document.getElementById("host-info");
  const hostRoomCodeEl = document.getElementById("host-room-code");
  const btnCopyLink = document.getElementById("btn-copy-link");
  const inputRoomCode = document.getElementById("input-room-code");
  const btnJoinRoom = document.getElementById("btn-join-room");
  const onlineStatusEl = document.getElementById("online-status");
  const onlineDisconnectRow = document.getElementById("online-disconnect-row");
  const btnDisconnect = document.getElementById("btn-disconnect");

  const overlayWin = document.getElementById("overlay-win");
  const winTitle = document.getElementById("win-title");
  const winSubtitle = document.getElementById("win-subtitle");
  const winStats = document.getElementById("win-stats");
  const btnWinReplay = document.getElementById("btn-win-replay");

  const touchControls = document.getElementById("touch-controls");
  const touchBrake = document.getElementById("touch-brake");
  const touchSprint = document.getElementById("touch-sprint");
  const touchJump = document.getElementById("touch-jump");
  const centerPlayWrap = document.getElementById("center-play-wrap");
  const btnCenterPlay = document.getElementById("btn-center-play");
  const centerReadyStatus = document.getElementById("center-ready-status");

  const isTouchDevice = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  if (isTouchDevice) {
    touchControls.classList.remove("hidden");
  }

  // Player Avatars
  const p1AvatarImg = new Image();
  p1AvatarImg.src = "p1-avatar.jpg";
  const p2AvatarImg = new Image();
  p2AvatarImg.src = "p2-avatar.png";

  // Sound Synthesizer (Web Audio API)
  const SoundFX = {
    ctx: null,
    muted: false,
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    },
    tone(freqStart, freqEnd, duration, type = "sine", vol = 0.14, delay = 0) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },
    jump() {
      this.tone(240, 520, 0.13, "sine", 0.14);
    },
    spring() {
      this.tone(280, 880, 0.22, "triangle", 0.16);
    },
    boost() {
      this.tone(420, 960, 0.2, "sawtooth", 0.08);
    },
    star() {
      this.tone(740, 987, 0.09, "sine", 0.12, 0);
      this.tone(987, 1318, 0.14, "sine", 0.12, 0.06);
    },
    hit() {
      this.tone(170, 55, 0.24, "sawtooth", 0.16);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => this.tone(n, n, 0.18, "triangle", 0.16, i * 0.09));
    },
    countdown(isGo = false) {
      if (isGo) {
        this.tone(880, 1046.5, 0.28, "triangle", 0.2);
      } else {
        this.tone(440, 440, 0.14, "sine", 0.18);
      }
    }
  };

  // Race State
  let state = "ready"; // 'ready' | 'countdown' | 'playing' | 'paused' | 'won'
  let botEnabled = false;
  let raceTime = 0;
  let elapsedAnim = 0;
  let tracks = [];
  let winnerIndex = -1;
  let currentSeed = Date.now();
  let countdownTimer = 0;
  let lastCountdownStep = 0;
  let goBannerTimer = 0;

  // Online WebRTC State (PeerJS)
  let onlineRole = null; // null | 'host' | 'guest'
  let peer = null;
  let conn = null;
  let currentRoomCode = "";
  let syncTimer = 0;
  let remoteTarget = null;
  let localReady = false;
  let remoteReady = false;
  let waitingForOpponent = false;

  const inputs = {
    p1Left: false,
    p1Right: false,
    p2Left: false,
    p2Right: false
  };

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function updatePlayerTags() {
    if (isTouchDevice) {
      if (onlineRole === "host") {
        p1Tag.innerHTML = `🟣 P1 Truck (YOU)`;
        p2Tag.innerHTML = `🔴 P2 Car (Opponent)`;
      } else if (onlineRole === "guest") {
        p1Tag.innerHTML = `🟣 P1 Truck (Opponent)`;
        p2Tag.innerHTML = `🔴 P2 Car (YOU)`;
      } else {
        p1Tag.innerHTML = `🟣 P1 Truck (Tap Top)`;
        p2Tag.innerHTML = botEnabled ? `🔴 P2 Car (AI Bot)` : `🔴 P2 Car (Tap Bottom)`;
      }
      return;
    }

    if (onlineRole === "host") {
      p1Tag.innerHTML = `P1 Truck (YOU): <kbd>W</kbd>/<kbd>Space</kbd>/<kbd>↑</kbd> Jump &nbsp;<kbd>A</kbd><kbd>D</kbd> Speed`;
      p2Tag.innerHTML = `P2 Car: <strong>Online Opponent</strong>`;
    } else if (onlineRole === "guest") {
      p1Tag.innerHTML = `P1 Truck: <strong>Online Opponent</strong>`;
      p2Tag.innerHTML = `P2 Car (YOU): <kbd>W</kbd>/<kbd>Space</kbd>/<kbd>↑</kbd> Jump &nbsp;<kbd>←</kbd><kbd>→</kbd> Speed`;
    } else {
      p1Tag.innerHTML = `P1 Truck: <kbd>W</kbd> Jump &nbsp;<kbd>A</kbd><kbd>D</kbd> Speed`;
      p2Tag.innerHTML = botEnabled
        ? `P2 Car: <strong>AI Bot</strong>`
        : `P2 Car: <kbd>↑</kbd> Jump &nbsp;<kbd>←</kbd><kbd>→</kbd> Speed`;
    }
  }

  function updateCenterPlayUI() {
    if (waitingForOpponent && !onlineRole) {
      centerPlayWrap.classList.remove("hidden");
      btnCenterPlay.textContent = "⏳ WAITING FOR OPPONENT TO JOIN...";
      btnCenterPlay.classList.add("waiting");
      centerReadyStatus.classList.remove("hidden");
      centerReadyStatus.textContent = `Room Code: ${currentRoomCode}`;
      return;
    }

    if (state === "ready") {
      centerPlayWrap.classList.remove("hidden");
      if (onlineRole) {
        const p1Ready = onlineRole === "host" ? localReady : remoteReady;
        const p2Ready = onlineRole === "guest" ? localReady : remoteReady;
        btnCenterPlay.textContent = localReady ? "⏳ WAITING FOR OPPONENT..." : "▶ PRESS TO PLAY";
        btnCenterPlay.classList.toggle("waiting", localReady);
        centerReadyStatus.classList.remove("hidden");
        centerReadyStatus.textContent = `P1: ${p1Ready ? "✅ Ready" : "⏳ Waiting"}   |   P2: ${p2Ready ? "✅ Ready" : "⏳ Waiting"}`;
      } else {
        btnCenterPlay.textContent = "▶ PRESS TO PLAY";
        btnCenterPlay.classList.remove("waiting");
        centerReadyStatus.classList.add("hidden");
      }
    } else {
      centerPlayWrap.classList.add("hidden");
    }
  }

  function startCountdown() {
    state = "countdown";
    countdownTimer = 3.0;
    lastCountdownStep = 4;
    goBannerTimer = 0;
    updateCenterPlayUI();
    updatePlayButton();
  }

  function initRace(seed = Date.now(), autoStart = false) {
    currentSeed = seed;
    const course = window.generateRaceCourse(seed);
    state = "ready";
    raceTime = 0;
    winnerIndex = -1;
    remoteTarget = null;
    countdownTimer = 0;
    lastCountdownStep = 0;
    goBannerTimer = 0;
    localReady = false;
    remoteReady = false;

    tracks = course.tracks.map((t, trackIndex) => {
      const groundY = TRACK_GROUND_Y[trackIndex];
      return {
        groundY,
        camX: 0,
        particles: [],
        vehicle: {
          type: t.vehicle.type,
          x: t.vehicle.x,
          y: groundY,
          vy: 0,
          dir: 1,
          w: t.vehicle.type === "truck" ? 88 : 84,
          h: t.vehicle.type === "truck" ? 50 : 44,
          wheelAngle: 0,
          grounded: true,
          coyoteTimer: 0,
          jumpBuffer: 0,
          squashX: 1,
          squashY: 1,
          stunTimer: 0,
          invulnTimer: 0,
          boostTimer: 0,
          starsCount: 0,
          lastSafeX: t.vehicle.x
        },
        flag: { x: t.flag.x },
        spikes: t.spikes,
        stars: t.stars.map((s) => ({
          x: s.x,
          y: groundY - s.yOffset,
          collected: false
        })),
        gaps: t.gaps,
        springs: t.springs.map((s) => ({ x: s.x, bounceTimer: 0 })),
        platforms: t.platforms.map((p) => ({
          x: p.x,
          width: p.width,
          y: groundY - p.yOffset
        })),
        boosts: t.boosts
      };
    });

    overlayWin.classList.add("hidden");
    updatePlayerTags();
    updateCenterPlayUI();
    if (autoStart) startCountdown();
    else updatePlayButton();
    updateHUD();
  }

  // ==================== ONLINE MULTIPLAYER (PeerJS) ====================
  function setOnlineStatus(msg) {
    onlineStatusEl.textContent = msg;
  }

  function cleanupPeer() {
    if (conn) {
      try { conn.close(); } catch {}
      conn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    onlineRole = null;
    remoteTarget = null;
    waitingForOpponent = false;
    btnOnline.classList.remove("connected");
    btnOnline.textContent = "🌐 Online";
    onlineDisconnectRow.classList.add("hidden");
    hostInfo.classList.add("hidden");
    updatePlayerTags();
    updateCenterPlayUI();
  }

  function setupConnection(connection, role) {
    conn = connection;
    onlineRole = role;
    waitingForOpponent = false;
    btnOnline.classList.add("connected");
    btnOnline.textContent = role === "host" ? "🌐 P1 Host" : "🌐 P2 Guest";
    onlineDisconnectRow.classList.remove("hidden");

    conn.on("open", () => {
      setOnlineStatus("Connected! Waiting for both players to press Play...");
      overlayOnline.classList.add("hidden");
      if (role === "host") {
        const seed = Math.floor(Math.random() * 1e9);
        conn.send({ type: "start", seed });
        initRace(seed, false);
      }
    });

    conn.on("data", (data) => {
      if (!data || typeof data !== "object") return;
      if (data.type === "start") {
        overlayOnline.classList.add("hidden");
        initRace(data.seed, false);
      } else if (data.type === "ready") {
        remoteReady = true;
        updateCenterPlayUI();
        if (localReady && state === "ready") {
          startCountdown();
        }
      } else if (data.type === "sync") {
        remoteTarget = data;
      } else if (data.type === "win") {
        if (winnerIndex === -1) {
          finishRace(data.winnerIdx, true);
        }
      } else if (data.type === "rematch" && role === "host") {
        const seed = Math.floor(Math.random() * 1e9);
        conn.send({ type: "start", seed });
        initRace(seed, false);
      }
    });

    conn.on("close", () => {
      setOnlineStatus("Opponent disconnected.");
      cleanupPeer();
    });

    conn.on("error", () => {
      setOnlineStatus("Connection error. Please try again.");
    });
  }

  const PEER_CONFIG = {
    config: {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" },
        { urls: "stun:stun.cloudflare.com:3478" }
      ]
    }
  };

  function hostOnlineRoom() {
    if (typeof Peer === "undefined") {
      setOnlineStatus("PeerJS failed to load. Check internet connection.");
      return;
    }
    cleanupPeer();
    const code = String(Math.floor(1000 + Math.random() * 9000));
    currentRoomCode = code;
    const peerId = `twindrive-race-${code}`;
    setOnlineStatus("Creating room...");

    peer = new Peer(peerId, PEER_CONFIG);
    peer.on("open", () => {
      waitingForOpponent = true;
      hostRoomCodeEl.textContent = code;
      hostInfo.classList.remove("hidden");
      setOnlineStatus(`Waiting for opponent to join... (Room ${code})`);
      updateCenterPlayUI();
    });
    peer.on("connection", (incomingConn) => {
      setupConnection(incomingConn, "host");
    });
    peer.on("error", (err) => {
      setOnlineStatus(`Error: ${err.type || err.message}`);
    });
  }

  function joinOnlineRoom(codeInput) {
    if (typeof Peer === "undefined") {
      setOnlineStatus("PeerJS failed to load. Check internet connection.");
      return;
    }
    const code = (codeInput || inputRoomCode.value || "").trim();
    if (!code) {
      setOnlineStatus("Please enter a 4-digit room code.");
      return;
    }
    cleanupPeer();
    setOnlineStatus(`Connecting to room ${code}...`);

    peer = new Peer(PEER_CONFIG);
    peer.on("open", () => {
      const targetId = `twindrive-race-${code}`;
      const outgoing = peer.connect(targetId, { reliable: true });
      setupConnection(outgoing, "guest");
    });
    peer.on("error", (err) => {
      setOnlineStatus(`Could not join room ${code} (${err.type || "error"}).`);
    });
  }

  // ==================== GAMEPLAY & PHYSICS ====================
  function updatePlayButton() {
    if (state === "playing") {
      iconPlay.classList.add("hidden");
      iconPause.classList.remove("hidden");
    } else {
      iconPlay.classList.remove("hidden");
      iconPause.classList.add("hidden");
    }
  }

  function updateHUD() {
    raceTimerEl.textContent = formatTime(raceTime);
    const p1Pct = Math.min(100, Math.max(0, (tracks[0].vehicle.x / window.RACE_LENGTH) * 100));
    const p2Pct = Math.min(100, Math.max(0, (tracks[1].vehicle.x / window.RACE_LENGTH) * 100));
    progP1.style.left = `${p1Pct}%`;
    progP2.style.left = `${p2Pct}%`;
  }

  function spawnParticles(tr, x, y, color, count = 10, speed = 160) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = speed * (0.4 + Math.random() * 0.8);
      tr.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        life: 0.4 + Math.random() * 0.3,
        maxLife: 0.7,
        size: 3 + Math.random() * 4,
        color
      });
    }
  }

  function triggerJump(playerIdx) {
    if (state === "ready") {
      if (onlineRole) {
        markOnlineReady();
      } else {
        startCountdown();
      }
      return;
    }
    if (state !== "playing") return;

    const tr = tracks[playerIdx];
    const v = tr.vehicle;
    if (v.stunTimer > 0) return;

    if (v.grounded || v.coyoteTimer > 0) {
      v.vy = JUMP_VEL;
      v.grounded = false;
      v.coyoteTimer = 0;
      v.jumpBuffer = 0;
      v.squashX = 0.86;
      v.squashY = 1.18;
      SoundFX.jump();
      spawnParticles(tr, v.x, v.y, "rgba(255,255,255,0.7)", 6, 90);
    } else {
      v.jumpBuffer = 0.12;
    }
  }

  function markOnlineReady() {
    if (!onlineRole || state !== "ready" || localReady) return;
    localReady = true;
    SoundFX.countdown(false);
    updateCenterPlayUI();
    if (conn && conn.open) {
      conn.send({ type: "ready" });
    }
    if (remoteReady) {
      startCountdown();
    }
  }

  function togglePlayPause() {
    if (onlineRole) {
      if (state === "ready") markOnlineReady();
      return; // Don't pause mid-online race
    }
    if (state === "ready") {
      startCountdown();
    } else if (state === "paused") {
      state = "playing";
      updatePlayButton();
    } else if (state === "playing") {
      state = "paused";
      updatePlayButton();
    }
  }

  function finishRace(winnerIdx, fromRemote = false) {
    if (state === "won") return;
    state = "won";
    winnerIndex = winnerIdx;
    SoundFX.win();
    updatePlayButton();

    if (onlineRole && conn && conn.open && !fromRemote) {
      conn.send({ type: "win", winnerIdx, raceTime });
    }

    const p1 = tracks[0].vehicle;
    const p2 = tracks[1].vehicle;
    const p1Label = onlineRole === "host" ? "Player 1 (YOU)" : onlineRole === "guest" ? "Player 1 (Opponent)" : "Player 1";
    const p2Label = onlineRole === "guest" ? "Player 2 (YOU)" : onlineRole === "host" ? "Player 2 (Opponent)" : botEnabled ? "AI Bot" : "Player 2";

    winTitle.textContent = winnerIdx === 0 ? `${p1Label} Wins!` : `${p2Label} Wins!`;
    winSubtitle.textContent = `Crossed the finish line in ${formatTime(raceTime)}!`;
    const p1Pct = Math.round((p1.x / window.RACE_LENGTH) * 100);
    const p2Pct = Math.round((p2.x / window.RACE_LENGTH) * 100);
    winStats.innerHTML = `
      <div>🟣 ${p1Label} (Truck): <strong>${p1Pct}%</strong> — ★ ${p1.starsCount}</div>
      <div>🔴 ${p2Label} (Car): <strong>${p2Pct}%</strong> — ★ ${p2.starsCount}</div>
    `;
    setTimeout(() => {
      if (state === "won") overlayWin.classList.remove("hidden");
    }, 350);
  }

  function updateBot(tr) {
    const v = tr.vehicle;
    if (!v.grounded || v.stunTimer > 0) return;

    const lookAhead = 145;
    const spikeAhead = tr.spikes.some(
      (sp) => sp.x > v.x + 20 && sp.x < v.x + lookAhead
    );
    const gapAhead = tr.gaps.some(
      (g) => g.x > v.x + 15 && g.x < v.x + lookAhead - 25
    );
    if (spikeAhead || gapAhead) {
      triggerJump(1);
    }
  }

  function updateLocalTrack(tr, idx, dt) {
    const v = tr.vehicle;

    if (v.stunTimer > 0) v.stunTimer = Math.max(0, v.stunTimer - dt);
    if (v.invulnTimer > 0) v.invulnTimer = Math.max(0, v.invulnTimer - dt);
    if (v.boostTimer > 0) v.boostTimer = Math.max(0, v.boostTimer - dt);

    v.squashX += (1 - v.squashX) * Math.min(1, dt * 12);
    v.squashY += (1 - v.squashY) * Math.min(1, dt * 12);

    tr.springs.forEach((sp) => {
      if (sp.bounceTimer > 0) sp.bounceTimer = Math.max(0, sp.bounceTimer - dt);
    });

    let speedMult = 1;
    if (v.stunTimer > 0) {
      speedMult = 0.15;
    } else {
      if (v.boostTimer > 0) speedMult *= 1.42;
      const leftPressed = idx === 0 ? inputs.p1Left : inputs.p2Left;
      const rightPressed = idx === 0 ? inputs.p1Right : inputs.p2Right;
      // In online mode, allow either A/D or Left/Right for your own vehicle
      const anyLeft = onlineRole ? (inputs.p1Left || inputs.p2Left) : leftPressed;
      const anyRight = onlineRole ? (inputs.p1Right || inputs.p2Right) : rightPressed;
      if (anyRight) speedMult *= 1.18;
      else if (anyLeft) speedMult *= 0.7;
    }

    const vx = BASE_SPEED * speedMult;
    v.x += vx * dt;
    v.wheelAngle += (vx * dt) / 14;

    if (v.boostTimer > 0 && Math.random() < 0.45) {
      spawnParticles(tr, v.x - 40, v.y - 12, "#ffd43b", 1, 60);
    }

    const prevY = v.y;
    v.vy += GRAVITY * dt;
    v.y += v.vy * dt;

    const overGap = tr.gaps.some(
      (g) => v.x > g.x + 10 && v.x < g.x + g.width - 10
    );

    let landed = false;

    if (v.vy >= 0) {
      for (const p of tr.platforms) {
        if (v.x + v.w * 0.35 > p.x && v.x - v.w * 0.35 < p.x + p.width) {
          if (prevY <= p.y + 10 && v.y >= p.y) {
            v.y = p.y;
            v.vy = 0;
            landed = true;
            break;
          }
        }
      }
    }

    if (!landed && !overGap && v.y >= tr.groundY && prevY <= tr.groundY + 28) {
      if (!v.grounded && v.vy > 180) {
        v.squashX = 1.14;
        v.squashY = 0.86;
      }
      v.y = tr.groundY;
      v.vy = 0;
      landed = true;
      v.lastSafeX = v.x;
    }

    if (landed) {
      v.grounded = true;
      v.coyoteTimer = 0.08;
      if (v.jumpBuffer > 0 && v.stunTimer <= 0) {
        v.vy = JUMP_VEL;
        v.grounded = false;
        v.jumpBuffer = 0;
        v.squashX = 0.86;
        v.squashY = 1.18;
        SoundFX.jump();
      }
    } else {
      v.grounded = false;
      v.coyoteTimer = Math.max(0, v.coyoteTimer - dt);
    }
    v.jumpBuffer = Math.max(0, v.jumpBuffer - dt);

    if (v.y > tr.groundY + 115) {
      v.x = Math.max(120, v.lastSafeX - 50);
      v.y = tr.groundY;
      v.vy = 0;
      v.stunTimer = 1.1;
      v.invulnTimer = 1.7;
      SoundFX.hit();
      spawnParticles(tr, v.x, v.y - 20, "#ff5252", 16, 180);
    }

    for (const sp of tr.springs) {
      if (Math.abs(v.x - sp.x) < 36 && Math.abs(v.y - tr.groundY) < 22 && v.vy >= -50) {
        v.vy = SPRING_VEL;
        v.grounded = false;
        sp.bounceTimer = 0.3;
        v.squashX = 0.82;
        v.squashY = 1.24;
        SoundFX.spring();
        spawnParticles(tr, sp.x, tr.groundY - 8, "#ff9f1a", 10, 160);
      }
    }

    for (const bp of tr.boosts) {
      if (Math.abs(v.x - bp.x) < 38 && Math.abs(v.y - tr.groundY) < 22) {
        if (v.boostTimer < 1.2) SoundFX.boost();
        v.boostTimer = Math.max(v.boostTimer, 1.5);
      }
    }

    for (const st of tr.stars) {
      if (!st.collected && Math.abs(st.x - v.x) < 60) {
        const dx = v.x - st.x;
        const dy = v.y - v.h * 0.5 - st.y;
        if (dx * dx + dy * dy < 46 * 46) {
          st.collected = true;
          v.starsCount++;
          v.boostTimer = Math.max(v.boostTimer, 0.85);
          SoundFX.star();
          spawnParticles(tr, st.x, st.y, "#ffd43b", 12, 160);
        }
      }
    }

    if (v.invulnTimer <= 0) {
      const vehLeft = v.x - v.w * 0.34;
      const vehRight = v.x + v.w * 0.34;
      const vehBottom = v.y - 3;
      const vehTop = v.y - v.h * 0.7;

      for (const sp of tr.spikes) {
        if (sp.x > v.x + 120 || sp.x + sp.count * 24 < v.x - 120) continue;
        const spLeft = sp.x + 5;
        const spRight = sp.x + sp.count * 24 - 5;
        const spTop = tr.groundY - 26;
        if (vehRight > spLeft && vehLeft < spRight && vehBottom > spTop && vehTop < tr.groundY) {
          v.stunTimer = 1.1;
          v.invulnTimer = 1.7;
          v.boostTimer = 0;
          v.vy = -260;
          SoundFX.hit();
          spawnParticles(tr, v.x, v.y - 16, "#ff5252", 16, 200);
          break;
        }
      }
    }

    const targetCam = Math.max(0, Math.min(window.RACE_LENGTH - W + 240, v.x - 270));
    tr.camX += (targetCam - tr.camX) * Math.min(1, dt * 10);

    if (v.x >= tr.flag.x && winnerIndex === -1) {
      finishRace(idx);
    }
  }

  function updateRemoteTrack(tr, dt) {
    const v = tr.vehicle;
    if (remoteTarget) {
      const lerp = Math.min(1, dt * 16);
      v.x += (remoteTarget.x - v.x) * lerp;
      v.y += (remoteTarget.y - v.y) * lerp;
      v.wheelAngle = remoteTarget.wheelAngle;
      v.stunTimer = remoteTarget.stunTimer;
      v.invulnTimer = remoteTarget.invulnTimer;
      v.boostTimer = remoteTarget.boostTimer;
      v.starsCount = remoteTarget.starsCount;
    }
    const targetCam = Math.max(0, Math.min(window.RACE_LENGTH - W + 240, v.x - 270));
    tr.camX += (targetCam - tr.camX) * Math.min(1, dt * 10);
  }

  function update(dt) {
    elapsedAnim += dt;

    tracks.forEach((tr) => {
      for (let i = tr.particles.length - 1; i >= 0; i--) {
        const p = tr.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 400 * dt;
        p.life -= dt;
        if (p.life <= 0) tr.particles.splice(i, 1);
      }
    });

    if (state === "countdown") {
      const step = Math.ceil(countdownTimer);
      if (step !== lastCountdownStep && step >= 1 && step <= 3) {
        lastCountdownStep = step;
        SoundFX.countdown(false);
      }
      countdownTimer -= dt;
      if (countdownTimer <= 0) {
        countdownTimer = 0;
        state = "playing";
        goBannerTimer = 0.65;
        SoundFX.countdown(true);
        updatePlayButton();
      }
      return;
    }

    if (goBannerTimer > 0) {
      goBannerTimer = Math.max(0, goBannerTimer - dt);
    }

    if (state !== "playing") return;

    raceTime += dt;

    if (onlineRole) {
      const localIdx = onlineRole === "host" ? 0 : 1;
      const remoteIdx = onlineRole === "host" ? 1 : 0;

      updateLocalTrack(tracks[localIdx], localIdx, dt);
      updateRemoteTrack(tracks[remoteIdx], dt);

      syncTimer += dt;
      if (syncTimer >= 0.04 && conn && conn.open) {
        syncTimer = 0;
        const lv = tracks[localIdx].vehicle;
        conn.send({
          type: "sync",
          x: lv.x,
          y: lv.y,
          wheelAngle: lv.wheelAngle,
          stunTimer: lv.stunTimer,
          invulnTimer: lv.invulnTimer,
          boostTimer: lv.boostTimer,
          starsCount: lv.starsCount
        });
      }
    } else {
      if (botEnabled) updateBot(tracks[1]);
      updateLocalTrack(tracks[0], 0, dt);
      updateLocalTrack(tracks[1], 1, dt);
    }

    updateHUD();
  }

  // ==================== RENDERER ====================
  function drawBackgroundTop(camX) {
    const grad = ctx.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, "#d6f3f1");
    grad.addColorStop(1, "#eefcfb");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 335);

    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    const period = 900;
    const offset = -(camX * 0.25) % period;
    for (let x = offset - period; x < W + period; x += period) {
      drawCloud(x + 180, 72, 1.0);
      drawCloud(x + 560, 54, 1.25);
      drawCloud(x + 790, 108, 0.8);
    }
  }

  function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.arc(28, -8, 32, 0, Math.PI * 2);
    ctx.arc(58, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBackgroundBottom(camX) {
    const y0 = 335;
    const h = 385;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + h);
    grad.addColorStop(0, "#c2e4e4");
    grad.addColorStop(1, "#82b8ba");
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, W, h);

    const mPeriod = 1280;
    const mOff = -(camX * 0.18) % mPeriod;
    ctx.fillStyle = "rgba(96, 152, 156, 0.35)";
    for (let x = mOff - mPeriod; x < W + mPeriod; x += mPeriod) {
      ctx.beginPath();
      ctx.moveTo(x, 610);
      ctx.lineTo(x, 480);
      ctx.quadraticCurveTo(x + 180, 390, x + 360, 470);
      ctx.quadraticCurveTo(x + 560, 380, x + 780, 490);
      ctx.quadraticCurveTo(x + 1000, 400, x + 1280, 470);
      ctx.lineTo(x + 1280, 610);
      ctx.closePath();
      ctx.fill();
    }

    const pPeriod = 1100;
    const pOff = -(camX * 0.35) % pPeriod;
    for (let x = pOff - pPeriod; x < W + pPeriod; x += pPeriod) {
      drawPine(x + 95, 610, 1.15);
      drawPine(x + 245, 610, 1.3);
      drawPine(x + 540, 610, 0.75);
      drawPine(x + 820, 610, 1.1);
      drawPine(x + 1010, 610, 0.9);
    }
  }

  function drawPine(x, baseY, scale) {
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);
    ctx.fillStyle = "rgba(42, 95, 100, 0.55)";
    for (let i = 0; i < 3; i++) {
      const topY = -135 + i * 30;
      const botY = -55 + i * 28;
      const w = 22 + i * 11;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(-w, botY);
      ctx.lineTo(w, botY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(-5, -25, 10, 25);
    ctx.restore();
  }

  function drawStoneTerrain(trackIndex, gaps, camX) {
    const groundY = TRACK_GROUND_Y[trackIndex];
    const thickness = trackIndex === 0 ? 75 : 110;
    const viewLeft = camX - 60;
    const viewRight = camX + W + 60;

    const segments = [];
    let curX = Math.floor(viewLeft / 48) * 48;
    for (const g of gaps) {
      if (g.x + g.width < viewLeft || g.x > viewRight) continue;
      if (g.x > curX) segments.push({ x: curX, w: g.x - curX });
      ctx.fillStyle = "#1d262b";
      ctx.fillRect(g.x, groundY, g.width, thickness + 20);
      curX = g.x + g.width;
    }
    if (curX < viewRight) segments.push({ x: curX, w: viewRight - curX });

    segments.forEach((seg) => {
      ctx.fillStyle = "#6c594b";
      ctx.fillRect(seg.x, groundY, seg.w, thickness);

      ctx.save();
      ctx.beginPath();
      ctx.rect(seg.x, groundY, seg.w, thickness);
      ctx.clip();

      const blockW = 48;
      const blockH = 26;
      const startCol = Math.floor(seg.x / blockW) - 1;
      const endCol = Math.ceil((seg.x + seg.w) / blockW) + 1;

      for (let row = 0; row < 5; row++) {
        const y = groundY + row * blockH;
        const offset = (row % 2) * 24;
        for (let col = startCol; col <= endCol; col++) {
          const x = col * blockW - offset;
          const seed = Math.abs(Math.sin(col * 12.9898 + row * 78.233)) * 100;
          const tone = 165 + Math.floor(seed % 32);
          ctx.fillStyle = `rgb(${tone}, ${tone - 18}, ${tone - 32})`;
          ctx.strokeStyle = "#4c3e34";
          ctx.lineWidth = 2;
          roundRect(ctx, x + 2, y + 2, blockW - 4, blockH - 4, 7);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "rgba(255,255,255,0.18)";
          roundRect(ctx, x + 5, y + 4, blockW - 12, 5, 3);
          ctx.fill();
        }
      }
      ctx.restore();

      if (trackIndex === 0) {
        const sh = ctx.createLinearGradient(0, groundY + 62, 0, groundY + 95);
        sh.addColorStop(0, "rgba(20, 24, 28, 0.85)");
        sh.addColorStop(1, "rgba(20, 24, 28, 0)");
        ctx.fillStyle = sh;
        ctx.fillRect(seg.x, groundY + 62, seg.w, 33);
      }

      const firstGrass = Math.ceil(seg.x / 110) * 110;
      for (let gx = firstGrass; gx < seg.x + seg.w - 15; gx += 110) {
        drawGrassTuft(gx, groundY, false);
      }
    });
  }

  function drawGrassTuft(x, y, upsideDown) {
    ctx.save();
    ctx.translate(x, y);
    if (upsideDown) ctx.scale(1, -1);
    ctx.fillStyle = "#52c41a";
    ctx.strokeStyle = "#2b7a0b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(-18, -16, -24, -18);
    ctx.quadraticCurveTo(-12, -10, -8, -2);
    ctx.quadraticCurveTo(-6, -20, -2, -23);
    ctx.quadraticCurveTo(2, -12, 2, -2);
    ctx.quadraticCurveTo(8, -18, 15, -20);
    ctx.quadraticCurveTo(10, -8, 12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawPlatform(p) {
    ctx.fillStyle = "#8a7565";
    ctx.strokeStyle = "#4c3e34";
    ctx.lineWidth = 2.5;
    roundRect(ctx, p.x, p.y, p.width, 22, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.2)";
    roundRect(ctx, p.x + 4, p.y + 3, p.width - 8, 5, 3);
    ctx.fill();

    drawGrassTuft(p.x + 28, p.y, false);
    drawGrassTuft(p.x + p.width - 28, p.y, false);
  }

  function drawBoostPad(bp, groundY) {
    ctx.save();
    ctx.translate(bp.x, groundY);
    ctx.fillStyle = "#10b981";
    ctx.strokeStyle = "#064e3b";
    ctx.lineWidth = 2;
    roundRect(ctx, -34, -9, 68, 9, 4);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 2.5;
    const shift = (elapsedAnim * 24) % 14;
    for (let cx = -20 + shift; cx < 24; cx += 14) {
      ctx.beginPath();
      ctx.moveTo(cx - 4, -7);
      ctx.lineTo(cx + 2, -4.5);
      ctx.lineTo(cx - 4, -2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSpikes(sp, groundY) {
    const spikeW = 24;
    const spikeH = 32;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.x + i * spikeW;
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x + spikeW / 2, groundY - spikeH);
      ctx.lineTo(x + spikeW, groundY);
      ctx.closePath();
      ctx.fillStyle = "#f2f6f9";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x + spikeW / 2, groundY - spikeH);
      ctx.lineTo(x + spikeW, groundY);
      ctx.lineTo(x + spikeW / 2, groundY);
      ctx.closePath();
      ctx.fillStyle = "#c9d4dc";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x + spikeW / 2, groundY - spikeH);
      ctx.lineTo(x + spikeW, groundY);
      ctx.closePath();
      ctx.strokeStyle = "#2b3137";
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }

  function drawStar(st) {
    if (st.collected) return;
    const bob = Math.sin(elapsedAnim * 4 + st.x * 0.02) * 5;
    ctx.save();
    ctx.translate(st.x, st.y + bob);

    ctx.fillStyle = "rgba(255, 217, 59, 0.25)";
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffd93b";
    ctx.strokeStyle = "#e69c00";
    ctx.lineWidth = 2;
    drawStarPath(ctx, 0, 0, 5, 16, 7.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fff5a8";
    drawStarPath(ctx, -1, -2, 5, 7, 3.5);
    ctx.fill();
    ctx.restore();
  }

  function drawStarPath(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
  }

  function drawFinishFlag(flag, groundY) {
    const x = flag.x;
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, groundY);
    ctx.lineTo(x, groundY - 90);
    ctx.stroke();

    const wave = Math.sin(elapsedAnim * 6) * 3;
    const bw = 54;
    const bh = 36;
    ctx.save();
    ctx.translate(x, groundY - 88);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#111" : "#fff";
        ctx.fillRect(c * (bw / 4), r * (bh / 3) + wave * (c / 4), bw / 4, bh / 3);
      }
    }
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, bw, bh);
    ctx.restore();
  }

  function drawSpring(sp, groundY) {
    const compress = sp.bounceTimer > 0 ? 6 : 0;
    ctx.save();
    ctx.translate(sp.x, groundY);
    ctx.fillStyle = "#4b5563";
    ctx.fillRect(-20, -6, 40, 6);
    ctx.strokeStyle = "#d1d5db";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -6);
    ctx.lineTo(12, -11 + compress * 0.3);
    ctx.lineTo(-12, -16 + compress * 0.6);
    ctx.lineTo(12, -20 + compress);
    ctx.stroke();
    ctx.fillStyle = "#ff7f27";
    ctx.strokeStyle = "#7c2d12";
    ctx.lineWidth = 2;
    roundRect(ctx, -22, -26 + compress, 44, 9, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawVehicle(v) {
    if (v.invulnTimer > 0 && Math.floor(elapsedAnim * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.scale(v.squashX, v.squashY);

    const bob = v.grounded && state === "playing" && v.stunTimer <= 0 ? Math.sin(elapsedAnim * 24) * 1.2 : 0;
    ctx.translate(0, bob);

    if (v.type === "truck") {
      ctx.fillStyle = "#a29bfe";
      ctx.strokeStyle = "#2d3436";
      ctx.lineWidth = 2.5;
      roundRect(ctx, -42, -32, 42, 20, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#8c82f5";
      roundRect(ctx, -44, -34, 44, 6, 3);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-2, -12);
      ctx.lineTo(-2, -48);
      ctx.quadraticCurveTo(-2, -53, 4, -53);
      ctx.lineTo(22, -53);
      ctx.quadraticCurveTo(28, -53, 30, -45);
      ctx.lineTo(33, -32);
      ctx.lineTo(40, -30);
      ctx.quadraticCurveTo(43, -29, 43, -24);
      ctx.lineTo(43, -12);
      ctx.closePath();
      ctx.fillStyle = "#a29bfe";
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#dff9fb";
      ctx.beginPath();
      ctx.moveTo(4, -47);
      ctx.lineTo(21, -47);
      ctx.lineTo(25, -32);
      ctx.lineTo(4, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffeaa7";
      roundRect(ctx, 37, -26, 7, 7, 2);
      ctx.fill();
      ctx.stroke();

      drawWheel(-24, -10, 13, v.wheelAngle);
      drawWheel(24, -10, 13, v.wheelAngle);
      drawAvatarBadge(p1AvatarImg, -82, "#8c82f5");
    } else {
      ctx.fillStyle = "#eb4d2b";
      ctx.strokeStyle = "#2d3436";
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.moveTo(-40, -12);
      ctx.quadraticCurveTo(-42, -26, -30, -28);
      ctx.lineTo(-22, -43);
      ctx.quadraticCurveTo(-18, -47, -10, -47);
      ctx.lineTo(14, -47);
      ctx.quadraticCurveTo(22, -47, 26, -36);
      ctx.lineTo(30, -28);
      ctx.quadraticCurveTo(42, -27, 42, -16);
      ctx.lineTo(42, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#dff9fb";
      ctx.beginPath();
      ctx.moveTo(-18, -30);
      ctx.lineTo(-12, -42);
      ctx.lineTo(-1, -42);
      ctx.lineTo(-1, -30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(4, -42);
      ctx.lineTo(15, -42);
      ctx.lineTo(22, -30);
      ctx.lineTo(4, -30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffeaa7";
      roundRect(ctx, 35, -24, 7, 6, 2);
      ctx.fill();
      ctx.stroke();

      drawWheel(-23, -10, 12.5, v.wheelAngle);
      drawWheel(23, -10, 12.5, v.wheelAngle);
      drawAvatarBadge(p2AvatarImg, -78, "#eb4d2b");
    }

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawAvatarBadge(img, badgeY, borderColor) {
    if (!img.complete || img.naturalWidth <= 0) return;
    const r = 20;

    ctx.fillStyle = borderColor;
    ctx.beginPath();
    ctx.moveTo(-6, badgeY + r - 2);
    ctx.lineTo(6, badgeY + r - 2);
    ctx.lineTo(0, badgeY + r + 7);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fff";
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, badgeY, r + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, badgeY, r, 0, Math.PI * 2);
    ctx.clip();
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const side = Math.min(iw, ih);
    const sx = (iw - side) / 2;
    const sy = Math.max(0, (ih - side) * 0.25);
    ctx.drawImage(img, sx, sy, side, side, -r, badgeY - r, r * 2, r * 2);
    ctx.restore();
  }

  function drawWheel(x, y, r, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = "#9c5a3c";
    ctx.strokeStyle = "#2d3436";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e5b887";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#5a321e";
    ctx.beginPath();
    ctx.arc(r * 0.25, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderTrack(tr, idx, clipY, clipH) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, clipY, W, clipH);
    ctx.clip();

    if (idx === 0) drawBackgroundTop(tr.camX);
    else drawBackgroundBottom(tr.camX);

    ctx.translate(-tr.camX, 0);
    const vLeft = tr.camX - 160;
    const vRight = tr.camX + W + 160;

    drawStoneTerrain(idx, tr.gaps, tr.camX);

    for (const p of tr.platforms) {
      if (p.x + p.width >= vLeft && p.x <= vRight) drawPlatform(p);
    }
    for (const bp of tr.boosts) {
      if (bp.x >= vLeft && bp.x <= vRight) drawBoostPad(bp, tr.groundY);
    }
    for (const sp of tr.springs) {
      if (sp.x >= vLeft && sp.x <= vRight) drawSpring(sp, tr.groundY);
    }
    for (const sp of tr.spikes) {
      if (sp.x + sp.count * 24 >= vLeft && sp.x <= vRight) drawSpikes(sp, tr.groundY);
    }
    if (tr.flag.x >= vLeft && tr.flag.x <= vRight) {
      drawFinishFlag(tr.flag, tr.groundY);
    }
    for (const st of tr.stars) {
      if (st.x >= vLeft && st.x <= vRight) drawStar(st);
    }

    drawVehicle(tr.vehicle);

    for (const p of tr.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    renderTrack(tracks[0], 0, 0, 335);
    renderTrack(tracks[1], 1, 335, 385);

    ctx.fillStyle = "#1c2228";
    ctx.fillRect(0, 333, W, 6);

    // 3 - 2 - 1 - GO! Countdown Overlay
    if (state === "countdown" || goBannerTimer > 0) {
      const isGo = state !== "countdown";
      const label = isGo ? "GO!" : String(Math.max(1, Math.ceil(countdownTimer)));
      const frac = isGo ? 1 - goBannerTimer / 0.65 : 1 - (countdownTimer % 1);
      const scale = isGo ? 1 + frac * 0.35 : 1.35 - frac * 0.35;

      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(scale, scale);
      ctx.globalAlpha = isGo ? Math.max(0, goBannerTimer / 0.65) : 1;
      ctx.font = "900 110px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#3d220e";
      ctx.strokeText(label, 0, 0);
      ctx.fillStyle = isGo ? "#52c41a" : "#ffd43b";
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }

  // Main Loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Input Handlers
  window.addEventListener("keydown", (e) => {
    if (document.activeElement === inputRoomCode) return;

    if (e.code === "KeyW") {
      e.preventDefault();
      if (!e.repeat) triggerJump(onlineRole === "guest" ? 1 : 0);
    } else if (e.code === "KeyA") {
      inputs.p1Left = true;
    } else if (e.code === "KeyD") {
      inputs.p1Right = true;
    } else if (e.code === "ArrowUp" || e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) triggerJump(onlineRole === "host" ? 0 : 1);
    } else if (e.code === "ArrowLeft") {
      inputs.p2Left = true;
    } else if (e.code === "ArrowRight") {
      inputs.p2Right = true;
    } else if (e.code === "KeyR" && !onlineRole) {
      initRace();
    } else if (e.code === "Enter") {
      if (state === "won" && !onlineRole) initRace();
      else togglePlayPause();
    } else if (e.code === "KeyM") {
      btnSound.click();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "KeyA") inputs.p1Left = false;
    if (e.code === "KeyD") inputs.p1Right = false;
    if (e.code === "ArrowLeft") inputs.p2Left = false;
    if (e.code === "ArrowRight") inputs.p2Right = false;
  });

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (isTouchDevice && screen.orientation && screen.orientation.lock) {
      screen.orientation.lock("landscape").catch(() => {});
    }
    if (onlineRole) {
      triggerJump(onlineRole === "host" ? 0 : 1);
    } else {
      const rect = canvas.getBoundingClientRect();
      const isRotated = window.matchMedia("(pointer: coarse) and (orientation: portrait)").matches;
      const relY = isRotated
        ? 1 - (e.clientX - rect.left) / rect.width
        : (e.clientY - rect.top) / rect.height;
      triggerJump(relY < 0.5 ? 0 : 1);
    }
  });

  btnRestart.addEventListener("click", () => {
    if (onlineRole === "host" && conn && conn.open) {
      const seed = Math.floor(Math.random() * 1e9);
      conn.send({ type: "start", seed });
      initRace(seed, false);
    } else if (!onlineRole) {
      initRace();
    }
  });

  btnPlay.addEventListener("click", () => {
    if (onlineRole && state === "ready") {
      markOnlineReady();
    } else {
      togglePlayPause();
    }
  });

  btnCenterPlay.addEventListener("click", () => {
    if (onlineRole && state === "ready") {
      markOnlineReady();
    } else if (state === "ready") {
      startCountdown();
    }
  });

  btnWinReplay.addEventListener("click", () => {
    if (onlineRole === "host" && conn && conn.open) {
      const seed = Math.floor(Math.random() * 1e9);
      conn.send({ type: "start", seed });
      initRace(seed, false);
    } else if (onlineRole === "guest" && conn && conn.open) {
      conn.send({ type: "rematch" });
      btnWinReplay.textContent = "Requested...";
      setTimeout(() => (btnWinReplay.textContent = "Race Again ↺"), 1500);
    } else if (!onlineRole) {
      initRace();
    }
  });

  // Mobile Touch Controls
  function bindHoldButton(el, onDown, onUp) {
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add("active");
      onDown();
    });
    const release = (e) => {
      e.preventDefault();
      el.classList.remove("active");
      onUp();
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("pointerleave", release);
  }

  bindHoldButton(
    touchBrake,
    () => {
      if (onlineRole === "guest") inputs.p2Left = true;
      else inputs.p1Left = true;
    },
    () => {
      inputs.p1Left = false;
      inputs.p2Left = false;
    }
  );

  bindHoldButton(
    touchSprint,
    () => {
      if (onlineRole === "guest") inputs.p2Right = true;
      else inputs.p1Right = true;
    },
    () => {
      inputs.p1Right = false;
      inputs.p2Right = false;
    }
  );

  touchJump.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    touchJump.classList.add("active");
    triggerJump(onlineRole === "guest" ? 1 : 0);
  });
  touchJump.addEventListener("pointerup", () => touchJump.classList.remove("active"));
  touchJump.addEventListener("pointercancel", () => touchJump.classList.remove("active"));

  btnSound.addEventListener("click", () => {
    SoundFX.muted = !SoundFX.muted;
    iconSoundOn.classList.toggle("hidden", SoundFX.muted);
    iconSoundOff.classList.toggle("hidden", !SoundFX.muted);
  });

  btnMode.addEventListener("click", () => {
    if (onlineRole) cleanupPeer();
    botEnabled = !botEnabled;
    btnMode.textContent = botEnabled ? "1P vs Bot" : "2P Local";
    updatePlayerTags();
  });

  // Online Modal Events
  btnOnline.addEventListener("click", () => {
    overlayOnline.classList.remove("hidden");
  });
  btnCloseOnline.addEventListener("click", () => {
    overlayOnline.classList.add("hidden");
  });
  btnHostRoom.addEventListener("click", hostOnlineRoom);
  btnJoinRoom.addEventListener("click", () => joinOnlineRoom());
  btnDisconnect.addEventListener("click", () => {
    cleanupPeer();
    setOnlineStatus("Disconnected. Returned to local mode.");
  });
  btnCopyLink.addEventListener("click", () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${currentRoomCode}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        btnCopyLink.textContent = "Copied! ✓";
        setTimeout(() => (btnCopyLink.textContent = "Copy Invite Link 🔗"), 1800);
      }).catch(() => {
        window.prompt("Copy this invite link:", url);
      });
    } else {
      window.prompt("Copy this invite link:", url);
    }
  });

  // Auto-open/join if ?room=XXXX is in the URL
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get("room");
  if (urlRoom) {
    inputRoomCode.value = urlRoom;
    overlayOnline.classList.remove("hidden");
    joinOnlineRoom(urlRoom);
  }

  initRace();
  requestAnimationFrame(loop);
})();
