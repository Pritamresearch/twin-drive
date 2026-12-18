// Continuous ~2-minute race course generator for Twin Drive Multiplayer
// Base speed = 280 px/s -> 33,600 px = 120 seconds (~2 minutes)

window.RACE_LENGTH = 33600;

window.generateRaceCourse = function generateRaceCourse(seed = Date.now()) {
  // Simple seeded PRNG (Mulberry32)
  let s = seed >>> 0;
  function rand() {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function buildTemplate() {
    const spikes = [];
    const stars = [];
    const gaps = [];
    const springs = [];
    const platforms = [];
    const boosts = [];

    let x = 680;
    const endLimit = window.RACE_LENGTH - 550;

    while (x < endLimit) {
      const r = rand();
      if (r < 0.24) {
        // Chunk 1: Classic Spike Cluster + High Star
        const count = rand() < 0.5 ? 3 : 4;
        spikes.push({ x, count });
        stars.push({ x: x + (count * 24) / 2, yOffset: 125 });
        x += 430 + rand() * 140;
      } else if (r < 0.44) {
        // Chunk 2: Canyon Gap + Star
        const width = 110 + Math.floor(rand() * 25);
        gaps.push({ x, width });
        stars.push({ x: x + width / 2, yOffset: 125 });
        x += width + 360 + rand() * 130;
      } else if (r < 0.62) {
        // Chunk 3: Spring Pad -> Elevated Bonus Platform over Spikes
        springs.push({ x });
        platforms.push({ x: x + 130, width: 220, yOffset: 110 });
        spikes.push({ x: x + 150, count: 7 });
        stars.push({ x: x + 200, yOffset: 165 });
        stars.push({ x: x + 280, yOffset: 165 });
        x += 540 + rand() * 140;
      } else if (r < 0.78) {
        // Chunk 4: Double Spikes
        spikes.push({ x, count: 3 });
        stars.push({ x: x + 36, yOffset: 120 });
        spikes.push({ x: x + 340, count: 3 });
        boosts.push({ x: x + 490 });
        x += 660 + rand() * 140;
      } else if (r < 0.9) {
        // Chunk 5: Boost Pad Sprint
        boosts.push({ x });
        stars.push({ x: x + 140, yOffset: 55 });
        stars.push({ x: x + 240, yOffset: 55 });
        spikes.push({ x: x + 390, count: 4 });
        x += 620 + rand() * 140;
      } else {
        // Chunk 6: Elevated Platform Bridge over Canyon
        platforms.push({ x: x + 40, width: 210, yOffset: 75 });
        gaps.push({ x: x + 70, width: 150 });
        stars.push({ x: x + 145, yOffset: 130 });
        x += 450 + rand() * 120;
      }
    }

    return { spikes, stars, gaps, springs, platforms, boosts };
  }

  const template = buildTemplate();

  // Deep-clone for both tracks so the race is 100% fair
  function cloneTrack(type) {
    return {
      vehicle: { type, x: 180, dir: 1 },
      flag: { x: window.RACE_LENGTH },
      spikes: template.spikes.map((o) => ({ ...o })),
      stars: template.stars.map((o) => ({ ...o })),
      gaps: template.gaps.map((o) => ({ ...o })),
      springs: template.springs.map((o) => ({ ...o })),
      platforms: template.platforms.map((o) => ({ ...o })),
      boosts: template.boosts.map((o) => ({ ...o }))
    };
  }

  return {
    tracks: [cloneTrack("truck"), cloneTrack("car")]
  };
};
