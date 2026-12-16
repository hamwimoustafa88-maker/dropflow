import { describe, expect, it } from "vitest";
import { beatTimes, clock, concatChunks, dtmf, dtmfFrequencies, encodeWav, noise, readWavHeader, seeded, tone, waveAt, zeroCrossings } from "../audio";
import { countChars, formatHashtags, splitThread, toHashtag, SOCIAL_PRESETS } from "../social";

describe("audio synthesis", () => {
  it("wave shapes", () => {
    expect(waveAt("sine", 0.25)).toBeCloseTo(1, 9);
    expect(waveAt("square", 0.1)).toBe(1);
    expect(waveAt("square", 0.6)).toBe(-1);
    expect(waveAt("triangle", 0.25)).toBeCloseTo(1, 9);
    expect(waveAt("triangle", 0.75)).toBeCloseTo(-1, 9);
    expect(waveAt("sawtooth", 0.25)).toBeCloseTo(0.5, 9);
  });

  it("a 440 Hz tone of 1 s has 44100 samples and about 880 zero crossings", () => {
    const t = tone("sine", 440, 1, 44100, 0.5);
    expect(t.length).toBe(44100);
    expect(Math.abs(zeroCrossings(t) - 880)).toBeLessThanOrEqual(2);
    expect(Math.max(...t)).toBeLessThanOrEqual(0.5);
    expect(t[0]).toBe(0); // fades in: no click
  });

  it("noise is repeatable with a seed, bounded, and pink/brown are smoother than white", () => {
    const a = noise("white", 0.1, 8000, 1, seeded(1)), b = noise("white", 0.1, 8000, 1, seeded(1));
    expect(a).toEqual(b);
    const roughness = (x: Float32Array) => x.slice(1).reduce((s, v, i) => s + Math.abs(v - x[i]), 0) / x.length;
    const w = noise("white", 1, 8000, 0.5, seeded(2)), p = noise("pink", 1, 8000, 0.5, seeded(2)), br = noise("brown", 1, 8000, 0.5, seeded(2));
    for (const x of [w, p, br]) expect(Math.max(...x.map(Math.abs))).toBeLessThanOrEqual(0.5);
    expect(roughness(p)).toBeLessThan(roughness(w));
    expect(roughness(br)).toBeLessThan(roughness(p));
  });

  it("DTMF frequencies follow ITU-T Q.23", () => {
    expect(dtmfFrequencies("1")).toEqual([697, 1209]);
    expect(dtmfFrequencies("0")).toEqual([941, 1336]);
    expect(dtmfFrequencies("#")).toEqual([941, 1477]);
    expect(dtmfFrequencies("d")).toEqual([941, 1633]);
    expect(dtmfFrequencies("x")).toBeNull();
    // "12" = 2 x (120 + 80) ms; spaces ignored; "," = 500 ms pause
    expect(dtmf("1 2", 120, 80, 8000).length).toBe(2 * (960 + 640));
    expect(dtmf("1,", 120, 80, 8000).length).toBe(960 + 640 + 4000);
  });

  it("WAV: RIFF/WAVE header, PCM 16-bit, right sizes, samples clipped", () => {
    const wav = encodeWav([new Float32Array([0, 1, -1, 2])], 44100);
    const h = readWavHeader(wav);
    expect(h).toEqual({ riff: "RIFF", wave: "WAVE", fmt: "fmt ", format: 1, channels: 1, rate: 44100, bits: 16, data: "data", dataBytes: 8 });
    expect(wav.length).toBe(52);
    const v = new DataView(wav.buffer);
    expect(v.getUint32(4, true)).toBe(44);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, 32767, -32768, 32767]);
    const st = readWavHeader(encodeWav([new Float32Array(10), new Float32Array(10)], 48000));
    expect([st.channels, st.rate, st.dataBytes]).toEqual([2, 48000, 40]);
  });

  it("metronome beats: evenly spaced, first of each bar accented", () => {
    const beats = beatTimes(120, 0, 0, 2.01, 4);
    expect(beats.map((b) => b.time)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(beats.map((b) => b.accent)).toEqual([true, false, false, false, true]);
    // later window continues the count
    expect(beatTimes(120, 0, 1.2, 1.6, 4).map((b) => b.beat)).toEqual([3]);
  });

  it("helpers", () => {
    expect(concatChunks([new Float32Array([1]), new Float32Array([2, 3])])).toEqual(new Float32Array([1, 2, 3]));
    expect(clock(65)).toBe("01:05");
    expect(clock(3725)).toBe("1:02:05");
  });
});

describe("thread splitter", () => {
  it("keeps short text as one post without a counter when numbering is off", () => {
    expect(splitThread("hello world", { limit: 280, numbering: false })).toEqual(["hello world"]);
    expect(splitThread("   ", { limit: 280, numbering: true })).toEqual([]);
  });

  it("never breaks words and every post (with its counter) fits", () => {
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ");
    const posts = splitThread(words, { limit: 100, numbering: true });
    expect(posts.length).toBeGreaterThan(5);
    posts.forEach((p, i) => {
      expect(countChars(p)).toBeLessThanOrEqual(100);
      expect(p.endsWith(` ${i + 1}/${posts.length}`)).toBe(true);
    });
    const rejoined = posts.map((p) => p.replace(/ \d+\/\d+$/, "")).join(" ");
    expect(rejoined).toBe(words);
  });

  it("prefers sentence ends, including Arabic punctuation", () => {
    const ar = "هذه جملة أولى طويلة بعض الشيء، وفيها كلام كثير. وهذه جملة ثانية؟ نعم هي كذلك وتكمل الكلام إلى آخره";
    const posts = splitThread(ar, { limit: 60, numbering: true, arabicDigits: true });
    expect(posts[0]).toMatch(/[.،؟] ١\/\d$|[.،؟] ١\/[١-٩]$/);
    for (const p of posts) expect(countChars(p)).toBeLessThanOrEqual(60);
    expect(posts.at(-1)).toMatch(/[١-٩]\/[١-٩]$/);
  });

  it("numbers first when asked, and handles 10+ posts (counter width grows)", () => {
    const text = Array.from({ length: 60 }, () => "lorem ipsum dolor").join(" ");
    const posts = splitThread(text, { limit: 50, numbering: true, numberFirst: true });
    expect(posts.length).toBeGreaterThanOrEqual(10);
    expect(posts[0].startsWith(`1/${posts.length} `)).toBe(true);
    for (const p of posts) expect(countChars(p)).toBeLessThanOrEqual(50);
  });

  it("cuts a single over-long word", () => {
    const posts = splitThread("x".repeat(250), { limit: 100, numbering: false });
    expect(posts.map((p) => p.length)).toEqual([100, 100, 50]);
  });
});

describe("hashtags", () => {
  const o = { style: "camel" as const, removeTashkeel: true };
  it("English and Arabic phrases", () => {
    expect(toHashtag("summer sale 2025!", o)).toBe("#SummerSale2025");
    expect(toHashtag("summer sale", { ...o, style: "lower" })).toBe("#summersale");
    expect(toHashtag("Summer Sale", { ...o, style: "underscore" })).toBe("#summer_sale");
    expect(toHashtag("صَباح الخير", o)).toBe("#صباح_الخير");
    expect(toHashtag("لبنـــان", o)).toBe("#لبنان"); // tatweel dropped
    expect(toHashtag("2025", o)).toBe("");
    expect(toHashtag("#already", o)).toBe("#Already");
  });
  it("splits lines and commas (Arabic comma too), drops duplicates, limits the count", () => {
    const r = formatHashtags("bayrut, بيروت\nBayrut،food #lebanon #Food", { ...o, separator: "space", max: 3 });
    expect(r.tags).toEqual(["#Bayrut", "#بيروت", "#Food"]);
    expect(r.dropped).toBe(1);
    expect(r.text).toBe("#Bayrut #بيروت #Food");
  });
  it("presets have the published sizes", () => {
    expect(SOCIAL_PRESETS.find((p) => p.id === "og")).toMatchObject({ w: 1200, h: 630 });
    expect(SOCIAL_PRESETS.find((p) => p.id === "linkedin-banner")).toMatchObject({ w: 1584, h: 396 });
  });
});
